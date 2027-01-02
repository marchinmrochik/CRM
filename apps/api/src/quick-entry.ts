import { salaryInput } from './application-details';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { Database } from './database';
import type { Prisma } from './generated/prisma/client';
import { channels, vacancyInput } from './domain';
import { sourceOfLink } from './vacancy-source';

export const quickInput = vacancyInput
  .extend({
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
    location: z.string().trim().max(5000).default('Unknown'),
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
interface Advertisement {
  title: string;
  company: string;
  url: string | null;
}
/** The same link, or the same role at the same company. */
export function sameVacancy(a: Advertisement, b: Advertisement) {
  if (normal(a.company) === normal(b.company) && normal(a.title) === normal(b.title)) return true;
  if (!a.url || !b.url || !URL.canParse(a.url) || !URL.canParse(b.url)) return false;
  return vacancyKey(a.url) === vacancyKey(b.url);
}
/** The record of a company with this name, whatever its spacing and case. */
export async function companyOf(tx: Prisma.TransactionClient, ownerId: string, name: string) {
  const companies = await tx.company.findMany({
    where: { ownerId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true },
  });
  return (
    companies.find((company) => normal(company.name) === normal(name)) ??
    (await tx.company.create({ data: { name, ownerId }, select: { id: true, name: true } }))
  );
}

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
    if (!allowRepeat) {
      const saved = await tx.vacancy.findMany({
        where: { ownerId },
        select: { title: true, url: true, company: { select: { name: true } } },
      });
      const known = { title: fields.title, url: fields.url, company };
      if (saved.some((v) => sameVacancy({ ...v, company: v.company.name }, known)))
        return { duplicate: true as const };
    }
    const { id: companyId, name: companyName } = await companyOf(tx, ownerId, company);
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
          company: companyName,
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

/** Changes the advertisement together with its copy in the application. */
export async function editVacancy(
  tx: Prisma.TransactionClient,
  ownerId: string,
  applicationId: string,
  { company, source, ...changes }: Partial<z.infer<typeof vacancyInput>> & { source?: string },
) {
  const row = await tx.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { vacancy: true },
  });
  if (company && row.submittedAt)
    throw new BadRequestException('The text of a sent application stays as it was sent.');
  const snapshot = row.vacancySnapshot as Prisma.JsonObject;
  const target = company ? await companyOf(tx, ownerId, company) : null;
  await tx.application.update({
    where: { id: applicationId },
    data: {
      vacancySnapshot: {
        ...snapshot,
        ...changes,
        ...(source && { source }),
        ...(target && { company: target.name }),
      },
    },
  });
  await tx.vacancy.update({
    where: { id: row.vacancyId },
    data: { ...changes, source, companyId: target?.id },
  });
  await forgetCompany(tx, row.vacancy.companyId);
}
/** A company exists only as long as a vacancy names it. */
export const forgetCompany = (tx: Prisma.TransactionClient, id: string) =>
  tx.company.deleteMany({ where: { id, vacancies: { none: {} } } });
