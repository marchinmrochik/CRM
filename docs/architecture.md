# Architecture rules

## Structure

| Path                          | Responsibility                                                        |
| ----------------------------- | --------------------------------------------------------------------- |
| `apps/web`                    | Next.js interface. Presentation, navigation and forms only            |
| `apps/api/src`                | NestJS API: sign-in, validation, business rules, storage              |
| `apps/api/src/ai`             | AI tasks, providers, routing and test fixtures                        |
| `apps/api/src/preparation`    | Study catalog, questions, study plan and repetition                   |
| `apps/api/src/english`        | English practice: scenarios, own cards, checks                        |
| `apps/api/src/interview-help` | The page before a real interview and the notes after it               |
| `apps/api/src/speech`         | Files of speech recognition models                                    |
| `apps/api/src/worker.ts`      | Separate process for background work: PDF creation, AI calls, retries |
| `apps/api/prisma`             | Schema and migrations                                                 |
| `packages/analytics`          | Pure metric calculations shared by API and web                        |
| `scripts`                     | Local start, checks, backup                                           |
| `tests`                       | Unit, integration and browser tests                                   |

## Rules

- Business rules live in the API. The web app does not repeat them and has no database access.
- Every record belongs to an owner, and every query filters by owner. A controller gets the owner of a request from `@Owner()`: the person, or `demo` while the demo is open in the session. The demo has its own records, uses prepared AI answers (`demo/demo.provider.ts`) and may not change settings of the computer. Only the database function `erase_demo` may delete published resumes, and only those of the demo.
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
- Interface text exists in English and Russian.
- The interface never uses `alert` or `confirm` of the browser. Ask with `ask` from `components/confirm.tsx`, and name the action on its button.
- Lists offer only what the API accepts. The API sends the possible choices, for example `nextStatuses` of an application.
- Built-in study topics live in `preparation/catalog.data.ts`. Every start of the API adds the missing ones by key and changes nothing else, so a key is permanent and the owner's names, order and hidden entries stay.
- `preparation/starter.service.ts` fills the question bank from `apps/api/questions` and from `storage/questions`, which Git ignores. It remembers what it offered, so a changed or deleted question never comes back.
- Topics of a vacancy are found by `topicsInText` without AI. `GET preparation/demand` counts them in the owner's own vacancies.
- Only approved questions are used for studying. Select them with `planQuestions` from `preparation/study.service.ts`.

## Record changes

A vacancy is the advertisement of one application: both are created by `quick-entry.ts`, edited through the application and deleted together. Until the submission `editVacancy` changes the advertisement and its copy in `vacancySnapshot` at once; afterwards both stay. A company is only a shared name, and it disappears with its last vacancy. Notes, actions, interviews and contacts share their application revision. Adding a related record increments the revision. Updating or removing one requires a matching revision. The related change and its event commit together.

Deleting an application removes its dependent history, notes, actions, contacts and interviews by foreign key cascade. The runtime role cannot remove individual events. Deleting individual activities preserves their historical events. Resume artifacts and versions live independently and are never removed by application deletion. Editable application fields are separate from the original vacancy snapshot.

## Saving from the browser

`apps/web/lib/capture.ts` holds the script of a bookmark. It runs only on a click of the owner, reads only the open page and opens the app with the data after `#` in the address, which never reaches a server. On sites that forbid copying by programs it takes only the selected text. Any page can open such an address, so the data only fills the form of a new application, is bounded and never saves anything.

## Vacancy feed

- There is one feed: the public RSS of `jobs.dou.ua`, by category. It is off until the owner turns it on, and the worker then reads it every six hours from that fixed address, without redirects and without anything about the owner. Do not add scraping or sites that forbid it.
- `feed/feed.domain.ts` reads the titles and applies the rules of the owner. It uses no AI and never guesses work permission.
- `FeedItem` holds an advertisement until the owner takes it or passes it by with a reason. Taking it saves an ordinary application in preparation. A known vacancy is not offered again, at most 20 appear in a day, and items that the site has not shown for 60 days are deleted.
- The demo and test runs read `feed/feed.sample.ts` and never ask the site.

## Application statistics

The submission cohort includes submitted applications through the report time. Filters use inclusive UTC days, captured vacancy sources, channels and the actual submitted resume artifact. Weeks start on Monday UTC. Only weeks with submissions appear.

Each application contributes at most once per stage. Responded, interview, offer, accepted and rejected are answers; all of them except rejected are positive replies. Legacy in_progress and offer_received map to responded and offer. Interview requires its own status. Offer or accepted counts as an offer. No response, withdrawn and applied do not imply an answer. Current unresolved counts exclude accepted, rejected, withdrawn and no response. Reopening keeps prior observations. A correction supersedes the last status event for statistics and leaves both events in history. The submission itself stays intact.

A rate divides the stage count by all submissions in the selected group. An empty denominator has no rate. The interface shows only counts below five submissions. Median response time uses elapsed hours to the earliest valid answer after or at submission, averaged across the middle pair for even samples and displayed in days. Unanswered applications do not enter the median. Legacy manual observations are separate from status metrics. Detail previews show at most 50 rows. The full membership lists support inspection beyond that limit.

## Profile data

Profile JSON format 2 keeps ordered facts with stable identifiers and approval. Each work entry stores its role in the title and its company, partial dates, current employment, original context and ordered bullet points in the job object. Dates use a year or a year and month. Approved facts populate new drafts in profile order. Work text and context for drafts are derived by the API.

The API reads older employment facts as one bullet with the original identifier and preserves the entire free-form context. Reading does not write a revision. The next explicit save stores the structured fields. Profile edits leave draft snapshots untouched until the owner applies updates. Each update checks both revisions. A partial update keeps the old profile revision until all approved sources and contacts are reconciled. Removed evidence is dropped, changed mappings need confirmation and retained wording is checked against the new source. Published versions always keep their captured profile and PDF.

Generated resumes use one column of real text and embedded Noto Sans fonts. A bounded local reader compares the complete text in order before storage. It normalizes spacing, Unicode compatibility forms and nonbreaking hyphens. Opening the report and attaching a generated PDF recheck the checksum and text. An application draft may reference a prepared PDF. `application-packet.service.ts` prepares the resume and the letter of an application together and takes one approval for both; the worker attaches the finished PDF in the transaction that publishes it, unless the application was sent meanwhile. Only an explicit submission records the sent document. Submitted applications cannot replace it. Vacancy conditions are prompts for review and term matching is lexical, with no prediction of hiring outcomes.

## Studying

- The study plan is calculated, not stored: `preparation/plan.domain.ts` derives the work of a day from the plan, the answered questions and the current day in the owner's time zone, which is saved with the plan. These functions take the day as a parameter and never read the clock.
- Questions from AI are saved as drafts by `preparation/generation.service.ts`. The end of a batch, its questions and the next batch are written in one transaction, so a job is continued and never repeated.
- AI only proposes a grade for an answer. A repetition is recorded by the owner's choice, once, in `PlanService.answer`.
- `QuestionReview` holds what the owner remembers about a question and does not depend on the plan or its dates. Each repetition adds one `AnswerAttempt`; its number is unique for the question, so a repeated request records nothing. Changing the plan or the topics deletes neither.
- A mock interview (`preparation/mock.service.ts`) keeps every question and answer as a `MockTurn`. The server decides the topic, the number of questions and whether a follow-up is allowed; AI only words the question. Without AI the questions come from the owner's bank.
- Key points of an open question never leave the API before the interview ends.
- A review by AI changes neither the questions nor their repetition. The owner chooses what goes to study.

## Interview helper

- `InterviewBrief` stores examples by the identifiers of approved facts and bullet points. Their text always comes from the profile, so a removed fact disappears from the page.
- Suggestions of requirements and examples only compare words. They are shown until the owner saves the page for the first time.
- A review by AI belongs to the exact words that were sent. An edited question or answer has no review until the next one.
- Questions of a real interview enter the bank only by a button: as a draft with `applicationId`, or as another wording of a known question that has room.
- The status and the next action are offered and never changed by themselves.
- The task `message.read` reads a letter that the owner pasted. Every proposal needs an exact quote of the letter and is applied by the owner through the ordinary forms. There is no access to a mailbox.
- `interview-help/calendar.ts` writes one interview as an `.ics` file. There is no connection to a calendar.

## English

- A card is known by its permanent key. Built-in scenarios live in `english/english.data.ts`; personal ones are made each time from approved facts without contacts, so a removed fact removes its scenario. Only cards made by the owner store a text.
- Practice uses the same repetition as questions, but no plan and no target date.
- The task `english.review` judges only the language, and the reviews of technical answers never lower a grade for it. A mistake is shown only when its quote is in the answer. Cards are made only of mistakes that the owner marked.

## Voice

- Speech becomes text in the browser: `apps/web/speech/worker.ts` runs a Whisper model with WebAssembly. `speech/build.mjs` prepares the worker before every web build. Sound is kept only in the memory of the page; it is never sent, saved or logged.
- Models are listed in `apps/api/src/speech/speech.models.ts` with a fixed revision, size and hash of every file. They are downloaded into the ignored `storage/models` only after a click. A new model needs new hashes from its source.
- Only the voice screens listed in `next.config.ts` and the worker have headers for the microphone and WebAssembly. The browser keeps these permissions until another document is loaded, so these screens use the focused shell, where every link loads a full page.
- Questions are read aloud only with voices that the browser marks as local. The choice belongs to the browser, not to the data.

## Notifications

- `notifications/notification.domain.ts` decides what to show; it takes the time as a parameter. `sender.ts` only shows it, through `scripts/notify.ps1` on Windows. Tests use a sender that shows nothing.
- `SentNotification` is written before a message is shown, so a restart or a second worker does not repeat it.
- A message holds numbers only: no company, role, question or name.

## Web application

1. Every section and every opened record has its own address. Files in `apps/web/app` only connect an address to a page from `apps/web/features/<section>`.
2. A section keeps its pages, styles and list of pages in its feature folder, and its texts in `apps/web/lib/translations/<section>.ts`. Parts used by several sections live in `apps/web/components`, shared texts in `common.ts`.
3. Moving between pages uses links, not buttons.
4. An editor with unsaved input calls `useUnsavedChanges`. Links, Back, Forward, reload and closing are then covered. Code that leaves a page itself calls `useConfirmLeave` first.
5. A component file has at most 400 lines.
