import { backupStatus } from './backups';
import { SettingsService } from './settings.service';
import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { Owner } from './owner';
import { OperationsService } from './operations.service';
@Controller('api/v1')
export class OperationsController {
  constructor(
    @Inject(OperationsService) private readonly operations: OperationsService,
    @Inject(SettingsService) private readonly preferences: SettingsService,
  ) {}
  @Get('backups/status') backups(@Owner() ownerId: string) {
    return backupStatus(ownerId, this.preferences, this.operations);
  }
  @Get('operations') list(@Owner() ownerId: string, @Query('targetId') targetId?: string) {
    return this.operations.list(ownerId, targetId);
  }
  @Get('operations/health') health() {
    return this.operations.health();
  }
  @Get('operations/:id') get(@Owner() ownerId: string, @Param('id') id: string) {
    return this.operations.get(ownerId, id);
  }
  @Post('operations/:id/retry') retry(@Owner() ownerId: string, @Param('id') id: string) {
    return this.operations.retry(ownerId, id);
  }
  @Post('operations/check') check(@Owner() ownerId: string, @Body() body: unknown) {
    return this.operations.diagnostic(ownerId, body);
  }
}
