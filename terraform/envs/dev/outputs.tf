output "vpc_id" {
  description = "ID of the CineBook dev VPC"
  value       = module.vpc.vpc_id
}

output "public_subnet_ids" {
  description = "Public subnet IDs"
  value       = module.vpc.public_subnet_ids
}

output "private_subnet_ids" {
  description = "Private subnet IDs"
  value       = module.vpc.private_subnet_ids
}

output "ecr_repository_urls" {
  description = "Map of CineBook service names to ECR repository URLs"
  value       = module.ecr.repository_urls
}

output "eks_cluster_name" {
  description = "EKS cluster name"
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS cluster API endpoint"
  value       = module.eks.cluster_endpoint
}

output "eks_oidc_provider_arn" {
  description = "EKS OIDC provider ARN for IRSA"
  value       = module.eks.oidc_provider_arn
}

output "kubeconfig_command" {
  description = "AWS CLI command to configure kubectl for this EKS cluster"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}

output "ebs_csi_role_arn" {
  description = "IRSA IAM role ARN for the AWS EBS CSI Driver"
  value       = module.eks.ebs_csi_role_arn
}

output "jenkins_instance_id" {
  description = "Jenkins CI/CD EC2 instance ID"
  value       = var.enable_jenkins ? module.jenkins[0].instance_id : null
}

output "jenkins_url" {
  description = "Jenkins web UI URL"
  value       = var.enable_jenkins ? module.jenkins[0].jenkins_url : null
}

output "jenkins_security_group_id" {
  description = "Security group ID attached to Jenkins EC2"
  value       = var.enable_jenkins ? module.jenkins[0].security_group_id : null
}

output "jenkins_iam_role_arn" {
  description = "IAM role ARN for Jenkins EC2 (pass to envs/prod extra_cluster_admin_role_arns if deploying to prod)"
  value       = var.enable_jenkins ? module.jenkins[0].iam_role_arn : null
}

output "jenkins_ssm_command" {
  description = "AWS SSM Session Manager command to open a shell on the Jenkins host"
  value       = var.enable_jenkins ? module.jenkins[0].ssm_session_command : null
}
