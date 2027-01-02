# JobHunt

A private job-search tool that runs on your own computer: vacancies and applications, tailored resumes with immutable PDF versions, statistics, a study plan with repetition, mock interviews, English practice and help before and after a real interview.

Next.js, NestJS, PostgreSQL, Redis, TypeScript.

## Start on Windows

Install once: [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Node.js 24 LTS](https://nodejs.org).

Double-click `start.cmd` in the project folder. It checks the programs, creates the private settings, installs and builds the app when its files changed, starts the database, applies migrations, starts the app and opens <http://127.0.0.1:43170>. The first start takes several minutes. If something is missing, the window stays open and says what to do. It asks before it installs pnpm, stops containers or erases anything.

| Double-click                   | Result                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `start.cmd`                    | Starts the app; if it already runs, only opens the browser                        |
| `stop.cmd`                     | Stops the app and its database containers; other programs and Docker stay         |
| `reset.cmd`                    | After one question saves a backup, erases everything and starts the app empty     |
| `scripts\show-password.cmd`    | Shows the password for signing in                                                 |
| `scripts\desktop-shortcut.cmd` | Creates a desktop shortcut                                                        |
| `scripts\autostart.cmd`        | Turns starting together with Windows on or off for the current user; off at first |

After an update of the project files, double-click `stop.cmd` and then `start.cmd`.

The app belongs to one folder: a second copy of the project refuses to use or erase the database of the first one.

## Demo and ready questions

- **Demo** in the menu shows the whole app by itself on an invented person and three vacancies. It uses its own data and prepared answers instead of AI, and erases them when it ends.
- **Questions** for a senior full stack developer in English and Russian come with the app (`apps/api/questions`) and are added at the start. A question that was deleted or changed never comes back.
- **More questions** from files in `storage/questions` are added at the next start. The format is the one of Preparation, Import and export. Git ignores this folder: put collections there whose licence does not allow them in a public repository.

## Where vacancies come from

- **Quick add** takes a link and the text of an advertisement on every page.
- **The browser button** from Settings, Browser button sends the page that is open in the browser to Quick add. It runs only when you click it.
- **New vacancies** reads one public feed of DOU and hides what your rules leave out. It is off until you turn it on in Applications, New vacancies.

## AI and voice

Both are optional; everything also works by hand.

- **AI** is chosen in Settings, AI: Claude Code or Codex with your own subscription, or an OpenAI key in `.env`. The page shows what is missing and which command fixes it. See [AI rules](docs/ai.md) for what is sent.
- **Voice answers** need a speech model of 80 or 250 MB. Settings, Voice downloads it after a click into `storage/models`. Speech is recognised in the browser and is never sent or saved.

## Single steps

For development and troubleshooting, in PowerShell. If Windows blocks the scripts, run `Set-ExecutionPolicy -Scope Process Bypass` in that window first.

```powershell
./scripts/db.ps1 start      # PostgreSQL; also status, logs, stop, restart, shell
./scripts/app.ps1 start     # API, worker and web from the last build; also status, stop
./scripts/db.ps1 reset      # erase the local app database and create an empty one
```

`reset` checks the settings and the project folder, lists what will be erased and asks for typed confirmation. PDF files in `storage/resumes` stay on disk but no longer appear in the app. Create and verify a [backup](docs/backup-restore.md) first if the data matters. A database created before the baseline migration cannot be updated and must be reset; `start.cmd` recognises it, saves a backup and offers the reset.

Logs of the app are in `storage/runtime`.

## Ports

All services listen on `127.0.0.1` only.

| Service                     | Port                  |
| --------------------------- | --------------------- |
| Web                         | 43170                 |
| API                         | 43171                 |
| Worker health               | 43172                 |
| PostgreSQL                  | 45432                 |
| Redis                       | 46379                 |
| Tests: database / web / API | 45442 / 43180 / 43181 |

## Checks

```powershell
pnpm test:images  # images for the test database and browser tests
pnpm verify       # private data, lint, types, build, tests with coverage, vulnerabilities
pnpm test:e2e     # browser scenarios
```

Tests use disposable databases and synthetic data. See [tests](tests/README.md).

## Development rules

Turn on the commit checks once per clone: `git config core.hooksPath .githooks`.

- [Workflow](docs/workflow.md): how a change is made, checked and committed
- [Architecture](docs/architecture.md): structure and boundaries
- [AI](docs/ai.md): how AI may be used and called
- [Data safety](docs/data-safety.md): what must never reach Git
- [Backup and restore](docs/backup-restore.md)
- [Security policy](SECURITY.md)

Documentation and code comments are in English. The interface supports English and Russian.
