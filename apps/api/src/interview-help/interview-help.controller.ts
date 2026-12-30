import { Body, Controller, Delete, Get, Inject, Param, Post, Put } from '@nestjs/common';
import { ownerId } from '../crm.controller';
import { BriefService } from './brief.service';
import { DebriefService } from './debrief.service';

@Controller('api/v1/applications/:id')
export class InterviewHelpController {
  constructor(
    @Inject(BriefService) private readonly briefs: BriefService,
    @Inject(DebriefService) private readonly debriefs: DebriefService,
  ) {}
  @Get('brief') brief(@Param('id') id: string) {
    return this.briefs.get(ownerId, id);
  }
  @Put('brief') saveBrief(@Param('id') id: string, @Body() body: unknown) {
    return this.briefs.save(ownerId, id, body);
  }
  @Get('asked') asked(@Param('id') id: string) {
    return this.debriefs.list(ownerId, id);
  }
  @Post('asked') addAsked(@Param('id') id: string, @Body() body: unknown) {
    return this.debriefs.add(ownerId, id, body);
  }
  @Post('asked/review') review(@Param('id') id: string, @Body() body: unknown) {
    return this.debriefs.review(ownerId, id, body);
  }
  @Put('asked/:askedId') updateAsked(
    @Param('id') id: string,
    @Param('askedId') askedId: string,
    @Body() body: unknown,
  ) {
    return this.debriefs.update(ownerId, id, askedId, body);
  }
  @Delete('asked/:askedId') removeAsked(
    @Param('id') id: string,
    @Param('askedId') askedId: string,
  ) {
    return this.debriefs.remove(ownerId, id, askedId);
  }
  @Post('asked/:askedId/bank') toBank(
    @Param('id') id: string,
    @Param('askedId') askedId: string,
    @Body() body: unknown,
  ) {
    return this.debriefs.toBank(ownerId, id, askedId, body);
  }
}
