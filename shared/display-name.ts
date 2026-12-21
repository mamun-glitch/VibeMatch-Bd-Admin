// Public chat nicknames, not legal identity. Keep the same validation on client and server.
export function normalizeDisplayName(value: string): string {
  return value.normalize('NFC').trim().replace(/ +/g, ' ');
}
export function isValidDisplayName(value: string): boolean {
  const name = normalizeDisplayName(value);
  const length = Array.from(name).length;
  if (length < 2 || length > 32 || !/^\p{L}[\p{L}\p{M}\p{N} '’-]*$/u.test(name)) return false;
  if (/\p{N}{4}/u.test(name)) return false;
  // Avoid confusing public nicknames with official platform roles.
  if (/(?:^|[ '’\-])(?:admin|administrator|moderator|support|staff|official|vibematch|অ্যাডমিন|এডমিন|মডারেটর)(?:$|[ '’\-])/iu.test(name)) return false;
  return true;
}
export function displayNameKey(value: string): string {
  return normalizeDisplayName(value).toLowerCase();
}
