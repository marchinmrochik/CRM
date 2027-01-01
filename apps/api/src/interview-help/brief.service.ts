import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { parse } from '../crm.service';
import { Database } from '../database';
import { StudyService } from '../preparation/study.service';
import { profileSchema } from '../resume.domain';
import { approvedExamples, briefInput, mainRequirements, matchingExamples } from './brief.domain';

const weakGrades = ['forgot', 'hard'] as const;
const shownWeak = 3;

/** One page before a real interview, made of saved data and without AI. */
@Injectable()
export class BriefService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(StudyService) private readonly study: StudyService,
  ) {}
  async get(ownerId: string, applicationId: string) {
    const application = await this.application(ownerId, applicationId);
    const profile = await this.db.candidateProfile.findUnique({ where: { ownerId } });
    const examples = approvedExamples(profileSchema.safeParse(profile?.content).data ?? null);
    const { brief } = application;
    const snapshot = application.vacancySnapshot as { description?: string };
    const requirements =
      brief?.requirements ??
      mainRequirements(snapshot.description ?? application.vacancy.description);
    const exampleIds =
      brief?.exampleIds ??
      matchingExamples(examples, [
        ...requirements,
        application.vacancy.title,
        application.stack ?? '',
      ]);
    return {
      /** 0 while the page holds suggestions that the owner has not saved. */
      version: brief?.version ?? 0,
      link: brief?.link ?? '',
      requirements,
      // A fact that was removed or is not approved any more disappears from the page.
      exampleIds: exampleIds.filter((id) => examples.some((example) => example.id === id)),
      questions: brief?.questions ?? null,
      notes: brief?.notes ?? '',
      examples,
      topics: await this.topics(ownerId, application.vacancyId),
    };
  }
  async save(ownerId: string, applicationId: string, body: unknown) {
    const { version, ...data } = parse(briefInput, body);
    await this.application(ownerId, applicationId);
    const saved = version
      ? await this.db.interviewBrief.updateMany({
          where: { applicationId, version },
          data: { ...data, version: { increment: 1 } },
        })
      : await this.db.interviewBrief.createMany({
          data: { applicationId, ...data },
          skipDuplicates: true,
        });
    if (!saved.count)
      throw new ConflictException('This page changed in another window. Reload the page.');
    return this.get(ownerId, applicationId);
  }
  private async application(ownerId: string, id: string) {
    const application = await this.db.application.findFirst({
      where: { id, ownerId },
      include: { vacancy: true, brief: true },
    });
    if (!application) throw new NotFoundException('Application not found.');
    return application;
  }
  /** What the vacancy asks for and how well the owner knows it so far. */
  private async topics(ownerId: string, vacancyId: string) {
    const found = await this.study.vacancyTopics(ownerId, vacancyId);
    // The same questions exist in both languages, and the owner learns them in one.
    const study = await this.db.studySelection.findUnique({ where: { ownerId } });
    const question = {
      state: 'approved',
      technologyId: { in: found.map((topic) => topic.technologyId) },
      ...(study && { language: study.language }),
    } as const;
    const [approved, reviews] = await Promise.all([
      this.db.question.groupBy({
        by: ['technologyId'],
        where: { ownerId, ...question },
        _count: { _all: true },
      }),
      this.db.questionReview.findMany({
        where: { ownerId, question },
        include: {
          question: {
            select: {
              technologyId: true,
              variants: { orderBy: { position: 'asc' }, take: 1, select: { text: true } },
            },
          },
        },
        orderBy: [{ stability: 'asc' }, { questionId: 'asc' }],
      }),
    ]);
    return question.technologyId.in.map((technologyId) => {
      const own = reviews.filter((review) => review.question.technologyId === technologyId);
      return {
        technologyId,
        questions: approved.find((item) => item.technologyId === technologyId)?._count._all ?? 0,
        learned: own.length,
        weak: own
          .filter(
            (review) =>
              weakGrades.some((grade) => grade === review.lastGrade) || review.lastMissed.length,
          )
          .slice(0, shownWeak)
          .map((review) => ({
            questionId: review.questionId,
            text: review.question.variants[0].text,
          })),
      };
    });
  }
}
