# AI rules

## Contract

1. A feature requests a task, not a provider. A task has an input schema, an output schema, a prompt and a time limit.
2. Providers are interchangeable adapters. Adding or removing one does not change features, prompts or saved data.
3. The app stays usable without AI.
4. AI output is untrusted. It passes schema validation and domain checks, and the owner confirms it before it changes anything.
5. AI never adds facts to a resume. Employers, dates, numbers and technologies must exist in the approved profile.
6. Automated tests use fake providers. They never call a real or paid AI.

## How a task runs

The code is in `apps/api/src/ai`. A feature endpoint prepares the input and calls `AiService.start`. The input is stored in PostgreSQL with an operation run; Redis carries only the run id. The worker calls `runAiTask`, which:

1. validates the input and shortens long text; the text itself says that a part is missing, and the owner sees how much was read;
2. hides contact details in everything a task sends: the values from the profile and any links, email addresses and phone numbers. Placeholders such as `[contact-1]` go out instead, and the original text is put back into the answer before it is checked. This is `redaction.ts`; tasks do nothing for it;
3. chooses the provider from the `ai.routing` setting: route of the task, then the route for all tasks, then `AI_PROVIDER` from the environment;
4. validates the answer by schema and by the domain check, and asks once more with the reason when it is rejected;
5. stops at the time limit of the task and refuses oversized answers;
6. uses the fallback provider for a missing sign-in, a usage limit, a timeout or an invalid answer: by itself with the rule `automatic`, after the owner's click with `ask`. The click names the provider. If the setting no longer has it as the fallback, nothing is sent.

When a stored route no longer fits, for example after a provider was removed, valid parts stay and the rest is off; it never uses the provider from the environment. `GET settings/ai.routing` then returns `valid: false`. A migration that renames a task renames its route too.

Only connection failures and interrupted work are repeated automatically. Everything else that would cost another request waits for the owner. After a used-up limit the owner can let the run wait: it is repeated every hour until the limit opens, and can be cancelled. A failure is stored as a code with a fixed text from `errors.ts`.

A provider reports the tokens of every request through `onUsage`. The sum is stored with a finished run, and `GET ai/usage` adds it up by task.

`GET ai/runs/:id` returns the state and the result, `GET ai/runs?task=&targetId=` the latest run for a record. A result is never applied automatically.

In the web app use `components/ai-task.tsx`:

- `useAiTask(task, targetId, { onFinish })` finds the latest run by itself, also after a reload. `targetId` is the value given to `AiService.start`, or null. Read the result from `run.result`; do not request the run again.
- `start(path, body)` returns the run, or null when the server refused it. It never rejects.
- `onFinish` is called once when a run that the page saw waiting or running ends; check `run.status`. It is not called for a run that had ended before the page was opened, nor when `start` returns a shared run that has already ended.
- `AiTaskStatus` shows progress, errors including those of `start`, retry and cancel. It needs a text that says how to do the work without AI.

### Resume import

The signed-in profile editor reads one PDF up to 5 MB in memory. An isolated worker checks structure and active content before local text extraction. It uses the bundled PDF.js parser in unpdf with a time and memory limit. Encrypted files, unreadable scans and documents over 100 pages or 60,000 characters require a different copy. The import endpoint does not store the PDF.

The original text and detected contact fields stay in the local preview. The proposed AI input starts at a recognized resume section. A local filter removes detected contact lines. Recognition is heuristic. Review the text, remove private lines and confirm before using AI. Each edit clears consent. Unknown layouts support manual copying. The API filters the reviewed text again before creating a `resume.import` operation. The operation stores this reviewed input and its result.

Only suggestions with matching source excerpts can be added. New facts start unapproved. Filling empty contact fields or adding selected facts changes the editor only. Saving the profile is a separate action.

### Cover letters

The owner can write a letter without a provider. After a click next to the note about what is sent, or after a confirmation, the letter.draft task uses the captured vacancy title, company and description, requested language and approved profile text. It excludes application notes, prior letters and contact fields. The worker checks both revisions. Suggestions remain separate until the owner chooses to edit one. Saving checks the text against the current approved profile and asks the owner to confirm unmatched claims. Naming the company of the application is not a claim. Later changes to that profile do not rewrite saved letters. The application export includes the saved text and language. As with other AI tasks, the operation history stores the input and the suggestion until the application is deleted.

### Tailored resumes

The API compares the proposal and every saved draft against approved evidence. Each block uses its own source. The headline can use the approved profile. The checks recognize date and number formats, common technology and degree aliases, and employer names in work history and known phrases. A field shows up to ten unmatched claims per check. The check cannot establish meaning, recognize every name or detect all unsupported claims. Review every change. Unresolved matches prevent queuing, rendering and publishing a PDF.

A vacancy creates a draft from the current approved profile. With consent the worker runs `resume.tailor` on its captured vacancy title, description and approved evidence blocks. The profile contact fields, unapproved facts and other applications are excluded. The worker checks draft and profile revisions before calling a provider.

A proposed headline and each ordered block cite one fact. The API keeps the source title and context, accepts other wording, lists its words that are new compared with the fact, and checks exact vacancy quotes and evidence references separately. Wording that adds an unmatched claim is replaced by the text of the fact. Invalid entries contribute to the skipped count. Missing evidence stays in the requirement list. These checks cannot verify meaning. Review the cited source before saving a proposal. Accept or reject each change, including omissions and requirements, or select all at once. Decisions are saved with the operation. With a partial selection only accepted changes are applied. Saving checks the draft revision. Edit the resulting draft to revise the wording manually. PDF publication requires separate approval.

### Add a task

1. Create `tasks/<name>.ts` with `defineAiTask`: id, input and output schema, prompt, limits and an optional `check`. The prompt returns only the data that the provider needs. `check` drops unusable items or throws `InvalidAnswer`.
2. Output objects are strict and every field is required; use `nullable()` for a missing value. Tuples, records and values without a type are refused, because providers do not accept them.
3. Register it in `tasks/index.ts` and add a fixture.
4. Add its title in `apps/web/lib/operations.ts`, its texts in the translations of the section, and an endpoint in the feature that calls `AiService.start`. Pass `targetId` so that the web app finds the run again, and a `key` when repeated clicks must share one run; it is unique within the task.

### Add a provider

The recommended models of each program are in `apps/web/lib/ai-settings.ts`. Use only names that always mean the current model.

1. Add the id and the name for the owner to `providerNames` in `provider.ts` and implement `AiProvider` in `providers/<id>.ts`. `status` is quick and spends no request. `generate` stops on `signal`, limits the output and throws `AiError` or `InvalidAnswer`.
2. Register it in `providers/index.ts`. The web app gets the name from the API and needs no change.
3. Start child processes with `childEnvironment()`, never with `process.env`.

4. The settings screen shows the state, the version and the next step of a provider. Add its texts to `apps/web/lib/ai-settings.ts`.

### Add a fixture

Add a function to `fixtures/` that builds one valid answer from the data of the prompt, always the same for the same data. Add a sample input to `tests/ai-runner.test.ts`.

The `fake` provider returns fixtures. It exists only with the database `jobhunt_e2e` or on a machine hosted by GitHub; the configuration and the setting refuse it anywhere else. Tests select it with the `ai.routing` setting. A test run looks for command-line programs nowhere, so they are always missing there; `tests/fake-cli.mjs` stands in for them in unit tests. The model name simulates a failure: `unavailable`, `limit`, `timeout`, `refused`, `not-configured`, `invalid`, `invalid-once` (repaired by the second answer) or `slow` (waits until it is cancelled).

## Data

- Send only the text one task needs.
- Never send name, email, phone, address or personal links.
- Never log prompts or answers. Store results in PostgreSQL only.

## Command-line providers

1. Pass the prompt through standard input, never as an argument.
2. Start the resolved executable without a shell.
3. Use a new empty working directory outside the repository.
4. Pass an allowlist of environment variables. Database, session and owner credentials are never included. Remove provider API keys when the subscription sign-in is meant.
5. Turn off tools that read files, run commands or browse. Vacancy text is untrusted and may contain instructions. If the tools cannot be turned off, refuse to run.
6. Do not save sessions on disk.
7. Limit time and output size. On timeout stop the whole process tree.
8. Check the error flag before the answer, and require the structured result.
9. Do not trust a version number. Each installed version and each chosen model sends its first request to a stand-in server on this computer (`stand-in.ts`), and the adapter reads which tools it offers to the model. A tool outside the short list of harmless ones, or no request at all, means that the program is not used.
10. A personal subscription serves its owner only. Requests of other people need an API key.

The code is in `providers/cli`. `cli-provider.ts` holds everything about safety, the adapters only their arguments and the form of the answer. The worker looks again every ten minutes at a program that cannot work, and at once after _Check connection_, so an installation or a sign-in needs no restart.
