variable "name" { type = string }
variable "region" { type = string }
variable "availability_zones" { type = list(string) }
variable "container_image" { type = string }
variable "jwt_secret" { type = string sensitive = true }
variable "db_password" { type = string sensitive = true }
variable "certificate_arn" { type = string default = null }
