import psutil


def collect_cpu_usage() -> float:
    """Return whole-host CPU utilisation as a percentage."""
    return round(float(psutil.cpu_percent(interval=None)), 3)
