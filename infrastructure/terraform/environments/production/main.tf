terraform { required_version = ">= 1.8" required_providers { aws = { source = "hashicorp/aws", version = "~> 5.0" } } }
provider "aws" { region = var.region }
module "opsbridge" { source = "../../modules/opsbridge" name = "opsbridge" region = var.region availability_zones = var.availability_zones container_image = var.container_image jwt_secret = var.jwt_secret db_password = var.db_password certificate_arn = var.certificate_arn }
