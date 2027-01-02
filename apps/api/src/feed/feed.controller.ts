import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
import { Owner } from '../owner';
import { FeedService } from './feed.service';

@Controller('api/v1/feed')
export class FeedController {
  constructor(@Inject(FeedService) private readonly feed: FeedService) {}
  @Get() get(@Owner() ownerId: string) {
    return this.feed.get(ownerId);
  }
  @Get('count') count(@Owner() ownerId: string) {
    return this.feed.count(ownerId);
  }
  @Post('check') check(@Owner() ownerId: string) {
    return this.feed.check(ownerId);
  }
  @Post(':id/take') take(@Owner() ownerId: string, @Param('id') id: string) {
    return this.feed.take(ownerId, id);
  }
  @Post(':id/pass') pass(@Owner() ownerId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.feed.pass(ownerId, id, body);
  }
  @Post(':id/return') giveBack(@Owner() ownerId: string, @Param('id') id: string) {
    return this.feed.giveBack(ownerId, id);
  }
}
