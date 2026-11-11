import psutil


def collect_disk_usage() -> float:
    """Return root filesystem utilisation as a percentage."""
    return round(float(psutil.disk_usage("/").percent), 3)
