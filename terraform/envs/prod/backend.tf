terraform {
  backend "s3" {
    # Pass bucket, dynamodb_table, and region via -backend-config=backend.hcl
    key     = "envs/prod/terraform.tfstate"
    encrypt = true
  }
}
