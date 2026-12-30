import { proposeLetter, saveLetter } from './cover-letter';
import { BadRequestException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { readResumePdf } from './pdf-validation';
import { localProfile } from './profile-import';
import { parse } from './crm.service';
import { AiService } from './ai/ai.service';
import { importInput } from './ai/tasks/resume-import';
import { Body, Controller, Get, Inject, Param, Patch, Post, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { ResumeService } from './resume.service';
import { Owner } from './owner';
import { OperationsService } from './operations.service';
import { ResumeAnalysisService } from './resume-analysis.service';
@ApiTags('Structured resumes')
@Controller('api/v1')
export class ResumeController {
  constructor(
    @Inject(AiService) private readonly ai: AiService,
    @Inject(ResumeService) private readonly resumes: ResumeService,
    @Inject(OperationsService) private readonly operations: OperationsService,
    @Inject(ResumeAnalysisService) private readonly analysis: ResumeAnalysisService,
  ) {}
  @Post('applications/:id/letter/draft') letter(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return proposeLetter(this.resumes.db, this.ai, ownerId, id, body);
  }
  @Put('applications/:id/letter') saveLetter(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return saveLetter(this.resumes.db, ownerId, id, body);
  }
  @Post('profile/extract')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
    }),
  )
  async extract(@UploadedFile() file?: Express.Multer.File) {
    if (
      !file ||
      file.mimetype !== 'application/pdf' ||
      !file.originalname.toLowerCase().endsWith('.pdf')
    )
      throw new BadRequestException('Choose a PDF resume.');
    return localProfile(await readResumePdf(file.buffer));
  }
  @Post('profile/import')
  async propose(@Owner() ownerId: string, @Body() body: unknown) {
    const { text, id } = parse(
      z.object({ id: z.uuid(), text: z.string().max(60000), consent: z.literal(true) }).strict(),
      body,
    );
    const input = parse(importInput, { text });
    const key = createHash('sha256').update(id).update(input.text).digest('hex');
    return this.ai.start(ownerId, 'resume.import', input, { targetId: id, key });
  }
  @Get('profile') async profile(@Owner() ownerId: string, @Res() res: Response) {
    res.json(await this.resumes.profile(ownerId));
  }
  @Put('profile') saveProfile(@Owner() ownerId: string, @Body() body: unknown) {
    return this.resumes.saveProfile(ownerId, body);
  }
  @Get('resume-drafts') list(@Owner() ownerId: string) {
    return this.resumes.list(ownerId);
  }
  @Post('resume-drafts') create(@Owner() ownerId: string, @Body() body: unknown) {
    return this.resumes.create(ownerId, body);
  }
  @Get('resume-drafts/:id') draft(@Owner() ownerId: string, @Param('id') id: string) {
    return this.resumes.draft(ownerId, id);
  }
  @Patch('resume-drafts/:id') save(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.resumes.save(ownerId, id, body);
  }
  @Post('resume-drafts/:id/refresh') refresh(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.resumes.refresh(ownerId, id, body);
  }
  @Post('operations/:id/proposal') choose(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.analysis.choose(ownerId, id, body);
  }
  @Post('resume-drafts/:id/publish') publish(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.operations.publish(ownerId, id, body);
  }
  @Post('resume-drafts/:id/tailor') tailor(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.analysis.tailor(ownerId, id, body);
  }
  @Post('resume-drafts/:id/analyze') analyze(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.analysis.analyze(ownerId, id, body);
  }
  @Post('operations/:id/suggestions') decide(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.analysis.decide(ownerId, id, body);
  }
  @Post('operations/:id/requirements') requirements(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.analysis.adoptRequirements(ownerId, id, body);
  }
  @Get('resume-versions/:id') version(@Owner() ownerId: string, @Param('id') id: string) {
    return this.resumes.version(ownerId, id);
  }
  @Get('resume-versions/:id/readability') readability(
    @Owner() ownerId: string,
    @Param('id') id: string,
  ) {
    return this.resumes.readability(ownerId, id);
  }
  @Post('resume-versions/:id/attach') attach(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.resumes.attach(ownerId, id, body);
  }
  @Post('resume-versions/:id/fork') fork(@Owner() ownerId: string, @Param('id') id: string) {
    return this.resumes.fork(ownerId, id);
  }
}
