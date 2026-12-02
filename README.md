# CineBook — Real-Time Three-Tier Movie Ticket Booking Platform

CineBook is a **BookMyShow-style** cloud-native movie ticket booking application built with **10 microservices**, **Docker**, **Terraform**, **AWS EKS (`ap-south-1`)**, **Helm**, **Jenkins CI/CD**, **Prometheus + Grafana**, and **k6** load testing.

This README is written as a **step-by-step beginner guide** so you can run the project locally first, test double-booking prevention, and then deploy it to AWS EKS.

For a deep dive into the microservices topology, Redis Pub/Sub -> SSE real-time seat sync, RabbitMQ event consumer, API contracts, and Terraform prod/dev architecture, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 1. How CineBook Works (Simple Overview)

```text
User Browser / k6
   │
   ▼
NGINX Ingress (or localhost:8080 / localhost:3000)
   ├── /      ──▶ frontend (React + NGINX)
   └── /api   ──▶ api-gateway (Node.js)
                     ├── auth       ──▶ PostgreSQL (Login / Register / JWT)
                     ├── user       ──▶ PostgreSQL (User profiles)
                     ├── movie      ──▶ PostgreSQL (Movies catalog)
                     ├── theatre    ──▶ PostgreSQL (Theatres & screens)
                     ├── show       ──▶ PostgreSQL (Showtimes & seat map)
                     ├── seat-lock  ──▶ Redis      (SET seat:{showId}:{seatId} {userId} NX EX 300)
                     ├── payment    ──▶ PostgreSQL (Payment processing)
                     └── booking    ──▶ PostgreSQL + RabbitMQ ("booking.confirmed" event)
```

### What happens when a user books a seat?
1. **Browse Shows:** `frontend` calls `api-gateway` -> `show` service to list movies, theatres, and available seats.
2. **Lock Seat (5-Minute Hold):** User clicks a seat -> `seat-lock` runs an atomic Redis command:
   ```text
   SET seat:{showId}:{seatId} {userId} NX EX 300
   ```
   - `NX` means **"only set if it does NOT already exist"**.
   - `EX 300` means **auto-expire in 300 seconds (5 minutes)**.
   - The first user gets **`201 Created`**. Anyone else clicking the same seat gets **`409 Conflict`** — preventing double booking!
3. **Pay & Confirm:** `booking` verifies the Redis lock belongs to that user, calls `payment`, saves the `CONFIRMED` booking in PostgreSQL, and publishes a `"booking.confirmed"` message to RabbitMQ.
4. **Observe Everything:** Every service exposes `/health` (for Kubernetes probes) and `/metrics` (for Prometheus & Grafana).

---

## 2. Required Tools & Detailed Installation Commands

Below is every tool used in CineBook, **why it is required**, and the **exact commands to install it** (tested syntax for **Ubuntu / Debian / Kali Linux**).

### Tools Overview

| Tool | Required For | Purpose in CineBook | Verify Command |
| :--- | :--- | :--- | :--- |
| **Git** | All Phases | Source control & Jenkins `git diff` service detection | `git --version` |
| **Docker Engine** | Phase 2, 4 | Builds the 10 microservice images | `docker --version` |
| **Docker Compose v2** | Phase 2 | Runs all 13 containers locally (`docker compose up`) | `docker compose version` |
| **curl & jq** | Phase 2, 6 | Tests `/health`, `/api/seats/lock`, `/api/bookings` | `curl --version && jq --version` |
| **k6** | Phase 6 | Runs 1,000-VU spike & 100-user double-booking tests | `k6 version` |
| **Node.js (v20+)** *(optional)* | Phase 2 | Local JS syntax checks (`node --check`) without Docker | `node --version` |
| **AWS CLI v2** | Phase 1, 4 | Authenticates with AWS, ECR (`docker login`), and EKS | `aws --version` |
| **Terraform (>= 1.5)** | Phase 1 | Provisions S3/DynamoDB, VPC, 10 ECR repos, and EKS | `terraform version` |
| **kubectl** | Phase 3–6 | Checks pods, HPA scaling, secrets, and Grafana port-forward | `kubectl version --client` |
| **Helm (v3/v4)** | Phase 3, 5 | Lints/renders `cinebook-lib` + `cinebook` & installs Prometheus | `helm version` |
| **Trivy** | Phase 4 | Scans Docker images for `HIGH,CRITICAL` CVEs in Jenkins | `trivy --version` |
| **Jenkins** *(CI server)* | Phase 4 | Executes `Jenkinsfile` (diff build -> Trivy -> ECR -> EKS) | `jenkins --version` |

> **If you only want to run CineBook locally first (Steps 1 & 2):** install **Git, Docker + Docker Compose v2, curl, jq, and k6**. Install AWS CLI, Terraform, kubectl, Helm, Trivy, and Jenkins when you are ready for AWS/CI-CD (Steps 4–6).

---

### Exact Installation Commands (Ubuntu / Debian / Kali Linux)

#### A. Base Utilities (`git`, `curl`, `jq`, `unzip`)
```bash
sudo apt-get update
sudo apt-get install -y git curl jq unzip ca-certificates gnupg lsb-release
```

#### B. Docker Engine + Docker Compose v2
```bash
# Add Docker's official GPG key & repository (Debian/Ubuntu)
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

# On Ubuntu replace "debian" with "ubuntu" and "$(lsb_release -cs)" with your Ubuntu codename (e.g. jammy/noble)
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian \
  bookworm stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Allow running docker without sudo (log out & back in after this)
sudo usermod -aG docker "$USER"
newgrp docker
```

#### C. k6 (Load & Double-Booking Testing)
```bash
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
  --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
  | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install -y k6
```

#### D. AWS CLI v2
```bash
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "/tmp/awscliv2.zip"
unzip -q /tmp/awscliv2.zip -d /tmp
sudo /tmp/aws/install
rm -rf /tmp/aws /tmp/awscliv2.zip
```

#### E. Terraform (`>= 1.5`)
```bash
wget -O- https://apt.releases.hashicorp.com/gpg | sudo gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com \
  $(grep -oP '(?<=UBUNTU_CODENAME=).*' /etc/os-release || echo bookworm) main" \
  | sudo tee /etc/apt/sources.list.d/hashicorp.list
sudo apt-get update
sudo apt-get install -y terraform
```

#### F. kubectl
```bash
KUBECTL_VERSION=$(curl -L -s https://dl.k8s.io/release/stable.txt)
curl -LO "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/amd64/kubectl"
sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl
rm -f kubectl
```

#### G. Helm
```bash
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
```

#### H. Trivy (Container Vulnerability Scanner for Jenkins)
```bash
sudo apt-get install -y wget apt-transport-https gnupg
wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key | sudo gpg --dearmor -o /usr/share/keyrings/trivy.gpg
echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" \
  | sudo tee /etc/apt/sources.list.d/trivy.list
sudo apt-get update
sudo apt-get install -y trivy
```

#### I. Jenkins (Quick Local CI Server via Docker)
If you want to run Jenkins locally with Docker socket access:
```bash
docker run -d --name jenkins \
  -p 8081:8080 -p 50000:50000 \
  -v jenkins_home:/var/jenkins_home \
  -v /var/run/docker.sock:/var/run/docker.sock \
  jenkins/jenkins:lts
```
*(Or install natively via the official Debian repository at `https://pkg.jenkins.io/debian-stable/`. Ensure `git`, `docker`, `trivy`, `aws`, `helm`, and `kubectl` are installed inside the Jenkins agent.)*

#### Verify All Tools in One Command
```bash
for cmd in git docker curl jq k6 aws terraform kubectl helm trivy; do
  printf "%-12s -> " "$cmd"
  command -v "$cmd" >/dev/null && echo "INSTALLED ($(command -v "$cmd"))" || echo "MISSING"
done
docker compose version >/dev/null 2>&1 && echo "compose      -> INSTALLED" || echo "compose      -> MISSING"
```

---

## 3. Repository Structure

```text
cinebook/
├── db/init.sql                        # PostgreSQL tables & sample movies/theatres/shows
├── services/                          # 10 microservices (multi-stage non-root Dockerfiles)
│   ├── frontend/                      # React + Vite + NGINX unprivileged (port 8080)
│   ├── api-gateway/                   # Express router (port 3000)
│   ├── auth/, user/, movie/, theatre/, show/, seat-lock/, booking/, payment/
├── helm/
│   ├── cinebook-lib/                  # Shared Helm library chart (Deployment, Service, HPA, ServiceMonitor)
│   └── cinebook/                      # Umbrella chart + 10 sub-charts + values-dev.yaml / values-prod.yaml
├── terraform/
│   ├── bootstrap/                     # Creates S3 state bucket + DynamoDB lock table
│   ├── modules/{vpc,ecr,eks}/         # Reusable AWS modules (ap-south-1)
│   └── envs/dev/                      # Dev environment (VPC, 10 ECR repos, 2x t3.medium SPOT EKS)
├── monitoring/
│   ├── prometheus-values.yaml         # kube-prometheus-stack Helm values
│   ├── alerts.yaml                    # PrometheusRule (restarts, 5xx, p95 latency, seat-lock CPU)
│   └── dashboards/                    # RED, Business, and Infra Grafana JSON dashboards
├── tests/k6/load-test.js              # 1000-VU spike + 100-user double-booking contention test
├── docs/
│   ├── docker-deployment.md           # Deep guide: multi-stage Dockerfiles, Compose, curl/DB checks
│   ├── kubernetes-deployment.md       # Deep guide: Terraform EKS, Helm charts, Ingress, HPA, data tier
│   ├── jenkins-deployment.md          # Deep guide: Jenkins server, credentials, 9-stage CI/CD pipeline
│   ├── error-based-learning.template.md # Starter template (auto-creates local docs/error-based-learning.md on clone)
│   └── log-error.sh                   # Helper script to initialize & log new errors + fixes
├── AGENTS.md                          # Workspace rule for automatic error logging
├── docker-compose.yml                 # Local 13-container stack
└── Jenkinsfile                        # CI/CD pipeline (diff build -> Trivy -> ECR -> Helm dev/prod)
```

---

## Deep Deployment Guides (`docs/`)

For full architecture internals, line-by-line command explanations, and troubleshooting, read each dedicated guide:

- **Docker Deployment:** [docs/docker-deployment.md](docs/docker-deployment.md) — 13-container Compose topology, multi-stage non-root Dockerfiles, `.env` setup, Redis/Postgres verification, and troubleshooting.
- **Kubernetes (EKS + Helm) Deployment:** [docs/kubernetes-deployment.md](docs/kubernetes-deployment.md) — Terraform VPC/ECR/EKS provisioning, ECR image push, NGINX Ingress, Metrics Server, Prometheus/Grafana, Bitnami Postgres/Redis/RabbitMQ, Helm `dev`/`prod` deploy, and HPA verification.
- **Jenkins CI/CD Deployment:** [docs/jenkins-deployment.md](docs/jenkins-deployment.md) — Agent CLI setup, required Jenkins plugins, exact 5 credential IDs, `BUILD_ALL=true` initial run, Trivy CVE gate, and dev-to-prod promotion.
- **Architecture & Connectivity Map:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Separated component layers, configuration cheat sheet, and the end-to-end **`Terraform -> DB -> Backend -> Frontend` Generate & Paste URL handshake**.
- **Error-Based Learning Template:** [docs/error-based-learning.template.md](docs/error-based-learning.template.md) — Starter template used to create a fresh local `docs/error-based-learning.md` per clone (git-ignored).

---

## 4. Step-by-Step Guide (From Zero to Cloud)

### Step 1: Run CineBook Locally with Docker Compose

1. **Go to the project root and create your `.env` file:**
   ```bash
   cd cinebook
   cp .env.example .env
   ```
2. **Open `.env` and replace the `<...>` placeholders** with simple local dev values (for example: `cinebook_dev_pass`, `cinebook_mq_pass`, `super_secret_local_jwt`):
   ```ini
   POSTGRES_DB=cinebook
   POSTGRES_USER=cinebook_app
   POSTGRES_PASSWORD=<POSTGRES_PASSWORD>
   RABBITMQ_USER=cinebook_mq
   RABBITMQ_PASSWORD=<RABBITMQ_PASSWORD>
   JWT_SECRET=<JWT_SECRET>
   ```
   *(Do not worry: `.env` is listed in `.gitignore`, so Git will never push your passwords.)*

3. **Build and start all 13 containers** (PostgreSQL, Redis, RabbitMQ + 10 microservices):
   ```bash
   docker compose up --build -d
   ```
4. **Verify all containers are healthy/running:**
   ```bash
   docker compose ps
   curl -s http://localhost:3000/health
   ```
   Expected output: `{"status":"ok","service":"api-gateway",...}`

5. **Test the booking flow end-to-end:**
   - **Browser UI:** Open `http://localhost:8080` -> click a show -> select a seat -> click **Confirm & Pay**.
   - **Or test via `curl` in terminal:**
     ```bash
     # 1) List seeded shows
     curl -s http://localhost:3000/api/shows

     # 2) User u1 locks seat A1 (Expected: HTTP 201 Created)
     curl -i -X POST http://localhost:3000/api/seats/lock \
       -H "Content-Type: application/json" \
       -d '{"showId":1,"seatId":"A1","userId":"u1"}'

     # 3) User u2 tries to lock the SAME seat A1 (Expected: HTTP 409 Conflict)
     curl -i -X POST http://localhost:3000/api/seats/lock \
       -H "Content-Type: application/json" \
       -d '{"showId":1,"seatId":"A1","userId":"u2"}'

     # 4) Inspect the live Redis lock key & TTL
     docker compose exec redis redis-cli KEYS "seat:*"
     docker compose exec redis redis-cli TTL "seat:1:A1"

     # 5) Confirm booking + publish RabbitMQ event (Expected: HTTP 201, eventPublished: true)
     curl -i -X POST http://localhost:3000/api/bookings \
       -H "Content-Type: application/json" \
       -d '{"showId":1,"seatId":"A1","userId":"u1","amount":450}'
     ```
   - **Check RabbitMQ UI:** Open `http://localhost:15672` (log in with your `.env` `RABBITMQ_USER` / `RABBITMQ_PASSWORD`) -> **Queues** -> `booking.confirmed` to see published booking events!

---

### Step 2: Run Load & Double-Booking Tests (`k6`)

With Docker Compose running, execute the k6 test suite:

```bash
k6 run -e BASE_URL=http://localhost:3000 -e LOCK_PATH=/api/seats/lock tests/k6/load-test.js
```

**What this test does (takes ~90 seconds):**
1. **`spike_1000_vus` (0s–80s):** Ramps up to **1,000 Virtual Users** hitting `/api/seats/lock` on unique seats to test throughput and p95 latency (`< 500ms`).
2. **`double_booking_100_users` (90s+):** Fires **100 concurrent users** at the **exact same seat (`VIP-A1`)** and verifies:
   - `double_book_locked_success`: **`count == 1`** (only 1 user wins)
   - `double_book_conflict`: **`count == 99`** (99 users blocked with `409 Conflict`)

> **Beginner Note:** On a single laptop running only 1 `api-gateway` and 1 `seat-lock` container, `double_book_locked_success` and `double_book_conflict` will pass (`1` vs `99`), while `p(95)` during the 1,000-VU spike may slightly cross `500ms` (e.g., ~507ms). On AWS EKS (Step 5), Kubernetes HPA automatically scales `seat-lock` from `2 -> 10` pods to handle the spike!

When finished testing locally, you can stop the containers anytime with:
```bash
docker compose down
```

---

### Step 3: Push Code to Git (Without Secrets)

Before connecting Jenkins, push your repo to GitHub/GitLab:
```bash
cd cinebook
git status                    # Confirm .env is NOT listed
git add .
git commit -m "feat: initial CineBook microservices platform"
git remote add origin <YOUR_GIT_REPO_URL>
git push -u origin main
```

---

### Step 4: Provision AWS Infrastructure with Terraform (`ap-south-1`)

> **Warning:** Running `terraform apply` creates real AWS resources (NAT Gateway, EKS control plane, EC2 SPOT nodes) that cost money. Always run Step 7 (`terraform destroy`) after your demo.

1. **Configure AWS CLI credentials:**
   ```bash
   aws configure
   # Region: ap-south-1
   aws sts get-caller-identity   # Note your 12-digit Account ID
   ```

2. **Step 4A — Create Remote State Storage (S3 + DynamoDB):**
   ```bash
   cd cinebook/terraform/bootstrap
   cp terraform.tfvars.example terraform.tfvars
   # Edit terraform.tfvars and replace <ACCOUNT_ID> with your AWS Account ID

   terraform init
   terraform plan
   terraform apply
   ```

3. **Step 4B — Create VPC, 10 ECR Repos, and EKS (`2x t3.medium` SPOT):**
   ```bash
   cd ../envs/dev
   cp backend.hcl.example backend.hcl
   cp terraform.tfvars.example terraform.tfvars
   # Edit backend.hcl and replace <ACCOUNT_ID> with your AWS Account ID

   terraform init -backend-config=backend.hcl
   terraform plan
   terraform apply
   ```

4. **Connect `kubectl` to your new EKS cluster:**
   ```bash
   aws eks update-kubeconfig --region ap-south-1 --name cinebook-dev-eks
   kubectl get nodes
   ```
   You should see 2 `Ready` `t3.medium` SPOT worker nodes.

---

### Step 5: Install Ingress, Metrics Server & Monitoring on EKS

1. **Install NGINX Ingress Controller** (routes external traffic into `frontend` and `api-gateway`):
   ```bash
   helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
   helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
   helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
   helm repo update

   helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
     -n ingress-nginx --create-namespace
   ```

2. **Install Kubernetes Metrics Server** (required for `seat-lock` & `booking` HPA autoscaling):
   ```bash
   helm upgrade --install metrics-server metrics-server/metrics-server -n kube-system
   ```

3. **Install Prometheus + Alertmanager + Grafana (`kube-prometheus-stack`):**
   ```bash
   helm upgrade --install prometheus prometheus-community/kube-prometheus-stack \
     -n monitoring --create-namespace \
     -f cinebook/monitoring/prometheus-values.yaml \
     --set grafana.adminPassword="<GRAFANA_ADMIN_PASSWORD>"

   kubectl apply -f cinebook/monitoring/alerts.yaml
   ```

4. **Access Grafana UI locally:**
   ```bash
   kubectl port-forward -n monitoring svc/prometheus-grafana 3001:80
   ```
   Open `http://localhost:3001` (user `admin`), then import the 3 dashboards from `cinebook/monitoring/dashboards/`:
   - `red-dashboard.json` (Rate, Errors, Duration)
   - `business-dashboard.json` (Bookings/min, Seat lock success vs conflict, Payment failures)
   - `infra-dashboard.json` (Node CPU/Memory, Pod count vs HPA, RabbitMQ queue depth)

---

### Step 6: Build, Scan & Deploy CineBook (Manual Helm or Jenkins)

#### Option A: Validate & Deploy Helm Chart Manually
> **Important:** Make sure you also have PostgreSQL, Redis, and RabbitMQ deployed in the cluster (e.g., via Bitnami Helm charts or RDS/ElastiCache) and update `config.redisUrl` / `--set-string secrets.*` to match their service names.

```bash
cd cinebook
# Package cinebook-lib into each of the 10 sub-charts
for d in helm/cinebook/charts/*; do helm dependency update "$d"; done

# Lint dev and prod values
helm lint helm/cinebook -f helm/cinebook/values-dev.yaml
helm lint helm/cinebook -f helm/cinebook/values-prod.yaml

# Deploy to cinebook-dev namespace
helm upgrade --install cinebook helm/cinebook \
  -n cinebook-dev --create-namespace \
  -f helm/cinebook/values-dev.yaml \
  --set global.imageRegistry="<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com" \
  --set global.imageTag="<GIT_SHORT_SHA>" \
  --set-string secrets.databaseUrl="postgres://cinebook_app:<POSTGRES_PASSWORD>@<POSTGRES_HOST>:5432/cinebook" \
  --set-string secrets.rabbitmqUrl="amqp://cinebook_mq:<RABBITMQ_PASSWORD>@<RABBITMQ_HOST>:5672" \
  --set-string secrets.jwtSecret="<JWT_SECRET>" \
  --atomic --timeout 5m
```

#### Option B: Automated CI/CD with Jenkins (`Jenkinsfile`)
1. Ensure your Jenkins agent has: `git`, `docker`, `trivy`, `aws`, `helm`, and `kubectl`.
2. In **Jenkins -> Manage Credentials**, create:
   - `cinebook-aws-account-id` (*Secret text*: your 12-digit AWS Account ID)
   - `cinebook-aws-creds` (*AWS Credentials*: IAM user/role with ECR + EKS permissions)
   - `cinebook-dev-database-url`, `cinebook-dev-rabbitmq-url`, `cinebook-dev-jwt-secret` (*Secret text*)
3. Create a **Pipeline** job pointing to your Git repo's `Jenkinsfile`.
4. On the **first run**, check **`BUILD_ALL=true`** so all 10 Docker images are built, scanned with Trivy (`HIGH,CRITICAL`), pushed to ECR, deployed to `cinebook-dev`, smoke-tested, and held at the **Manual Approval** gate before `cinebook-prod`.
5. On future commits, Jenkins automatically detects changed folders under `services/` via `git diff` and builds only what changed.

#### Watch HPA Auto-Scale Under Load
```bash
# Terminal 1: Watch HPA & pods
kubectl get hpa,pods -n cinebook-dev -w

# Terminal 2: Run k6 against your NGINX Ingress external URL
k6 run -e BASE_URL=http://<INGRESS_LB_DNS> -e LOCK_PATH=/api/seats/lock cinebook/tests/k6/load-test.js
```

---

## 5. Cost Optimization & Cleanup (`terraform destroy`)

To avoid ongoing AWS charges after finishing your demo, **always clean up in this exact order** (deleting Kubernetes LoadBalancers first prevents `terraform destroy` from hanging on VPC ENIs):

1. **Delete Helm releases & PVCs from EKS:**
   ```bash
   helm uninstall cinebook -n cinebook-dev
   helm uninstall prometheus -n monitoring
   helm uninstall ingress-nginx -n ingress-nginx
   kubectl delete pvc --all -n cinebook-dev
   ```
2. **Destroy EKS, ECR, and VPC:**
   ```bash
   cd cinebook/terraform/envs/dev
   terraform destroy
   ```
3. *(Optional)* **Destroy Terraform Remote State Bucket & Lock Table:**
   ```bash
   cd ../../bootstrap
   terraform destroy
   ```
   *(If S3 bucket is non-empty, empty old state versions in AWS S3 or set `force_destroy = true` first.)*

---

## 6. Troubleshooting & Error-Based Learning

Each clone starts with a fresh, git-ignored `docs/error-based-learning.md` initialized automatically from [docs/error-based-learning.template.md](docs/error-based-learning.template.md) whenever an error is logged via `./docs/log-error.sh` or the workspace rule in [AGENTS.md](AGENTS.md) — so your local troubleshooting log stays personal and clean for anyone else cloning the repo.

---

## Resume Line

> Architected and automated **CineBook**, a 10-microservice real-time movie ticket booking platform on **AWS EKS (`ap-south-1`)** using **Terraform** (VPC, SPOT nodes, ECR), **Docker**, **Helm** (library + umbrella charts with HPA), **Jenkins** CI/CD (diff-based builds, Trivy scanning, atomic dev/prod promotion), **Prometheus/Grafana** (RED, business, and infra observability), and **Redis** (`SET NX EX 300`) verified under **1,000-VU k6 spike** and **100-user double-booking contention** tests.
