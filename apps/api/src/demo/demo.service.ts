import { Inject, Injectable } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { aiTasks, type AiTaskId } from '../ai/tasks';
import type { AiRouting } from '../ai/routing';
import { storagePath } from '../config';
import { CrmService } from '../crm.service';
import { Database } from '../database';
import { feedSettings } from '../feed/feed.domain';
import { demoOwner } from '../owner';
import { CatalogService } from '../preparation/catalog.service';
import { StarterService } from '../preparation/starter.service';
import { quickInput, saveQuickEntry } from '../quick-entry';
import { ResumeService } from '../resume.service';
import { demoPast, demoProfile } from './demo.data';
import { demoTasks } from './demo.provider';

const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();

/** Invented data that belongs to its own owner, so the real data is neither shown nor changed. */
@Injectable()
export class DemoService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(CrmService) private readonly crm: CrmService,
    @Inject(ResumeService) private readonly resumes: ResumeService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(StarterService) private readonly starter: StarterService,
  ) {}
  async prepare() {
    await this.erase();
    await this.catalog.fill(demoOwner);
    await this.starter.fill(demoOwner);
    await this.resumes.saveProfile(demoOwner, { revision: 0, content: demoProfile });
    const off = Object.keys(aiTasks).filter((task) => !demoTasks.includes(task as AiTaskId));
    const none = { provider: 'none', model: '', fallback: null } as const;
    const routing: AiRouting = {
      fallbackRule: 'ask',
      all: { provider: 'demo', model: '', fallback: null },
      tasks: Object.fromEntries(off.map((task) => [task, none])),
    };
    await this.db.setting.create({
      data: { ownerId: demoOwner, key: 'ai.routing', value: routing },
    });
    await this.db.setting.create({
      data: {
        ownerId: demoOwner,
        key: 'application.feed',
        value: feedSettings.parse({ enabled: true, remoteOnly: true, stopText: 'casino' }),
      },
    });
    for (const [index, { title, company, daysAgo, steps }] of demoPast.entries()) {
      const saved = await saveQuickEntry(
        this.db,
        demoOwner,
        quickInput.parse({
          company,
          title,
          url: `https://example.com/past/${index + 1}`,
          description: `${title} at ${company}.`,
          workMode: 'remote',
          submission: { submittedAt: ago(daysAgo), resumeId: null },
        }),
      );
      if (saved.duplicate) continue;
      for (const [revision, [status, days]] of steps.entries())
        await this.crm.transition(demoOwner, saved.id, {
          status,
          revision,
          occurredAt: ago(days),
        });
    }
  }
  /** Published resumes cannot be erased with ordinary rights. The function erases only the demo. */
  async erase() {
    const files = await this.db.resumeArtifact.findMany({
      where: { ownerId: demoOwner },
      select: { storageKey: true },
    });
    await this.db.$executeRaw`SELECT erase_demo()`;
    await Promise.all(
      files
        .filter(({ storageKey }) => /^[0-9a-f-]{36}\.pdf$/i.test(storageKey))
        .map(({ storageKey }) => rm(join(storagePath, storageKey), { force: true })),
    );
  }
}
