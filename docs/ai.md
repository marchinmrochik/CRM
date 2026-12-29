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

Only connection failures and interrupted work are repeated automatically. Everything else that would cost another request waits for the owner. A failure is stored as a code with a fixed text from `errors.ts`.

`GET ai/runs/:id` returns the state and the result. A result is never applied automatically. In the web app use `useAiTask` and `AiTaskStatus` from `components/ai-task.tsx`; `AiTaskStatus` needs a text that says how to do the work without AI.

### Add a task

1. Create `tasks/<name>.ts` with `defineAiTask`: id, input and output schema, prompt, limits and an optional `check`. The prompt returns only the data that the provider needs. `check` drops unusable items or throws `InvalidAnswer`.
2. Output objects are strict and every field is required; use `nullable()` for a missing value. Tuples, records and values without a type are refused, because providers do not accept them.
3. Register it in `tasks/index.ts` and add a fixture.
4. Add its title in `apps/web/lib/operations.ts`, its texts in the translations of the section, and an endpoint in the feature that calls `AiService.start`. Pass a `key` when repeated clicks must share one run; it is unique within the task.

### Add a provider

1. Add the id to `providerIds` and implement `AiProvider` in `providers/<id>.ts`. `status` is quick and spends no request. `generate` stops on `signal`, limits the output and throws `AiError` or `InvalidAnswer`.
2. Register it in `providers/index.ts` and add its name in `components/ai-task.tsx`.
3. Start child processes with `childEnvironment()`, never with `process.env`.

### Add a fixture

Add a function to `fixtures/` that builds one valid answer from the data of the prompt, always the same for the same data. Add a sample input to `tests/ai-runner.test.ts`.

The `fake` provider returns fixtures. It exists only with the database `jobhunt_e2e` or on a machine hosted by GitHub; the configuration and the setting refuse it anywhere else. Tests select it with the `ai.routing` setting. The model name simulates a failure: `unavailable`, `limit`, `timeout`, `refused`, `not-configured`, `invalid`, `invalid-once` (repaired by the second answer) or `slow` (waits until it is cancelled).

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
9. Record the supported CLI versions and check them before use.
10. A personal subscription serves its owner only. Requests of other people need an API key.
