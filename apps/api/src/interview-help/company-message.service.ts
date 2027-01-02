import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { AiService } from '../ai/ai.service';
import { messageInput } from '../ai/tasks/message-read';
import { parse } from '../crm.service';
import { Database } from '../database';
import { interviewCalendar } from './calendar';

const request = messageInput.extend({ consent: z.literal(true) });

/** Letters of a company: what they change in an application is decided by the owner. */
@Injectable()
export class CompanyMessageService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AiService) private readonly ai: AiService,
  ) {}
  async read(ownerId: string, applicationId: string, body: unknown) {
    const found = await this.db.application.count({ where: { id: applicationId, ownerId } });
    if (!found) throw new NotFoundException('Application not found.');
    const { text, today, language } = parse(request, body);
    return this.ai.start(
      ownerId,
      'message.read',
      { text, today, language },
      { targetId: applicationId },
    );
  }
  async calendar(ownerId: string, applicationId: string, interviewId: string) {
    const row = await this.db.interview.findFirst({
      where: { id: interviewId, applicationId, application: { ownerId } },
      include: {
        application: { select: { vacancySnapshot: true, brief: { select: { link: true } } } },
      },
    });
    if (!row) throw new NotFoundException('Interview not found.');
    const { title, company } = row.application.vacancySnapshot as {
      title: string;
      company: string;
    };
    return interviewCalendar({
      id: row.id,
      scheduledAt: row.scheduledAt,
      title,
      company,
      link: row.application.brief?.link ?? '',
    });
  }
}
