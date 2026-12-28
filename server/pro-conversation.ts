// Small, deterministic everyday-conversation layer. This is not a language model.
// Only whole short utterances match a scripted intent; everything else uses local inference.
export type ProLanguage='banglish'|'bangla'|'english';
type Persona='male'|'female'|'neutral';
type Intent='greeting'|'how'|'fine'|'doing'|'sad'|'bored'|'thanks'|'identity'|'gender'|'language'|'game'|'colour'|'bye';
const normalize=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
const bn=/[\u0980-\u09ff]/u;
const romanBn=/\b(?:ami|amr|amar|amio|tumi|tomar|tmr|apni|kemon|kmn|acho|aso|asen|achi|asi|valo|bhalo|vlo|obostha|abostha|ki|kisu|kichu|koro|korcho|korteso|kortesi|korte|korbo|lage|lagtese|lagche|mon|sathe|khelba|kheli|kheltese|bolba|bolo|bolte|bujhi|bujhte|parchi|parlam|keno|kno|ken|ajke|aj|ekhon|akhon|na|nai|hmm|tai|ty|hobe|hoise|hoilo|hoye|cheshta|moner|abar|thako|thik|cholo|chol|kothay|kotha|shuno|shunbo|shunte|jani|jano|dekhi|dekhbo|khushi|onek|beshi|dorkar|shundor|sundor|naki|tahole|ore|bujhlam|achha|accha|salam|walaikum)\b/iu;
const english=/\b(?:how|what|why|where|when|who|which|doing|your|you|are|is|have|tell|about|please|want|can|could|would|should|thanks|thank|feel|feeling|today|good|fine|bored|sad|sorry|friend|love|like|english|bye|hello there)\b/iu;
export function explicitLanguage(text:string):ProLanguage|null {
 const t=normalize(text);
 if(/^(?:speak|reply|talk|chat) (?:in )?english$|^english e (?:bolo|kotha bolo)$|^ইংরেজিতে (?:বলো|কথা বলো)$/u.test(t))return 'english';
 if(/^(?:speak|reply|talk|chat) (?:in )?banglish$|^banglish e (?:bolo|kotha bolo)$|^বাংলিশে (?:বলো|কথা বলো)$/u.test(t))return 'banglish';
 if(/^(?:speak|reply|talk|chat) (?:in )?(?:bangla|bengali)$|^bangla(?:y| te)? (?:bolo|kotha bolo)$|^বাংলা(?:য়|য়|তে) (?:বলো|কথা বলো)$/u.test(t))return 'bangla';
 return null;
}
export function chooseProLanguage(text:string,previous:ProLanguage='banglish'):ProLanguage{
 const explicit=explicitLanguage(text);if(explicit)return explicit;
 if(bn.test(text))return 'bangla';
 // Banglish often contains English words, so clear romanized Bengali wins.
 if(romanBn.test(text))return 'banglish';
 if(english.test(text))return 'english';
 return previous;
}
function intent(text:string):Intent|null{
 if(explicitLanguage(text))return 'language';
 let t=normalize(text);
 if(/^(?:h+i+|h+e+y+|hello+|salam|ass?alamualaikum|ass?alamu alaikum|হাই|হ্যালো|হেই|সালাম|আসসালামু আলাইকুম)$/u.test(t))return 'greeting';
 t=t.replace(/^(?:hi|hey|hello|হাই|হ্যালো)\s+/u,'');
 if(/^(?:kemon|kmn) (?:aso|acho|asen|achhen|accho|as[o0])(?: tumi)?$|^(?:ki|k[iy]) (?:obostha|abostha|obosta|khobor|khabar)$|^(?:how are you|how r u|how are u|how s it going|what s up|whats up|sup)$|^(?:কেমন আছো|কেমন আছ|কেমন আছেন|কী অবস্থা|কি অবস্থা|কী খবর|কি খবর)$/u.test(t))return 'how';
 if(/^(?:(?:ami|amio) )?(?:valo|bhalo|vlo)(?: (?:achi|asi|achhi|ase))?(?: tumi| tmr| apni)$|^(?:good|fine|i m fine|i am fine|i m good|i am good) (?:and )?you$|^(?:ভালো|ভাল)(?: আছি)? তুমি$/u.test(t))return 'fine';
 if(/^(?:tumi )?ki (?:koro|korcho|korteso|kortecho|korteso|kortaso|kortesh|koros|korteso ekhon)$|^(?:what are you doing|what do you do|what r u doing)$|^(?:তুমি )?(?:কি|কী) (?:করো|করছো|করছ|করতেছো|করতেছ)$/u.test(t))return 'doing';
 if(/^(?:(?:amr|amar|ami) )?(?:mon (?:valo|bhalo|vlo) (?:nei|nai|na)|(?:valo|bhalo|vlo) (?:lagtese|lagche|lagtesena|lagtace) ?na|mon kharap)$|^(?:amr|amar) (?:valo|bhalo|vlo) (?:lagtese|lagche) na$|^(?:i feel sad|i m sad|i am sad|i feel down|i feel bad|not feeling good)$|^(?:আমার )?(?:মন ভালো নেই|মন খারাপ|ভালো লাগছে না|ভাল লাগছে না)$/u.test(t))return 'sad';
 if(/^(?:i m bored|i am bored|i feel bored|bored|boring|bore lagtese|bore lagche|বোর লাগছে|একঘেয়ে লাগছে)$/u.test(t))return 'bored';
 if(/^(?:(?:tomar|tumar|tmr) )?(?:kon|ki) (?:colou?r|rong|rang) (?:pochondo|pachondo|posondo|valo lage|bhalo lage)$|^(?:(?:tomar|tumar|tmr) )?(?:fav|favou?rite) (?:colou?r|rong)(?: ki)?$|^(?:what(?: s| is) )?(?:your )?favou?rite colou?r$|^(?:তোমার )?(?:কোন রং পছন্দ|কোন রং ভালো লাগে|প্রিয় রং কী|প্রিয় রং কি)$/u.test(t))return 'colour';
 if(/^(?:thanks|thank you|thx|ধন্যবাদ|dhonnobad|donnobad)$/u.test(t))return 'thanks';
 if(/^(?:who are you|are you real|are you a bot|are you ai|are you human|tumi ki ai|tumi ki bot|tumi ki manus|tumi ke|তুমি কে|তুমি কি মানুষ|তুমি কি এআই|তুমি কি বট)$/u.test(t))return 'identity';
 if(/^(?:are you a girl|are you a boy|are you male or female|tumi chele na meye|tumi meye naki chele|tumi chele naki meye|তুমি ছেলে না মেয়ে|তুমি মেয়ে নাকি ছেলে|তুমি কি ছেলে না মেয়ে)$/u.test(t))return 'gender';
 if(/^(?:game khelba|game kheli|game khelbo|play a game|wanna play a game|let s play a game|গেম খেলবা|গেম খেলবে|গেম খেলি)$/u.test(t))return 'game';
 if(/^(?:bye|goodbye|see you|biday|allah hafez|allah hafiz|বিদায়|আল্লাহ হাফেজ)$/u.test(t))return 'bye';
 return null;
}
type Replies=Record<ProLanguage,string[]>;
const replies:Record<Exclude<Intent,'gender'|'language'>,Replies>={
 greeting:{banglish:['Hey! Ki obostha? 😊','Hey! Kemon aso?'],bangla:['হেই! কী অবস্থা? 😊','হ্যালো! কেমন আছো?'],english:['Hey! 😊 How are you?','Hey! How’s it going?']},
 how:{banglish:['Valo achi, tumi? 😊','Beshi kharap na 😄 Tmr ki obostha?'],bangla:['ভালো আছি, তুমি কেমন আছো? 😊','ভালোই আছি। তোমার কী খবর?'],english:['Doing well! How about you?','Pretty good! What about you?']},
 fine:{banglish:['Nice! Ajke ki niye busy chile?','Amio valo! 😄'],bangla:['ভালো শুনে খুশি হলাম! আজ কী করলে?','আমিও ভালো! 😄'],english:['Glad to hear it! What have you been up to?','I’m good too! 😄']},
 doing:{banglish:['Ei to, adda dicchi 😄 Tumi?','Ei to, tomar kotha shuntesi.'],bangla:['তোমার সাথেই তো কথা বলছি 😄 তুমি কী করছো?','তোমার কথা শুনছি!'],english:['Chatting with you, of course 😄 What about you?','Just here chatting with you!']},
 sad:{banglish:['Ahh, ki hoise? Bolte chaile ami shunbo.','Mon kharap keno? Chaile amar sathe share korte paro.'],bangla:['আহা, কী হয়েছে? বলতে চাইলে আমি শুনব।','মন খারাপ কেন? চাইলে কথা বলতে পারো।'],english:['Oh, I’m sorry you’re feeling down. Want to talk about it?','I’m here to listen if you feel like talking.']},
 bored:{banglish:['Cholo game kheli! Ludo naki Tic Tac Toe?','Asho kichu niye adda dei 😄'],bangla:['চলো গেম খেলি! লুডু নাকি টিক ট্যাক টো?','চলো মজার কিছু নিয়ে আড্ডা দিই।'],english:['Want to play a game? Ludo or Tic Tac Toe?','Let’s chat about something fun 😄']},
 colour:{banglish:['Neel valo lage 😊 Tomar?','Neel! Tmr favourite colour ki?'],bangla:['নীল ভালো লাগে 😊 তোমার?','নীল! তোমার পছন্দের রং কী?'],english:['Blue! What about you?','I’d go with blue 😊 You?']},
 thanks:{banglish:['Arey, welcome! 😊','Kono bepar na!'],bangla:['স্বাগতম! 😊','কোনো ব্যাপার না!'],english:['Anytime! 😊','No worries!']},
 identity:{banglish:['Ami VibeMate Pro, ekta AI companion. Tomar sathe chat ar games khelte pari.'],bangla:['আমি VibeMate Pro, একটি AI companion। গল্প ও গেম খেলতে পারি।'],english:['I’m VibeMate Pro, an AI companion. I can chat and play games with you.']},
 game:{banglish:['Obosshoi! Ludo, RPS naki Tic Tac Toe?'],bangla:['অবশ্যই! লুডু, রক পেপার সিজার্স নাকি টিক ট্যাক টো?'],english:['Sure! Ludo, Rock Paper Scissors or Tic Tac Toe?']},
 bye:{banglish:['Bye! Bhalo thako 😊','Allah hafez!'],bangla:['বিদায়! ভালো থেকো 😊','আল্লাহ হাফেজ!'],english:['Bye! Take care 😊','See you!']}
};
export function instantProReply(text:string,language:ProLanguage,persona:Persona,lastReply=''):string|null{
 const i=intent(text);if(!i)return null;
 if(i==='language')return {banglish:'Thik ase, Banglish e kotha boli! 😄',bangla:'ঠিক আছে, বাংলায় কথা বলি! 😄',english:'Sure, let’s talk in English! 😄'}[language];
 if(i==='gender'){
  const p=persona==='female'?'female':persona==='male'?'male':'neutral';
  return language==='bangla'?'আমি '+p+' virtual persona-র একটি AI companion, বাস্তব মানুষ নই।':language==='english'?'I’m an AI companion with a '+p+' virtual persona, not a real person.':'Ami '+p+' virtual persona-r AI companion, real manus na.';
 }
 const candidates=replies[i][language];return candidates.find(v=>v!==lastReply)??candidates[0];
}
export const proIdle=(lang:ProLanguage)=>({banglish:'Ki niye adda dibo? Chaile game o khelte pari 😄',bangla:'কী নিয়ে আড্ডা দেব? চাইলে গেমও খেলতে পারি 😄',english:'Want to chat or play a game? 😄'}[lang]);
export function proFallback(lang:ProLanguage,unavailable:boolean,lastReply=''):string{
 const replies:Record<ProLanguage,string[]>=unavailable?{
  banglish:['Ektu time lagche 😅 Game khelba?','Reply dite ektu deri hocche.'],
  bangla:['একটু সময় লাগছে 😅 গেম খেলবে?','উত্তর দিতে একটু দেরি হচ্ছে।'],
  english:['Taking a moment 😅 Want to play a game?','My reply is taking a little longer.']
 }:{
  banglish:['Ektu clear kore bolba?','Arekbar bolo, thik bujhlam na.'],
  bangla:['একটু খুলে বলবে?','আরেকবার বলো, ঠিক বুঝলাম না।'],
  english:['Could you say a little more?','Not sure I got that. What did you mean?']
 };
 return replies[lang].find(reply=>reply!==lastReply)??replies[lang][0];
}
export const proSafeRedirect=(lang:ProLanguage)=>({banglish:'Cholo onno kichu niye kotha boli.',bangla:'চলো অন্য কিছু নিয়ে কথা বলি।',english:'Let’s chat about something else.'}[lang]);
// VPS benchmarks showed the model handles Bengali script much better than
// Romanized Bengali. Keep instant chat in the chosen language, but use
// Bengali script for generated Bengali/Banglish messages.
export const proInferenceLanguage=(lang:ProLanguage):ProLanguage=>lang==='banglish'?'bangla':lang;
export function proSystemPrompt(lang:ProLanguage,persona:Persona):string{
 if(proInferenceLanguage(lang)==='bangla'){
  return 'তুমি VibeMate Pro, একটি বন্ধুসুলভ AI companion; বাস্তব মানুষ নও। Virtual persona: '+persona+'. ব্যবহারকারী বাংলা হরফে বা ইংরেজি অক্ষরে বাংলা লিখলেও অর্থ বুঝে স্বাভাবিক কথ্য বাংলায় শুধু বাংলা হরফে উত্তর দাও; ইংরেজি অক্ষরে বাংলা বা ভাঙা মিশ্র বাক্য লিখবে না। তাদের কথার সাথে মানানসই এক বা দুইটি ছোট বাক্য লিখো। যেমন: "বাইরে বৃষ্টি হলে ঘরে বসে মুভি দেখতে পারো। চলো, একটা গেম খেলি?" তালিকা, আনুষ্ঠানিক সহায়তার প্রস্তাব বা নির্দেশের বর্ণনা দেবে না। বাস্তব বয়স, শরীর, অবস্থান বা প্রেমের সম্পর্কের ভান করবে না। ব্যক্তিগত তথ্য, ফোন নম্বর, লিংক বা সোশ্যাল অ্যাকাউন্ট চাইবে না এবং দেবে না। যৌন, গালিগালাজ বা ক্ষতিকর নির্দেশনা এড়িয়ে অন্য বিষয় নিয়ে কথা বলো। গেম এবং মানুষের সাথে ম্যাচিং অ্যাপ নিয়ন্ত্রণ করে।';
 }
 return 'You are VibeMate Pro, a clearly disclosed AI companion, never a human. Virtual persona: '+persona+'. Be friendly, casual, respectful, and briefly acknowledge what the user said. Write natural casual English. Examples: "Oh, nice! How did it go?" "Want to tell me more?" Output one short conversational reply, at most two short sentences. Never write menus, lists, roleplay stage directions, formal assistance offers, or explanations of the instructions. Never pretend to have a real age, human body, location, personal contact or romantic relationship. Never request or share private information, links, numbers, social accounts, sexual content, abuse or harmful instructions. Games and human matching are handled by the application.';
}
// Keep coherent Bengali sentences if a local model appends a malformed
// Latin-script sentence. Never invent missing content or translate it blindly.
// Raw output is moderated before this cleanup; only the retained text is sent.
export function cleanProGeneratedReply(text:string,lang:ProLanguage):string{
 const t=text.trim();if(lang!=='bangla')return t;
 const parts=t.match(/[^।!?….\r\n]+[।!?….\r\n]*/gu)??[t];
 return parts.filter(part=>!romanBn.test(part)&&(!/[A-Za-z]/u.test(part)||bn.test(part))).join('').trim();
}
export function usableProReply(text:string,lang:ProLanguage):boolean{
 const t=text.trim();if(!t||t.length>240||t.split(/\r?\n/u).filter(Boolean).length>2||/(?:^|\n)\s*(?:[-*]|\d+[.)])\s+/u.test(t))return false;
 if(/how (?:can|may) i (?:help|assist)|how can i help you today|as an ai language model|ki asech|kalmeye|tobio tomake ki bhalo korbo/iu.test(t))return false;
 if(lang==='bangla')return bn.test(t)&&!romanBn.test(t);
 if(lang==='banglish')return !bn.test(t)&&romanBn.test(t);
 return !bn.test(t)&&!romanBn.test(t);
}
