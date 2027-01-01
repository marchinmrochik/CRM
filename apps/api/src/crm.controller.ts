import {
  activity,
  changeActivity,
  version,
  deletion,
  deleteRecord,
  ensureChange,
} from './record-changes';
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
import { z } from 'zod';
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
  @Get('companies') companies(@Owner() ownerId: string) {
    return this.crm.db.company.findMany({ where: { ownerId }, orderBy: { name: 'asc' } });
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
  @Post('companies') addCompany(@Owner() ownerId: string, @Body() body: unknown) {
    return this.crm.saveCompany(ownerId, body);
  }
  @Patch('companies/:id') editCompany(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.saveCompany(ownerId, body, id);
  }
  @Post('companies/:id/archive') async archiveCompany(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.crm.company(ownerId, id);
    return ensureChange(
      (
        await this.crm.db.company.updateMany({
          where: { id, ownerId, ...parse(version, body) },
          data: { archived: true, revision: { increment: 1 } },
        })
      ).count,
    );
  }
  @Get('vacancies') vacancies(@Owner() ownerId: string) {
    return this.crm.db.vacancy.findMany({
      where: { ownerId },
      include: {
        company: true,
        _count: { select: { applications: true } },
        applications: {
          where: { ownerId, status: 'draft', stopConditions: { not: null } },
          select: { stopConditions: true },
          orderBy: { updatedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }
  @Post('vacancies') addVacancy(@Owner() ownerId: string, @Body() body: unknown) {
    return this.crm.saveVacancy(ownerId, body);
  }
  @Patch('vacancies/:id') editVacancy(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.crm.saveVacancy(ownerId, body, id);
  }
  @Post('vacancies/:id/disposition') async disposition(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    await this.crm.vacancy(ownerId, id);
    const data = parse(
      z.object({ disposition: z.enum(['inbox', 'shortlisted', 'dismissed', 'archived']) }),
      body,
    );
    return ensureChange(
      (
        await this.crm.db.vacancy.updateMany({
          where: { id, ownerId, ...parse(version, body) },
          data: { ...data, revision: { increment: 1 } },
        })
      ).count,
    );
  }
  @Post(':kind/:id/delete') remove(
    @Owner() ownerId: string,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return deleteRecord(
      this.crm.db,
      ownerId,
      parse(z.enum(['companies', 'vacancies', 'applications']), kind),
      id,
      parse(deletion, body).revision,
    );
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
  @Post('applications') addApplication(@Owner() ownerId: string, @Body() body: unknown) {
    return this.crm.createApplication(ownerId, body);
  }
  @Get('applications/:id') async application(@Owner() ownerId: string, @Param('id') id: string) {
    const application = await this.crm.application(ownerId, id);
    return { ...application, ...statusOptions(application) };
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
    const [groups, vacancies, actions, submitted] = await this.crm.db.$transaction([
      this.crm.db.application.groupBy({
        by: ['status'],
        where: { ownerId },
        orderBy: { status: 'asc' },
        _count: { _all: true },
      }),
      this.crm.db.vacancy.count({ where: { ownerId, disposition: { not: 'archived' } } }),
      this.crm.db.nextAction.findMany({
        where: { completedAt: null, application: { ownerId } },
        include: { application: { include: { vacancy: { include: { company: true } } } } },
        orderBy: { dueAt: 'asc' },
        take: 10,
      }),
      this.crm.db.application.count({ where: { ownerId, submittedAt: { not: null } } }),
    ]);
    return { groups, vacancies, actions, submitted };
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
