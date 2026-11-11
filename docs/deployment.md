# Deployment preparation

Terraform under `infrastructure/terraform` describes a cost-conscious AWS starting point: an ALB, one ECS Fargate API service, private RDS PostgreSQL, ECR, CloudWatch logs, Secrets Manager, IAM execution role, and restrictive security groups. RDS is never public. ECS tasks are in public subnets only to avoid the cost of a NAT gateway at this early stage; their security group accepts API traffic solely from the ALB. Move tasks to private subnets with NAT/VPC endpoints before higher-assurance production use.

Supply secrets through GitHub Actions OIDC and GitHub environment secrets/variables (`AWS_ROLE_TO_ASSUME`, `AWS_REGION`, and `OPSBRIDGE_HEALTH_URL`). Terraform state must use an encrypted remote backend before an apply; it is intentionally not configured in Git because bucket/account ownership is environment-specific.

The deployment workflow runs only from `main`, validates by default, and can apply only through explicit manual input and a protected GitHub `production` environment. It then checks `/health/ready`. Roll back by deploying the previous immutable image/task definition after checking the migration compatibility. No AWS credentials were supplied and no AWS resources or costs were incurred.

Expected early-stage costs are dominated by ALB, Fargate, RDS, data transfer, logs, and backups; actual pricing varies by region, traffic, uptime, storage, and commitment. Estimate in the AWS Pricing Calculator before approval.
