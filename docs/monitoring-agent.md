# Monitoring agent

`monitoring-agent/` is an independent Python process. Every collection interval (30 seconds by default), it uses `psutil` to collect host CPU, virtual-memory, and root-filesystem percentages. It sends exactly one bounded three-metric batch to `POST /api/metrics/ingest`.

Set `OPSBRIDGE_API_URL`, `OPSBRIDGE_RESOURCE_ID`, and the one-time `OPSBRIDGE_AGENT_TOKEN` from agent provisioning. The token is the backend’s existing `agentId.secret` credential and is sent only in `X-OpsBridge-Agent-Token`; it is never logged. Configure `OPSBRIDGE_COLLECTION_INTERVAL_SECONDS`, `OPSBRIDGE_HTTP_TIMEOUT_SECONDS`, and `OPSBRIDGE_MAX_RETRIES` as needed.

The client retries network errors, timeouts, and 5xx responses at 1, 2, and 4 seconds (bounded at 8 seconds). Its batch UUID is retained for each attempted submission, so a retry is safe under the backend idempotency constraint. It intentionally does not spool an unbounded local queue.

```bash
cd monitoring-agent
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
PYTHONPATH=. python -m src.agent
PYTHONPATH=. pytest -q
```

Use Ctrl-C/SIGTERM for graceful shutdown. The agent does not register resources or use dashboard JWTs.
