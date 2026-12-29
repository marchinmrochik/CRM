# JobHunt

A private job-search tool that runs on your own computer: vacancies and applications, tailored resumes with immutable PDF versions, interviews and follow-ups, statistics.

Next.js, NestJS, PostgreSQL, Redis, TypeScript.

## Start on Windows

Prerequisites: Docker Desktop, Node.js 24, pnpm 11.21.0, PowerShell 5.1 or newer.

First run:

```powershell
git config core.hooksPath .githooks
./scripts/db.ps1 init
node scripts/configure-app.mjs
./scripts/db.ps1 start
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:migrate
node scripts/runtime-role.mjs
docker compose --profile app up redis --detach --wait
pnpm build
./scripts/app.ps1 start
```

Open <http://127.0.0.1:43170>. `./scripts/show-password.ps1` prints the local owner password.

Everyday commands:

```powershell
./scripts/db.ps1 start      # PostgreSQL; Redis restarts with Docker
./scripts/app.ps1 start     # API, worker and web
./scripts/app.ps1 status
./scripts/app.ps1 stop
```

`./scripts/db.ps1 reset` erases the local app database and creates an empty one. It lists what will be erased and asks for typed confirmation. PDF files in `storage/resumes` stay on disk but no longer appear in the app. Make a [backup](docs/backup-restore.md) first if the data matters.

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
docker compose --profile app build api web   # images for the test database and browser tests
pnpm verify      # private data, lint, types, build, tests with coverage, vulnerabilities
pnpm test:e2e    # browser scenarios
```

Tests use disposable databases and synthetic data. See [tests](tests/README.md).

## Development rules

- [Workflow](docs/workflow.md): how a change is made, checked and committed
- [Architecture](docs/architecture.md): structure and boundaries
- [AI](docs/ai.md): how AI may be used and called
- [Data safety](docs/data-safety.md): what must never reach Git
- [Backup and restore](docs/backup-restore.md)
- [Security policy](SECURITY.md)

Documentation and code comments are in English. The interface supports English, Russian and Ukrainian.
