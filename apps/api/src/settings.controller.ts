import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { Owner } from './owner';
import { settingKey, SettingsService } from './settings.service';

@Controller('api/v1/settings')
export class SettingsController {
  constructor(@Inject(SettingsService) private readonly settings: SettingsService) {}
  @Get(':key') get(@Owner() ownerId: string, @Param('key') key: string) {
    return this.settings.get(ownerId, settingKey(key));
  }
  @Put(':key') update(@Owner() ownerId: string, @Param('key') key: string, @Body() body: unknown) {
    return this.settings.update(ownerId, settingKey(key), body);
  }
}
