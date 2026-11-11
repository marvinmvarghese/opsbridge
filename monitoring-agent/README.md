# OpsBridge monitoring agent

The agent collects CPU, memory, and root-disk percentages and submits a three-metric batch every 30 seconds by default. It uses the one-time token returned by `POST /api/agents` and never logs that credential.

```bash
cd monitoring-agent
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# Set API URL, resource UUID, and the one-time agent token.
PYTHONPATH=. python -m src.agent
pytest
```

The backend must be running and the resource ID must be the resource associated with the provisioned agent. The agent sends `X-OpsBridge-Agent-Token: <agentId>.<secret>` to `POST /api/metrics/ingest`; it has no dashboard JWT capability.
