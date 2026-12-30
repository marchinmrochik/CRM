/** Contact fields of the profile. They never leave the computer, wherever they are written. */
export type Contacts = Partial<
  Record<'name' | 'email' | 'phone' | 'location' | 'website', string | null>
>;

const linkText = String.raw`[^\s<>"'()\[\]{}]{0,500}[^\s<>"'()\[\]{}.,;:!?]`;
const profileSites = [
  'linkedin.com',
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  't.me',
  'telegram.me',
  'wa.me',
  'facebook.com',
  'fb.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'medium.com',
  'behance.net',
  'dribbble.com',
  'stackoverflow.com/users',
  'djinni.co',
].map(literal);
const start = String.raw`(?<![\p{L}\p{N}_])`;
const end = String.raw`(?![\p{L}\p{N}_])`;
const obvious = [
  // links
  String.raw`(?:https?:\/\/|www\.)${linkText}`,
  String.raw`(?<![\p{L}\p{N}_.@-])(?:[\p{L}\p{N}_-]{1,60}\.)?(?:${profileSites.join('|')})\/${linkText}`,
  String.raw`${start}[\p{L}\p{N}-]{1,60}\.github\.io${end}(?:\/${linkText})?`,
  String.raw`(?<=${start}(?:telegram|телеграм|tg|тг)\s{0,2}[:–-]?\s{0,2})@\w{3,32}`,
  // Email. The last part has letters only, so a package version such as name@1.2.3 is not one.
  String.raw`[\p{L}\p{N}._%+-]{1,64}@(?:[\p{L}\p{N}-]{1,63}\.){1,6}\p{L}{2,24}${end}`,
  // Phone. Only forms that dates, versions, salaries and number ranges do not have.
  String.raw`(?<![\p{L}\p{N}_+])\+\d(?:[\s().-]{0,2}\d){8,14}(?!\d)`,
  String.raw`(?<![\p{L}\p{N}_-])\((?:0\d{3}|\d{2,3})\)[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?![\p{L}\p{N}_-])`,
  String.raw`(?<![\p{L}\p{N}_.-])\d{3}([.-])\d{3}\1\d{4}(?![\p{L}\p{N}_-])`,
  String.raw`(?<![\p{L}\p{N}_.-])0\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?![\p{L}\p{N}_-])`,
  String.raw`(?<![\p{L}\p{N}_.-])8[\s-]\d{3}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}(?![\p{L}\p{N}_-])`,
];

function literal(text: string) {
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`);
}
/** The words of a value with any spaces and commas between them. */
function words(parts: string[]) {
  const text = parts.map(literal).join(String.raw`[\s,]+`);
  // Short values such as US must not hide ordinary words.
  return start + (parts.join('').length <= 3 ? `(?-i:${text})` : text) + end;
}
function known({ name, email, phone, location, website }: Contacts) {
  const parts = (value?: string | null) => value?.split(/[\s,]+/).filter(Boolean) ?? [];
  const patterns: string[] = [];
  const site = website?.trim().replace(/^(?:https?:\/\/)?(?:www\.)?|\/+$/gi, '');
  if (site) patterns.push(words([site]));
  if (email?.trim()) patterns.push(words([email.trim()]));
  const digits = phone?.replace(/\D/g, '') ?? '';
  if (digits.length >= 7) {
    // The last nine digits identify the number; what comes before is written in different ways.
    const separator = String.raw`[\s().-]{0,3}`;
    const code = [...digits.slice(0, -9)].reduce(
      (before, digit) => `(?:${before}${digit}${separator})?`,
      String.raw`(?:\+|00)?`,
    );
    const local = [...digits.slice(-9)].join(separator);
    patterns.push(String.raw`(?<!\d)${code}\(?0?${local}(?!\d)`);
  } else if (parts(phone).length) patterns.push(words(parts(phone)));
  const names = parts(name);
  if (names.length) patterns.push(words(names));
  if (names.length > 1) patterns.push(words([...names].reverse()));
  // Not a place, and hiding this word would change what a vacancy asks for.
  if (parts(location).length && !/^(?:remote|удал[её]нно|віддалено)$/iu.test(location!.trim()))
    patterns.push(words(parts(location)));
  return patterns;
}

/**
 * Replaces contact details with placeholders before a request and puts them back into the answer,
 * so quotes and unchanged wording still match the source. `source` is the whole input as text;
 * placeholders that already occur in it are not used.
 */
export function createRedactor(contacts: Contacts, source: string) {
  const pattern = new RegExp([...known(contacts), ...obvious].join('|'), 'giu');
  const placeholders = new Map<string, string>();
  const originals = new Map<string, string>();
  let number = 0;
  const hide = (text: string) =>
    text.replace(pattern, (original) => {
      let placeholder = placeholders.get(original);
      if (!placeholder) {
        do placeholder = `[contact-${++number}]`;
        while (source.includes(placeholder));
        placeholders.set(original, placeholder);
        originals.set(placeholder, original);
      }
      return placeholder;
    });
  const show = (text: string) =>
    text.replace(/\[contact-\d+\]/g, (placeholder) => originals.get(placeholder) ?? placeholder);
  return {
    hide: <T>(value: T) => mapStrings(value, hide),
    show: <T>(value: T) => mapStrings(value, show),
    used: () => originals.size > 0,
  };
}
/** For texts that the owner reads: contacts are left out instead of being replaced for a request. */
export function withoutContacts<T>(contacts: Contacts, value: T): T {
  const { hide } = createRedactor(contacts, '');
  return mapStrings(hide(value), (text) => text.replace(/\[contact-\d+\]/g, '…'));
}
function mapStrings<T>(value: T, change: (text: string) => string): T {
  if (typeof value === 'string') return change(value) as T;
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, change)) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]),
    ) as T;
  return value;
}
