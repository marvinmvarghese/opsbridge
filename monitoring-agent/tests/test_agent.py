import threading

import httpx
import pytest

from src.agent import build_payload, run
from src.client.api_client import ApiClient
from src.config.settings import Settings, SettingsError
from src.collectors.cpu import collect_cpu_usage
from src.collectors.memory import collect_memory_usage
from src.collectors.disk import collect_disk_usage


def settings() -> Settings:
    return Settings("http://api.test", "12345678-1234-1234-1234-123456789abc.secret-with-enough-length", "12345678-1234-1234-1234-123456789abc")


def test_payload_is_backend_compatible(monkeypatch):
    monkeypatch.setattr("src.agent.collect_cpu_usage", lambda: 12.345)
    monkeypatch.setattr("src.agent.collect_memory_usage", lambda: 45.6)
    monkeypatch.setattr("src.agent.collect_disk_usage", lambda: 78.9)
    payload = build_payload(settings())
    assert payload["resourceId"] == settings().resource_id
    assert {metric["metricType"] for metric in payload["metrics"]} == {"CPU_USAGE", "MEMORY_USAGE", "DISK_USAGE"}
    assert all(metric["unit"] == "%" and metric["recordedAt"].endswith("Z") for metric in payload["metrics"])


def test_system_collectors_return_percentage_values():
    assert 0 <= collect_cpu_usage() <= 100
    assert 0 <= collect_memory_usage() <= 100
    assert 0 <= collect_disk_usage() <= 100


def test_client_sends_agent_header_and_returns_summary():
    def handler(request):
        assert request.headers["X-OpsBridge-Agent-Token"] == settings().agent_token
        return httpx.Response(201, json={"data": {"accepted": 3, "duplicates": 0}}, request=request)
    client = ApiClient(settings(), httpx.Client(transport=httpx.MockTransport(handler)))
    assert client.submit({"resourceId": settings().resource_id}) == {"accepted": 3, "duplicates": 0}


def test_client_retries_timeout_then_succeeds():
    calls = []
    def handler(request):
        calls.append(request)
        if len(calls) == 1:
            raise httpx.ReadTimeout("timed out", request=request)
        return httpx.Response(201, json={"data": {"accepted": 1, "duplicates": 0}}, request=request)
    waits = []
    client = ApiClient(settings(), httpx.Client(transport=httpx.MockTransport(handler)), sleep=waits.append)
    assert client.submit({})["accepted"] == 1
    assert waits == [1]


def test_client_rejects_invalid_response():
    client = ApiClient(settings(), httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(201, json={}, request=request))))
    with pytest.raises(RuntimeError, match="invalid telemetry response"):
        client.submit({})


def test_run_stops_cleanly(monkeypatch):
    stopped = threading.Event()
    monkeypatch.setattr("src.agent.ApiClient.submit", lambda *_: stopped.set() or {"accepted": 3, "duplicates": 0})
    monkeypatch.setattr("src.agent.ApiClient.close", lambda *_: None)
    run(settings(), stopped)


def test_invalid_environment(monkeypatch):
    monkeypatch.setenv("OPSBRIDGE_API_URL", "not-a-url")
    monkeypatch.setenv("OPSBRIDGE_AGENT_TOKEN", "x.y")
    monkeypatch.setenv("OPSBRIDGE_RESOURCE_ID", "resource")
    with pytest.raises(SettingsError):
        Settings.from_environment()
