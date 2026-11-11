from dataclasses import dataclass
import os
from urllib.parse import urlparse

from dotenv import load_dotenv


class SettingsError(ValueError):
    pass


@dataclass(frozen=True)
class Settings:
    api_url: str
    agent_token: str
    resource_id: str
    collection_interval_seconds: int = 30
    http_timeout_seconds: int = 10
    max_retries: int = 3

    @classmethod
    def from_environment(cls) -> "Settings":
        load_dotenv()
        api_url = os.getenv("OPSBRIDGE_API_URL", "").rstrip("/")
        token = os.getenv("OPSBRIDGE_AGENT_TOKEN", "")
        resource_id = os.getenv("OPSBRIDGE_RESOURCE_ID", "")
        if urlparse(api_url).scheme not in {"http", "https"} or not urlparse(api_url).netloc:
            raise SettingsError("OPSBRIDGE_API_URL must be an absolute HTTP(S) URL.")
        if "." not in token or len(token) < 20:
            raise SettingsError("OPSBRIDGE_AGENT_TOKEN must be the provisioned agent credential.")
        if not resource_id:
            raise SettingsError("OPSBRIDGE_RESOURCE_ID is required.")
        try:
            interval = int(os.getenv("OPSBRIDGE_COLLECTION_INTERVAL_SECONDS", "30"))
            timeout = int(os.getenv("OPSBRIDGE_HTTP_TIMEOUT_SECONDS", "10"))
            retries = int(os.getenv("OPSBRIDGE_MAX_RETRIES", "3"))
        except ValueError as error:
            raise SettingsError("Agent timing settings must be integers.") from error
        if not 1 <= interval <= 3600 or not 1 <= timeout <= 120 or not 0 <= retries <= 10:
            raise SettingsError("Agent timing settings are outside their safe bounds.")
        return cls(api_url, token, resource_id, interval, timeout, retries)
