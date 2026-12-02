variable "project_name" {
  description = "Project name prefix for ECR repositories"
  type        = string
}

variable "repositories" {
  description = "List of microservice names to create ECR repositories for"
  type        = list(string)
}

variable "image_tag_mutability" {
  description = "Tag mutability setting for ECR repositories (IMMUTABLE recommended for commit-SHA tags)"
  type        = string
  default     = "IMMUTABLE"
}

variable "max_image_count" {
  description = "Maximum number of tagged images to retain per repository"
  type        = number
  default     = 15
}

variable "force_delete" {
  description = "Allow destroying non-empty ECR repositories during teardown"
  type        = bool
  default     = true
}

variable "tags" {
  description = "Common resource tags"
  type        = map(string)
  default     = {}
}
