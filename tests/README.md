# Test strategy

## Commands

```powershell
pnpm install --frozen-lockfile
pnpm db:generate
pnpm exec playwright install chromium
# Build once, and again after API/schema/UI changes:
pnpm test:images
pnpm test:unit
pnpm test
pnpm test:coverage
pnpm test:e2e
# Run measured unit/integration checks, then browsers:
pnpm test:all
```

`pnpm test:images` builds `jobhunt-crm-e2e-api` and `jobhunt-crm-e2e-web` from `compose.e2e.yaml`. `pnpm test`, `pnpm test:coverage` and `pnpm test:e2e` use only these images, so building tests never replaces the images of the owner's app.

Unit tests need no running database or Redis. Configuration-dependent modules still require valid local configuration as described in the root README. Tests do not use real provider requests or AI API keys.

`scripts/test.mjs` creates the separate `jobhunt-crm-tests` Compose project, temporary PostgreSQL database `jobhunt_e2e` on port 45442 and a UUID PDF directory under ignored `storage/`. No test worker can steal integration-test operation claims. The personal worker stays running. The runner validates its storage path before cleanup and removes only its named resources.

Browser tests use `jobhunt-crm-e2e`, web/API 43180/43181, database port 45442 and separate PDF storage. Run the suites sequentially because they share the reserved test database port. Do not run two instances of a runner concurrently. Direct local integration/browser execution against personal data is guarded. CI uses its existing disposable database rather than requiring locally built Docker images.

`tests/e2e/sign-in.setup.ts` checks sign-in once per run and saves the session to the ignored `test-results/.auth/storage-state.json`. Every other browser scenario starts signed in with it. A scenario that signs in, signs out or expires a session starts with an empty `storageState` and uses its own session, so the shared one stays valid. Scenarios import `test` from `tests/e2e/fixtures.ts`, which waits for the next minute when a request limit of the API is nearly used up.

## Backup drill

Run `node scripts/test-backup.mjs` with the pinned PostgreSQL image available locally. It uses a fresh container with networking disabled and an OS temporary folder. The drill compares restored rows and PDF hashes, injects a full disk error and checks corruption, interruption and retention. It reads no application configuration.

## Behavior matrix

- **CRM:** transition matrix, input bounds, ownership, snapshots, revisions, notes, follow-ups, interviews and browser submission journey.
- **Resumes:** approved facts, evidence mapping, diffs, PDF bounds/text extraction, immutable versions, lineage, publication and actual submitted artifacts.
- **AI:** provider errors, repair, time and size limits, shortening, routing and fallback, privacy filtering, child process environment, suggestion approval, use without AI.
- **Operations:** claims, leases, retries, stale-attempt fencing, actual worker automatic/manual recovery and visible failure history.
- **Analytics:** known-answer milestones/timing/denominators, attribution, corrections, owner boundaries and report/export parity.
- **Today:** query ownership/time limits, loading/empty/error/populated states, action callbacks and persisted follow-up API response.
- **Navigation:** direct links, reload, Back/Forward, opened records, not-found pages, unsaved changes, keyboard and mobile menu.
- **Questions and answers with AI:** batches, pause, cancel, usage limit, repeats in other words, an answer saved before its check, and the owner's final grade.
- **Mock interview:** question limit and time, one follow-up in a row, pause, a late AI question, no key points before the end, questions without AI, review and chosen questions to study.
- **Ready questions and demo:** every question of the project, one offer of each question, files that cannot be read, prepared answers under the usual checks, separate data and its removal, the whole tour in a browser.
- **Whole path:** `zy-journey.spec.ts` goes from a pasted vacancy to statistics by the interface only, and by hand in Russian at 390 px. It fails on console errors, refused requests and English texts. `zz-accessibility.spec.ts` runs axe on every section, `zz-api-boundaries.spec.ts` calls every address without a session.
- **Command-line AI:** missing program, sign-in, limits, unusable and oversized answers, dangerous tools, stopped child processes, no private text in arguments or environment, batch files of npm.
- **Interview helper:** requirements in three languages, approved examples without contacts, printing without cut text, entry by keyboard, reviews of changed words, drafts and other wordings.
- **English:** approved facts without contacts, levels, one record per repetition, dropped quotes, repeated mistakes, cards by choice, feedback separate from technical grades.
- **Voice:** download by a click, a wrong checksum, a cut file, stop and continue, silence, a refused microphone, offline voices only, strict headers on every other screen. Real recognition and real voices are checked by hand.
- **Notifications:** interval, quiet hours across midnight and clock changes, one summary after a pause, two workers, a refused message, no private text.
- **Preparation:** repeated catalog fill, owner boundaries, choice from several directions, one to three wordings, bulk changes, duplicates, file validation, consent for a partial import and export round trip.
- **Shared UI:** labels, pending form state, duplicate-click prevention, retained input after error, reset on success, language persistence, dialogs and mobile width.
- **Localization:** EN/RU/UK placeholders, interpolation, dates, statuses, event labels and preservation of personal wording.
- **Leak prevention:** private paths, key formats, `.env` values, personal terms, staged content, long lines and output without values.
- **Security/export:** private feature access, logout, CSRF/origin headers, invalid filters/uploads, safe health output, CSV formula neutralization and quote escaping.
- **Windows scripts:** first and repeated start, stop, missing programs, occupied ports, older databases, reset protection and shortcuts, with fake Docker and pnpm in a temporary copy; skipped without PowerShell.

## Coverage reports and limits

`pnpm test:coverage` generates ignored `coverage/index.html` and `coverage/coverage-summary.json`. CI uploads the report. Overall thresholds and stricter lifecycle/AI/transport/analytics thresholds fail the command on regressions.

The V8 report includes all API source files, web library modules, shared UI, locale, unsaved-changes and Today components and the analytics package. Generated Prisma files and declarations are excluded. Full feature screens are exercised by Playwright rather than included in the component-unit percentage. API bootstrap and worker processes run in separate containers during E2E; that execution is not merged into Vitest percentages. Zero unit coverage for an entry point does not mean no E2E test; a passing E2E scenario does not prove every branch was executed.

## Failure handling and privacy

- Mock providers in memory; never call paid AI from tests or seed personal data.
- Keep fixtures synthetic and uniquely scoped. Do not commit private PDFs, credentials, provider dumps or traces.
- Respect production login limits. The API allows 10 sign-in attempts a minute, so scenarios reuse the shared session; limits are not weakened for tests.
- Do not lower thresholds or refresh snapshots merely to hide a failure.
- Cleanup runs after startup, migration and test failures. After a hard process kill, stop only the named test project; never delete owner volumes.
- Report only results of the current run.
