import { mainRequirements } from './interview-help/brief.domain';
import { BadRequestException } from '@nestjs/common';
import { readResumePdf } from './pdf-validation';
import { headings } from './resume.pdf';
import type { ProfileContent, ResumeContent } from './resume.domain';

const problems = {
  unreadable: 'The exported PDF could not be read. Check its text and try again.',
  name: 'The name or headline did not survive PDF export.',
  contacts: 'The contact details did not survive PDF export.',
  section: 'The section order or a heading changed during PDF export.',
  dates: 'A date or section context changed during PDF export.',
  wording: 'The PDF text differs from the approved wording. Check for unsupported characters.',
};
export class ReadbackError extends BadRequestException {
  constructor(reason: keyof typeof problems) {
    super(problems[reason]);
  }
}

// A renderer may insert spaces and line breaks when wrapping text across pages.
const compact = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\s\u00AD]/gu, '')
    .replace(/[\u2010\u2011]/gu, '-');
export function verifyReadingOrder(text: string, profile: ProfileContent, content: ResumeContent) {
  const actual = compact(text);
  let offset = 0;
  function take(value: string, reason: keyof typeof problems) {
    const expected = compact(value);
    if (!actual.startsWith(expected, offset)) throw new ReadbackError(reason);
    offset += expected.length;
  }
  take(profile.name, 'name');
  take(content.headline, 'name');
  take(
    [profile.email, profile.phone, profile.location, profile.website].filter(Boolean).join(' | '),
    'contacts',
  );
  content.blocks.forEach((block, i) => {
    if (!i || content.blocks[i - 1].kind !== block.kind) take(headings[block.kind], 'section');
    take(block.title, 'section');
    take(block.context, 'dates');
    take(block.text, 'wording');
  });
  if (offset !== actual.length) throw new ReadbackError('wording');
}

const ignore = new Set(
  (
    'and the you our that will this for with are from your must can have has who into required preferred experience work role years team skills plus able looking strong good solid deep excellent understanding knowledge ability nice level senior middle junior years year other such like ' +
    'опыт работы лет для или как что без при нам мы знание работать требования будет нужно обязательно уверенное хорошее глубокое понимание умение навыки плюсом опытом уверенный уверенные двух трёх трех четырёх пяти ' +
    'досвід роботи років для або як що при нам ми знання працювати вимоги буде потрібно обов’язково'
  ).split(' '),
);
const words = (s: string) =>
  s.normalize('NFKC').match(/\.?[\p{L}][\p{L}\p{N}]*(?:[./-][\p{L}\p{N}]+)*(?:\+\+|#)?/gu) ?? [];
export function vacancyTerms(vacancy: string, text: string) {
  const actual = new Set(words(text).map((w) => w.toLowerCase()));
  // The name of the company, the pay and the benefits say nothing about the resume.
  const asked = mainRequirements(vacancy, 40).join('\n') || vacancy;
  const seen = new Set<string>();
  const present: string[] = [],
    missing: string[] = [];
  for (const word of words(asked)) {
    const token = word.toLowerCase();
    if (
      ignore.has(token) ||
      seen.has(token) ||
      word.length > 45 ||
      (word.length < 3 && !/^[A-Z]{2}|^C#$/u.test(word))
    )
      continue;
    seen.add(token);
    (actual.has(token) ? present : missing).push(word);
    if (seen.size >= 60) break;
  }
  return { present, missing };
}

export async function checkResumePdf(
  bytes: Buffer,
  profile: ProfileContent,
  content: ResumeContent,
  vacancy: string,
) {
  const text = await readResumePdf(bytes).catch(() => {
    throw new ReadbackError('unreadable');
  });
  verifyReadingOrder(text, profile, content);
  return vacancyTerms(vacancy, text);
}
