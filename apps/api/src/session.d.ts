import 'express-session';
declare module 'express-session' {
  interface SessionData {
    ownerId?: string;
    authenticatedAt?: number;
    /** The demo is open in this session. */
    demo?: boolean;
  }
}
