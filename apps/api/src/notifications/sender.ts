import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';
import { childEnvironment } from '../ai/child-environment';
import { settings, testRun } from '../config';
import { OperationError } from '../operation-error';

export interface Message {
  body: string;
  path: string;
  /** A newer message with the same tag replaces the older one in the notification centre. */
  tag: string;
}
export interface Sender {
  supported: boolean;
  send: (message: Message) => Promise<void>;
}
const failures: Record<string, string> = {
  NOTIFICATIONS_OFF:
    'Windows notifications are turned off for this app. Allow them in Windows settings, System, Notifications.',
  NOTIFICATION_FAILED: 'Windows did not show the notification. Restart the app and try again.',
};
const failure = (code: keyof typeof failures) => new OperationError(code, failures[code]);

export const windowsSender: Sender = {
  supported: true,
  send: ({ body, path, tag }) =>
    new Promise((accept, reject) => {
      const child = execFile(
        // Only Windows PowerShell can reach the notification classes without extra packages.
        join(
          process.env.SystemRoot ?? 'C:\\Windows',
          'System32\\WindowsPowerShell\\v1.0\\powershell.exe',
        ),
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          resolve(__dirname, '../../../../scripts/notify.ps1'),
        ],
        { env: childEnvironment(), windowsHide: true, timeout: 20000, maxBuffer: 4096 },
        (error, stdout) => {
          if (!error) accept();
          else
            reject(failure(stdout.includes('OFF') ? 'NOTIFICATIONS_OFF' : 'NOTIFICATION_FAILED'));
        },
      );
      child.stdin?.on('error', () => {});
      child.stdin?.end(
        JSON.stringify({ title: 'Job Search OS', body, url: settings.WEB_ORIGIN + path, tag }),
      );
    }),
};
const unsupported: Sender = {
  supported: false,
  send: () => Promise.reject(failure('NOTIFICATION_FAILED')),
};
/** Tests must not open windows on the computer that runs them. */
const silent: Sender = { supported: true, send: () => Promise.resolve() };
export const systemSender = testRun
  ? silent
  : process.platform === 'win32'
    ? windowsSender
    : unsupported;
