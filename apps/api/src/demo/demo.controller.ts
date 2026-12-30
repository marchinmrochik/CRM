import { Controller, Get, Inject, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { demoVacancies, vacancyText } from './demo.data';
import { DemoService } from './demo.service';

/** The demo may not change this computer: its settings, programs, files outside and spending. */
const closed =
  /^\/api\/v1\/(?:settings\/(?:ai\.routing|application\.(?:backups|notifications))|ai\/check|notifications\/test|speech\/)/;
export const isClosedInDemo = (method: string, path: string) =>
  !['GET', 'HEAD', 'OPTIONS'].includes(method) && closed.test(path);

@Controller('api/v1/demo')
export class DemoController {
  constructor(@Inject(DemoService) private readonly demo: DemoService) {}
  /** What the demo types into the forms. */
  @Get('script') script() {
    return Object.entries(demoVacancies).map(([role, vacancy]) => ({
      role,
      title: vacancy.title,
      company: vacancy.company,
      url: `https://example.com/jobs/${role}`,
      text: vacancyText(vacancy),
    }));
  }
  @Post('start') async start(@Req() req: Request) {
    await this.demo.prepare();
    await save(req, true);
    return { demo: true };
  }
  @Post('stop') async stop(@Req() req: Request) {
    await save(req, false);
    await this.demo.erase();
    return { demo: false };
  }
}
function save(req: Request, demo: boolean) {
  req.session.demo = demo;
  return new Promise<void>((resolve, reject) =>
    req.session.save((error) => (error ? reject(error as Error) : resolve())),
  );
}
