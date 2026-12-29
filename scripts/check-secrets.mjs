// Blocks private files, credentials and personal data before they enter Git.
// Usage: node scripts/check-secrets.mjs [--staged | --all]
// Findings name the file, line and rule. Matched values are never printed.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const mode = process.argv[2] ?? '--staged';
if (!['--staged', '--all'].includes(mode)) {
  console.error('Usage: node scripts/check-secrets.mjs [--staged | --all]');
  process.exit(2);
}
const git = (...args) =>
  execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const root = git('rev-parse', '--show-toplevel').toString().trim();
process.chdir(root);

const MAX_BYTES = 1024 * 1024;
const forbiddenPaths = [
  [/(^|\/)\.env(\.(?!example$)[^/]*)?$/i, 'environment file'],
  [/^(storage|backups|exports|logs|tmp|temp|private|coverage|test-results)\//i, 'private folder'],
  [/(^|\/)(\.claude|\.codex|\.agents)\//i, 'local agent state'],
  [/(^|\/)(auth|credentials?|secrets?|cookies|storage-?state)\.json$/i, 'credential file'],
  [/\.(pem|key|p12|pfx|jks|keystore|ppk)$/i, 'key material'],
  [/\.(pdf|docx?|odt|rtf|xlsx?)$/i, 'personal document'],
  [/\.(dump|sql\.gz|sqlite3?|db|bak)$/i, 'database copy'],
  [/\.(har|webm|wav|mp3|m4a|ogg|log)$/i, 'recording or log'],
  [/(^|\/)trace\.zip$/i, 'browser trace'],
];
// Only rules and folder descriptions are public. Plans, progress, audits and research stay in private/.
const allowedDocuments =
  /^((README|SECURITY|AGENTS|CLAUDE)\.md|docs\/(ai|architecture|backup-restore|data-safety|workflow)\.md|(apps|packages|tests)\/([^/]+\/)*README\.md)$/;
const isDocument = (file) => /^docs\//.test(file) || /\.(md|mdx|markdown|rst|adoc)$/i.test(file);
const contentRules = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\bsk-(ant-|proj-)?[A-Za-z0-9_-]{20,}/, 'AI provider key'],
  [/\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/, 'GitHub token'],
  [/\b(AKIA|ASIA)[0-9A-Z]{16}\b/, 'AWS key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google key'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/\b\d{8,10}:AA[A-Za-z0-9_-]{32,}/, 'Telegram bot token'],
  [/\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\./, 'session token'],
  [
    /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@$'"`{}<>]{1,80}:[^\s:/@$'"`{}<>]{6,200}@/i,
    'URL with a password',
  ],
  [/\b[A-Z]:\\+Users\\+(?!<|%|\$|Public\b)[^\\\s"'`]+/, 'personal Windows path'],
];
const emailPattern =
  /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,6}\.[A-Za-z]{2,24}/g;
const safeEmail =
  /@(([a-z0-9-]+\.)*example\.(com|org|net)|([a-z0-9-]+\.)*(test|invalid|localhost)|users\.noreply\.github\.com)$/i;
const generated = /^(pnpm-lock\.yaml|apps\/api\/assets\/fonts\/)/;

// Exact values from this machine: every secret in .env and every personal term listed by the owner.
function privateValues() {
  const values = [];
  if (existsSync('.env'))
    for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
      const match = /^([A-Z0-9_]*(?:PASSWORD|SECRET|KEY|TOKEN)[A-Z0-9_]*)=(.+)$/.exec(line);
      const value = match?.[2].trim().replace(/^(['"])(.*)\1$/, '$2');
      if (value && value.length >= 12 && !value.startsWith('replace_with_'))
        values.push([value, `value of ${match[1]} from .env`]);
    }
  if (existsSync('.private-terms'))
    for (const line of readFileSync('.private-terms', 'utf8').split(/\r?\n/)) {
      const term = line.trim();
      if (term.length >= 4 && !term.startsWith('#')) values.push([term, 'personal term']);
    }
  return values.map(([value, rule]) => [value.toLowerCase(), rule]);
}

const list = (
  mode === '--all'
    ? git('ls-files', '-z')
    : git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
)
  .toString()
  .split('\0')
  .filter(Boolean);
const personal = privateValues();
const findings = [];
for (const file of list) {
  for (const [pattern, rule] of forbiddenPaths)
    if (pattern.test(file)) findings.push(`${file}: ${rule} must stay out of Git`);
  if (isDocument(file) && !allowedDocuments.test(file))
    findings.push(`${file}: not on the list of allowed documents, keep it in private/`);
  const lowerName = file.toLowerCase();
  for (const [value, rule] of personal)
    if (lowerName.includes(value)) findings.push(`(file name): ${rule}`);
  // The index is checked, not the working tree: this is exactly what the commit will contain.
  const bytes = git('show', `:${file}`);
  if (generated.test(file)) continue;
  if (bytes.length > MAX_BYTES) {
    findings.push(`${file}: larger than 1 MB`);
    continue;
  }
  if (bytes.subarray(0, 8000).includes(0)) {
    if (!/^apps\/[^/]+\/(public|app|assets)\/.+\.(ico|png|svg|webp|woff2)$/i.test(file))
      findings.push(`${file}: unexpected binary file`);
    continue;
  }
  bytes
    .toString('utf8')
    .split('\n')
    .forEach((line, index) => {
      const at = `${file}:${index + 1}`;
      const lower = line.toLowerCase();
      for (const [value, rule] of personal)
        if (lower.includes(value)) findings.push(`${at}: ${rule}`);
      // Test inputs and documentation of a rule can opt out on the same line, except for real values.
      if (line.includes('check-secrets: allow')) return;
      for (const [pattern, rule] of contentRules)
        if (pattern.test(line)) findings.push(`${at}: ${rule}`);
      for (const email of line.match(emailPattern) ?? [])
        if (!safeEmail.test(email)) findings.push(`${at}: real-looking email address`);
    });
}
if (findings.length) {
  console.error(`Blocked: ${findings.length} finding(s). Values are not shown.`);
  for (const finding of [...new Set(findings)]) console.error(`  ${finding}`);
  console.error(`Rules and fixes: ${join('docs', 'data-safety.md')}`);
  process.exit(1);
}
console.log(`Data safety check passed: ${list.length} file(s), ${mode.slice(2)}.`);
