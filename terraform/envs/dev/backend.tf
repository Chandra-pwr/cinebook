# Replace placeholders or override with:
#   terraform init -backend-config=backend.hcl
terraform {
  backend "s3" {
    bucket         = "<TF_STATE_BUCKET>"
    key            = "envs/dev/terraform.tfstate"
    region         = "ap-south-1"
    dynamodb_table = "<TF_LOCK_TABLE>"
    encrypt        = true
  }
}
