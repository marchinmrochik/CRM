import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { parse } from '../crm.service';
import { Database } from '../database';
import type { Direction, Prisma, Technology } from '../generated/prisma/client';
import { systemDirections, systemSharedTopics, type Names } from './catalog.data';
import { lockPreparation } from './owner-lock';
import {
  catalogKey,
  directionChange,
  directionInput,
  normalized,
  orderInput,
  technologyChange,
  technologyInput,
  type NameColumns,
} from './preparation.domain';

type Transaction = Prisma.TransactionClient;
type Named = NameColumns & { id: string; key: string; position: number };
const columns = ([nameEn, nameRu, nameUk]: Names): NameColumns => ({ nameEn, nameRu, nameUk });
const contract = (row: Direction | Technology) => ({
  id: row.id,
  key: row.key,
  names: { en: row.nameEn, ru: row.nameRu, uk: row.nameUk },
  hidden: row.hidden,
  system: row.system,
  version: row.version,
});
const lastPosition = (rows: { position: number }[]) =>
  Math.max(0, ...rows.map((row) => row.position));

@Injectable()
export class CatalogService {
  constructor(@Inject(Database) private readonly db: Database) {}
  /** Adds the system entries that are missing. Existing entries keep everything the owner changed. */
  async fill(ownerId: string) {
    await this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const technologies = [
        ...systemDirections.flatMap((direction) => direction.technologies),
        ...systemSharedTopics,
      ];
      const shared = new Set(systemSharedTopics.map((topic) => topic.key));
      const oldDirections = await tx.direction.findMany({ where: { ownerId } });
      const oldTechnologies = await tx.technology.findMany({ where: { ownerId } });
      const missing = <T extends { key: string }>(entries: T[], rows: { key: string }[]) => {
        const known = new Set(rows.map((row) => row.key));
        return entries.filter((entry) => !known.has(entry.key));
      };
      const entry = (rows: { position: number }[]) => {
        const start = lastPosition(rows) + 1;
        return ({ key, names }: { key: string; names: Names }, index: number) => ({
          ownerId,
          key,
          ...columns(names),
          position: start + index,
          system: true,
        });
      };
      const newDirections = await tx.direction.createManyAndReturn({
        data: missing(systemDirections, oldDirections).map(entry(oldDirections)),
      });
      const newTechnologies = await tx.technology.createManyAndReturn({
        data: missing(technologies, oldTechnologies)
          .map(entry(oldTechnologies))
          .map((row) => ({ ...row, shared: shared.has(row.key) })),
      });
      // Only new entries are connected: the owner may have moved the others.
      const added = new Set([...newDirections, ...newTechnologies].map((row) => row.id));
      const directionIds = new Map(
        [...oldDirections, ...newDirections].map((row) => [row.key, row.id]),
      );
      const technologyRows = new Map(
        [...oldTechnologies, ...newTechnologies].map((row) => [row.key, row]),
      );
      await tx.directionTechnology.createMany({
        data: systemDirections.flatMap((direction) =>
          direction.technologies.flatMap(({ key }) => {
            const directionId = directionIds.get(direction.key)!;
            const technology = technologyRows.get(key)!;
            return !technology.shared && (added.has(directionId) || added.has(technology.id))
              ? [{ directionId, technologyId: technology.id }]
              : [];
          }),
        ),
      });
    });
  }
  async catalog(ownerId: string) {
    const orderBy = [{ position: 'asc' as const }, { id: 'asc' as const }];
    const [directions, technologies] = await this.db.$transaction([
      this.db.direction.findMany({ where: { ownerId }, orderBy }),
      this.db.technology.findMany({
        where: { ownerId },
        orderBy,
        include: { directions: true, _count: { select: { questions: true } } },
      }),
    ]);
    return {
      directions: directions.map(contract),
      technologies: technologies.map((row) => ({
        ...contract(row),
        shared: row.shared,
        directionIds: row.directions.map((link) => link.directionId),
        questions: row._count.questions,
      })),
    };
  }
  async addDirection(ownerId: string, body: unknown) {
    const { names } = parse(directionInput, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const rows = await tx.direction.findMany({ where: { ownerId } });
      return contract(
        await tx.direction.create({ data: { ownerId, ...newEntry(rows, names), ...names } }),
      );
    });
  }
  async changeDirection(ownerId: string, id: string, body: unknown) {
    const { version, names, hidden } = parse(directionChange, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const rows = await tx.direction.findMany({ where: { ownerId } });
      if (!rows.some((row) => row.id === id)) throw new NotFoundException('Direction not found.');
      if (names) checkNames(rows, names, id);
      const changed = await tx.direction.updateMany({
        where: { id, ownerId, version },
        data: { ...names, hidden, version: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException('The catalog changed. Reload before retrying.');
      return contract(await tx.direction.findUniqueOrThrow({ where: { id } }));
    });
  }
  async removeDirection(ownerId: string, id: string) {
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const row = await tx.direction.findFirst({ where: { id, ownerId } });
      if (!row) throw new NotFoundException('Direction not found.');
      if (row.system) throw new BadRequestException('Built-in entries can be hidden, not deleted.');
      const orphans = await tx.technology.count({
        where: { ownerId, directions: { some: { directionId: id }, every: { directionId: id } } },
      });
      if (orphans)
        throw new ConflictException(
          'Move or delete the technologies of this direction first, or hide it.',
        );
      await tx.direction.delete({ where: { id } });
      return { ok: true };
    });
  }
  async addTechnology(ownerId: string, body: unknown) {
    const { names, shared, directionIds } = parse(technologyInput, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      await checkDirections(tx, ownerId, directionIds);
      const rows = await tx.technology.findMany({ where: { ownerId } });
      return contract(
        await tx.technology.create({
          data: {
            ownerId,
            ...newEntry(rows, names),
            ...names,
            shared,
            directions: { create: directionIds.map((directionId) => ({ directionId })) },
          },
        }),
      );
    });
  }
  async changeTechnology(ownerId: string, id: string, body: unknown) {
    const { version, names, hidden, placement } = parse(technologyChange, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const rows = await tx.technology.findMany({ where: { ownerId } });
      if (!rows.some((row) => row.id === id)) throw new NotFoundException('Technology not found.');
      if (names) checkNames(rows, names, id);
      const changed = await tx.technology.updateMany({
        where: { id, ownerId, version },
        data: { ...names, hidden, shared: placement?.shared, version: { increment: 1 } },
      });
      if (!changed.count)
        throw new ConflictException('The catalog changed. Reload before retrying.');
      if (placement) {
        await checkDirections(tx, ownerId, placement.directionIds);
        await tx.directionTechnology.deleteMany({ where: { technologyId: id } });
        await tx.directionTechnology.createMany({
          data: placement.directionIds.map((directionId) => ({ directionId, technologyId: id })),
        });
      }
      return contract(await tx.technology.findUniqueOrThrow({ where: { id } }));
    });
  }
  async removeTechnology(ownerId: string, id: string) {
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const row = await tx.technology.findFirst({
        where: { id, ownerId },
        include: { _count: { select: { questions: true } } },
      });
      if (!row) throw new NotFoundException('Technology not found.');
      if (row.system) throw new BadRequestException('Built-in entries can be hidden, not deleted.');
      if (row._count.questions)
        throw new ConflictException('Delete its questions first, or hide the technology.');
      await tx.technology.delete({ where: { id } });
      return { ok: true };
    });
  }
  async orderDirections(ownerId: string, body: unknown) {
    const { ids } = parse(orderInput, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const rows = await tx.direction.findMany({ where: { ownerId } });
      for (const { id, position } of reordered(rows, ids))
        await tx.direction.update({ where: { id }, data: { position } });
      return { ok: true };
    });
  }
  /** `ids` is one group, for example the technologies of a direction. The others stay in place. */
  async orderTechnologies(ownerId: string, body: unknown) {
    const { ids } = parse(orderInput, body);
    return this.db.$transaction(async (tx) => {
      await lockPreparation(tx, ownerId);
      const rows = await tx.technology.findMany({ where: { ownerId } });
      for (const { id, position } of reordered(rows, ids))
        await tx.technology.update({ where: { id }, data: { position } });
      return { ok: true };
    });
  }
}
function newEntry(rows: Named[], names: NameColumns) {
  checkNames(rows, names);
  return {
    key: catalogKey(names.nameEn, new Set(rows.map((row) => row.key))),
    position: lastPosition(rows) + 1,
  };
}
function checkNames(rows: Named[], names: NameColumns, id?: string) {
  const taken = rows.some(
    (row) =>
      row.id !== id &&
      (['nameEn', 'nameRu', 'nameUk'] as const).some(
        (column) => normalized(row[column]) === normalized(names[column]),
      ),
  );
  if (taken) throw new ConflictException('This name is already in the catalog.');
}
async function checkDirections(tx: Transaction, ownerId: string, ids: string[]) {
  if ((await tx.direction.count({ where: { ownerId, id: { in: ids } } })) !== ids.length)
    throw new NotFoundException('Direction not found.');
}
/** Puts the rows of `ids` in the new order into the places that they had, and returns the moves. */
export function reordered(rows: { id: string; position: number }[], ids: string[]) {
  const known = new Map(rows.map((row) => [row.id, row]));
  if (ids.some((id) => !known.has(id)))
    throw new ConflictException('The catalog changed. Reload before retrying.');
  const moving = new Set(ids);
  let next = 0;
  return rows
    .toSorted((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1))
    .map((row) => (moving.has(row.id) ? known.get(ids[next++])! : row))
    .map((row, index) => ({ id: row.id, position: index + 1, old: row.position }))
    .filter((row) => row.position !== row.old);
}
