# Development workflow

## One task

1. Read the task and the related rules. Start from a clean working tree on the current branch.
2. Work in a separate copy. Do not touch the running app or the personal database.
3. For a bug, write a failing test first.
4. Change only what the task needs.
5. Run the checks below on the final code.
6. Review the diff: correctness, missing states, security, private data, unnecessary code.
7. Update the rules if they changed.
8. Commit, then report what was checked and what was not.

## Checks

| Check                      | Command                                                                   | When                                      |
| -------------------------- | ------------------------------------------------------------------------- | ----------------------------------------- |
| Private data               | `node scripts/check-secrets.mjs --all`                                    | Always                                    |
| Formatting                 | `pnpm exec prettier --check <changed files>`                              | Always                                    |
| Lint, types, build         | `pnpm lint`, `pnpm typecheck`, `pnpm build`                               | Code changes                              |
| Unit and integration tests | `pnpm test:coverage`                                                      | Code changes                              |
| Browser scenarios          | `pnpm test:e2e`                                                           | Interface, API, worker or sign-in changes |
| Vulnerabilities            | `pnpm audit`                                                              | Dependency changes                        |
| Migration                  | Apply to an empty database and to the previous schema with synthetic rows | Schema changes                            |
| Visual check               | Desktop and 390 px screenshots from the test stack                        | Interface changes                         |

Coverage thresholds are not lowered to get a pass. Behaviour that depends on Windows, a microphone or a personal AI sign-in is checked by hand on the owner's computer and reported as such.

## Commits

- One task is one commit. A failing or half-finished task is not committed.
- Message: `type(scope): what changed`, for example `feat(applications): add quick entry`. Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `security`.
- Messages describe the change. They contain no task numbers, plans, progress, audit findings or personal data.
- Hooks stay enabled. No `--no-verify`.
- Commits that were pushed are not amended, rebased or overwritten.
- Push only when the owner asks.

## Dependencies

- Versions are exact and the lockfile is committed.
- A new version is at least seven days old, unless it fixes a vulnerability that affects the app.
- A major version is a separate change.
- A new package needs a reason, a licence check and a look at its maintenance.

## Documents

Git holds only what a developer must follow: how to run, check and change the code safely. Plans, tasks, progress, product ideas, audits, reviews, research, decision reasoning and screenshots stay in the ignored `private/` folder. `scripts/check-secrets.mjs` enforces the list of allowed documents.

Rules are written as present-tense statements about the current code, without task numbers, dates or future promises.

## Stop and ask

- The rules do not answer a question about behaviour.
- Two different attempts at the same problem failed.
- Real data would be deleted or changed.
- A paid service, new account or new destination for personal data would be needed.
- The working tree contains changes made by someone else.
