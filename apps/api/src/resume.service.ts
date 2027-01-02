import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Database } from './database';
import type { Prisma } from './generated/prisma/client';
import { CrmService, parse } from './crm.service';
import { storagePath } from './config';
import { OperationError } from './operation-error';
import {
  profileSchema,
  contentSchema,
  requirementsSchema,
  fromProfile,
  evidenceProblem,
  resumeDiff,
} from './resume.domain';
import { profileChanges, refreshDraft } from './resume-refresh';
import { verifyFacts } from './resume-verification';
import { checkResumePdf } from './resume-readback';
import { renderResume } from './resume.pdf';
const vacancySnapshotSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  company: z.string(),
  description: z.string(),
  url: z.string(),
});
const revision = z.number().int().nonnegative();
/** The code lets the web app lead the owner to the profile. */
const profileProblem = (message: string) => new BadRequestException({ code: 'PROFILE', message });

@Injectable()
export class ResumeService {
  constructor(
    @Inject(Database) public readonly db: Database,
    @Inject(CrmService) private readonly crm: CrmService,
  ) {}
  async profile(ownerId: string) {
    const row = await this.db.candidateProfile.findUnique({ where: { ownerId } });
    return row ? { ...row, content: parse(profileSchema, row.content) } : null;
  }
  async saveProfile(ownerId: string, body: unknown) {
    const data = parse(z.object({ revision, content: profileSchema }).strict(), body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
      const old = await tx.candidateProfile.findUnique({ where: { ownerId } });
      if ((old?.revision ?? 0) !== data.revision)
        throw new ConflictException('Profile changed. Reload before retrying.');
      return tx.candidateProfile.upsert({
        where: { ownerId },
        create: { ownerId, content: data.content, revision: 1 },
        update: { content: data.content, revision: { increment: 1 } },
      });
    });
  }
  async draft(ownerId: string, id: string) {
    const row = await this.db.resumeDraft.findFirst({
      where: { id, ownerId },
      include: {
        versions: {
          select: { id: true, number: true, name: true, artifactId: true, createdAt: true },
          orderBy: { number: 'desc' },
        },
      },
    });
    if (!row) throw new NotFoundException('Resume draft not found.');
    const profile = parse(profileSchema, row.profileSnapshot);
    const content = parse(contentSchema, row.content);
    const live = await this.profile(ownerId);
    return {
      ...row,
      profileSnapshot: profile,
      updates:
        live && live.revision !== row.profileRevision
          ? { revision: live.revision, changes: profileChanges(profile, live.content, content) }
          : null,
      issues: verifyFacts(fromProfile(profile), content),
      diff: resumeDiff(parse(contentSchema, row.baseline), content),
    };
  }
  /** Work prepared for a draft or profile that changed meanwhile is not worth doing. */
  async assertCurrent(
    ownerId: string,
    input: { draftId: string; revision: number; profileRevision: number },
  ) {
    const [draft, profile] = await Promise.all([
      this.draft(ownerId, input.draftId),
      this.profile(ownerId),
    ]);
    if (draft.revision !== input.revision || profile?.revision !== input.profileRevision)
      throw new OperationError(
        'STALE_INPUT',
        'Profile or draft changed before analysis. Review the current draft.',
      );
  }
  async list(ownerId: string) {
    return this.db.resumeDraft.findMany({
      where: { ownerId },
      select: {
        id: true,
        name: true,
        revision: true,
        updatedAt: true,
        versions: {
          select: { id: true, number: true, artifactId: true },
          orderBy: { number: 'desc' },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }
  async create(ownerId: string, body: unknown) {
    const data = parse(
      z
        .object({
          name: z.string().trim().min(1).max(160),
          vacancyId: z.uuid(),
        })
        .strict(),
      body,
    );
    const [profile, vacancy] = await Promise.all([
      this.profile(ownerId),
      this.crm.vacancy(ownerId, data.vacancyId),
    ]);
    if (!profile) throw profileProblem('Save your profile before creating a resume.');
    const snapshot = parse(profileSchema, profile.content);
    const content = fromProfile(snapshot);
    if (!content.blocks.length)
      throw profileProblem('Approve at least one profile fact before creating a resume.');
    return this.db.resumeDraft.create({
      data: {
        ownerId,
        name: data.name,
        profileRevision: profile.revision,
        profileSnapshot: snapshot,
        vacancySnapshot: {
          id: vacancy.id,
          title: vacancy.title,
          company: vacancy.company.name,
          description: vacancy.description,
          url: vacancy.url ?? '',
        },
        content,
        baseline: content,
        requirements: [],
      },
    });
  }
  async save(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z
        .object({
          revision,
          name: z.string().trim().min(1).max(160),
          content: contentSchema,
          requirements: requirementsSchema,
        })
        .strict(),
      body,
    );
    const row = await this.draft(ownerId, id);
    const problem = evidenceProblem(
      parse(profileSchema, row.profileSnapshot),
      data.content,
      data.requirements,
      (row.vacancySnapshot as { description: string }).description,
    );
    if (problem) throw new BadRequestException(problem);
    const changed = await this.db.resumeDraft.updateMany({
      where: { id, ownerId, revision: data.revision },
      data: {
        name: data.name,
        content: data.content,
        requirements: data.requirements,
        revision: { increment: 1 },
      },
    });
    if (!changed.count)
      throw new ConflictException('Resume draft changed. Reload before retrying.');
    return this.draft(ownerId, id);
  }
  async refresh(ownerId: string, id: string, body: unknown) {
    const data = parse(
      z
        .object({
          revision,
          profileRevision: revision,
          key: z.union([z.enum(['contacts', 'headline', 'all']), z.uuid()]),
          keep: z.boolean().default(false),
        })
        .strict(),
      body,
    );
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
      const draft = await tx.resumeDraft.findFirst({ where: { ownerId, id } });
      if (!draft) throw new NotFoundException('Resume draft not found.');
      const live = await tx.candidateProfile.findUnique({ where: { ownerId } });
      if (
        !live ||
        live.revision !== data.profileRevision ||
        draft.profileRevision === live.revision ||
        draft.revision !== data.revision
      )
        throw new ConflictException('Profile or draft changed. Create or reload the draft.');
      const { complete, ...changes } = refreshDraft(
        parse(profileSchema, draft.profileSnapshot),
        parse(profileSchema, live.content),
        parse(contentSchema, draft.content),
        parse(requirementsSchema, draft.requirements),
        data.key,
        data.keep,
      );
      const result = await tx.resumeDraft.updateMany({
        where: { ownerId, id, revision: data.revision },
        data: {
          ...changes,
          profileRevision: complete ? live.revision : draft.profileRevision,
          revision: { increment: 1 },
        },
      });
      if (!result.count)
        throw new ConflictException('Resume draft changed. Reload before retrying.');
    });
    return this.draft(ownerId, id);
  }
  async version(ownerId: string, id: string) {
    const row = await this.db.resumeVersion.findFirst({
      where: { id, ownerId },
      include: { artifact: { select: { id: true, name: true, size: true, checksum: true } } },
    });
    if (!row) throw new NotFoundException('Resume version not found.');
    return row;
  }
  async readability(ownerId: string, id: string) {
    const version = await this.version(ownerId, id);
    const vacancyId = parse(vacancySnapshotSchema, version.vacancySnapshot).id;
    const report = await this.crm.checkGenerated(ownerId, version.artifactId);
    if (!report) throw new NotFoundException('Resume version not found.');
    const vacancy = await this.db.vacancy.findFirst({
      where: { ownerId, id: vacancyId },
      select: {
        applications: {
          where: { ownerId, status: 'draft', submittedAt: null },
          orderBy: { createdAt: 'desc' },
          select: { id: true, createdAt: true, revision: true, resumeId: true },
        },
      },
    });
    return { ...report, applications: vacancy?.applications ?? [] };
  }
  async attach(ownerId: string, id: string, body: unknown) {
    const data = parse(z.object({ applicationId: z.uuid(), revision }).strict(), body);
    const version = await this.version(ownerId, id);
    const vacancyId = parse(vacancySnapshotSchema, version.vacancySnapshot).id;
    const resumeId = version.artifactId;
    if (!(await this.crm.checkGenerated(ownerId, resumeId)))
      throw new NotFoundException('Resume version not found.');
    return this.db.$transaction(async (tx) => {
      const target = { ...data, vacancyId, versionId: id };
      if (!(await this.pin(tx, ownerId, resumeId, target)))
        throw new ConflictException('Application changed. Reload before retrying.');
      return { id: data.applicationId };
    });
  }
  /** Only an application that was not sent takes another PDF. */
  private async pin(
    tx: Prisma.TransactionClient,
    ownerId: string,
    resumeId: string,
    target: { applicationId: string; vacancyId: string; versionId: string; revision?: number },
  ) {
    const { applicationId, vacancyId, versionId, revision } = target;
    const { count } = await tx.application.updateMany({
      where: {
        id: applicationId,
        ownerId,
        vacancyId,
        revision,
        status: 'draft',
        submittedAt: null,
      },
      data: { resumeId, noResume: false, revision: { increment: 1 } },
    });
    if (!count) return false;
    await tx.applicationEvent.create({
      data: {
        applicationId,
        type: 'resume_attached',
        actor: ownerId,
        label: 'PDF attached to application draft',
        metadata: { resumeId, versionId },
      },
    });
    return true;
  }
  async fork(ownerId: string, id: string) {
    const [version, profile] = await Promise.all([
      this.version(ownerId, id),
      this.profile(ownerId),
    ]);
    if (!profile) throw profileProblem('Save your profile before creating a resume.');
    const snapshot = parse(profileSchema, profile.content);
    const old = parse(contentSchema, version.content);
    // Reuse wording only for facts which are still approved and unchanged in the current profile.
    const original = parse(profileSchema, version.profileSnapshot);
    const approved = new Map(snapshot.facts.filter((f) => f.approved).map((f) => [f.id, f]));
    const blocks = old.blocks.filter((b) => {
      const now = approved.get(b.factId);
      const before = original.facts.find((f) => f.id === b.factId);
      return now && before && JSON.stringify(now) === JSON.stringify(before);
    });
    if (!blocks.length)
      throw new BadRequestException(
        'No unchanged approved facts remain. Create a new resume from your profile.',
      );
    const content = { ...old, blocks };
    const requirements = parse(requirementsSchema, version.requirements).map((r) => ({
      ...r,
      factIds: r.factIds.filter((id) => blocks.some((b) => b.factId === id)),
      state: r.factIds.some((id) => !blocks.some((b) => b.factId === id))
        ? ('needs_confirmation' as const)
        : r.state,
    }));
    return this.db.resumeDraft.create({
      data: {
        ownerId,
        name: version.name,
        profileRevision: profile.revision,
        profileSnapshot: snapshot,
        vacancySnapshot: parse(vacancySnapshotSchema, version.vacancySnapshot),
        content,
        baseline: old,
        requirements,
        parentVersionId: version.id,
      },
    });
  }
  async publish(
    ownerId: string,
    id: string,
    body: unknown,
    operation?: { runId: string; attemptId: string; buffer: Buffer; applicationId?: string },
  ) {
    const data = parse(z.object({ revision, approved: z.literal(true) }).strict(), body);
    const row = await this.draft(ownerId, id);
    if (row.revision !== data.revision)
      throw new ConflictException('Resume draft changed. Reload before retrying.');
    const profile = parse(profileSchema, row.profileSnapshot);
    const content = parse(contentSchema, row.content);
    const requirements = parse(requirementsSchema, row.requirements);
    const problem = evidenceProblem(
      profile,
      content,
      requirements,
      (row.vacancySnapshot as { description: string }).description,
    );
    if (problem) throw new BadRequestException(problem);
    if (row.updates)
      throw new ConflictException('Profile changed. Review the updates in this draft.');
    if (row.issues.length)
      throw new BadRequestException('Resolve unverified facts before publishing.');
    const buffer = operation?.buffer ?? (await renderResume(profile, content));
    await checkResumePdf(
      buffer,
      profile,
      content,
      parse(vacancySnapshotSchema, row.vacancySnapshot).description,
    );
    const storageKey = `${randomUUID()}.pdf`;
    await mkdir(storagePath, { recursive: true });
    await writeFile(join(storagePath, storageKey), buffer, { flag: 'wx' });
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))::text`;
          if (operation) {
            await tx.$queryRaw`SELECT id FROM "OperationRun" WHERE id=${operation.runId} FOR UPDATE`;
            const run = await tx.operationRun.findFirst({
              where: {
                id: operation.runId,
                ownerId,
                status: 'running',
                activeAttemptId: operation.attemptId,
                leaseUntil: { gt: new Date() },
              },
            });
            if (!run) throw new ConflictException('Operation lease is no longer active.');
          }
          await tx.$queryRaw`SELECT id FROM "ResumeDraft" WHERE id=${id} AND "ownerId"=${ownerId} FOR UPDATE`;
          const current = await tx.resumeDraft.findFirst({ where: { id, ownerId } });
          const liveProfile = await tx.candidateProfile.findUnique({ where: { ownerId } });
          if (!current || current.revision !== data.revision)
            throw new ConflictException('Resume draft changed. Reload before retrying.');
          if (!liveProfile || liveProfile.revision !== row.profileRevision)
            throw new ConflictException('Profile changed. Review the updates in this draft.');
          const number = (await tx.resumeVersion.count({ where: { draftId: id } })) + 1;
          const artifact = await tx.resumeArtifact.create({
            data: {
              ownerId,
              name: `${row.name.replace(/[\r\n\\/]/g, '_')}-v${number}.pdf`,
              storageKey,
              size: buffer.length,
              checksum: createHash('sha256').update(buffer).digest('hex'),
            },
          });
          const version = await tx.resumeVersion.create({
            data: {
              ownerId,
              draftId: id,
              number,
              name: row.name,
              parentVersionId: row.parentVersionId,
              profileSnapshot: profile,
              vacancySnapshot: parse(vacancySnapshotSchema, row.vacancySnapshot),
              content,
              requirements,
              acceptedDiff: resumeDiff(parse(contentSchema, row.baseline), content),
              artifactId: artifact.id,
            },
          });
          await tx.resumeDraft.update({
            where: { id },
            data: { revision: { increment: 1 }, baseline: content, parentVersionId: version.id },
          });
          if (operation?.applicationId)
            // An application that was sent meanwhile keeps what was sent.
            await this.pin(tx, ownerId, artifact.id, {
              applicationId: operation.applicationId,
              vacancyId: parse(vacancySnapshotSchema, row.vacancySnapshot).id,
              versionId: version.id,
            });
          if (operation) {
            await tx.operationRun.update({
              where: { id: operation.runId },
              data: {
                status: 'succeeded',
                output: { versionId: version.id, artifactId: artifact.id },
                activeAttemptId: null,
                leaseUntil: null,
                completedAt: new Date(),
                errorCode: null,
                errorReason: null,
                retryable: false,
              },
            });
            await tx.operationAttempt.update({
              where: { id: operation.attemptId },
              data: { status: 'succeeded', finishedAt: new Date() },
            });
          }
          return version;
        },
        { timeout: 10000 },
      );
    } catch (error) {
      await unlink(join(storagePath, storageKey)).catch(() => {});
      throw error;
    }
  }
}
