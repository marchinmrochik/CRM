import { Body, Controller, Delete, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { ownerId } from '../crm.controller';
import { EnglishService } from './english.service';

@Controller('api/v1/english')
export class EnglishController {
  constructor(@Inject(EnglishService) private readonly english: EnglishService) {}
  @Get() list(@Query() query: unknown) {
    return this.english.list(ownerId, query);
  }
  @Get('mistakes') mistakeKinds() {
    return this.english.mistakeKinds(ownerId);
  }
  @Post('mistakes') addMistakes(@Body() body: unknown) {
    return this.english.addMistakes(ownerId, body);
  }
  @Post('cards') add(@Body() body: unknown) {
    return this.english.add(ownerId, body);
  }
  @Delete('cards/:key') remove(@Param('key') key: string) {
    return this.english.remove(ownerId, key);
  }
  @Post('check') check(@Body() body: unknown) {
    return this.english.check(ownerId, body);
  }
  @Post('grades') grade(@Body() body: unknown) {
    return this.english.grade(ownerId, body);
  }
}
