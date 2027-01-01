# Contributing to OpsBridge

Follow the README quick start. Use a branch and open a pull request describing the problem, your changes and how you tested them. For UI changes, include desktop and mobile screenshots using sample data.

Run `npm run lint && npm test && npm run build` from `frontend/` for browser changes. For API changes, follow the database setup in the README and point `TEST_DATABASE_URL` at an isolated disposable database. Tests clear tables. From `backend/`, run `npm test && npm run build && npm audit --omit=dev`.

Keep credentials, private URLs, real telemetry and local environment files out of issues, screenshots and commits. Use synthetic examples. New checks should document what counts as a failure and distinguish an unknown result from a confirmed incident.

Contributions are under the [MIT license](LICENSE).
