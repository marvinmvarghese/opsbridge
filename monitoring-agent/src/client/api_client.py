import logging
import time
from typing import Any

import httpx

from src.config.settings import Settings

LOGGER = logging.getLogger(__name__)


class ApiClient:
    """Small, bounded-retry client for the backend's existing agent endpoint."""

    def __init__(self, settings: Settings, client: httpx.Client | None = None, sleep=time.sleep):
        self._settings = settings
        self._client = client or httpx.Client(timeout=settings.http_timeout_seconds)
        self._sleep = sleep

    def submit(self, payload: dict[str, Any]) -> dict[str, Any]:
        url = f"{self._settings.api_url}/api/metrics/ingest"
        attempts = self._settings.max_retries + 1
        for attempt in range(attempts):
            try:
                response = self._client.post(url, headers={"X-OpsBridge-Agent-Token": self._settings.agent_token}, json=payload)
                if response.status_code in {401, 403, 400, 413}:
                    raise RuntimeError(f"Backend rejected telemetry with HTTP {response.status_code}.")
                if response.status_code >= 500:
                    raise httpx.HTTPStatusError("backend unavailable", request=response.request, response=response)
                response.raise_for_status()
                body = response.json()
                if not isinstance(body, dict) or not isinstance(body.get("data"), dict):
                    raise RuntimeError("Backend returned an invalid telemetry response.")
                return body["data"]
            except (httpx.TimeoutException, httpx.NetworkError, httpx.HTTPStatusError) as error:
                if attempt + 1 == attempts:
                    raise RuntimeError("Telemetry submission failed after bounded retries.") from error
                delay = min(2 ** attempt, 8)
                LOGGER.warning("Telemetry submission failed; retrying in %ss (%s)", delay, type(error).__name__)
                self._sleep(delay)
        raise AssertionError("unreachable")

    def close(self) -> None:
        self._client.close()
