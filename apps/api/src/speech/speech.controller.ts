import { Controller, Delete, Get, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { SpeechService } from './speech.service';

@Controller('api/v1/speech')
export class SpeechController {
  constructor(@Inject(SpeechService) private readonly speech: SpeechService) {}
  @Get() state() {
    return this.speech.state();
  }
  @Post('models/:id') start(@Param('id') id: string) {
    return this.speech.start(id);
  }
  @Delete('models/:id') remove(@Param('id') id: string) {
    return this.speech.remove(id);
  }
  @Get('models/:id/*path') async file(
    @Param('id') id: string,
    @Param('path') path: string[] | string,
    @Res() res: Response,
  ) {
    const file = await this.speech.file(id, [path].flat().join('/'));
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', file.bytes);
    // The library asks for the large files again each time the screen opens.
    res.setHeader('Cache-Control', 'private, max-age=604800');
    await pipeline(createReadStream(file.path), res).catch(() => res.destroy());
  }
}
