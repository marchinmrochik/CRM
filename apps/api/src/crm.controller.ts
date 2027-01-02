import { activity, changeActivity, deleteApplication, deletion } from './record-changes';
import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { latestDraft } from './latest-draft';
import { quickInput, saveQuickEntry } from './quick-entry';
import { CrmService, parse } from './crm.service';
import { statusOptions } from './domain';
import { Owner } from './owner';

@ApiTags('Manual CRM')
@Controller('api/v1')
export class CrmController {
  constructor(@Inject(CrmService) private readonly crm: CrmService) {}
  @Get('auth/me') me(@Req() req: Request) {
    return { authenticated: !!req.session.ownerId, demo: !!req.session.demo };
  }
  @Get('today') async today(@Owner() ownerId: string) {
    const until = new Date(Date.now() + 7 * 86400000);
    const include = {
      application: {
        select: {
          revision: true,
          vacancy: { select: { title: true, company: { select: { name: true } } } },
        },
      },
    };
    const [actions, interviews, drafts] = await this.crm.db.$transaction([
      this.crm.db.nextAction.findMany({
        where: { application: { ownerId }, completedAt: null, dueAt: { lte: until } },
        include,
        orderBy: { dueAt: 'asc' },
      }),
      this.crm.db.interview.findMany({
        where: { application: { ownerId }, status: 'scheduled', scheduledAt: { lte: until } },
        include,
        orderBy: { scheduledAt: 'asc' },
      }),
      this.crm.db.application.count({ where: { ownerId, status: 'draft' } }),
    ]);
    return { actions, interviews, drafts };
  }
  /** What the lists of other sections offer: an advertisement with the state of its application. */
  @Get('vacancies') vacancies(@Owner() ownerId: string) {
    return this.crm.db.vacancy.findMany({
      where: { ownerId },
      select: {
        id: true,
        title: true,
        description: true,
        eligibility: true,
        company: { select: { name: true } },
        applications: {
          select: { id: true, status: true, stopConditions: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }
  @Post('applications/:id/delete') remove(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return deleteApplication(this.crm.db, ownerId, id, parse(deletion, body).revision);
  }
  @Patch('applications/:id/activity/:itemId') change(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ) {
    return changeActivity(this.crm.db, ownerId, id, itemId, parse(activity, body));
  }
  @Get('applications') applications(
    @Owner() ownerId: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.crm.list(ownerId, query);
  }
  @Post('applications/quick') async quickEntry(@Owner() ownerId: string, @Body() body: unknown) {
    const input = parse(quickInput, body);
    if (input.submission?.resumeId)
      await this.crm.checkGenerated(ownerId, input.submission.resumeId);
    return saveQuickEntry(this.crm.db, ownerId, input);
  }
  @Get('applications/:id') async application(@Owner() ownerId: string, @Param('id') id: string) {
    const application = await this.crm.application(ownerId, id);
    const draft = await latestDraft(this.crm.db, ownerId, application.vacancyId);
    return { ...application, ...statusOptions(application), draftId: draft?.id ?? null };
  }
  @Patch('applications/:id/details') updateDetails(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.updateDetails(ownerId, id, body);
  }
  @Post('applications/:id/transition') transition(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.transition(ownerId, id, body);
  }
  @Post('applications/:id/notes') note(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.addNote(ownerId, id, body);
  }
  @Post('applications/:id/actions') action(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.addAction(ownerId, id, body);
  }
  @Post('applications/:id/actions/:actionId/complete') complete(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Param('actionId') actionId: string,
    @Body() body: unknown,
  ) {
    return this.crm.completeAction(ownerId, id, actionId, body);
  }
  @Post('applications/:id/interviews') interview(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.addInterview(ownerId, id, body);
  }
  @Patch('applications/:id/interviews/:interviewId') updateInterview(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Param('interviewId') interviewId: string,
    @Body() body: unknown,
  ) {
    return this.crm.updateInterview(ownerId, id, interviewId, body);
  }
  @Get('resumes') resumes(@Owner() ownerId: string) {
    return this.crm.db.resumeArtifact.findMany({
      where: { ownerId },
      select: {
        id: true,
        name: true,
        size: true,
        createdAt: true,
        version: { select: { id: true, number: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
  @Post('resumes')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 0,
        parts: 2,
        fieldNameSize: 100,
        headerPairs: 50,
      },
    }),
  )
  upload(@Owner() ownerId: string, @UploadedFile() file?: Express.Multer.File) {
    return this.crm.upload(ownerId, file);
  }
  @Get('resumes/:id/download') async download(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { row, buffer } = await this.crm.download(ownerId, id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      'Cache-Control': 'no-store',
    });
    res.send(buffer);
  }
  @Get('overview') async overview(@Owner() ownerId: string) {
    const [groups, actions, submitted] = await this.crm.db.$transaction([
      this.crm.db.application.groupBy({
        by: ['status'],
        where: { ownerId },
        orderBy: { status: 'asc' },
        _count: { _all: true },
      }),
      this.crm.db.nextAction.findMany({
        where: { completedAt: null, application: { ownerId } },
        include: { application: { include: { vacancy: { include: { company: true } } } } },
        orderBy: { dueAt: 'asc' },
        take: 10,
      }),
      this.crm.db.application.count({ where: { ownerId, submittedAt: { not: null } } }),
    ]);
    return { groups, actions, submitted };
  }
  @Get('export/json') async json(@Owner() ownerId: string, @Res() res: Response) {
    res
      .set('Content-Disposition', 'attachment; filename="jobhunt-export.json"')
      .json(await this.crm.exportData(ownerId));
  }
  @Get('export/csv') async csv(@Owner() ownerId: string, @Res() res: Response) {
    const data = await this.crm.exportData(ownerId);
    const cell = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const rows = [
      [
        'id',
        'company',
        'role',
        'status',
        'submitted_at',
        'resume_id',
        'location',
        'work_mode',
        'link',
        'salary_amount',
        'currency',
        'period',
        'contacts',
        'level',
        'stack',
        'stop_conditions',
      ],
      ...data.applications.map((a) => {
        const vacancy = data.vacancies.find((v) => v.id === a.vacancyId);
        return [
          a.id,
          data.companies.find((c) => c.id === vacancy?.companyId)?.name ?? '',
          vacancy?.title ?? '',
          a.status,
          a.submittedAt?.toISOString() ?? '',
          a.resumeId ?? '',
          a.location,
          a.workMode,
          a.url,
          a.salaryAmount,
          a.salaryCurrency,
          a.salaryPeriod,
          JSON.stringify(a.contacts.map(({ name, channel, link }) => ({ name, channel, link }))),
          a.level,
          a.stack,
          a.stopConditions,
        ];
      }),
    ];
    res
      .set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="jobhunt-applications.csv"',
      })
      .send('\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
  }
}
