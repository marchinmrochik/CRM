import { z } from 'zod';
import { parse } from '../crm.service';
import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { ownerId } from '../crm.controller';
import { AiService } from './ai.service';

@Controller('api/v1/ai')
export class AiController {
  constructor(@Inject(AiService) private readonly ai: AiService) {}
  @Post('vacancy/parse') parseVacancy(@Body() body: unknown) {
    const { description, targetId } = parse(
      z
        .object({
          description: z.string().trim().min(1).max(60000),
          targetId: z.uuid(),
          consent: z.literal(true),
        })
        .strict(),
      body,
    );
    return this.ai.start(ownerId, 'vacancy.parse', { description }, { targetId });
  }
  @Get() overview() {
    return this.ai.overview(ownerId);
  }
  @Post('check') check(@Body() body: unknown) {
    return this.ai.check(ownerId, body);
  }
  @Get('tasks') tasks() {
    return this.ai.tasks(ownerId);
  }
  @Get('runs') latest(@Query() query: unknown) {
    return this.ai.latest(ownerId, query);
  }
  @Get('runs/:id') run(@Param('id') id: string) {
    return this.ai.get(ownerId, id);
  }
  @Post('runs/:id/retry') retry(@Param('id') id: string, @Body() body: unknown) {
    return this.ai.retry(ownerId, id, body);
  }
  @Post('runs/:id/cancel') cancel(@Param('id') id: string) {
    return this.ai.cancel(ownerId, id);
  }
}
