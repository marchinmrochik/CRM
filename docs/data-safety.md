# Data safety

Treat this repository as public. Nothing that identifies the owner, opens an account or belongs to a real job search may be committed.

## Never in Git

| Data                                                                  | Where it lives instead                                      |
| --------------------------------------------------------------------- | ----------------------------------------------------------- |
| Passwords, session secrets, API keys, tokens, CLI sign-in files       | `.env`; the Claude Code and Codex home folders              |
| Resumes, cover letters, profile text, contacts                        | PostgreSQL and `storage/`                                   |
| Real vacancies, applications, notes, salaries, recruiter names        | PostgreSQL                                                  |
| Answers, interview transcripts, recordings                            | PostgreSQL; audio is not stored                             |
| Backups, exports, logs, browser traces                                | `backups/`, `exports/`, `storage/runtime/`, `test-results/` |
| Plans, tasks, progress, audits, reviews, research, decision reasoning | `private/`                                                  |
| Personal samples for AI checks                                        | `private/`                                                  |

All of these paths are ignored by `.gitignore` and excluded from Docker build contexts.

## Automatic checks

`scripts/check-secrets.mjs` reads the exact content that would be committed and blocks:

- private folders and file types: `.env*`, PDF and Word files, database dumps, recordings, browser traces, keys;
- known key and token formats, private keys and URLs that contain a password;
- real-looking email addresses and personal Windows paths;
- the exact value of every password, secret, key or token in the local `.env`;
- every personal term listed in the local `.private-terms`;
- files over 1 MB, unexpected binary files and screenshots;
- documents outside the allowed list: only rule documents and folder descriptions may be committed.

It prints the file, line and rule, never the value. It runs in three places:

| When               | Command                                       |
| ------------------ | --------------------------------------------- |
| Before each commit | `.githooks/pre-commit` checks staged files    |
| Before each push   | `.githooks/pre-push` checks all tracked files |
| In CI              | `node scripts/check-secrets.mjs --all`        |

Enable the hooks once per clone:

```powershell
git config core.hooksPath .githooks
```

## Personal terms

Create `.private-terms` in the repository root. It is ignored by Git. Put one term per line, at least four characters: full name in each spelling, phone number, private email, current employer.

```text
# lines starting with # are comments
Name Surname
+380000000000
```

## Rules for people and agents

1. Use synthetic data in code, tests, documents and screenshots: `example.com` addresses and invented people and companies.
2. Do not paste real vacancy or resume text into code, tests, documents, commit messages or issues.
3. Take screenshots only from the test stack. Never from the personal workspace.
4. Stage files by name and read `git diff --cached` before committing. Do not use `git add -f`.
5. Do not bypass the hooks with `--no-verify`. If a rule is wrong, fix the rule and add a test.
6. The comment `check-secrets: allow` skips pattern rules for one line of synthetic data. It never skips `.env` values or personal terms.
7. Never print `.env`, resolved Compose configuration or sign-in files.

## Limits

A new rule document must be added to the allowed list in the script on purpose.

The script knows formats, not meaning. It cannot recognise a real company in an ordinary sentence or text inside an image. Reviewing the diff remains necessary. On GitHub, also turn on secret scanning and push protection in the repository settings.

## If something leaks

1. Do not push. If the commit is local, remove the data and recreate that commit.
2. If it was pushed, treat the secret as compromised. Revoke or change it first; cleaning history does not undo exposure.
3. Local credentials: stop the app, replace the values in `.env`, update the database and Redis passwords, then sign in again.
4. Add the missed pattern to `scripts/check-secrets.mjs` with a test.
