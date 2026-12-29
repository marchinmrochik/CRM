# AI rules

## Contract

1. A feature requests a task, not a provider. A task has an input schema, an output schema, a prompt and a time limit.
2. Providers are interchangeable adapters. Adding or removing one does not change features, prompts or saved data.
3. The app stays usable without AI.
4. AI output is untrusted. It passes schema validation and domain checks, and the owner confirms it before it changes anything.
5. AI never adds facts to a resume. Employers, dates, numbers and technologies must exist in the approved profile.
6. Automated tests use fake providers. They never call a real or paid AI.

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
