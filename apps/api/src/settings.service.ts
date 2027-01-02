import { notificationSettings } from './notifications/notification.domain';
import { englishSettings } from './english/english.domain';
import { feedSettings } from './feed/feed.domain';
import { periods } from './reminders';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { aiRoutingSchema, repairAiRouting } from './ai/routing';
import { parse } from './crm.service';
import { Database } from './database';
import type { Prisma } from './generated/prisma/client';
import { demoOwner } from './owner';

/**
 * Every schema accepts `{}` and fills in the defaults. `repair` reads a stored value that no longer
 * fits the schema; it keeps the valid parts and is careful with the rest.
 */
const backups = z
  .object({
    enabled: z.boolean().default(false),
    folder: z.string().trim().max(500).default(''),
    keep: z.number().int().min(1).max(365).default(7),
  })
  .strict()
  .refine(
    (v) =>
      !v.enabled ||
      (/^[a-zA-Z]:[\\/][^:<>"|?*\p{Cc}]*$/u.test(v.folder) &&
        !v.folder.split(/[\\/]/).includes('..')),
  );
const definitions = {
  'application.backups': { schema: backups, repair: () => backups.parse({}) },
  'application.notifications': {
    schema: notificationSettings,
    repair: () => notificationSettings.parse({}),
  },
  'application.english': { schema: englishSettings, repair: () => englishSettings.parse({}) },
  'application.reminders': { schema: periods, repair: () => periods.parse({}) },
  'application.feed': { schema: feedSettings, repair: () => feedSettings.parse({}) },
  'ai.routing': { schema: aiRoutingSchema, repair: repairAiRouting },
};
export type SettingKey = keyof typeof definitions;
type SettingValue<K extends SettingKey> = z.infer<(typeof definitions)[K]['schema']>;
export interface StoredSetting<K extends SettingKey> {
  value: SettingValue<K>;
  /** 0 until the owner saves the setting for the first time. */
  version: number;
  /** False when a part of the stored value was dropped. Saving the setting makes it valid again. */
  valid: boolean;
}
@Injectable()
export class SettingsService {
  constructor(@Inject(Database) private readonly db: Database) {}
  async get<K extends SettingKey>(ownerId: string, key: K): Promise<StoredSetting<K>> {
    const row = await this.db.setting.findUnique({ where: { ownerId_key: { ownerId, key } } });
    const { schema, repair } = definitions[key];
    const stored = schema.safeParse(row ? row.value : {});
    const value = stored.success ? stored.data : repair(row?.value);
    return {
      value: value as SettingValue<K>,
      version: row?.version ?? 0,
      valid: stored.success,
    };
  }
  async update<K extends SettingKey>(
    ownerId: string,
    key: K,
    body: unknown,
  ): Promise<StoredSetting<K>> {
    const data = parse(
      z.object({ version: z.number().int().nonnegative(), value: z.unknown() }).strict(),
      body,
    );
    const value = parse<unknown>(definitions[key].schema, data.value) as SettingValue<K> &
      Prisma.InputJsonValue;
    // Prepared answers are true only for the invented vacancies of the demo.
    if (ownerId !== demoOwner && JSON.stringify(value).includes('"provider":"demo"'))
      throw new BadRequestException('Check the highlighted fields.');
    const changed = data.version
      ? await this.db.setting.updateMany({
          where: { ownerId, key, version: data.version },
          data: { value, version: { increment: 1 } },
        })
      : await this.db.setting.createMany({ data: { ownerId, key, value }, skipDuplicates: true });
    if (!changed.count) throw new ConflictException('Settings changed. Reload before retrying.');
    return { value, version: data.version + 1, valid: true };
  }
}
export function settingKey(key: string): SettingKey {
  if (!Object.hasOwn(definitions, key)) throw new NotFoundException('Setting not found.');
  return key as SettingKey;
}
