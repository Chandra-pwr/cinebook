variable "project_name" {
  description = "Project name prefix"
  type        = string
}

variable "environment" {
  description = "Deployment environment"
  type        = string
}

variable "aws_region" {
  description = "AWS region"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID where the Jenkins EC2 security group is created"
  type        = string
}

variable "subnet_id" {
  description = "Public subnet ID for the Jenkins CI/CD EC2 instance"
  type        = string
}

variable "eks_cluster_name" {
  description = "Target EKS cluster name pre-configured in bootstrap kubeconfig notes"
  type        = string
}

variable "ecr_repository_arns" {
  description = "List of ECR repository ARNs Jenkins is permitted to push/pull"
  type        = list(string)
  default     = []
}

variable "instance_type" {
  description = "EC2 instance type for Jenkins CI/CD server"
  type        = string
  default     = "t3.medium"
}

variable "root_volume_size" {
  description = "Encrypted gp3 root EBS volume size (GiB)"
  type        = number
  default     = 30
}

variable "key_name" {
  description = "Optional EC2 key pair name for SSH access (leave empty to use AWS SSM Session Manager)"
  type        = string
  default     = ""
}

variable "allowed_jenkins_cidrs" {
  description = "CIDR blocks allowed to reach Jenkins UI on port 8080 (e.g. [\"<YOUR_IP>/32\"])"
  type        = list(string)
  default     = []
}

variable "allowed_ssh_cidrs" {
  description = "Optional CIDR blocks allowed to reach SSH port 22 (prefer empty + AWS SSM Session Manager)"
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Common tags applied to all Jenkins resources"
  type        = map(string)
  default     = {}
}
