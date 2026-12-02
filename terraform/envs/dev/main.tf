locals {
  cluster_name = "${var.project_name}-${var.environment}-eks"

  common_tags = merge(
    {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "Terraform"
    },
    var.extra_tags
  )
}

module "vpc" {
  source = "../../modules/vpc"

  project_name         = var.project_name
  environment          = var.environment
  cluster_name         = local.cluster_name
  vpc_cidr             = var.vpc_cidr
  azs                  = var.azs
  public_subnet_cidrs  = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs
  single_nat_gateway   = var.single_nat_gateway
  tags                 = local.common_tags
}

module "ecr" {
  source = "../../modules/ecr"

  project_name = var.project_name
  repositories = var.services
  tags         = local.common_tags
}

module "jenkins" {
  count  = var.enable_jenkins ? 1 : 0
  source = "../../modules/jenkins"

  project_name          = var.project_name
  environment           = var.environment
  aws_region            = var.aws_region
  vpc_id                = module.vpc.vpc_id
  subnet_id             = module.vpc.public_subnet_ids[0]
  eks_cluster_name      = local.cluster_name
  ecr_repository_arns   = values(module.ecr.repository_arns)
  instance_type         = var.jenkins_instance_type
  key_name              = var.jenkins_key_name
  allowed_jenkins_cidrs = var.allowed_jenkins_cidrs
  allowed_ssh_cidrs     = var.allowed_ssh_cidrs
  tags                  = local.common_tags
}

module "eks" {
  source = "../../modules/eks"

  project_name            = var.project_name
  environment             = var.environment
  cluster_name            = local.cluster_name
  cluster_version         = var.cluster_version
  vpc_id                  = module.vpc.vpc_id
  private_subnet_ids      = module.vpc.private_subnet_ids
  public_subnet_ids       = module.vpc.public_subnet_ids
  node_instance_types     = var.node_instance_types
  capacity_type           = var.node_capacity_type
  desired_size            = var.node_desired_size
  min_size                = var.node_min_size
  max_size                = var.node_max_size
  enable_ebs_csi_driver   = true
  cluster_admin_role_arns = concat(var.enable_jenkins ? [module.jenkins[0].iam_role_arn] : [], var.extra_cluster_admin_role_arns)
  tags                    = local.common_tags
}

module "acm" {
  count  = var.enable_acm ? 1 : 0
  source = "../../modules/acm"

  project_name              = var.project_name
  environment               = var.environment
  domain_name               = var.acm_domain_name
  subject_alternative_names = var.acm_subject_alternative_names
  route53_zone_id           = var.route53_zone_id
  tags                      = local.common_tags
}
