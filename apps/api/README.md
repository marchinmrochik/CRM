# API

NestJS application on port `43171`. Owns sign-in, validation, business rules, history, PDF storage, exports and health endpoints. The worker is a separate process of this package: `src/worker.ts`, health port `43172`.

Rules: [architecture](../../docs/architecture.md).
