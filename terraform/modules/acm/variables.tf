variable "project_name" {
  description = "Project name prefix"
  type        = string
}

variable "environment" {
  description = "Deployment environment"
  type        = string
}

variable "domain_name" {
  description = "Primary FQDN for the TLS certificate (e.g., cinebook.example.com)"
  type        = string
}

variable "subject_alternative_names" {
  description = "Optional SANs (e.g., [\"*.cinebook.example.com\"])"
  type        = list(string)
  default     = []
}

variable "route53_zone_id" {
  description = "Optional Route 53 Hosted Zone ID for automatic DNS validation (leave empty for manual/external DNS validation)"
  type        = string
  default     = ""
}

variable "wait_for_validation" {
  description = "Block Terraform apply until DNS validation completes (only when route53_zone_id is provided)"
  type        = bool
  default     = true
}

variable "tags" {
  description = "Common tags applied to ACM resources"
  type        = map(string)
  default     = {}
}
