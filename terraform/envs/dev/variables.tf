variable "aws_region" {
  description = "AWS region for CineBook dev infrastructure"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Project name prefix"
  type        = string
  default     = "cinebook"
}

variable "environment" {
  description = "Environment name"
  type        = string
  default     = "dev"
}

variable "vpc_cidr" {
  description = "CIDR block for the dev VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "azs" {
  description = "Availability Zones in ap-south-1"
  type        = list(string)
  default     = ["ap-south-1a", "ap-south-1b"]
}

variable "public_subnet_cidrs" {
  description = "Public subnet CIDRs"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]
}

variable "private_subnet_cidrs" {
  description = "Private subnet CIDRs"
  type        = list(string)
  default     = ["10.0.11.0/24", "10.0.12.0/24"]
}

variable "single_nat_gateway" {
  description = "Use single NAT Gateway in dev to minimize AWS cost"
  type        = bool
  default     = true
}

variable "cluster_version" {
  description = "EKS Kubernetes version"
  type        = string
  default     = "1.30"
}

variable "node_instance_types" {
  description = "EC2 instance types for EKS worker nodes"
  type        = list(string)
  default     = ["t3.medium"]
}

variable "node_capacity_type" {
  description = "EKS node capacity type (SPOT or ON_DEMAND)"
  type        = string
  default     = "SPOT"
}

variable "node_desired_size" {
  description = "Desired EKS worker node count"
  type        = number
  default     = 2
}

variable "node_min_size" {
  description = "Minimum EKS worker node count"
  type        = number
  default     = 2
}

variable "node_max_size" {
  description = "Maximum EKS worker node count"
  type        = number
  default     = 4
}

variable "services" {
  description = "List of CineBook microservices for ECR repository provisioning"
  type        = list(string)
  default = [
    "frontend",
    "api-gateway",
    "auth",
    "user",
    "movie",
    "theatre",
    "show",
    "seat-lock",
    "booking",
    "payment",
  ]
}

variable "extra_tags" {
  description = "Additional resource tags"
  type        = map(string)
  default     = {}
}

variable "enable_jenkins" {
  description = "Provision Jenkins CI/CD EC2 server, Security Group, and IAM Role in dev VPC"
  type        = bool
  default     = true
}

variable "jenkins_instance_type" {
  description = "EC2 instance type for Jenkins CI/CD server"
  type        = string
  default     = "t3.medium"
}

variable "jenkins_key_name" {
  description = "Optional EC2 key pair for SSH (leave empty to connect via AWS SSM Session Manager)"
  type        = string
  default     = ""
}

variable "allowed_jenkins_cidrs" {
  description = "CIDR blocks allowed to reach Jenkins UI on port 8080 (set [\"<YOUR_IP>/32\"] in terraform.tfvars)"
  type        = list(string)
  default     = []
}

variable "allowed_ssh_cidrs" {
  description = "Optional CIDR blocks allowed for SSH port 22 (prefer empty + AWS SSM Session Manager)"
  type        = list(string)
  default     = []
}

variable "extra_cluster_admin_role_arns" {
  description = "Additional IAM role ARNs granted EKS cluster admin access via Access Entries"
  type        = list(string)
  default     = []
}

variable "enable_acm" {
  description = "Provision an AWS ACM TLS certificate via Terraform (requires acm_domain_name)"
  type        = bool
  default     = false
}

variable "acm_domain_name" {
  description = "Primary domain name for ACM certificate (e.g., dev.cinebook.example.com)"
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
