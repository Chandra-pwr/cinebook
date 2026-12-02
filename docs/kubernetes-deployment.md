# CineBook — Deep Kubernetes (AWS EKS + Helm) Deployment Guide

This guide covers provisioning **AWS EKS (`ap-south-1`)** with Terraform, deploying cluster prerequisites (NGINX Ingress, Metrics Server, Data Tier, Prometheus/Grafana), and deploying CineBook using Helm's **library chart (`cinebook-lib`)** + **umbrella chart (`cinebook`)**.

---

## 1. Kubernetes Architecture Overview

- **EKS Cluster:** `cinebook-dev-eks` (`1.30`) with `2x t3.medium` **SPOT** worker nodes in private subnets across `ap-south-1a` and `ap-south-1b`.
- **Helm Chart Structure:**
  - `helm/cinebook-lib/` (`type: library`) defines reusable templates for `Deployment`, `Service`, `HorizontalPodAutoscaler`, `ConfigMap`, and `ServiceMonitor`.
  - `helm/cinebook/charts/<10 services>/` are 10 lightweight sub-charts inheriting from `cinebook-lib`.
  - `helm/cinebook/` wires shared ConfigMap (`AUTH_URL` .. `PAYMENT_URL`), Secret (`DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`), and NGINX Ingress (`/` -> `frontend:80`, `/api` -> `api-gateway:3000`).
- **Autoscaling (HPA):** Enabled on `seat-lock` and `booking` (`minReplicas: 2`, `maxReplicas: 10`, CPU utilization `60%`).
- **Security:** Every pod enforces `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, `RuntimeDefault` seccomp profile, and explicit CPU/memory `requests` and `limits`.

---

## 2. Step 1 — Provision AWS VPC, ECR & EKS with Terraform

### A. Bootstrap Remote State (One-Time)
```bash
cd cinebook/terraform/bootstrap
cp terraform.tfvars.example terraform.tfvars
# Replace <ACCOUNT_ID> in terraform.tfvars with your 12-digit AWS Account ID

terraform init
terraform plan
terraform apply
```

### B. Deploy VPC, 10 ECR Repositories & EKS Cluster
```bash
cd ../envs/dev
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
# Replace <ACCOUNT_ID> in backend.hcl

terraform init -backend-config=backend.hcl
terraform plan
terraform apply
```

### C. Connect `kubectl` to EKS
```bash
aws eks update-kubeconfig --region ap-south-1 --name cinebook-dev-eks
kubectl get nodes -o wide
```

---

## 3. Step 2 — Push Docker Images to ECR

Before Helm can pull images onto EKS nodes, build and push all 10 images (or let Jenkins do this in [jenkins-deployment.md](./jenkins-deployment.md)):

```bash
export AWS_REGION=ap-south-1
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
export TAG=$(git -C cinebook rev-parse --short HEAD)

aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_REGISTRY"

for svc in frontend api-gateway auth user movie theatre show seat-lock booking payment; do
  docker build -t "${ECR_REGISTRY}/cinebook/${svc}:${TAG}" "cinebook/services/${svc}"
  docker push "${ECR_REGISTRY}/cinebook/${svc}:${TAG}"
done
```

---

## 4. Step 3 — Install Cluster Add-ons (Ingress, Metrics Server, Monitoring)

```bash
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# 1. NGINX Ingress Controller (creates AWS LoadBalancer)
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  -n ingress-nginx --create-namespace

# 2. Metrics Server (required for HPA to read pod CPU)
helm upgrade --install metrics-server metrics-server/metrics-server \
  -n kube-system

# 3. Prometheus + Alertmanager + Grafana
helm upgrade --install prometheus prometheus-community/kube-prometheus-stack \
  -n monitoring --create-namespace \
  -f cinebook/monitoring/prometheus-values.yaml \
  --set grafana.adminPassword="<GRAFANA_ADMIN_PASSWORD>"

# 4. CineBook Alert Rules
kubectl apply -f cinebook/monitoring/alerts.yaml
```

---

## 5. Step 4 — Deploy Data Tier (PostgreSQL, Redis, RabbitMQ)

CineBook services expect `DATABASE_URL`, `REDIS_URL`, and `RABBITMQ_URL`. For a dev cluster, you can install Bitnami Helm charts in `cinebook-dev` (or point to managed AWS RDS / ElastiCache / Amazon MQ):

```bash
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update

# PostgreSQL (initialize schema from cinebook/db/init.sql)
helm upgrade --install cinebook-postgres bitnami/postgresql \
  -n cinebook-dev --create-namespace \
  --set auth.username=cinebook_app \
  --set auth.password="<POSTGRES_PASSWORD>" \
  --set auth.database=cinebook \
  --set-file primary.initdb.scripts.init\.sql=cinebook/db/init.sql

# Redis (standalone for dev)
helm upgrade --install cinebook-redis bitnami/redis \
  -n cinebook-dev \
  --set architecture=standalone \
  --set auth.enabled=false

# RabbitMQ
helm upgrade --install cinebook-rabbitmq bitnami/rabbitmq \
  -n cinebook-dev \
  --set auth.username=cinebook_mq \
  --set auth.password="<RABBITMQ_PASSWORD>"
```
*(Verify service DNS names with `kubectl get svc -n cinebook-dev` — e.g. `cinebook-postgres-postgresql:5432`, `cinebook-redis-master:6379`, `cinebook-rabbitmq:5672` — and pass the exact URLs in Step 6 below.)*

---

## 6. Step 5 — Deploy CineBook with Helm (`dev` & `prod`)

### A. Update Sub-Chart Dependencies & Lint
```bash
cd cinebook
for d in helm/cinebook/charts/*; do helm dependency update "$d"; done

helm lint helm/cinebook -f helm/cinebook/values-dev.yaml
helm lint helm/cinebook -f helm/cinebook/values-prod.yaml
```

### B. Dry-Run Template Inspection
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

### D. Production Deployment (`values-prod.yaml`)
Notice `values-prod.yaml` sets `secrets.create: false` and `global.existingSecret: "cinebook-prod-secrets"`. Pre-create the Kubernetes Secret securely before deploying:
```bash
kubectl create namespace cinebook-prod --dry-run=client -o yaml | kubectl apply -f -

kubectl create secret generic cinebook-prod-secrets \
  -n cinebook-prod \
  --from-literal=DATABASE_URL="postgres://cinebook_app:<PROD_DB_PASSWORD>@<RDS_ENDPOINT>:5432/cinebook" \
  --from-literal=RABBITMQ_URL="amqp://cinebook_mq:<PROD_MQ_PASSWORD>@<MQ_HOST>:5672" \
  --from-literal=JWT_SECRET="<PROD_JWT_SECRET>"

helm upgrade --install cinebook helm/cinebook \
  -n cinebook-prod \
  -f helm/cinebook/values-prod.yaml \
  --set global.imageRegistry="${ECR_REGISTRY}" \
  --set global.imageTag="${TAG}" \
  --atomic --timeout 5m
```

---

## 7. Step 6 — Verify Pods, Ingress, HPA & Monitoring

```bash
# Check pods, services, HPA, and Ingress
kubectl get pods,svc,hpa,ingress -n cinebook-dev

# Get NGINX Ingress external LoadBalancer hostname
INGRESS_HOST=$(kubectl get svc -n ingress-nginx ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
echo "Ingress URL: http://${INGRESS_HOST}"

# Test via Ingress (Host header matches values-dev.yaml: dev.cinebook.local)
curl -H "Host: dev.cinebook.local" "http://${INGRESS_HOST}/health"
curl -H "Host: dev.cinebook.local" "http://${INGRESS_HOST}/api/shows"

# Run k6 load test against Ingress and watch HPA scale seat-lock (2 -> 10)
kubectl get hpa -n cinebook-dev -w
```

---

## 8. Cleanup Order (Prevent Orphaned AWS Charges)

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
