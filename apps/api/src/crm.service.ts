import { version, ensureChange, touch, interviewTime, scheduleInterview } from './record-changes';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Prisma } from './generated/prisma/client';
import { Database } from './database';
import { applicationDetails } from './application-details';
import {
  statuses,
  companyInput,
  vacancyInput,
  statusOptions,
  transitionInput,
  transitionProblem,
} from './domain';
import { storagePath } from './config';
import { checkResumePdf } from './resume-readback';
import { profileSchema, contentSchema } from './resume.domain';
import { validateUploadedPdf } from './pdf-validation';

export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new BadRequestException({
      code: 'VALIDATION',
      message: 'Check the highlighted fields.',
      fields: result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  return result.data;
}

@Injectable()
export class CrmService {
  constructor(@Inject(Database) public readonly db: Database) {}
  async company(ownerId: string, id: string) {
    const row = await this.db.company.findFirst({ where: { id, ownerId } });
    if (!row) throw new NotFoundException('Company not found.');
    return row;
  }
  async vacancy(ownerId: string, id: string) {
    const row = await this.db.vacancy.findFirst({
      where: { id, ownerId },
      include: { company: true },
    });
    if (!row) throw new NotFoundException('Vacancy not found.');
    return row;
  }
  async application(ownerId: string, id: string) {
    const row = await this.db.application.findFirst({
      where: { id, ownerId },
      include: {
        vacancy: { include: { company: true } },
        resume: {
          select: {
            id: true,
            name: true,
            size: true,
            version: { select: { id: true, number: true, name: true } },
          },
        },
        contacts: { orderBy: [{ name: 'asc' }, { id: 'asc' }] },
        events: { orderBy: [{ occurredAt: 'desc' }, { recordedAt: 'desc' }] },
        notes: { orderBy: { createdAt: 'desc' } },
        actions: { orderBy: { dueAt: 'asc' } },
        interviews: { orderBy: { scheduledAt: 'asc' } },
      },
    });
    if (!row) throw new NotFoundException('Application not found.');
    return row;
  }
  async saveCompany(ownerId: string, body: unknown, id?: string) {
    const data = parse(companyInput, body);
    if (id) {
      await this.company(ownerId, id);
      const [row] = await this.db.company.updateManyAndReturn({
        where: { id, ownerId, ...parse(version, body) },
        data: { ...data, revision: { increment: 1 } },
      });
      ensureChange(row ? 1 : 0);
      return row;
    }
    return this.db.company.create({ data: { ...data, ownerId } });
  }
  async saveVacancy(ownerId: string, body: unknown, id?: string) {
    const data = parse(vacancyInput, body);
    const company = await this.company(ownerId, data.companyId);
    if (company.archived && (!id || (await this.vacancy(ownerId, id)).companyId !== company.id))
      throw new BadRequestException('Cannot add a vacancy to an archived company.');
    if (id) {
      await this.vacancy(ownerId, id);
      const [row] = await this.db.vacancy.updateManyAndReturn({
        where: { id, ownerId, ...parse(version, body) },
        data: { ...data, revision: { increment: 1 } },
      });
      ensureChange(row ? 1 : 0);
      return row;
    }
    return this.db.vacancy.create({ data: { ...data, ownerId } });
  }
  async createApplication(ownerId: string, body: unknown, preparedResumeId?: string) {
    const data = parse(
      z.object({ vacancyId: z.uuid(), allowRepeat: z.boolean().default(false) }),
      body,
    );
    const vacancy = await this.vacancy(ownerId, data.vacancyId);
    return this.db.$transaction(async (tx) => {
      // Lock the parent to serialize duplicate submission checks for the same vacancy.
      await tx.$queryRaw`SELECT id FROM "Vacancy" WHERE id = ${vacancy.id} FOR UPDATE`;
      if (
        !data.allowRepeat &&
        (await tx.application.count({ where: { ownerId, vacancyId: vacancy.id } }))
      )
        throw new ConflictException(
          'An application already exists. Confirm creating a separate application.',
        );
      return tx.application.create({
        data: {
          ownerId,
          vacancyId: vacancy.id,
          resumeId: preparedResumeId,
          location: vacancy.location,
          workMode: vacancy.workMode,
          url: vacancy.url,
          vacancySnapshot: {
            title: vacancy.title,
            company: vacancy.company.name,
            description: vacancy.description,
            url: vacancy.url,
            source: vacancy.source,
            workMode: vacancy.workMode,
            location: vacancy.location,
            eligibility: vacancy.eligibility,
          },
          events: {
            create: {
              type: 'created',
              label: 'Application draft created',
              actor: ownerId,
              metadata: preparedResumeId ? { resumeId: preparedResumeId } : {},
            },
          },
        },
      });
    });
  }
  async updateDetails(ownerId: string, id: string, body: unknown) {
    const { revision, contacts, salary, source, ...details } = parse(applicationDetails, body);
    return this.db.$transaction(async (tx) => {
      const changed = await tx.application.updateMany({
        where: { id, ownerId, revision },
        data: {
          ...details,
          salaryAmount: salary?.amount ?? null,
          salaryCurrency: salary?.currency ?? null,
          salaryPeriod: salary?.period ?? null,
          revision: { increment: 1 },
        },
      });
      if (!changed.count)
        throw new ConflictException('Application changed. Reload before retrying.');
      if (source) {
        const row = await tx.application.findUniqueOrThrow({ where: { id } });
        const snapshot = row.vacancySnapshot as Prisma.JsonObject;
        await tx.application.update({
          where: { id },
          data: {
            vacancySnapshot: { ...snapshot, source },
            vacancy: { update: { source } },
          },
        });
      }
      const ids = contacts.flatMap((contact) => (contact.id ? [contact.id] : []));
      if (new Set(ids).size !== ids.length)
        throw new BadRequestException('Check the highlighted fields.');
      const scope = { applicationId: id, application: { ownerId } };
      await tx.contact.deleteMany({ where: { ...scope, id: { notIn: ids } } });
      for (const { id: contactId, ...contact } of contacts) {
        if (!contactId) await tx.contact.create({ data: { applicationId: id, ...contact } });
        else if (
          !(await tx.contact.updateMany({ where: { ...scope, id: contactId }, data: contact }))
            .count
        )
          throw new BadRequestException('Check the highlighted fields.');
      }
      await tx.applicationEvent.create({
        data: {
          applicationId: id,
          type: 'details_updated',
          label: 'Application details updated',
          metadata: { revision: revision + 1 },
          actor: ownerId,
        },
      });
      return { revision: revision + 1 };
    });
  }
  async transition(ownerId: string, id: string, body: unknown) {
    const data = parse(transitionInput, body);
    if (data.interview && data.status !== 'interview')
      throw new BadRequestException('Check the highlighted fields.');
    if (data.resumeId && data.status === 'applied')
      await this.checkGenerated(ownerId, data.resumeId);
    return this.db.$transaction(async (tx) => {
      const row = await tx.application.findFirst({ where: { id, ownerId } });
      if (!row) throw new NotFoundException('Application not found.');
      const problem = transitionProblem(row.status, data.status, !!row.submittedAt, data.reopen);
      if (problem) throw new BadRequestException(problem);
      let submittedAt = row.submittedAt;
      if (data.status === 'applied' && !submittedAt) {
        if (!data.submittedAt) throw new BadRequestException('Submission date is required.');
        submittedAt = new Date(data.submittedAt);
        if (submittedAt.getTime() > Date.now() + 60000)
          throw new BadRequestException('Submission cannot be in the future.');
        if (!!data.resumeId === data.noResume)
          throw new BadRequestException(
            'Choose an existing resume or explicitly confirm no resume.',
          );
        if (
          data.resumeId &&
          !(await tx.resumeArtifact.findFirst({ where: { id: data.resumeId, ownerId } }))
        )
          throw new NotFoundException('Resume not found.');
      }
      const occurredAt =
        !row.submittedAt && submittedAt
          ? submittedAt
          : data.occurredAt
            ? new Date(data.occurredAt)
            : new Date();
      let corrects: string | undefined;
      if (data.correct) {
        const latest = await tx.applicationEvent.findFirst({
          where: { applicationId: id, application: { ownerId }, type: 'status_changed' },
          orderBy: [{ recordedAt: 'desc' }, { occurredAt: 'desc' }, { id: 'desc' }],
        });
        if (!latest || !row.submittedAt || row.status === 'applied' || data.status === 'accepted')
          throw new BadRequestException('This status cannot replace the previous one.');
        corrects = latest.id;
      }
      if (data.occurredAt) {
        const last = await tx.applicationEvent.findFirst({
          where: { applicationId: id, application: { ownerId }, type: 'status_changed' },
          orderBy: { occurredAt: 'desc' },
        });
        if (
          occurredAt.getTime() > Date.now() + 60000 ||
          (last && occurredAt < last.occurredAt) ||
          (submittedAt && occurredAt < submittedAt)
        )
          throw new BadRequestException('Check the status date.');
      }
      const changed = await tx.application.updateMany({
        where: { id, ownerId, revision: data.revision },
        data: {
          status: data.status,
          submittedAt,
          revision: { increment: 1 },
          ...(!row.submittedAt && data.status === 'applied'
            ? { resumeId: data.resumeId ?? null, noResume: data.noResume }
            : {}),
        },
      });
      if (!changed.count)
        throw new ConflictException('Application changed. Reload before retrying.');
      await tx.applicationEvent.create({
        data: {
          applicationId: id,
          type: 'status_changed',
          label: `${row.status} → ${data.status}`,
          actor: ownerId,
          occurredAt,
          metadata: {
            from: row.status,
            to: data.status,
            reopened: data.reopen,
            ...(corrects ? { corrects } : {}),
          },
        },
      });
      if (data.interview) await scheduleInterview(tx, ownerId, id, data.interview);
      return tx.application.findUniqueOrThrow({ where: { id, ownerId } });
    });
  }
  async list(ownerId: string, query: Record<string, unknown>) {
    const day = z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((s) => Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s));
    const filter = parse(
      z
        .object({
          q: z.string().max(200).default(''),
          status: z.enum(['', ...statuses]).default(''),
          page: z.coerce.number().int().min(1).max(1000000).default(1),
          view: z.enum(['list', 'board']).default('list'),
          sort: z.enum(['newest', 'oldest', 'submitted', 'company']).default('newest'),
          source: z.string().max(100).optional(),
          resume: z.union([z.uuid(), z.literal('none')]).optional(),
          from: day.optional(),
          to: day.optional(),
        })
        .strict(),
      query,
    );
    if (filter.from && filter.to && filter.from > filter.to)
      throw new BadRequestException('End date must not precede start date.');
    const pageSize = filter.view === 'board' ? 500 : 20;
    const where: Prisma.ApplicationWhereInput = {
      ownerId,
      status: filter.status || undefined,
      ...(filter.resume === 'none' ? { noResume: true } : { resumeId: filter.resume }),
      ...(filter.from || filter.to
        ? {
            submittedAt: {
              gte: filter.from ? new Date(filter.from) : undefined,
              lt: filter.to ? new Date(Date.parse(filter.to) + 86400000) : undefined,
            },
          }
        : {}),
      vacancy: {
        ownerId,
        source: filter.source,
        ...(filter.q
          ? {
              OR: [
                { title: { contains: filter.q, mode: 'insensitive' } },
                { company: { name: { contains: filter.q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
    };
    const order: Prisma.ApplicationOrderByWithRelationInput =
      filter.sort === 'submitted'
        ? { submittedAt: { sort: 'desc', nulls: 'last' } }
        : filter.sort === 'company'
          ? { vacancy: { company: { name: 'asc' } } }
          : { createdAt: filter.sort === 'oldest' ? 'asc' : 'desc' };
    const [items, total, sources] = await this.db.$transaction(
      [
        this.db.application.findMany({
          where,
          select: {
            id: true,
            status: true,
            revision: true,
            submittedAt: true,
            resumeId: true,
            vacancy: { select: { title: true, source: true, company: { select: { name: true } } } },
            actions: {
              where: { completedAt: null },
              orderBy: { dueAt: 'asc' },
              take: 1,
              select: { id: true, title: true, dueAt: true },
            },
          },
          orderBy: [order, { id: 'asc' }],
          skip: (filter.page - 1) * pageSize,
          take: pageSize,
        }),
        this.db.application.count({ where }),
        this.db.vacancy.groupBy({
          by: ['source'],
          where: { ownerId, applications: { some: { ownerId } } },
          orderBy: { source: 'asc' },
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: items.map((item) => ({ ...item, ...statusOptions(item) })),
      total,
      page: filter.page,
      pageSize,
      sources: sources.map((v) => v.source),
    };
  }
  async addNote(ownerId: string, id: string, body: unknown) {
    await this.application(ownerId, id);
    const data = parse(z.object({ content: z.string().trim().min(1).max(10000) }), body);
    return this.db.$transaction(async (tx) => {
      await touch(tx, ownerId, id);
      const note = await tx.note.create({ data: { applicationId: id, ...data } });
      await tx.applicationEvent.create({
        data: {
          applicationId: id,
          type: 'note_added',
          label: 'Note added',
          actor: ownerId,
          metadata: { noteId: note.id },
        },
      });
      return note;
    });
  }
  async addAction(ownerId: string, id: string, body: unknown) {
    await this.application(ownerId, id);
    const data = parse(
      z.object({ title: z.string().trim().min(1).max(300), dueAt: z.iso.datetime() }),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await touch(tx, ownerId, id);
      const action = await tx.nextAction.create({
        data: { applicationId: id, title: data.title, dueAt: new Date(data.dueAt) },
      });
      await tx.applicationEvent.create({
        data: {
          applicationId: id,
          type: 'action_added',
          label: `Next action: ${data.title}`,
          actor: ownerId,
          metadata: { actionId: action.id },
        },
      });
      return action;
    });
  }
  async completeAction(ownerId: string, appId: string, id: string, body: unknown) {
    await this.application(ownerId, appId);
    return this.db.$transaction(async (tx) => {
      await touch(tx, ownerId, appId, parse(version, body).revision);
      const changed = await tx.nextAction.updateMany({
        where: { id, applicationId: appId, application: { ownerId }, completedAt: null },
        data: { completedAt: new Date() },
      });
      if (!changed.count) throw new ConflictException('Action missing or already completed.');
      await tx.applicationEvent.create({
        data: {
          applicationId: appId,
          type: 'action_completed',
          label: 'Next action completed',
          actor: ownerId,
          metadata: { actionId: id },
        },
      });
      return { ok: true };
    });
  }
  async addInterview(ownerId: string, id: string, body: unknown) {
    await this.application(ownerId, id);
    const data = parse(interviewTime, body);
    return this.db.$transaction(async (tx) => {
      await touch(tx, ownerId, id);
      return scheduleInterview(tx, ownerId, id, data);
    });
  }
  async updateInterview(ownerId: string, appId: string, id: string, body: unknown) {
    await this.application(ownerId, appId);
    const data = parse(
      z.object({
        status: z.enum(['completed', 'cancelled']),
        outcome: z.string().trim().max(2000).default(''),
      }),
      body,
    );
    return this.db.$transaction(async (tx) => {
      await touch(tx, ownerId, appId, parse(version, body).revision);
      const changed = await tx.interview.updateMany({
        where: { id, applicationId: appId, application: { ownerId }, status: 'scheduled' },
        data,
      });
      if (!changed.count) throw new ConflictException('Interview missing or already resolved.');
      await tx.applicationEvent.create({
        data: {
          applicationId: appId,
          type: `interview_${data.status}`,
          label: `Interview ${data.status}`,
          actor: ownerId,
          metadata: { interviewId: id, outcome: data.outcome },
        },
      });
      return { ok: true };
    });
  }
  async upload(ownerId: string, file?: Express.Multer.File) {
    if (
      !file ||
      file.mimetype !== 'application/pdf' ||
      file.buffer.subarray(0, 5).toString() !== '%PDF-'
    )
      throw new BadRequestException('Upload a PDF resume with a valid PDF header (maximum 5 MB).');
    if (!/\.pdf$/i.test(file.originalname))
      throw new BadRequestException('Resume filename must end in .pdf.');
    await validateUploadedPdf(file.buffer);
    const storageKey = `${randomUUID()}.pdf`;
    await mkdir(storagePath, { recursive: true });
    await writeFile(join(storagePath, storageKey), file.buffer, { flag: 'wx' });
    try {
      return await this.db.resumeArtifact.create({
        data: {
          ownerId,
          storageKey,
          name: Array.from(file.originalname)
            .slice(0, 200)
            .map((c) => (c.codePointAt(0)! < 32 || c.codePointAt(0) === 127 ? '_' : c))
            .join('')
            .replace(/[\\/]/g, '_'),
          size: file.size,
          checksum: createHash('sha256').update(file.buffer).digest('hex'),
        },
        select: { id: true, name: true, size: true, createdAt: true },
      });
    } catch (error) {
      await unlink(join(storagePath, storageKey));
      throw error;
    }
  }
  async checkGenerated(ownerId: string, artifactId: string) {
    const version = await this.db.resumeVersion.findFirst({ where: { ownerId, artifactId } });
    if (!version) return null;
    const { buffer } = await this.download(ownerId, artifactId);
    const vacancy = version.vacancySnapshot as { title: string; description: string };
    return checkResumePdf(
      buffer,
      parse(profileSchema, version.profileSnapshot),
      parse(contentSchema, version.content),
      vacancy.title + '\n' + vacancy.description,
    );
  }
  async download(ownerId: string, id: string) {
    const row = await this.db.resumeArtifact.findFirst({ where: { id, ownerId } });
    if (!row) throw new NotFoundException('Resume not found.');
    if (!/^[0-9a-f-]{36}\.pdf$/i.test(row.storageKey))
      throw new NotFoundException('Resume file unavailable.');
    try {
      const buffer = await readFile(join(storagePath, row.storageKey));
      if (createHash('sha256').update(buffer).digest('hex') !== row.checksum)
        throw new Error('Artifact integrity mismatch');
      return { row, buffer };
    } catch {
      throw new NotFoundException('Resume file unavailable. Restore artifacts from backup.');
    }
  }
  async exportData(ownerId: string) {
    return this.db.$transaction(
      async (tx) => ({
        schemaVersion: 14,
        settings: await tx.setting.findMany({ where: { ownerId } }),
        operations: await tx.operationRun.findMany({
          where: { ownerId },
          include: { attempts: { orderBy: { number: 'asc' } } },
        }),
        exportedAt: new Date().toISOString(),
        profile: await tx.candidateProfile.findUnique({ where: { ownerId } }),
        resumeDrafts: await tx.resumeDraft.findMany({ where: { ownerId } }),
        resumeVersions: await tx.resumeVersion.findMany({ where: { ownerId } }),
        companies: await tx.company.findMany({ where: { ownerId } }),
        vacancies: await tx.vacancy.findMany({ where: { ownerId } }),
        applications: await tx.application.findMany({
          where: { ownerId },
          include: {
            contacts: true,
            events: true,
            notes: true,
            actions: true,
            interviews: true,
            brief: true,
            asked: true,
          },
        }),
        directions: await tx.direction.findMany({
          where: { ownerId },
          include: { technologies: true },
        }),
        technologies: await tx.technology.findMany({ where: { ownerId } }),
        study: await tx.studySelection.findUnique({
          where: { ownerId },
          include: { topics: true },
        }),
        englishCards: await tx.englishCard.findMany({ where: { ownerId } }),
        mockInterviews: await tx.mockInterview.findMany({
          where: { ownerId },
          include: { turns: { orderBy: { position: 'asc' } } },
        }),
        questions: await tx.question.findMany({
          where: { ownerId },
          include: { variants: true },
        }),
        questionJobs: await tx.questionJob.findMany({
          where: { ownerId },
          include: { topics: true },
        }),
        studyPlan: await tx.studyPlan.findUnique({ where: { ownerId } }),
        questionReviews: await tx.questionReview.findMany({ where: { ownerId } }),
        answerAttempts: await tx.answerAttempt.findMany({ where: { ownerId } }),
        answerDrafts: await tx.answerDraft.findMany({ where: { ownerId } }),
        resumes: await tx.resumeArtifact.findMany({
          where: { ownerId },
          select: {
            id: true,
            name: true,
            storageKey: true,
            checksum: true,
            size: true,
            createdAt: true,
          },
        }),
      }),
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
