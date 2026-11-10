# Testing guide

The backend uses Vitest and Supertest. From `backend/`, run:

```bash
npm test
npm run typecheck
npm run build
```

The initial test verifies the HTTP status and full JSON response for `GET /health`. This document will record later domain tests and an end-to-end incident demonstration.
