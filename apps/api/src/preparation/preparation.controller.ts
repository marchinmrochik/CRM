import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Owner } from '../owner';
import { AnswerCheckService } from './answer-check.service';
import { CatalogService } from './catalog.service';
import { GenerationService } from './generation.service';
import { MockService } from './mock.service';
import { PlanService } from './plan.service';
import { maxFileBytes, templateFile } from './question-file';
import { QuestionsService } from './questions.service';
import { StudyService } from './study.service';

const QuestionFile = () =>
  UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: maxFileBytes,
        files: 1,
        fields: 1,
        parts: 3,
        fieldNameSize: 100,
        fieldSize: 100,
        headerPairs: 50,
      },
    }),
  );
function download(res: Response, name: string, content: object) {
  res
    .set({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
    })
    .send(JSON.stringify(content, null, 2));
}
@ApiTags('Preparation')
@Controller('api/v1/preparation')
export class PreparationController {
  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(StudyService) private readonly study: StudyService,
    @Inject(PlanService) private readonly plans: PlanService,
    @Inject(AnswerCheckService) private readonly answers: AnswerCheckService,
    @Inject(QuestionsService) private readonly questions: QuestionsService,
    @Inject(GenerationService) private readonly generation: GenerationService,
    @Inject(MockService) private readonly mocks: MockService,
  ) {}
  @Get('overview') overview(@Owner() ownerId: string) {
    return this.study.overview(ownerId);
  }
  @Get('study') choice(@Owner() ownerId: string) {
    return this.study.choice(ownerId);
  }
  @Put('study') saveChoice(@Owner() ownerId: string, @Body() body: unknown) {
    return this.study.saveChoice(ownerId, body);
  }
  @Get('demand') demand(@Owner() ownerId: string) {
    return this.study.demand(ownerId);
  }
  @Get('vacancies/:id/topics') vacancyTopics(@Owner() ownerId: string, @Param('id') id: string) {
    return this.study.vacancyTopics(ownerId, id);
  }
  @Get('plan') plan(@Owner() ownerId: string) {
    return this.plans.plan(ownerId);
  }
  @Put('plan') savePlan(@Owner() ownerId: string, @Body() body: unknown) {
    return this.plans.save(ownerId, body);
  }
  @Post('plan/preview') previewPlan(@Owner() ownerId: string, @Body() body: unknown) {
    return this.plans.preview(ownerId, body);
  }
  @Post('plan/pause') pausePlan(@Owner() ownerId: string, @Body() body: unknown) {
    return this.plans.pause(ownerId, body);
  }
  @Get('session') session(@Owner() ownerId: string) {
    return this.plans.session(ownerId);
  }
  @Put('session/draft') saveDraft(@Owner() ownerId: string, @Body() body: unknown) {
    return this.answers.saveDraft(ownerId, body);
  }
  @Post('session/check') check(@Owner() ownerId: string, @Body() body: unknown) {
    return this.answers.check(ownerId, body);
  }
  @Post('session/answers') answer(@Owner() ownerId: string, @Body() body: unknown) {
    return this.plans.answer(ownerId, body);
  }

  @Get('generation') latestGeneration(@Owner() ownerId: string) {
    return this.generation.latest(ownerId);
  }
  @Post('generation') startGeneration(@Owner() ownerId: string, @Body() body: unknown) {
    return this.generation.start(ownerId, body);
  }
  @Post('generation/:id/pause') pauseGeneration(@Owner() ownerId: string, @Param('id') id: string) {
    return this.generation.pause(ownerId, id);
  }
  @Post('generation/:id/resume') resumeGeneration(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.generation.resume(ownerId, id, body);
  }
  @Post('generation/:id/cancel') cancelGeneration(
    @Owner() ownerId: string,
    @Param('id') id: string,
  ) {
    return this.generation.cancel(ownerId, id);
  }

  @Get('catalog') entries(@Owner() ownerId: string) {
    return this.catalog.catalog(ownerId);
  }
  @Get('mock') listMocks(@Owner() ownerId: string) {
    return this.mocks.list(ownerId);
  }
  @Post('mock') startMock(@Owner() ownerId: string, @Body() body: unknown) {
    return this.mocks.start(ownerId, body);
  }
  @Get('mock/:id') mock(@Owner() ownerId: string, @Param('id') id: string) {
    return this.mocks.get(ownerId, id);
  }
  @Delete('mock/:id') removeMock(@Owner() ownerId: string, @Param('id') id: string) {
    return this.mocks.remove(ownerId, id);
  }
  @Post('mock/:id/answer') answerMock(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.mocks.answer(ownerId, id, body);
  }
  @Post('mock/:id/next') nextMock(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.mocks.next(ownerId, id, body);
  }
  @Post('mock/:id/pause') pauseMock(@Owner() ownerId: string, @Param('id') id: string) {
    return this.mocks.pause(ownerId, id);
  }
  @Post('mock/:id/resume') resumeMock(@Owner() ownerId: string, @Param('id') id: string) {
    return this.mocks.resume(ownerId, id);
  }
  @Post('mock/:id/finish') finishMock(@Owner() ownerId: string, @Param('id') id: string) {
    return this.mocks.finish(ownerId, id);
  }
  @Post('mock/:id/report') reportMock(@Owner() ownerId: string, @Param('id') id: string) {
    return this.mocks.report(ownerId, id);
  }
  @Post('mock/:id/english') reviewEnglish(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.mocks.reviewEnglish(ownerId, id, body);
  }
  @Post('mock/:id/questions') studyMock(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.mocks.addToStudy(ownerId, id, body);
  }

  @Post('directions') addDirection(@Owner() ownerId: string, @Body() body: unknown) {
    return this.catalog.addDirection(ownerId, body);
  }
  @Put('directions/order') orderDirections(@Owner() ownerId: string, @Body() body: unknown) {
    return this.catalog.orderDirections(ownerId, body);
  }
  @Patch('directions/:id') changeDirection(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.catalog.changeDirection(ownerId, id, body);
  }
  @Delete('directions/:id') removeDirection(@Owner() ownerId: string, @Param('id') id: string) {
    return this.catalog.removeDirection(ownerId, id);
  }
  @Post('technologies') addTechnology(@Owner() ownerId: string, @Body() body: unknown) {
    return this.catalog.addTechnology(ownerId, body);
  }
  @Put('technologies/order') orderTechnologies(@Owner() ownerId: string, @Body() body: unknown) {
    return this.catalog.orderTechnologies(ownerId, body);
  }
  @Patch('technologies/:id') changeTechnology(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.catalog.changeTechnology(ownerId, id, body);
  }
  @Delete('technologies/:id') removeTechnology(@Owner() ownerId: string, @Param('id') id: string) {
    return this.catalog.removeTechnology(ownerId, id);
  }

  @Get('questions') list(@Owner() ownerId: string, @Query() query: unknown) {
    return this.questions.list(ownerId, query);
  }
  @Post('questions') create(@Owner() ownerId: string, @Body() body: unknown) {
    return this.questions.create(ownerId, body);
  }
  @Post('questions/bulk') bulk(@Owner() ownerId: string, @Body() body: unknown) {
    return this.questions.bulk(ownerId, body);
  }
  @Get('questions/export') async exportFile(
    @Owner() ownerId: string,
    @Query() query: unknown,
    @Res() res: Response,
  ) {
    download(res, 'jobhunt-questions.json', await this.questions.exportFile(ownerId, query));
  }
  @Get('questions/template') template(@Res() res: Response) {
    download(res, 'jobhunt-questions-template.json', templateFile);
  }
  @Post('questions/import/preview')
  @QuestionFile()
  preview(@Owner() ownerId: string, @UploadedFile() file?: Express.Multer.File) {
    return this.questions.preview(ownerId, file);
  }
  @Post('questions/import')
  @QuestionFile()
  importFile(
    @Owner() ownerId: string,
    @Body('partial') partial: unknown,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.questions.importFile(ownerId, file, partial === 'true');
  }
  @Get('questions/:id') question(@Owner() ownerId: string, @Param('id') id: string) {
    return this.questions.question(ownerId, id);
  }
  @Put('questions/:id') update(
    @Owner() ownerId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.questions.update(ownerId, id, body);
  }
  @Delete('questions/:id') remove(@Owner() ownerId: string, @Param('id') id: string) {
    return this.questions.remove(ownerId, id);
  }
}
