variable "aws_region" {
  description = "AWS region for Terraform remote state resources"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Project name prefix"
  type        = string
  default     = "cinebook"
}

variable "state_bucket_name" {
  description = "Globally unique S3 bucket name for Terraform remote state"
  type        = string
}

variable "lock_table_name" {
  description = "DynamoDB table name for Terraform state locking"
  type        = string
  default     = "cinebook-tf-locks"
}

variable "force_destroy" {
  description = "Allow destroying non-empty state bucket during cleanup"
  type        = bool
  default     = false
}

variable "tags" {
  description = "Common tags applied to bootstrap resources"
  type        = map(string)
  default = {
    Project   = "cinebook"
    ManagedBy = "Terraform"
    Purpose   = "tf-remote-state"
  }
}
