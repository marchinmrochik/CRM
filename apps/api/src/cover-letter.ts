import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Database } from './database';
import type { AiService } from './ai/ai.service';
import { letterLanguage, letterText, letterInput } from './ai/tasks/letter-draft';
import { parse } from './crm.service';
import { fromProfile, profileSchema } from './resume.domain';
import { letterIssues } from './resume-verification';
import { OperationError } from './operation-error';

const revision = z.number().int().nonnegative();
export async function proposeLetter(
  db: Database,
  ai: AiService,
  ownerId: string,
  id: string,
  body: unknown,
) {
  const data = parse(
    z.object({ revision, language: letterLanguage, consent: z.literal(true) }).strict(),
    body,
  );
  const app = await db.application.findFirst({
    where: { ownerId, id },
    select: { revision: true, vacancySnapshot: true },
  });
  if (!app) throw new NotFoundException('Application not found.');
  if (app.revision !== data.revision)
    throw new ConflictException('Application changed. Reload before retrying.');
  const row = await db.candidateProfile.findUnique({ where: { ownerId } });
  const approved = row ? fromProfile(parse(profileSchema, row.content)) : null;
  if (!row || !approved?.blocks.length)
    throw new BadRequestException('Confirm at least one profile fact before requesting a letter.');
  const { title, company, description } = app.vacancySnapshot as {
    title: string;
    company: string;
    description: string;
  };
  return ai.start(
    ownerId,
    'letter.draft',
    {
      applicationId: id,
      revision: app.revision,
      language: data.language,
      profileRevision: row.revision,
      headline: approved.headline,
      facts: approved.blocks,
      vacancy: { title, company, description },
    },
    { targetId: id, key: [id, app.revision, row.revision, data.language].join(':') },
  );
}
export async function assertLetterCurrent(
  db: Database,
  ownerId: string,
  input: unknown,
  profileRevision?: number,
) {
  const source = letterInput.parse(input);
  if (
    profileRevision !== source.profileRevision ||
    !(await db.application.findFirst({
      where: { id: source.applicationId, ownerId, revision: source.revision },
      select: { id: true },
    }))
  )
    throw new OperationError(
      'STALE_INPUT',
      'The application or profile changed. Review the letter again.',
    );
}

export async function saveLetter(db: Database, ownerId: string, id: string, body: unknown) {
  const data = parse(
    z
      .object({
        revision,
        letter: z.object({ text: letterText, language: letterLanguage }).strict().nullable(),
        /** The owner read the warnings and vouches for the text. */
        confirmed: z.boolean().default(false),
      })
      .strict(),
    body,
  );
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
    const app = await tx.application.findFirst({
      where: { ownerId, id },
      select: { revision: true, vacancySnapshot: true },
    });
    if (!app) throw new NotFoundException('Application not found.');
    if (app.revision !== data.revision)
      throw new ConflictException('Application changed. Reload before retrying.');
    if (data.letter && !data.confirmed) {
      const row = await tx.candidateProfile.findUnique({ where: { ownerId } });
      const approved = row
        ? fromProfile(parse(profileSchema, row.content))
        : { headline: '', blocks: [] };
      const issues = letterIssues(
        approved,
        data.letter.text,
        (app.vacancySnapshot as { company: string }).company,
      );
      if (issues.length) return { saved: false, issues };
    }
    const changed = await tx.application.updateMany({
      where: { id, ownerId, revision: data.revision },
      data: {
        coverLetter: data.letter?.text ?? null,
        letterLanguage: data.letter?.language ?? null,
        revision: { increment: 1 },
      },
    });
    if (!changed.count) throw new ConflictException('Application changed. Reload before retrying.');
    await tx.applicationEvent.create({
      data: {
        applicationId: id,
        type: 'letter_updated',
        actor: ownerId,
        label: data.letter ? 'Cover letter saved' : 'Cover letter removed',
        metadata: { revision: data.revision + 1 },
      },
    });
    return { saved: true, issues: [] };
  });
}
