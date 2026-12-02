variable "aws_region" {
  description = "AWS region for production infrastructure"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Project name prefix for all resources"
  type        = string
  default     = "cinebook"
}

variable "environment" {
  description = "Deployment environment name"
  type        = string
  default     = "prod"
}

variable "vpc_cidr" {
  description = "CIDR block for production VPC (non-overlapping with dev 10.0.0.0/16)"
  type        = string
  default     = "10.1.0.0/16"
}

variable "azs" {
  description = "Availability Zones for high-availability Multi-AZ layout"
  type        = list(string)
  default     = ["ap-south-1a", "ap-south-1b"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.1.1.0/24", "10.1.2.0/24"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private worker subnets"
  type        = list(string)
  default     = ["10.1.11.0/24", "10.1.12.0/24"]
}

variable "single_nat_gateway" {
  description = "Use one NAT Gateway instead of per-AZ NAT Gateways (false recommended for prod HA)"
  type        = bool
  default     = false
}

variable "cluster_version" {
  description = "Amazon EKS Kubernetes version"
  type        = string
  default     = "1.30"
}

variable "node_instance_types" {
  description = "EC2 instance types for EKS production managed node group"
  type        = list(string)
  default     = ["t3.medium"]
}

variable "capacity_type" {
  description = "EKS worker capacity type (ON_DEMAND for production stability)"
  type        = string
  default     = "ON_DEMAND"
}

variable "desired_size" {
  description = "Desired worker node count"
  type        = number
  default     = 2
}

variable "min_size" {
  description = "Minimum worker node count for HA"
  type        = number
  default     = 2
}

variable "max_size" {
  description = "Maximum worker node count under load"
  type        = number
  default     = 6
}

variable "enable_jenkins" {
  description = "Optional dedicated Jenkins EC2 in prod (false by default when using the shared dev Jenkins server)"
  type        = bool
  default     = false
}

variable "jenkins_instance_type" {
  description = "EC2 instance type for optional Jenkins CI/CD server"
  type        = string
  default     = "t3.medium"
}

variable "allowed_jenkins_cidrs" {
  description = "CIDR blocks allowed to reach Jenkins UI on port 8080"
  type        = list(string)
  default     = []
}

variable "allowed_ssh_cidrs" {
  description = "Optional CIDR blocks allowed for SSH port 22"
  type        = list(string)
  default     = []
}

variable "extra_cluster_admin_role_arns" {
  description = "Additional IAM role ARNs (e.g., dev Jenkins IAM role ARN) granted EKS deploy access"
  type        = list(string)
  default     = []
}

variable "enable_acm" {
  description = "Provision an AWS ACM TLS certificate via Terraform (requires acm_domain_name)"
  type        = bool
  default     = false
}

variable "acm_domain_name" {
  description = "Primary domain name for production ACM certificate (e.g., cinebook.example.com)"
  type        = string
  default     = ""
}

variable "acm_subject_alternative_names" {
  description = "Optional SANs for the ACM certificate"
  type        = list(string)
  default     = []
}

variable "route53_zone_id" {
  description = "Optional Route 53 Hosted Zone ID for automatic ACM DNS validation"
  type        = string
  default     = ""
}
