# Deployment Preparation & Infrastructure Security

Terraform under `infrastructure/terraform` describes a cost-conscious AWS architecture: an Application Load Balancer (ALB), an ECS Fargate API service, private RDS PostgreSQL 17, ECR, CloudWatch logs, AWS Secrets Manager, an IAM task execution role, and restrictive security groups. RDS is never public. ECS tasks accept API traffic solely from the ALB.

---

## 1. GitHub Actions OIDC Trust Configuration

Production deployment uses OpenID Connect (OIDC) through GitHub Actions, eliminating the need for long-lived AWS IAM access keys (`AKIA...`).

### Recommended IAM Role Trust Policy

The role referenced by `${{ secrets.AWS_ROLE_TO_ASSUME }}` must restrict access using GitHub OIDC claims:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:<GITHUB_ORG_OR_USER>/opsbridge:environment:production",
            "repo:<GITHUB_ORG_OR_USER>/opsbridge:ref:refs/heads/main"
          ]
        }
      }
    }
  ]
}
```

This ensures only workflows originating from the designated repository's `main` branch executing within the protected `production` environment can assume the deployment role.

---

## 2. Terraform State Security & Remote Backend

Terraform state contains metadata describing managed infrastructure. Because Terraform passes arguments (such as `db_password` and Secrets Manager version values) to AWS resources, **these values are present in the Terraform state file**.

### Remote State Backend Specification

Before running an actual `terraform apply`, configure an encrypted remote backend in S3 with state locking in DynamoDB. Local state must not be used for production.

Example `backend.tf`:

```hcl
terraform {
  backend "s3" {
    bucket         = "opsbridge-tfstate-<ACCOUNT_ID>"
    key            = "environments/production/terraform.tfstate"
    region         = "ap-south-1"
    encrypt        = true
    dynamodb_table = "opsbridge-tflocks"
  }
}
```

### Required Security Controls for the State Bucket
1. **Server-Side Encryption**: Enable SSE-S3 or AWS KMS encryption (`encrypt = true`) so all state objects are encrypted at rest.
2. **Access Restrictions**: Enable S3 Block Public Access (`BlockPublicAcls`, `IgnorePublicAcls`, `BlockPublicPolicy`, `RestrictPublicBuckets`). Restrict S3 bucket policy to the deployment IAM role only.
3. **State Locking**: Use DynamoDB (partition key `LockID` of type String) to prevent concurrent applies and state corruption.
4. **Versioning**: Enable S3 object versioning to enable rollbacks if a state file is corrupted.

---

## 3. Secret Visibility in CI Logs vs. State

1. **CI Logs**: In `infrastructure/terraform/modules/opsbridge/variables.tf`, `jwt_secret` and `db_password` are marked `sensitive = true`. Terraform masks these values as `(sensitive value)` during `plan` and `apply`, preventing exposure in GitHub Actions job output.
2. **State Files**: Because state files retain resource arguments, state files are strictly Git-ignored and must remain confined to the encrypted, access-restricted S3 backend.

---

## 4. Deployment Gating & Environment Verification

- The deployment workflow ([.github/workflows/deploy.yml](file:///Users/marvinmvarghese/opsbridge/.github/workflows/deploy.yml)) triggers via `workflow_dispatch`, requiring explicit boolean input `apply == true`.
- It executes only on `refs/heads/main`.
- It targets the GitHub `production` environment, allowing enforcement of required reviewers and wait timers.
- After applying, it verifies connectivity via `/health/ready`.
- **Note**: In local environments and CI validation, `terraform init -backend=false` and `terraform validate` run without creating AWS resources or incurring cloud costs.
