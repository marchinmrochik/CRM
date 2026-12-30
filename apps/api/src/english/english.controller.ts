import { Body, Controller, Delete, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { Owner } from '../owner';
import { EnglishService } from './english.service';

@Controller('api/v1/english')
export class EnglishController {
  constructor(@Inject(EnglishService) private readonly english: EnglishService) {}
  @Get() list(@Owner() ownerId: string, @Query() query: unknown) {
    return this.english.list(ownerId, query);
  }
  @Get('mistakes') mistakeKinds(@Owner() ownerId: string) {
    return this.english.mistakeKinds(ownerId);
  }
  @Post('mistakes') addMistakes(@Owner() ownerId: string, @Body() body: unknown) {
    return this.english.addMistakes(ownerId, body);
  }
  @Post('cards') add(@Owner() ownerId: string, @Body() body: unknown) {
    return this.english.add(ownerId, body);
  }
  @Delete('cards/:key') remove(@Owner() ownerId: string, @Param('key') key: string) {
    return this.english.remove(ownerId, key);
  }
  @Post('check') check(@Owner() ownerId: string, @Body() body: unknown) {
    return this.english.check(ownerId, body);
  }
  @Post('grades') grade(@Owner() ownerId: string, @Body() body: unknown) {
    return this.english.grade(ownerId, body);
  }
}
