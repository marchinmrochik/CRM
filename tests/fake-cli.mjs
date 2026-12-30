// Stands in for Claude Code and Codex in tests. The behaviour comes from plan.json next to it, and
// everything it received goes to calls.jsonl.
import { spawn } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setInterval } from 'node:timers';
import { fileURLToPath } from 'node:url';

const home = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const plan = JSON.parse(readFileSync(join(home, 'plan.json'), 'utf8'));
const claude = plan.program === 'claude';
const base = claude
  ? process.env.ANTHROPIC_BASE_URL
  : args
      .find((arg) => arg.startsWith('openai_base_url='))
      ?.split('"')[1]
      .replace('/v1', '');
const signIn = claude ? args[0] === 'auth' : args[0] === 'login';
let input = '';
if (!signIn && args[0] !== '--version') for await (const chunk of process.stdin) input += chunk;
appendFileSync(
  join(home, 'calls.jsonl'),
  JSON.stringify({
    kind: args[0] === '--version' ? 'version' : signIn ? 'sign-in' : base ? 'check' : 'request',
    args,
    input,
    env: process.env,
    cwd: process.cwd(),
    files: Object.fromEntries(readdirSync('.').map((name) => [name, readFileSync(name, 'utf8')])),
  }) + '\n',
);
const event = (value) => console.log(JSON.stringify(value));

if (args[0] === '--version') {
  console.log(plan.version ?? '9.8.7');
} else if (signIn) {
  if (claude) event({ loggedIn: plan.signedIn });
  process.exitCode = plan.signedIn ? 0 : 1;
} else if (base) {
  if (plan.rejectsArguments) {
    console.error('error: unknown option');
    process.exitCode = 1;
  } else {
    await fetch(claude ? `${base}/v1/messages` : `${base}/v1/responses`, {
      method: 'POST',
      body: JSON.stringify(plan.request),
    });
  }
} else if (plan.answer === 'hang') {
  // A program of a program: stopping only the first one would leave it running.
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  appendFileSync(join(home, 'pids'), `${process.pid} ${child.pid}`);
  setInterval(() => {}, 1000);
} else if (plan.answer === 'huge') {
  const line = 'x'.repeat(100000);
  for (let i = 0; i < 50; i++) console.log(line);
  setInterval(() => {}, 1000);
} else {
  if (plan.stderr) console.error(plan.stderr);
  if (plan.stdout) console.log(plan.stdout);
  process.exitCode = plan.code ?? 0;
}
