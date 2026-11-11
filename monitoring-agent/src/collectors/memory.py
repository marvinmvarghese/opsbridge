import psutil


def collect_memory_usage() -> float:
    """Return virtual-memory utilisation as a percentage."""
    return round(float(psutil.virtual_memory().percent), 3)
