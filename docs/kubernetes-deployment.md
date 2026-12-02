# CineBook — Deep Kubernetes (AWS EKS + Helm) Deployment Guide

This guide provides **complete, zero-gap step-by-step instructions** to provision **all AWS Cloud resources via Terraform (`ap-south-1`)**, verify EKS prerequisites (`aws-ebs-csi-driver`, NGINX Ingress, Metrics Server, Prometheus/Grafana), deploy the Data Tier and CineBook Helm charts (`dev` & `prod`), configure HTTPS with AWS ACM, and clean up safely without orphaned charges.

---

## 1. Kubernetes & AWS Architecture Overview

- **100% Terraform-Managed AWS Stack:**
  - `bootstrap/`: Encrypted S3 remote state bucket + DynamoDB state lock table.
  - `modules/vpc/`: Multi-AZ VPC (`10.0.0.0/16` dev, `10.1.0.0/16` prod), IGW, NAT Gateway(s), ELB-tagged subnets.
  - `modules/ecr/`: 10 private ECR repositories (`cinebook/<service>`).
  - `modules/eks/`: EKS (`1.30`), `API_AND_CONFIG_MAP` Access Entries, OIDC IRSA, Managed Node Group (`SPOT` dev / `ON_DEMAND` prod), `vpc-cni`, `kube-proxy`, `coredns`, and `aws-ebs-csi-driver` (with IRSA role for PVCs).
  - `modules/jenkins/`: Optional Jenkins CI/CD EC2 + restricted Security Group + IAM Role + EKS Access Entry.
  - `modules/acm/`: Optional AWS Certificate Manager (ACM) DNS-validated TLS certificate.
- **Helm Chart Structure:**
  - `helm/cinebook-lib/` (`type: library`): reusable `Deployment`, `Service`, `HorizontalPodAutoscaler`, `ConfigMap`, `ServiceMonitor`.
  - `helm/cinebook/charts/<10 services>/`: 10 sub-charts inheriting from `cinebook-lib`.
  - `helm/cinebook/`: umbrella chart wiring ConfigMap (`API_GATEWAY_HOST`, `AUTH_URL`–`PAYMENT_URL`), Secret (`DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `SMTP_*`), and Ingress (`/` -> `frontend:80`, `/api/*` -> `api-gateway:3000`).
- **Autoscaling & Security:** HPA enabled on `seat-lock` and `booking` (`minReplicas: 2`, `maxReplicas: 10`, CPU `60%`); every pod enforces `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, `RuntimeDefault` seccomp, and live `/health` probes.

---

## 2. Step 0 — Local CLI & AWS Pre-Flight Checks

Verify all tools and AWS identity **before** provisioning:
```bash
for cmd in aws terraform kubectl helm docker git; do
  command -v "$cmd" >/dev/null && echo "$cmd OK: $($cmd --version 2>&1 | head -n1)" || { echo "MISSING: $cmd"; exit 1; }
done

aws sts get-caller-identity
# Note your 12-digit Account ID and ensure IAM permissions cover S3, DynamoDB, VPC, IAM, EC2, ECR, EKS, and ACM
```

---

## 3. Step 1 — Provision AWS Infrastructure with Terraform

### A. Bootstrap Remote State (One-Time)
```bash
cd cinebook/terraform/bootstrap
cp terraform.tfvars.example terraform.tfvars
```
Edit `terraform.tfvars`:
- Set a **globally unique** `state_bucket_name` (replace `<ACCOUNT_ID>` with your 12-digit AWS Account ID).
- Then initialize and apply:
```bash
terraform init
terraform fmt -check -recursive
terraform validate
terraform plan
terraform apply
terraform output
```
Note the exact `state_bucket_name` and `lock_table_name` outputs for the next step.

### B. Deploy Dev VPC, 10 ECR Repos, Jenkins EC2/SG & EKS Cluster
```bash
cd ../envs/dev
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
```
Edit **both** files before `init`/`apply`:
1. **`backend.hcl`:** Replace `<TF_STATE_BUCKET>` and `<TF_LOCK_TABLE>` with Step 1A outputs.
2. **`terraform.tfvars`:**
   - Replace `<YOUR_PUBLIC_IP>/32` in `allowed_jenkins_cidrs` (or set `enable_jenkins = false` if running Jenkins elsewhere).
   - Keep `enable_acm = false` unless you already have a domain (`acm_domain_name`).
```bash
terraform init -backend-config=backend.hcl
terraform validate
terraform plan
terraform apply
```
*(EKS provisioning takes ~12–18 minutes. Watch outputs at the end: `eks_cluster_name`, `jenkins_url`, `jenkins_iam_role_arn`, `ebs_csi_role_arn`.)*

### C. Connect `kubectl` & Verify Nodes + EBS CSI Driver
```bash
aws eks update-kubeconfig --region ap-south-1 --name cinebook-dev-eks

# 1. Confirm worker nodes are Ready across ap-south-1a and ap-south-1b
kubectl get nodes -o wide

# 2. Confirm CoreDNS and AWS EBS CSI Driver pods are Running (required for Postgres/RabbitMQ/Redis PVCs)
kubectl get pods -n kube-system | grep -E "coredns|ebs-csi"

# 3. Verify StorageClass exists (mark gp2/gp3 default if none is marked "(default)")
kubectl get storageclass
```
> **Important:** If `kubectl get storageclass` shows no `(default)` storage class, Bitnami Postgres/Redis/RabbitMQ PVCs will stay `Pending`. Ensure `gp2` or `gp3` is marked default before Step 4.

---

## 4. Step 2 — Build & Push All 10 Docker Images to ECR

All 10 images must exist in ECR before Helm deploys the pods:
```bash
cd /path/to/cinebook   # Ensure pwd is the CineBook repo root!

export AWS_REGION=ap-south-1
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
export TAG=$(git rev-parse --short HEAD)

aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_REGISTRY"

for svc in frontend api-gateway auth user movie theatre show seat-lock booking payment; do
  docker build -t "${ECR_REGISTRY}/cinebook/${svc}:${TAG}" "services/${svc}"
  docker push "${ECR_REGISTRY}/cinebook/${svc}:${TAG}"
done
```
*(Check ECR: `aws ecr list-images --repository-name cinebook/frontend --region ap-south-1`.)*

---

## 5. Step 3 — Install Cluster Add-ons (Ingress, Metrics Server, Monitoring)

```bash
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# 1. NGINX Ingress Controller (creates AWS LoadBalancer)
# Option A (HTTP Demo without ACM):
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  -n ingress-nginx --create-namespace --wait

# Option B (HTTPS Production with AWS ACM Certificate ARN):
# ACM_ARN="arn:aws:acm:ap-south-1:<ACCOUNT_ID>:certificate/<CERT_ID>"
# helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
#   -n ingress-nginx --create-namespace --wait \
#   --set controller.service.annotations."service\.beta\.kubernetes\.io/aws-load-balancer-ssl-cert"="$ACM_ARN" \
#   --set controller.service.annotations."service\.beta\.kubernetes\.io/aws-load-balancer-ssl-ports"="443" \
#   --set controller.service.targetPorts.https="http"

# 2. Metrics Server (required for HPA to read pod CPU)
helm upgrade --install metrics-server metrics-server/metrics-server \
  -n kube-system --wait

# 3. Prometheus + Alertmanager + Grafana
helm upgrade --install prometheus prometheus-community/kube-prometheus-stack \
  -n monitoring --create-namespace \
  -f monitoring/prometheus-values.yaml \
  --set grafana.adminPassword="<GRAFANA_ADMIN_PASSWORD>" \
  --wait

# 4. CineBook Prometheus Alert Rules
kubectl apply -f monitoring/alerts.yaml
```
Confirm add-on pods are Ready before continuing:
```bash
kubectl get pods -n ingress-nginx
kubectl get pods -n monitoring
kubectl top nodes   # Confirms Metrics Server works
```

---

## 6. Step 4 — Deploy & Wait for Data Tier (PostgreSQL, Redis, RabbitMQ)

**Wait for every Data Tier pod to reach `Ready`** before deploying CineBook pods (otherwise Helm `--atomic` rolls back because `auth`/`booking` fail their `/health` DB checks):
```bash
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update

# 1. PostgreSQL (auto-loads db/init.sql schema & movies/theatres/shows seed data)
helm upgrade --install cinebook-postgres bitnami/postgresql \
  -n cinebook-dev --create-namespace \
  --set auth.username=cinebook_app \
  --set auth.password="<POSTGRES_PASSWORD>" \
  --set auth.database=cinebook \
  --set-file primary.initdb.scripts.init\.sql=db/init.sql \
  --wait --timeout 5m

# 2. Redis (standalone for dev)
helm upgrade --install cinebook-redis bitnami/redis \
  -n cinebook-dev \
  --set architecture=standalone \
  --set auth.enabled=false \
  --wait --timeout 5m

# 3. RabbitMQ
helm upgrade --install cinebook-rabbitmq bitnami/rabbitmq \
  -n cinebook-dev \
  --set auth.username=cinebook_mq \
  --set auth.password="<RABBITMQ_PASSWORD>" \
  --wait --timeout 5m

# Verify exact service names & running pods
kubectl get pods,svc,pvc -n cinebook-dev
```

---

## 7. Step 5 — Deploy CineBook with Helm (`dev` & `prod`)

### A. Update Library Sub-Chart Dependencies & Lint
Run from the CineBook **repository root**:
```bash
for d in helm/cinebook/charts/*; do helm dependency update "$d"; done

helm lint helm/cinebook -f helm/cinebook/values-dev.yaml
helm lint helm/cinebook -f helm/cinebook/values-prod.yaml
```

### B. Dry-Run Template Inspection (Recommended)
```bash
helm template cinebook helm/cinebook -f helm/cinebook/values-dev.yaml | less
```

### C. Deploy to `cinebook-dev`
```bash
helm upgrade --install cinebook helm/cinebook \
  -n cinebook-dev --create-namespace \
  -f helm/cinebook/values-dev.yaml \
  --set global.imageRegistry="${ECR_REGISTRY}" \
  --set global.imageTag="${TAG}" \
  --set config.redisUrl="redis://cinebook-redis-master:6379" \
  --set-string secrets.databaseUrl="postgres://cinebook_app:<POSTGRES_PASSWORD>@cinebook-postgres-postgresql:5432/cinebook" \
  --set-string secrets.rabbitmqUrl="amqp://cinebook_mq:<RABBITMQ_PASSWORD>@cinebook-rabbitmq:5672" \
  --set-string secrets.jwtSecret="<JWT_SECRET>" \
  --atomic \
  --timeout 5m
```
*(To enable live Gmail/SES E-Ticket emails in EKS, also pass `--set-string secrets.smtpHost="smtp.gmail.com" --set-string secrets.smtpPort="587" --set-string secrets.smtpUser="<EMAIL>" --set-string secrets.smtpPass="<APP_PASSWORD>" --set-string secrets.smtpFrom="<FROM>"`.)*

### D. Production Cluster & Deployment (`values-prod.yaml`)
1. **(If using a separate Prod EKS cluster)** Provision `terraform/envs/prod/` (`ON_DEMAND` nodes, Multi-AZ NAT), passing dev's `jenkins_iam_role_arn` into `extra_cluster_admin_role_arns`, and switch kubeconfig:
   ```bash
   aws eks update-kubeconfig --region ap-south-1 --name cinebook-prod-eks
   ```
2. **Initialize Prod Data Tier / DB Schema (`db/init.sql`)** and create the required `cinebook-prod-secrets` Secret (`values-prod.yaml` disables inline secret creation):
   ```bash
   kubectl create namespace cinebook-prod --dry-run=client -o yaml | kubectl apply -f -

   kubectl create secret generic cinebook-prod-secrets \
     -n cinebook-prod \
     --from-literal=DATABASE_URL="postgres://cinebook_app:<PROD_DB_PASSWORD>@<PROD_DB_HOST>:5432/cinebook" \
     --from-literal=RABBITMQ_URL="amqp://cinebook_mq:<PROD_MQ_PASSWORD>@<PROD_MQ_HOST>:5672" \
     --from-literal=JWT_SECRET="<PROD_JWT_SECRET>" \
     --from-literal=SMTP_HOST="smtp.gmail.com" \
     --from-literal=SMTP_PORT="587" \
     --from-literal=SMTP_USER="<PROD_SMTP_USER>" \
     --from-literal=SMTP_PASS="<PROD_SMTP_APP_PASSWORD>" \
     --from-literal=SMTP_FROM="<PROD_SMTP_FROM>"
   ```
3. **Deploy Production Helm Release:**
   ```bash
   helm upgrade --install cinebook helm/cinebook \
     -n cinebook-prod \
     -f helm/cinebook/values-prod.yaml \
     --set global.imageRegistry="${ECR_REGISTRY}" \
     --set global.imageTag="${TAG}" \
     --set ingress.host="cinebook.yourdomain.com" \
     --atomic --timeout 5m
   ```

---

## 8. Step 6 — Verify Pods, Ingress, HPA, DNS & Monitoring

```bash
# 1. Check all 10 CineBook deployments, pods, services, HPA, and Ingress
kubectl get deploy,pods,svc,hpa,ingress -n cinebook-dev

# 2. Fetch AWS LoadBalancer DNS created by ingress-nginx
INGRESS_HOST=$(kubectl get svc -n ingress-nginx ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
echo "Ingress LoadBalancer DNS: ${INGRESS_HOST}"

# 3. Point your DNS CNAME/Alias record (Route53/Cloudflare) to $INGRESS_HOST, or test with Host header:
curl -sf -H "Host: dev.cinebook.local" "http://${INGRESS_HOST}/health"
curl -sf -H "Host: dev.cinebook.local" "http://${INGRESS_HOST}/api/services/health" | jq
curl -sf -H "Host: dev.cinebook.local" "http://${INGRESS_HOST}/api/shows" | jq '.shows | length'

# 4. Watch HPA auto-scale seat-lock & booking (2 -> 10) during k6 load test
kubectl get hpa -n cinebook-dev -w

# 5. Open Grafana locally via port-forward
kubectl port-forward -n monitoring svc/prometheus-grafana 3001:80
```

---

## 9. Common Kubernetes Troubleshooting

- **PVC stuck in `Pending`:** Check `kubectl describe pvc -n cinebook-dev`. Verify `aws-ebs-csi-driver` pods are Running in `kube-system` and a default `StorageClass` exists.
- **`ImagePullBackOff` on EKS pods:** Confirm `global.imageRegistry` matches `<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com` and the exact `global.imageTag` was pushed to ECR.
- **`CrashLoopBackOff` on `auth`/`booking`:** Check `kubectl logs -n cinebook-dev deploy/cinebook-auth`. Usually `DATABASE_URL` host/password doesn't match `cinebook-postgres-postgresql:5432` or `db/init.sql` wasn't initialized.
- **`terraform destroy` hangs on VPC/Subnets:** Run Step 10 below to delete Kubernetes LoadBalancers (`ingress-nginx`) **before** `terraform destroy`.

---

## 10. Cleanup Order (Prevent Orphaned AWS Charges)

Always remove Kubernetes LoadBalancers and PVCs **before** running `terraform destroy`:
```bash
helm uninstall cinebook -n cinebook-dev
helm uninstall cinebook-postgres cinebook-redis cinebook-rabbitmq -n cinebook-dev
helm uninstall prometheus -n monitoring
helm uninstall ingress-nginx -n ingress-nginx
kubectl delete pvc --all -n cinebook-dev

cd cinebook/terraform/envs/dev
terraform destroy
```

---

## 11. Where to Edit Configuration Settings (Kubernetes & AWS EKS)

| Setting | File / Resource to Edit | What to Change |
| :--- | :--- | :--- |
| **DB / RabbitMQ / JWT / SMTP Secrets** | `helm/cinebook/values.yaml` (dev), `cinebook-prod-secrets` Secret (prod), `helm/cinebook/templates/secret.yaml` | `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `SMTP_*` |
| **Frontend -> Backend & Microservice URLs** | `helm/cinebook/templates/configmap.yaml`, `helm/cinebook/templates/ingress.yaml` | `API_GATEWAY_HOST`, `AUTH_URL`–`PAYMENT_URL`, and Ingress `/api/*` routing |
| **Domain Host, Replicas, HPA & TLS** | `helm/cinebook/values-dev.yaml`, `helm/cinebook/values-prod.yaml` | `ingress.host`, `replicaCount`, HPA `minReplicas`/`maxReplicas`, `proxy-read-timeout: "3600"` |
| **AWS Infra (VPC, EKS, ECR, Jenkins, ACM)** | `terraform/envs/dev/terraform.tfvars`, `terraform/envs/prod/terraform.tfvars` | `enable_jenkins`, `allowed_jenkins_cidrs`, `enable_acm`, `acm_domain_name`, node sizing |

---

## 12. AWS Connectivity Handshake (`Terraform -> DB -> Backend -> Frontend`)

Exact **Generate -> Paste** sequence when deploying to AWS EKS:

1. **After `terraform apply` (`envs/dev` / `envs/prod`):**
   - Run `terraform output` -> generates `eks_cluster_name`, `ecr_repository_urls`, `jenkins_iam_role_arn`, and optional `acm_certificate_arn`.
   - **Paste into:**
     - `aws eks update-kubeconfig --region ap-south-1 --name <eks_cluster_name>`
     - `helm ... --set global.imageRegistry="<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com"`
     - `ingress-nginx` Helm `--set` (`$ACM_ARN`) if HTTPS is enabled.
2. **After DB Install (`bitnami/postgresql`, `redis`, `rabbitmq` or RDS):**
   - Run `kubectl get svc -n cinebook-dev` -> gives `cinebook-postgres-postgresql:5432`, `cinebook-redis-master:6379`, `cinebook-rabbitmq:5672` *(or your RDS endpoint)*.
   - **Paste into (`DB -> Backend`):**
     - **Dev Helm:** `--set-string secrets.databaseUrl="postgres://..."`, `--set config.redisUrl="redis://..."`, `--set-string secrets.rabbitmqUrl="amqp://..."` (or edit `helm/cinebook/values.yaml`).
     - **Prod Secret:** `kubectl create secret generic cinebook-prod-secrets -n cinebook-prod --from-literal=DATABASE_URL=...`.
3. **After Backend + Frontend Helm Install:**
   - Helm automatically wires Backend services (`<release>-auth:3000` .. `<release>-api-gateway:3000`) into `helm/cinebook/templates/configmap.yaml` (`API_GATEWAY_HOST`) and `helm/cinebook/templates/ingress.yaml` (`/api/*` -> `api-gateway:3000`, `/` -> `frontend:80`).
4. **After Ingress LoadBalancer Is Provisioned:**
   - Run `kubectl get svc -n ingress-nginx ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'` -> generates the public AWS ELB/NLB hostname.
   - **Paste into:** Your domain DNS record (`CNAME` / Route 53 Alias) matching `ingress.host` in `values-dev.yaml` / `values-prod.yaml`.
