# Architecture rules

## Structure

| Path                       | Responsibility                                                        |
| -------------------------- | --------------------------------------------------------------------- |
| `apps/web`                 | Next.js interface. Presentation, navigation and forms only            |
| `apps/api/src`             | NestJS API: sign-in, validation, business rules, storage              |
| `apps/api/src/ai`          | AI tasks, providers, routing and test fixtures                        |
| `apps/api/src/preparation` | Study catalog, questions, study plan and repetition                   |
| `apps/api/src/worker.ts`   | Separate process for background work: PDF creation, AI calls, retries |
| `apps/api/prisma`          | Schema and migrations                                                 |
| `packages/analytics`       | Pure metric calculations shared by API and web                        |
| `scripts`                  | Local start, checks, backup                                           |
| `tests`                    | Unit, integration and browser tests                                   |

## Rules

- Business rules live in the API. The web app does not repeat them and has no database access.
- Every record belongs to an owner, and every query filters by owner.
- Input is validated with a schema at the API boundary, whatever the interface already checked.
- A state change and its history event are written in one transaction. Edits that can conflict carry a revision number.
- A submitted application keeps the vacancy text and the exact PDF that were sent.
- Work that can be slow or fail runs in the worker as an operation with attempts, a time limit and a safe error code. PostgreSQL is the source of truth; Redis only transports work.
- Only the worker calls AI. See [AI rules](ai.md).
- Owner settings are rows of `Setting`, one per key. The schema of a key lives in `settings.service.ts` and provides the defaults. Changes carry a version. Credentials are not settings; they stay in `.env`.
- Listeners bind to `127.0.0.1`. Host ports are fixed in the [README](../README.md#ports); 3000, 5000, 8000 and default database ports are not used.
- The application uses a restricted database role. Migrations use a separate administrative connection.
- Logs contain identifiers and error codes, never personal text or credentials.
- Prisma models are not returned as a public contract by new endpoints.
- Interface text exists in English, Russian and Ukrainian.
- Built-in study topics live in `preparation/catalog.data.ts`. Every start of the API adds the missing ones by key and changes nothing else, so a key is permanent and the owner's names, order and hidden entries stay.
- Only approved questions are used for studying. Select them with `planQuestions` from `preparation/study.service.ts`.
- The profile is structured data; its schema is `profile.domain.ts`. What the owner saves there is confirmed. Every entry keeps its identifier, and drafts and evidence refer to it. Text of an uploaded resume becomes profile data only when the owner saves the form.
- Published resume versions are never rewritten. `resume.published.ts` reads their older form.
- Uploaded PDF files are opened only in `pdf-validation.ts` and `pdf-text.ts`, in a thread with limited memory and time.
1. Business rules live in the API. The web app does not repeat them and has no database access.
2. Every record belongs to an owner, and every query filters by owner.
3. Input is validated with a schema at the API boundary, whatever the interface already checked.
4. A state change and its history event are written in one transaction. Edits that can conflict carry a revision number.
5. A submitted application keeps the vacancy text and the exact PDF that were sent.
6. Work that can be slow or fail runs in the worker as an operation with attempts, a time limit and a safe error code. PostgreSQL is the source of truth; Redis only transports work.
7. Only the worker calls AI. See [AI rules](ai.md).
8. Owner settings are rows of `Setting`, one per key. The schema of a key lives in `settings.service.ts` and provides the defaults. Changes carry a version. Credentials are not settings; they stay in `.env`.
9. Listeners bind to `127.0.0.1`. Host ports are fixed in the [README](../README.md#ports); 3000, 5000, 8000 and default database ports are not used.
10. The application uses a restricted database role. Migrations use a separate administrative connection.
11. Logs contain identifiers and error codes, never personal text or credentials.
12. Prisma models are not returned as a public contract by new endpoints.
13. Interface text exists in English, Russian and Ukrainian.
14. Built-in study topics live in `preparation/catalog.data.ts`. Every start of the API adds the missing ones by key and changes nothing else, so a key is permanent and the owner's names, order and hidden entries stay.
15. Only approved questions are used for studying. Select them with `planQuestions` from `preparation/study.service.ts`.

## Record changes

Companies and vacancies have independent revisions. Notes, actions, interviews and contacts share their application revision. Adding a related record increments the revision. Updating or removing one requires a matching revision. The related change and its event commit together.

Deleting an application removes its dependent history, notes, actions, contacts and interviews by foreign key cascade. The runtime role cannot remove individual events. Deleting individual activities preserves their historical events. A referenced company or vacancy cannot be deleted. Resume artifacts and versions live independently and are never removed by application deletion. Editable application fields are separate from the original vacancy snapshot.

## Application statistics

The submission cohort includes submitted applications through the report time. Filters use inclusive UTC days, captured vacancy sources and the actual submitted resume artifact. Weeks start on Monday UTC. Only weeks with submissions appear.

Each application contributes at most once per stage. Responded, interview, offer, accepted and rejected are answers. Legacy in_progress and offer_received map to responded and offer. Interview requires its own status. Offer or accepted counts as an offer. No response, withdrawn and applied do not imply an answer. Current unresolved counts exclude accepted, rejected, withdrawn and no response. Reopening keeps prior observations. A correction supersedes the last status event for statistics and leaves both events in history. The submission itself stays intact.

A rate divides the stage count by all submissions in the selected group. An empty denominator has no rate. The interface shows only counts below five submissions. Median response time uses elapsed hours to the earliest valid answer after or at submission, averaged across the middle pair for even samples and displayed in days. Unanswered applications do not enter the median. Legacy manual observations are separate from status metrics. Detail previews show at most 50 rows. The full membership lists support inspection beyond that limit.

## Profile data

Profile JSON format 2 keeps ordered facts with stable identifiers and approval. Each work entry stores its role in the title and its company, partial dates, current employment, original context and ordered bullet points in the job object. Dates use a year or a year and month. Approved facts populate new drafts in profile order. Work text and context for drafts are derived by the API.

The API reads older employment facts as one bullet with the original identifier and preserves the entire free-form context. Reading does not write a revision. The next explicit save stores the structured fields. Profile edits leave draft snapshots untouched until the owner applies updates. Each update checks both revisions. A partial update keeps the old profile revision until all approved sources and contacts are reconciled. Removed evidence is dropped, changed mappings need confirmation and retained wording is checked against the new source. Published versions always keep their captured profile and PDF.

Generated resumes use one column of real text and embedded Noto Sans fonts. A bounded local reader compares the complete text in order before storage. It normalizes spacing, Unicode compatibility forms and nonbreaking hyphens. Opening the report and attaching a generated PDF recheck the checksum and text. An application draft may reference a prepared PDF. Only an explicit submission records the sent document. Submitted applications cannot replace it. Vacancy conditions are prompts for review and term matching is lexical, with no prediction of hiring outcomes.
16. The study plan is calculated, not stored: `preparation/plan.domain.ts` derives the work of a day from the plan, the answered questions and the current day in the owner's time zone, which is saved with the plan. These functions take the day as a parameter and never read the clock.
17. `QuestionReview` holds what the owner remembers about a question and does not depend on the plan or its dates. Each repetition adds one `AnswerAttempt`; its number is unique for the question, so a repeated request records nothing. Changing the plan or the topics deletes neither.

## Web application

1. Every section and every opened record has its own address. Files in `apps/web/app` only connect an address to a page from `apps/web/features/<section>`.
2. A section keeps its pages, styles and list of pages in its feature folder, and its texts in `apps/web/lib/translations/<section>.ts`. Parts used by several sections live in `apps/web/components`, shared texts in `common.ts`.
3. Moving between pages uses links, not buttons.
4. An editor with unsaved input calls `useUnsavedChanges`. Links, Back, Forward, reload and closing are then covered. Code that leaves a page itself calls `useConfirmLeave` first.
5. A component file has at most 400 lines.
