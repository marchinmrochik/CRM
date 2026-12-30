import { BadRequestException, Controller, Get, Inject, Post } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Owner } from '../owner';
import { Database } from '../database';
import { OperationsService } from '../operations.service';

const kind = 'notification.test';
const alive = 30000;
@Controller('api/v1/notifications')
export class NotificationsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(OperationsService) private readonly operations: OperationsService,
  ) {}
  /** `supported` is null while the worker does not run, because only it knows the system. */
  @Get() async status(@Owner() ownerId: string) {
    const [worker, test] = await Promise.all([
      this.db.workerHeartbeat.findFirst({
        where: { heartbeatAt: { gt: new Date(Date.now() - alive) } },
        orderBy: { heartbeatAt: 'desc' },
      }),
      this.operations.latest(ownerId, kind, null),
    ]);
    return {
      supported: worker?.notifications ?? null,
      test: test && { id: test.id, status: test.status, message: test.errorReason },
    };
  }
  @Post('test') async test(@Owner() ownerId: string) {
    if (!(await this.status(ownerId)).supported)
      throw new BadRequestException('Notifications are not available on this computer.');
    const { id } = await this.operations.create(ownerId, kind, null, `${kind}:${randomUUID()}`, {});
    return { id };
  }
}
