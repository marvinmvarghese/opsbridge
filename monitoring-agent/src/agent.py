import logging
import platform
import signal
import threading
import uuid
from datetime import datetime, timezone
from typing import Any

from src.client.api_client import ApiClient
from src.collectors.cpu import collect_cpu_usage
from src.collectors.disk import collect_disk_usage
from src.collectors.memory import collect_memory_usage
from src.config.settings import Settings

LOGGER = logging.getLogger(__name__)


def build_payload(settings: Settings) -> dict[str, Any]:
    values = {
        "CPU_USAGE": collect_cpu_usage(),
        "MEMORY_USAGE": collect_memory_usage(),
        "DISK_USAGE": collect_disk_usage(),
    }
    if any(not isinstance(value, (int, float)) or not 0 <= value <= 100 for value in values.values()):
        raise ValueError("Collector returned a value outside the backend percentage range.")
    timestamp = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "resourceId": settings.resource_id,
        "idempotencyKey": str(uuid.uuid4()),
        "metrics": [{"metricType": metric_type, "value": round(value, 3), "unit": "%", "recordedAt": timestamp} for metric_type, value in values.items()],
    }


def run(settings: Settings, stop_event: threading.Event | None = None) -> None:
    stopped = stop_event or threading.Event()
    client = ApiClient(settings)
    try:
        while not stopped.is_set():
            try:
                result = client.submit(build_payload(settings))
                LOGGER.info("Submitted telemetry: accepted=%s duplicates=%s", result.get("accepted"), result.get("duplicates"))
            except (RuntimeError, ValueError) as error:
                # Deliberately do not include the payload or credential in logs.
                LOGGER.warning("Telemetry collection or submission failed: %s", error)
            stopped.wait(settings.collection_interval_seconds)
    finally:
        client.close()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    settings = Settings.from_environment()
    stop_event = threading.Event()
    def stop(_signal: int, _frame: object) -> None:
        LOGGER.info("Stopping OpsBridge monitoring agent.")
        stop_event.set()
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    LOGGER.info("Starting agent on %s (%s).", platform.node(), platform.system())
    run(settings, stop_event)


if __name__ == "__main__":
    main()
