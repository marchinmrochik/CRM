import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** The person who uses this app. There is only one. */
export const localOwner = 'local-owner';
/** Invented data of the demo. It never mixes with the data of the owner. */
export const demoOwner = 'demo';

export const ownerOf = (request: Pick<Request, 'session'>) =>
  request.session.demo ? demoOwner : localOwner;
/** Whose data a request works with: the owner's, or the demo's while the demo is open. */
export const Owner = createParamDecorator((_: unknown, context: ExecutionContext) =>
  ownerOf(context.switchToHttp().getRequest<Request>()),
);
