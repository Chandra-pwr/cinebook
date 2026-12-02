output "certificate_arn" {
  description = "ARN of the ACM TLS certificate for AWS Load Balancer / Ingress annotations"
  value       = var.route53_zone_id != "" && var.wait_for_validation ? aws_acm_certificate_validation.this[0].certificate_arn : aws_acm_certificate.this.arn
}

output "certificate_status" {
  description = "ACM certificate status"
  value       = aws_acm_certificate.this.status
}

output "domain_validation_options" {
  description = "DNS CNAME records required to validate the certificate (when using external DNS)"
  value       = aws_acm_certificate.this.domain_validation_options
}
