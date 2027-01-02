import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { AiService } from './ai/ai.service';
import { parse } from './crm.service';
import { Database } from './database';
import { fromProfile, profileSchema } from './resume.domain';
import { ResumeService } from './resume.service';

@Injectable()
export class ResumeProposalService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ResumeService) private readonly resumes: ResumeService,
    @Inject(AiService) private readonly ai: AiService,
  ) {}
  async tailor(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z.object({ revision: z.number().int().nonnegative(), consent: z.literal(true) }).strict(),
      body,
    );
    const [draft, profile] = await Promise.all([
      this.resumes.draft(ownerId, id),
      this.resumes.profile(ownerId),
    ]);
    if (draft.revision !== data.revision || profile?.revision !== draft.profileRevision)
      throw new ConflictException('Profile or draft changed. Create or reload the draft.');
    const { title, description } = draft.vacancySnapshot as { title: string; description: string };
    const { blocks } = fromProfile(parse(profileSchema, draft.profileSnapshot));
    return this.ai.start(
      ownerId,
      'resume.tailor',
      {
        draftId: id,
        revision: draft.revision,
        profileRevision: draft.profileRevision,
        vacancy: { title, description },
        facts: blocks,
      },
      { targetId: id, key: id + ':' + draft.revision },
    );
  }
  async choose(ownerId: string, id: string, body: unknown) {
    const item = z.union([
      z.literal('headline'),
      z.literal('order'),
      z.uuid(),
      z.string().regex(/^requirement-[0-7]?\d$/),
    ]);
    const data = parse(
      z
        .object({
          revision: z.number().int().nonnegative(),
          keys: z.array(item).min(1).max(202),
          decision: z.enum(['accepted', 'rejected']),
        })
        .strict(),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
      const run = await tx.operationRun.findFirst({
        where: { id, ownerId, kind: 'resume.tailor', status: 'succeeded' },
      });
      if (!run?.targetId) throw new NotFoundException('The suggestion was not found.');
      const input = run.input as { revision: number; profileRevision: number };
      const draft = await tx.resumeDraft.findFirst({ where: { ownerId, id: run.targetId } });
      const profile = await tx.candidateProfile.findUnique({ where: { ownerId } });
      if (
        !draft ||
        draft.revision !== data.revision ||
        input.revision !== draft.revision ||
        profile?.revision !== input.profileRevision
      )
        throw new ConflictException('Profile or draft changed. Create or reload the draft.');
      const allowed = new Set(
        fromProfile(profileSchema.parse(draft.profileSnapshot)).blocks.map((b) => b.factId),
      );
      const decisions = { ...(run.decisions as Record<string, { decision: string; at: string }>) };
      for (const key of data.keys) {
        if (
          !['headline', 'order'].includes(key) &&
          !key.startsWith('requirement-') &&
          !allowed.has(key)
        )
          throw new BadRequestException('The evidence of this suggestion is no longer valid.');
        decisions[key] = { decision: data.decision, at: new Date().toISOString() };
      }
      await tx.operationRun.update({ where: { id }, data: { decisions } });
      return decisions;
    });
  }
}
