# Testing guide

The backend uses Vitest and Supertest. From `backend/`, run:

```bash
npm test
npm run typecheck
npm run build
```

The current tests verify the HTTP status and full JSON response for `GET /health`, plus configuration defaults and invalid configuration rejection. This document will record later domain tests and an end-to-end incident demonstration.
