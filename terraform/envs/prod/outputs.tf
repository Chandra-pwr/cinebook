output "vpc_id" {
  description = "Production VPC ID"
  value       = module.vpc.vpc_id
}

output "private_subnet_ids" {
  description = "Production private subnet IDs"
  value       = module.vpc.private_subnet_ids
}

output "public_subnet_ids" {
  description = "Production public subnet IDs"
  value       = module.vpc.public_subnet_ids
}

output "eks_cluster_name" {
  description = "Production EKS cluster name"
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "Production EKS API endpoint"
  value       = module.eks.cluster_endpoint
}

output "oidc_provider_arn" {
  description = "EKS OIDC provider ARN for IRSA"
  value       = module.eks.oidc_provider_arn
}

output "kubeconfig_command" {
  description = "AWS CLI command to configure kubectl for the production cluster"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}

output "ebs_csi_role_arn" {
  description = "IRSA IAM role ARN for the AWS EBS CSI Driver"
  value       = module.eks.ebs_csi_role_arn
}

output "jenkins_instance_id" {
  description = "Optional production Jenkins EC2 instance ID"
  value       = var.enable_jenkins ? module.jenkins[0].instance_id : null
}

output "jenkins_url" {
  description = "Optional production Jenkins web UI URL"
  value       = var.enable_jenkins ? module.jenkins[0].jenkins_url : null
}

output "acm_certificate_arn" {
  description = "ACM TLS certificate ARN for production HTTPS termination on AWS Load Balancer"
  value       = var.enable_acm ? module.acm[0].certificate_arn : null
}

output "acm_dns_validation_records" {
  description = "DNS CNAME records required when validating ACM manually outside Route 53"
  value       = var.enable_acm ? module.acm[0].domain_validation_options : []
}
