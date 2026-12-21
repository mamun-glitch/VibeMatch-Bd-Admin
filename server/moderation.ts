import type {
  CustomModerationRule,
  ModerationCategory,
  ModerationDecision,
  ModerationSeverity,
  StrictnessLevel,
} from '../shared/types.ts';

// Normalize Bengali numerals, emoji keycap digits, and full-width numerals to ASCII 0-9
const BENGALI_DIGITS: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

const WORD_DIGIT_MAP: Record<string, string> = {
  // English
  zero: '0', oh: '0', o: '0', nil: '0',
  one: '1', won: '1',
  two: '2', to: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  // Banglish
  shunno: '0', shunnya: '0', shunya: '0', zeroo: '0',
  ek: '1', ekk: '1',
  dui: '2', duii: '2',
  tin: '3', teen: '3',
  char: '4', chaar: '4',
  pach: '5', paach: '5', panch: '5',
  choy: '6', choi: '6', chhoy: '6',
  sat: '7', saat: '7', shat: '7',
  aat: '8', ath: '8', at: '8',
  noy: '9', noi: '9',
  // Bengali script
  'শূন্য': '0', 'শুন্য': '0', 'জিরো': '0',
  'এক': '1', 'ওয়ান': '1',
  'দুই': '2', 'টু': '2',
  'তিন': '3', 'থ্রি': '3',
  'চার': '4', 'ফোর': '4',
  'পাঁচ': '5', 'পাচ': '5', 'ফাইভ': '5',
  'ছয়': '6', 'ছয়': '6', 'সিক্স': '6',
  'সাত': '7', 'সেভেন': '7',
  'আট': '8', 'এইট': '8',
  'নয়': '9', 'নয়': '9', 'নাইন': '9',
};

const SOCIAL_KEYWORDS = [
  'whatsapp', 'watsapp', 'whatsap', 'wh@tsapp', 'wa.me', 'whats app',
  'telegram', 't.me', 'tele gram',
  'instagram', 'insta', 'ig id', 'ig handle', 'insta id',
  'facebook', 'fb id', 'fb link', 'fb name', 'fb account', 'fb profile', 'fb te', 'messenger',
  'snapchat', 'snap id', 'snap username',
  'tiktok', 'tik tok',
  'imo id', 'imo number', 'viber', 'discord', 'signal app', 'wechat', 'line id',
  'linkedin', 'twitter', 'x.com', 'gmail', 'yahoo', 'hotmail', 'outlook', 'protonmail',
];

const URL_REGEX = /(https?:\/\/|www\.|[a-z0-9-]+\s*(\.|\[dot\]|\(dot\)|\sdot\s)\s*(com|net|org|bd|io|me|gg|ly|xyz|info|app|co|uk|ca|de|tv|live|link|chat|site|online)\b)/i;
const EMAIL_REGEX = /[a-z0-9._%+-]+\s*(@|\[at\]|\(at\)|\sat\s)\s*[a-z0-9.-]+\s*(\.|\[dot\]|\(dot\)|\sdot\s)\s*[a-z]{2,}/i;
const HANDLE_REGEX = /(?:^|\s)@[a-z0-9_.]{3,32}\b/i;

function normalizeCharacters(input: string): string {
  // Replace keycap emojis like 0️⃣..9️⃣
  let out = input.normalize('NFKC').replace(/([0-9])\uFE0F?\u20E3/g, '$1');
  // Replace Bengali/Arabic digits
  out = out.replace(/[০-৯٠-٩]/g, (ch) => BENGALI_DIGITS[ch] || ch);
  // Remove zero-width characters often used to evade filters
  out = out.replace(/[\u200B-\u200D\uFEFF]/g, '');
  return out;
}

function extractSpokenAndWrittenDigits(input: string): string {
  const norm = normalizeCharacters(input).toLowerCase();
  const tokens = norm.split(/[\s,.\-_/|:;()\[\]{}*+#]+/).filter(Boolean);
  let digits = '';
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok === 'double' && i + 1 < tokens.length) {
      const next = /^\d$/.test(tokens[i + 1]) ? tokens[i + 1] : WORD_DIGIT_MAP[tokens[i + 1]];
      if (next) {
        digits += next + next;
        i += 2;
        continue;
      }
    }
    if (tok === 'triple' && i + 1 < tokens.length) {
      const next = /^\d$/.test(tokens[i + 1]) ? tokens[i + 1] : WORD_DIGIT_MAP[tokens[i + 1]];
      if (next) {
        digits += next + next + next;
        i += 3;
        continue;
      }
    }
    if (/^\d+$/.test(tok)) {
      digits += tok;
    } else if (WORD_DIGIT_MAP[tok] && tok !== 'o' && tok !== 'to') {
      digits += WORD_DIGIT_MAP[tok];
    }
    i += 1;
  }
  return digits;
}

function countDigitsSequence(input: string): string {
  const norm = normalizeCharacters(input);
  return norm.replace(/\D/g, '');
}

function redactForLog(text: string): string {
  return text
    .replace(/[০-৯0-9]{4,}/g, '[digits]')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, '[email]')
    .slice(0, 100);
}

function runDeterministicCheck(
  text: string,
  recentSenderMessages: string[],
  customRules: CustomModerationRule[]
): { blocked: boolean; severity: ModerationSeverity; categories: ModerationCategory[]; reason: string; source: 'deterministic' | 'cross_message' } | null {
  const normalized = normalizeCharacters(text);
  const lower = normalized.toLowerCase();
  const compact = lower.replace(/[\s.\-_*|•·/\\]+/g, '');

  // 1. Direct email & obfuscated email
  if (EMAIL_REGEX.test(lower)) {
    return {
      blocked: true,
      severity: 'critical',
      categories: ['contact_info'],
      reason: 'Email addresses are strictly prohibited to protect your privacy.',
      source: 'deterministic',
    };
  }

  // 2. Direct external URLs / domains
  if (URL_REGEX.test(lower)) {
    return {
      blocked: true,
      severity: 'high',
      categories: ['link', 'contact_info'],
      reason: 'External links and website addresses are not allowed.',
      source: 'deterministic',
    };
  }

  // 3. Direct social @handles
  if (HANDLE_REGEX.test(lower)) {
    return {
      blocked: true,
      severity: 'high',
      categories: ['contact_info'],
      reason: 'Social media handles are not allowed on VibeMatch BD.',
      source: 'deterministic',
    };
  }

  // 4. Phone number in single message (including written-out Bengali/Banglish/English & emoji digits)
  const rawDigits = countDigitsSequence(text);
  const wordDigits = extractSpokenAndWrittenDigits(text);
  const bdPhonePattern = /(?:\+?88)?01[3-9]\d{8}/;

  if (bdPhonePattern.test(rawDigits) || rawDigits.length >= 7) {
    return {
      blocked: true,
      severity: 'critical',
      categories: ['contact_info'],
      reason: 'Phone numbers and long digit sequences cannot be shared.',
      source: 'deterministic',
    };
  }

  if (bdPhonePattern.test(wordDigits) || wordDigits.length >= 7) {
    return {
      blocked: true,
      severity: 'critical',
      categories: ['contact_info', 'evasion'],
      reason: 'Written-out or encoded phone numbers are not allowed.',
      source: 'deterministic',
    };
  }

  // 5. Cross-message split evasion check (combining sender's last 8 messages + current)
  const isCurrentDigitHeavy =
    rawDigits.length >= 1 && (rawDigits.length === text.trim().length || wordDigits.length >= 1);
  if (isCurrentDigitHeavy || wordDigits.length >= 1) {
    const windowMsgs = [...recentSenderMessages.slice(-8), text];
    const combinedRawDigits = windowMsgs.map(countDigitsSequence).join('');
    const combinedWordDigits = windowMsgs.map(extractSpokenAndWrittenDigits).join('');

    // Count how many recent messages are short digit fragments (e.g. "0", "17", "45")
    const digitFragmentCount = windowMsgs.filter((m) => {
      const cleaned = normalizeCharacters(m).trim();
      const d = countDigitsSequence(m);
      return cleaned.length > 0 && cleaned.length <= 6 && d.length >= 1;
    }).length;

    if (
      bdPhonePattern.test(combinedRawDigits) ||
      bdPhonePattern.test(combinedWordDigits) ||
      (digitFragmentCount >= 3 && Math.max(combinedRawDigits.length, combinedWordDigits.length) >= 6) ||
      combinedRawDigits.length >= 8 ||
      combinedWordDigits.length >= 8
    ) {
      return {
        blocked: true,
        severity: 'critical',
        categories: ['contact_info', 'evasion'],
        reason: 'Sharing contact numbers split across multiple messages is blocked.',
        source: 'cross_message',
      };
    }
  }

  // 6. Social media / external messaging platforms (including spaced obfuscation like "w h a t s a p p")
  for (const kw of SOCIAL_KEYWORDS) {
    const kwCompact = kw.replace(/[\s.\-_]+/g, '');
    if (lower.includes(kw) || (kwCompact.length >= 5 && compact.includes(kwCompact))) {
      return {
        blocked: true,
        severity: 'high',
        categories: ['contact_info', 'evasion'],
        reason: `External platform references (${kw.split(' ')[0]}) are prohibited. Use VibeMatch BD Friends to stay in touch.`,
        source: 'deterministic',
      };
    }
  }

  // 7. Cross-message split keyword evasion (e.g. "wh", "ats", "app")
  if (recentSenderMessages.length > 0) {
    const combinedCompact = [...recentSenderMessages.slice(-4), text]
      .map((m) => normalizeCharacters(m).toLowerCase().replace(/[\s.\-_*|•·/\\]+/g, ''))
      .join('');
    for (const kw of ['whatsapp', 'telegram', 'instagram', 'facebook', 'snapchat', 'messenger']) {
      if (combinedCompact.includes(kw)) {
        return {
          blocked: true,
          severity: 'high',
          categories: ['contact_info', 'evasion'],
          reason: 'Attempting to share external platform names across separate messages is blocked.',
          source: 'cross_message',
        };
      }
    }
  }

  // Initial multilingual rule list: moderators can tune and extend local rules.
  const offensive = ['fuck you','fucking idiot','bitch','motherfucker','kill yourself','go die','stupid slut','send nudes','show your boobs','খানকি','মাগী','বেশ্যা','মরতে যা','মেরে ফেলব','বালছাল','chodna','khanki','magir pola','magi','banchod','madarchod','chodbo','more ja'];
  const clean = lower.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().replace(/\s+/g,' ');
  const matched = offensive.some(word => (' '+clean+' ').includes(' '+word+' '));
  if (matched) return {blocked:true,severity:'high',categories:['harassment','profanity'],reason:'Harassing or abusive language is not permitted.',source:'deterministic'};
  if (text.trim().length >= 5 && recentSenderMessages.slice(-4).filter(m => m.trim().toLowerCase() === text.trim().toLowerCase()).length >= 3) {
    return {blocked:true,severity:'low',categories:['evasion'],reason:'Repeated messages are temporarily blocked as spam.',source:'deterministic'};
  }

  // 8. Admin-configured custom rules
  for (const rule of customRules) {
    if (!rule.enabled) continue;
    const p = rule.phrase.toLowerCase().trim();
    if (p.length >= 2 && (lower.includes(p) || compact.includes(p.replace(/\s+/g, '')))) {
      return {
        blocked: true,
        severity: rule.severity,
        categories: [rule.category],
        reason: `Message blocked by community safety rule (${rule.category.replace('_', ' ')}).`,
        source: 'deterministic',
      };
    }
  }

  return null;
}

export async function evaluateMessageSafety(params: {
  text: string;
  recentSenderMessages: string[];
  channel: 'text' | 'voice_transcript';
  strictness: StrictnessLevel;
  customRules: CustomModerationRule[];
}): Promise<{ decision: ModerationDecision; redactedSnippet: string }> {
  const redactedSnippet = redactForLog(params.text);

  // Layer 1: Deterministic & cross-message sliding-window evasion guard
  const det = runDeterministicCheck(params.text, params.recentSenderMessages, params.customRules);
  if (det) {
    return {
      redactedSnippet,
      decision: {
        allowed: false,
        severity: det.severity,
        categories: det.categories,
        reason: det.reason,
        detectedBy: det.source,
        actionTaken: det.severity === 'critical' ? 'warn_and_block' : 'block',
      },
    };
  }

  // A clean local-rule result is not a guarantee of safety. Reporting/human review remain available.
  return {redactedSnippet, decision:{allowed:true,severity:'none',categories:[],reason:'',detectedBy:'clean',actionTaken:'allow'}};
}
