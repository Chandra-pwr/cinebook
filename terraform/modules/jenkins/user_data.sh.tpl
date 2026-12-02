#!/usr/bin/env bash
set -euxo pipefail

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y git curl jq unzip ca-certificates gnupg lsb-release apt-transport-https openjdk-17-jre-headless docker.io

systemctl enable --now docker

# Install Jenkins LTS
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key | tee /usr/share/keyrings/jenkins-keyring.asc >/dev/null
echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" \
  > /etc/apt/sources.list.d/jenkins.list
apt-get update -y
apt-get install -y jenkins

usermod -aG docker jenkins
usermod -aG docker ubuntu || true
systemctl enable --now jenkins

# Install AWS CLI v2
curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip
unzip -q /tmp/awscliv2.zip -d /tmp
/tmp/aws/install --update
rm -rf /tmp/aws /tmp/awscliv2.zip

# Install kubectl (v1.30)
curl -fsSL -o /usr/local/bin/kubectl "https://dl.k8s.io/release/v1.30.0/bin/linux/amd64/kubectl"
chmod +x /usr/local/bin/kubectl

# Install Helm v3
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Install Trivy
curl -fsSL https://aquasecurity.github.io/trivy-repo/deb/public.key | gpg --dearmor -o /usr/share/keyrings/trivy.gpg
echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" \
  > /etc/apt/sources.list.d/trivy.list
apt-get update -y
apt-get install -y trivy

# Restart Jenkins so it inherits docker group membership cleanly
systemctl restart jenkins

cat <<EOF >/etc/motd
CineBook Jenkins CI/CD Host Ready
Region: ${aws_region}
Configure kubeconfig as jenkins user:
  aws eks update-kubeconfig --region ${aws_region} --name ${eks_cluster_name}
Initial Jenkins password:
  sudo cat /var/lib/jenkins/secrets/initialAdminPassword
EOF
