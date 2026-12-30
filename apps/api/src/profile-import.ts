import { createRedactor } from './ai/redaction';

// Keep the header local. A document without a recognizable section starts with an empty preview.
const section =
  /^(?:skills|technical skills|profile|summary|professional summary|(?:work |professional )?experience|projects|education|languages|обо? мне|о себе|про себе|навыки|навички|технические навыки|технічні навички|опыт(?: работы)?|досвід(?: роботи)?|проекты|проєкти|образование|освіта|языки|мови)(?:\s*[:|•–-]|$)/iu;
const nameLabel = /^(?:name|full name|имя|фио|піб|ім['’ʼ]я)\s*[:–-]\s*/iu;
const addressLabel =
  /^(?:address|location|city|based in|адреса?|место проживания|місто|город|локація|місце проживання)\s*[:–-]\s*/iu;
const postal =
  /(?:\b(?:street|avenue|apartment|road|lane|st\.|ave\.|blvd\.|rd\.)|(?:^|\s)(?:ул\.|вул\.|улица|вулиця|проспект|буд\.|кв\.))\s*/iu;
const link = /(?:https?:\/\/|www\.|(?:github|linkedin|gitlab)\.com\/)[^\s|,;]+/iu;
const messenger =
  /(?<!\p{L})(?:skype|telegram|tg|viber|whatsapp|discord|телеграмм?|скайп|вайбер)\s*[:@–-]|(?:^|\s)@[\w.-]{3,}/iu;
const place =
  /(?<!\p{L})(?:просп\.|пр-т|проспект|бул\.|бульв\.|пл\.|пров\.|пер\.|обл\.)|(?<!\d)\d{5,6}(?!\d).*(?<!\p{L})(?:м|г|с)\.\s*\p{Lu}|(?<!\p{L})\p{Lu}{2}\s+\d{5}(?!\d)/u;
// Periods of work look like phone numbers once the separators are gone.
const moment = String.raw`(?:(?:\d{1,2}[./-])?\d{1,2}[./-](?:19|20)\d\d|(?:19|20)\d\d(?:[./-]\d{1,2}){0,2})`;
const period = new RegExp(String.raw`(?<!\d)${moment}(?:\s*[-–—]+\s*${moment})?(?!\d)`, 'gu');
const phone = /(?<!\d)(?:\+?[\d(][\d ().-]{7,22}\d)(?!\d)/u;
const mail = /[^\s<>@|]+@[^\s<>@|]+\.[\p{L}]{2,24}/u;
function contactNumber(line: string) {
  const value = line.replace(period, ' ').match(phone)?.[0];
  return value && value.replace(/\D/g, '').length >= 9 ? value : '';
}
export function localProfile(text: string) {
  const lines = text
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const index = lines.findIndex((l) => section.test(l));
  const header = lines.slice(0, index < 0 ? 6 : index);
  const first = header[0]?.split(/[|•]/)[0].trim() ?? '';
  const labelled = lines.find((l) => nameLabel.test(l));
  const name =
    labelled?.replace(nameLabel, '') ??
    (/^[\p{L}'’.-]+(?: +[\p{L}'’.-]+){1,4}$/u.test(first) ? first : '');
  const location =
    lines.find((l) => addressLabel.test(l))?.replace(addressLabel, '') ??
    header.find((l) => postal.test(l)) ??
    '';
  const url = text.match(link)?.[0] ?? '';
  const contacts = {
    name,
    email: text.match(mail)?.[0] ?? '',
    phone: lines.map(contactNumber).find(Boolean) ?? '',
    location,
    website: url.replace(/^http:\/\//i, 'https://').replace(/^(?!https:\/\/)(.+)$/i, 'https://$1'),
  };
  if (contacts.name.length > 160) contacts.name = '';
  if (contacts.location.length > 200) contacts.location = '';
  if (contacts.email.length > 254) contacts.email = '';
  if (contacts.website.length > 500) contacts.website = '';
  const redactor = createRedactor(contacts, text);
  const reviewed =
    index < 0
      ? ''
      : lines
          .slice(index)
          .filter(
            (line) =>
              !nameLabel.test(line) &&
              !addressLabel.test(line) &&
              !postal.test(line) &&
              !place.test(line) &&
              !messenger.test(line) &&
              !contactNumber(line) &&
              !link.test(line) &&
              !mail.test(line) &&
              !line.includes('@') &&
              redactor.hide(line) === line,
          )
          .join('\n');
  return { text, contacts, reviewed };
}
