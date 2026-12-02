output "instance_id" {
  description = "Jenkins EC2 instance ID"
  value       = aws_instance.jenkins.id
}

output "public_ip" {
  description = "Jenkins EC2 public IP address"
  value       = aws_instance.jenkins.public_ip
}

output "jenkins_url" {
  description = "Jenkins web UI URL"
  value       = "http://${aws_instance.jenkins.public_ip}:8080"
}

output "security_group_id" {
  description = "Security group ID attached to Jenkins EC2"
  value       = aws_security_group.jenkins.id
}

output "iam_role_arn" {
  description = "IAM role ARN attached to Jenkins EC2 (granted EKS access & ECR push)"
  value       = aws_iam_role.jenkins.arn
}

output "ssm_session_command" {
  description = "Connect securely via AWS SSM Session Manager without SSH port 22"
  value       = "aws ssm start-session --region ${var.aws_region} --target ${aws_instance.jenkins.id}"
}
