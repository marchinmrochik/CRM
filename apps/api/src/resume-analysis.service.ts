import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { AiService } from './ai/ai.service';
import { analysisInputSchema, analysisSchema, resumeAnalysis } from './ai/tasks/resume-analysis';
import { parse } from './crm.service';
import { Database } from './database';
import type { Prisma } from './generated/prisma/client';
import {
  fromProfile,
  contentSchema,
  evidenceProblem,
  profileSchema,
  requirementsSchema,
} from './resume.domain';
import { ResumeService } from './resume.service';

@Injectable()
export class ResumeAnalysisService {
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
      if (!run?.targetId) throw new NotFoundException('Completed analysis not found.');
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
          throw new BadRequestException('Analysis evidence is no longer valid.');
        decisions[key] = { decision: data.decision, at: new Date().toISOString() };
      }
      await tx.operationRun.update({ where: { id }, data: { decisions } });
      return decisions;
    });
  }
  async analyze(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z.object({ revision: z.number().int().nonnegative(), consent: z.literal(true) }).strict(),
      body,
    );
    const draft = await this.resumes.draft(ownerId, id),
      profile = await this.resumes.profile(ownerId);
    if (draft.revision !== data.revision || profile?.revision !== draft.profileRevision)
      throw new ConflictException('Profile or draft changed. Create or reload the draft.');
    return this.ai.start(
      ownerId,
      'resume.analyze',
      {
        draftId: id,
        revision: draft.revision,
        profileRevision: draft.profileRevision,
        profile: draft.profileSnapshot,
        content: draft.content,
        vacancy: { description: (draft.vacancySnapshot as { description: string }).description },
      },
      { targetId: id, key: `${id}-${data.revision}` },
    );
  }
  async adoptRequirements(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z.object({ revision: z.number().int().nonnegative(), reviewed: z.literal(true) }).strict(),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
      const run = await tx.operationRun.findFirst({
        where: { id, ownerId, status: 'succeeded', kind: resumeAnalysis.id },
      });
      if (!run) throw new NotFoundException('Completed analysis not found.');
      const input = analysisInputSchema.parse(run.input),
        output = analysisSchema.parse(run.output);
      const decisions = run.decisions as Record<string, unknown>;
      if (decisions.requirements) throw new ConflictException('Requirements already reviewed.');
      await tx.$queryRaw`SELECT id FROM "ResumeDraft" WHERE id=${input.draftId} AND "ownerId"=${ownerId} FOR UPDATE`;
      const draft = await tx.resumeDraft.findFirst({ where: { id: input.draftId, ownerId } }),
        profile = await tx.candidateProfile.findUnique({ where: { ownerId } });
      if (!draft || draft.revision !== data.revision || profile?.revision !== input.profileRevision)
        throw new ConflictException('Profile or draft changed. Create or reload the draft.');
      const requirements = requirementsSchema.parse([
        ...requirementsSchema.parse(draft.requirements),
        ...output.requirements,
      ]);
      if (
        evidenceProblem(
          profileSchema.parse(draft.profileSnapshot),
          contentSchema.parse(draft.content),
          requirements,
          input.vacancy.description,
        )
      )
        throw new BadRequestException('Analysis evidence is no longer valid.');
      await tx.resumeDraft.update({
        where: { id: draft.id },
        data: { requirements, revision: { increment: 1 } },
      });
      await tx.operationRun.update({
        where: { id },
        data: {
          decisions: {
            ...decisions,
            requirements: { decision: 'accepted', at: new Date().toISOString() },
          } as Prisma.InputJsonValue,
        },
      });
      return { ok: true };
    });
  }
  async decide(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z
        .object({
          revision: z.number().int().nonnegative(),
          suggestionId: z.uuid(),
          decision: z.enum(['accepted', 'rejected']),
        })
        .strict(),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
      await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
      const run = await tx.operationRun.findFirst({
        where: { id, ownerId, status: 'succeeded', kind: resumeAnalysis.id },
      });
      if (!run) throw new NotFoundException('Completed analysis not found.');
      const input = analysisInputSchema.parse(run.input),
        output = analysisSchema.parse(run.output);
      const suggestion = output.suggestions.find((s) => s.id === data.suggestionId);
      if (!suggestion) throw new NotFoundException('Suggestion not found.');
      const decisions = run.decisions as Record<string, { decision: string; at: string }>;
      if (decisions[suggestion.id]) throw new ConflictException('Suggestion already reviewed.');
      await tx.$queryRaw`SELECT id FROM "ResumeDraft" WHERE id=${input.draftId} AND "ownerId"=${ownerId} FOR UPDATE`;
      const draft = await tx.resumeDraft.findFirst({ where: { id: input.draftId, ownerId } });
      if (!draft || draft.revision !== data.revision)
        throw new ConflictException('Resume draft changed. Reload before retrying.');
      if (data.decision === 'accepted') {
        const profile = await tx.candidateProfile.findUnique({ where: { ownerId } });
        if (
          profile?.revision !== input.profileRevision ||
          draft.profileRevision !== input.profileRevision
        )
          throw new ConflictException('Profile changed. Review the updates in this draft.');
        const content = contentSchema.parse(draft.content);
        const block = content.blocks.find((b) => b.factId === suggestion.factId);
        if (!block || block.text !== suggestion.before)
          throw new ConflictException('Suggestion source changed. Run a new analysis.');
        const approved = profileSchema
          .parse(draft.profileSnapshot)
          .facts.find((f) => f.id === block.factId && f.approved);
        if (!approved) throw new ConflictException('Suggestion source is no longer approved.');
        block.text = suggestion.after;
        await tx.resumeDraft.update({
          where: { id: draft.id },
          data: { content: contentSchema.parse(content), revision: { increment: 1 } },
        });
      }
      await tx.operationRun.update({
        where: { id },
        data: {
          decisions: {
            ...decisions,
            [suggestion.id]: { decision: data.decision, at: new Date().toISOString() },
          },
        },
      });
      return { ok: true };
    });
  }
}
