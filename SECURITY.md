# Security policy

A private application for one person on one computer. It is not designed for the internet or for several users.

- All services listen on `127.0.0.1`. Do not publish or forward the ports.
- Secrets, resumes, vacancies, answers and backups never enter Git. See [data safety](docs/data-safety.md).
- Text sent to an AI provider leaves the computer. See [AI rules](docs/ai.md#data).
- Dependencies follow the rules in the [workflow](docs/workflow.md#dependencies).
- On Windows, restrict access to private files with `./scripts/protect-private-files.ps1`.

Report a vulnerability privately to the repository owner. Do not include personal data or credentials.
