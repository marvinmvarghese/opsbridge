# Requirements specification

## Product goal

OpsBridge centrally records infrastructure telemetry, evaluates operational alert rules, and manages the resulting incidents for locally monitored applications and resources.

## MVP scope

- Applications and infrastructure resource management.
- Authenticated monitoring-agent metric ingestion.
- CPU, memory, disk, and HTTP health telemetry.
- PostgreSQL persistence through Prisma.
- Threshold alert evaluation and incident history.
- A responsive React operations dashboard.
- Seeded demo data and clearly marked simulations.

## Explicit exclusions

AWS, Terraform, Kubernetes, Docker, CI/CD, Redis, multi-cloud operation, paid integrations, AI diagnosis, and automatic remediation are outside this MVP.

## Delivery approach

Work proceeds in the phases from the project brief. Each phase is documented, verified, and reviewed before the next phase begins.
