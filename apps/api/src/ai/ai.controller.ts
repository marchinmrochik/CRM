import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { ownerId } from '../crm.controller';
import { AiService } from './ai.service';

@Controller('api/v1/ai')
export class AiController {
  constructor(@Inject(AiService) private readonly ai: AiService) {}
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
