import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { Prisma } from '../generated/prisma/client';
import { fromProfile, profileSchema } from '../resume.domain';
import { lockPreparation } from './owner-lock';
import { studyInput, type levels, type languages } from './preparation.domain';
import { levelInTitle, topicsInText } from './vacancy-topics';

export interface StudyChoice {
  version: number;
  /** Null until the choice is saved for the first time. */
  language: (typeof languages)[number] | null;
  topics: { technologyId: string; level: (typeof levels)[number] }[];
}
/** The only questions that may enter a study plan: approved ones that fit the owner's choice. */
export const planQuestions = (ownerId: string, { language, topics }: StudyChoice) =>
  ({
    ownerId,
    state: 'approved',
    ...chosenQuestions({ language, topics }),
  }) satisfies Prisma.QuestionWhereInput;
export const chosenQuestions = ({
  language,
  topics,
}: Pick<StudyChoice, 'language' | 'topics'>) => ({
  language: language ?? undefined,
  OR: topics.map(({ technologyId, level }) => ({ technologyId, level })),
});

@Injectable()
export class StudyService {
  constructor(@Inject(Database) private readonly db: Database) {}
  async choice(ownerId: string): Promise<StudyChoice> {
    const row = await this.db.studySelection.findUnique({
      where: { ownerId },
      include: {
        topics: {
          select: { technologyId: true, level: true },
          orderBy: [{ technology: { position: 'asc' } }, { technologyId: 'asc' }],
        },
      },
    });
    return {
      version: row?.version ?? 0,
      language: row?.language ?? null,
      topics: row?.topics ?? [],
    };
  }
  async saveChoice(ownerId: string, body: unknown) {
    const { version, language, topics } = parse(studyInput, body);
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      // A chosen technology that was hidden later stays until the owner removes it.
      const available = await tx.technology.count({
        where: {
          ownerId,
          id: { in: topics.map((topic) => topic.technologyId) },
          OR: [
            { hidden: false, shared: true },
            { hidden: false, directions: { some: { direction: { hidden: false } } } },
            { studyTopics: { some: { ownerId } } },
          ],
        },
      });
      if (available !== topics.length)
        throw new BadRequestException('A chosen technology is no longer available.');
      const saved = version
        ? await tx.studySelection.updateMany({
            where: { ownerId, version },
            data: { language, version: { increment: 1 } },
          })
        : await tx.studySelection.createMany({
            data: { ownerId, language },
            skipDuplicates: true,
          });
      if (!saved.count)
        throw new ConflictException('Your choice changed in another window. Reload the page.');
      await tx.studyTopic.deleteMany({ where: { ownerId } });
      await tx.studyTopic.createMany({ data: topics.map((topic) => ({ ownerId, ...topic })) });
    });
    return this.choice(ownerId);
  }
  /** The saved choice with the number of questions for each topic. */
  async overview(ownerId: string) {
    const choice = await this.choice(ownerId);
    const count = (where: Prisma.QuestionWhereInput) =>
      this.db.question.groupBy({ by: ['technologyId'], where, _count: { _all: true } });
    const [ready, drafts, all, total] = await Promise.all([
      count(planQuestions(ownerId, choice)),
      count({ ownerId, state: 'draft', ...chosenQuestions(choice) }),
      count({ ownerId, technologyId: { in: choice.topics.map((topic) => topic.technologyId) } }),
      this.db.question.count({ where: { ownerId } }),
    ]);
    const find = (groups: typeof ready, technologyId: string) =>
      groups.find((group) => group.technologyId === technologyId)?._count._all ?? 0;
    return {
      ...choice,
      topics: choice.topics.map((topic) => {
        const counts = {
          ready: find(ready, topic.technologyId),
          drafts: find(drafts, topic.technologyId),
        };
        /** Questions about this technology in another language or at another level. */
        const others = find(all, topic.technologyId) - counts.ready - counts.drafts;
        return { ...topic, ...counts, others };
      }),
      /** All saved questions, whatever their topic, level, language and state. */
      questions: total,
    };
  }
  /** Topics that a saved vacancy names, with the level from its title. Saves nothing. */
  async vacancyTopics(ownerId: string, id: string) {
    const vacancy = await this.db.vacancy.findFirst({ where: { id, ownerId } });
    if (!vacancy) throw new NotFoundException('Vacancy not found.');
    const level = levelInTitle(vacancy.title);
    const [found] = await this.topicsIn(ownerId, [`${vacancy.title}\n${vacancy.description}`]);
    return found.map((technologyId) => ({ technologyId, level }));
  }
  /** What the saved vacancies ask for most, and whether the confirmed facts already name it. */
  async demand(ownerId: string) {
    const [vacancies, row] = await Promise.all([
      this.db.vacancy.findMany({
        where: { ownerId },
        select: { title: true, description: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.db.candidateProfile.findUnique({ where: { ownerId } }),
    ]);
    const profile = profileSchema.safeParse(row?.content).data;
    const facts = profile ? fromProfile(profile) : null;
    const own = [
      facts?.headline,
      ...(facts?.blocks.flatMap(({ title, context, text }) => [title, context, text]) ?? []),
    ].join('\n');
    const [known, ...named] = await this.topicsIn(ownerId, [
      own,
      ...vacancies.map(({ title, description }) => `${title}\n${description}`),
    ]);
    const counts = new Map<string, number>();
    for (const id of named.flat()) counts.set(id, (counts.get(id) ?? 0) + 1);
    const wanted = vacancies.map(({ title }) => levelInTitle(title));
    const share = (level: (typeof levels)[number]) => wanted.filter((v) => v === level).length;
    const level = (['senior', 'middle', 'junior'] as const).reduce((best, next) =>
      share(next) > share(best) ? next : best,
    );
    return {
      vacancies: vacancies.length,
      topics: [...counts]
        .map(([technologyId, count]) => ({
          technologyId,
          level,
          count,
          known: known.includes(technologyId),
        }))
        .sort((a, b) => b.count - a.count),
    };
  }
  /** Ids of the visible topics that each text names. */
  async topicsIn(ownerId: string, texts: readonly string[]) {
    if (!texts.length) return [];
    const technologies = await this.db.technology.findMany({
      where: {
        ownerId,
        hidden: false,
        OR: [{ shared: true }, { directions: { some: { direction: { hidden: false } } } }],
      },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    const named = technologies.map(({ id, key, nameEn, nameRu }) => ({
      id,
      key,
      names: [nameEn, nameRu],
    }));
    return texts.map((text) => topicsInText(text, named));
  }
}
