import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { AiService } from './ai/ai.service';
import { letterLanguage, letterText } from './ai/tasks/letter-draft';
import { proposeLetter, saveLetter } from './cover-letter';
import { parse } from './crm.service';
import { Database } from './database';
import type { Application, ResumeDraft } from './generated/prisma/client';
import { latestDraft } from './latest-draft';
import { OperationsService } from './operations.service';
import { contentSchema, fromProfile, profileSchema, requirementsSchema } from './resume.domain';
import { ResumeProposalService } from './resume-proposal.service';
import { ResumeService } from './resume.service';
import { letterIssues, verifyFacts } from './resume-verification';

const revision = z.number().int().nonnegative();
const prepareInput = z.strictObject({
  revision,
  language: letterLanguage,
  /** Without the consent the draft is made for writing by hand. */
  consent: z.boolean(),
});
const approveInput = z.strictObject({
  revision,
  draft: z.strictObject({
    id: z.uuid(),
    revision,
    content: contentSchema.optional(),
    requirements: requirementsSchema.optional(),
  }),
  letter: z.strictObject({ text: letterText, language: letterLanguage }).nullable(),
  /** The owner read the warnings about the letter and vouches for the text. */
  confirmed: z.boolean().default(false),
  approved: z.literal(true),
});
const vacancyOf = (row: ResumeDraft) =>
  row.vacancySnapshot as { id: string; title: string; description: string };

/** The resume and the letter of one application: suggested, reviewed and approved together. */
@Injectable()
export class ApplicationPacketService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AiService) private readonly ai: AiService,
    @Inject(ResumeService) private readonly resumes: ResumeService,
    @Inject(ResumeProposalService) private readonly proposals: ResumeProposalService,
    @Inject(OperationsService) private readonly operations: OperationsService,
  ) {}
  /** Starts both suggestions at once. Nothing enters the application before `approve`. */
  async prepare(ownerId: string, id: string, body: unknown) {
    const { language, consent, ...data } = parse(prepareInput, body);
    const application = await this.open(ownerId, id, data.revision);
    // A refusal must not leave an empty draft behind.
    if (consent) await this.ai.assertReady(ownerId, 'resume.tailor');
    const draft = await this.draft(ownerId, application);
    if (consent) {
      await this.proposals.tailor(ownerId, draft.id, { revision: draft.revision, consent });
      const { state } = (await this.ai.tasks(ownerId))['letter.draft'];
      if (state === 'ready' && !application.coverLetter)
        await proposeLetter(this.db, this.ai, ownerId, id, { ...data, language, consent });
    }
    return { draftId: draft.id };
  }
  /** Saves what the owner reviewed and orders the PDF, which attaches itself to the application. */
  async approve(ownerId: string, id: string, body: unknown) {
    const data = parse(approveInput, body);
    const application = await this.open(ownerId, id, data.revision);
    const draft = await this.resumes.draft(ownerId, data.draft.id);
    if (vacancyOf(draft).id !== application.vacancyId)
      throw new NotFoundException('Resume draft not found.');
    const approved = fromProfile(parse(profileSchema, draft.profileSnapshot));
    const content = data.draft.content ?? parse(contentSchema, draft.content);
    const { company } = application.vacancySnapshot as { company: string };
    const issues = {
      resume: verifyFacts(approved, content),
      letter:
        data.letter && !data.confirmed ? letterIssues(approved, data.letter.text, company) : [],
    };
    if (issues.resume.length || issues.letter.length) return { saved: false as const, issues };
    let { revision } = data.draft;
    if (data.draft.content) {
      const saved = await this.resumes.save(ownerId, draft.id, {
        revision,
        name: draft.name,
        content,
        requirements: data.draft.requirements ?? draft.requirements,
      });
      revision = saved.revision;
    }
    const { letter } = data;
    if (
      letter &&
      (letter.text !== application.coverLetter || letter.language !== application.letterLanguage)
    )
      await saveLetter(this.db, ownerId, id, {
        revision: application.revision,
        letter,
        confirmed: true,
      });
    const run = await this.operations.publish(ownerId, draft.id, {
      revision,
      approved: true,
      applicationId: id,
    });
    return { saved: true as const, runId: run.id };
  }
  private async open(ownerId: string, id: string, revision: number) {
    const application = await this.db.application.findFirst({ where: { id, ownerId } });
    if (!application) throw new NotFoundException('Application not found.');
    if (application.revision !== revision)
      throw new ConflictException('Application changed. Reload before retrying.');
    if (application.submittedAt || application.status !== 'draft')
      throw new ConflictException('This application was already sent.');
    return application;
  }
  /** The last draft is continued while it fits the profile and the text of the vacancy. */
  private async draft(ownerId: string, application: Application) {
    const [last, profile, vacancy] = await Promise.all([
      latestDraft(this.db, ownerId, application.vacancyId),
      this.db.candidateProfile.findUnique({ where: { ownerId } }),
      this.db.vacancy.findUniqueOrThrow({
        where: { id: application.vacancyId },
        include: { company: true },
      }),
    ]);
    const fits =
      last &&
      last.profileRevision === profile?.revision &&
      vacancyOf(last).title === vacancy.title &&
      vacancyOf(last).description === vacancy.description;
    return fits
      ? last
      : this.resumes.create(ownerId, {
          name: `${vacancy.title} · ${vacancy.company.name}`.slice(0, 160).trim(),
          vacancyId: vacancy.id,
        });
  }
}
