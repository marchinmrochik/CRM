import { salaryInput } from './application-details';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Database } from './database';
import { channels, companyInput, vacancyInput } from './domain';
import { sourceOfLink } from './vacancy-source';

export const quickInput = vacancyInput
  .omit({ companyId: true })
  .extend({
    company: companyInput.shape.name,
    // A vacancy from a message of a recruiter has no link.
    url: z
      .union([z.url({ protocol: /^https?$/ }).max(2048), z.literal('')])
      .default('')
      .transform((value) => value || null),
    /** Without a name the site of the link is used. */
    source: z.string().trim().max(100).default(''),
    channel: z.enum(channels).nullable().default(null),
    stack: z.string().trim().max(10000).default(''),
    level: z.string().trim().max(200).default(''),
    stopConditions: z.string().trim().max(10000).default(''),
    salary: salaryInput.nullable().default(null),
    workMode: z.enum(['unknown', 'remote', 'office', 'hybrid']).default('unknown'),
    allowRepeat: z.boolean().default(false),
    submission: z
      .object({ submittedAt: z.iso.datetime(), resumeId: z.uuid().nullable() })
      .strict()
      .nullable()
      .default(null),
  })
  .strict();

export function vacancyKey(value: string) {
  const url = new URL(value);
  for (const name of [...url.searchParams.keys()]) {
    if (/^(?:utm_.*|gclid|fbclid|msclkid|dclid|mc_cid|mc_eid|trk|trackingid)$/i.test(name))
      url.searchParams.delete(name);
  }
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (!url.hash.startsWith('#/')) url.hash = '';
  return url.href;
}
const normal = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

export function saveQuickEntry(db: Database, ownerId: string, input: z.infer<typeof quickInput>) {
  const {
    company,
    allowRepeat,
    submission,
    salary,
    stack,
    level,
    stopConditions,
    channel,
    ...vacancyFields
  } = input;
  const fields = {
    ...vacancyFields,
    source: vacancyFields.source || sourceOfLink(vacancyFields.url) || 'Manual',
  };
  const submittedAt = submission ? new Date(submission.submittedAt) : null;
  if (submittedAt && submittedAt.getTime() > Date.now() + 60_000)
    throw new BadRequestException('Submission cannot be in the future.');
  return db.$transaction(async (tx) => {
    // Serialize matching and creation even if two tabs submit the same new company.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${ownerId}))`;
    const companies = await tx.company.findMany({
      where: { ownerId },
      orderBy: [{ archived: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, archived: true },
    });
    const same = companies.filter((c) => normal(c.name) === normal(company));
    if (!allowRepeat) {
      const url = fields.url && vacancyKey(fields.url);
      const saved = await tx.vacancy.findMany({
        where: { ownerId },
        select: { companyId: true, title: true, url: true },
      });
      if (
        saved.some((v) => {
          if (same.some((c) => c.id === v.companyId) && normal(v.title) === normal(fields.title))
            return true;
          if (!url || !v.url || !URL.canParse(v.url)) return false;
          return vacancyKey(v.url) === url;
        })
      )
        return { duplicate: true as const };
    }
    const existing = same.find((c) => !c.archived);
    const companyId =
      existing?.id ?? (await tx.company.create({ data: { name: company, ownerId } })).id;
    const vacancy = await tx.vacancy.create({ data: { ...fields, ownerId, companyId } });
    const resumeId = submission?.resumeId ?? null;
    if (
      resumeId &&
      !(await tx.resumeArtifact.findFirst({
        where: { ownerId, id: resumeId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Resume not found.');
    const events = [
      {
        type: 'created',
        label: 'Application draft created',
        actor: ownerId,
        metadata: {},
        occurredAt: submittedAt ?? new Date(),
      },
    ];
    if (submittedAt)
      events.push({
        type: 'status_changed',
        label: 'draft → applied',
        actor: ownerId,
        metadata: { from: 'draft', to: 'applied', reopened: false },
        occurredAt: submittedAt,
      });
    const row = await tx.application.create({
      data: {
        ownerId,
        vacancyId: vacancy.id,
        level,
        stack,
        stopConditions,
        channel,
        salaryAmount: salary?.amount,
        salaryCurrency: salary?.currency,
        salaryPeriod: salary?.period,
        vacancySnapshot: {
          ...fields,
          stack,
          level,
          stopConditions,
          company: existing?.name ?? company,
        },
        url: fields.url,
        location: fields.location,
        workMode: fields.workMode,
        status: submittedAt ? 'applied' : 'draft',
        submittedAt,
        resumeId,
        noResume: !!submission && !resumeId,
        events: { create: events },
      },
      select: { id: true },
    });
    return { duplicate: false as const, id: row.id };
  });
}
