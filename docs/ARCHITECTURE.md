# CineBook Architecture & Engineering Design

CineBook is a 3-tier, event-driven movie ticket booking platform built with **10 containerized microservices**, **PostgreSQL**, **Redis** (atomic distributed locking + Pub/Sub), **RabbitMQ** (durable async events), **Server-Sent Events (SSE)** for real-time seat synchronization, **Terraform (AWS EKS + VPC + ECR)**, **Helm**, **Jenkins CI/CD**, and **Prometheus + Grafana** observability.

---

## 1. High-Level System Topology

```text
Browser (React SPA + EventSource SSE)
   │
   ▼
NGINX (frontend:8080 / K8s Ingress)
   ├── Static UI (/ , /assets/*)
   └── Reverse Proxy (/api/* , proxy_buffering off for SSE)
         │
         ▼
api-gateway (:3000) ── JWT Auth Guard (HS256) + SSE Stream Passthrough
   ├── /api/auth       ──▶ auth (:3000)       ──▶ PostgreSQL (users, bcrypt hashes)
   ├── /api/users      ──▶ user (:3000)       ──▶ PostgreSQL (profiles)
   ├── /api/movies     ──▶ movie (:3000)      ──▶ PostgreSQL (catalog)
   ├── /api/theatres   ──▶ theatre (:3000)    ──▶ PostgreSQL (venues & screens)
   ├── /api/shows      ──▶ show (:3000)       ──▶ PostgreSQL (showtimes & seat status)
   ├── /api/seats      ──▶ seat-lock (:3000)  ──▶ Redis (SET NX EX 300 + Pub/Sub seat-events:*)
   ├── /api/payments   ──▶ payment (:3000)    ──▶ PostgreSQL (payment records)
   └── /api/bookings   ──▶ booking (:3000)    ──▶ PostgreSQL + RabbitMQ (cinebook.events / booking.confirmed)
```

---

## 2. Real-Time Seat Synchronization (Redis Pub/Sub -> SSE)

Multiple browser tabs viewing the same show receive instantaneous seat transitions (`LOCKED`, `RELEASED`, `BOOKED`) without page refreshes:

1. **Client Subscription (`GET /api/seats/stream/:showId`):**
   - `frontend` opens a browser `EventSource` for the selected show.
   - `nginx.conf` disables response buffering (`proxy_buffering off; proxy_read_timeout 3600s;`) on `/api/`.
   - `api-gateway` detects `Content-Type: text/event-stream`, sets `Cache-Control: no-cache` and `X-Accel-Buffering: no`, and streams upstream readable chunks directly to the browser.
   - `seat-lock` registers the response stream per `showId` and sends `: ping` keepalives every 20 seconds.
2. **State Mutation & Broadcast:**
   - **Hold (`POST /seats/lock`):** Executes atomic `SET seat:{showId}:{seatId} {userId} NX EX 300`, returning `201` on acquisition or `409` if already held; publishes `{ showId, seatId, status: "LOCKED", userId }` to Redis channel `seat-events:{showId}`.
   - **Manual Release (`DELETE /seats/lock`):** Validates ownership and deletes the key; publishes `status: "RELEASED"`.
   - **Confirmation (`POST /seats/confirm`):** Called by `booking` right after persisting the confirmed booking; removes the temporary Redis lock key and publishes `status: "BOOKED"`.
   - Every `seat-lock` replica receives `seat-events:*` via a dedicated Redis subscriber client (`psubscribe`) and pushes the SSE `seat-update` event to connected clients on that replica.

---

## 3. Double-Booking Prevention (Defense in Depth)

1. **Layer 1 — Edge Lock in Redis:** `SET key user NX EX 300` serializes concurrent clicks on the same seat in O(1) time with automatic 5-minute TTL recovery if a user drops off.
2. **Layer 2 — Ownership Check at Checkout:** `booking` verifies with `seat-lock` that the caller owns the lock for every requested seat before charging `payment`.
3. **Layer 3 — Database Integrity in PostgreSQL:** Even if Redis restarts between lock check and commit, the database enforces a partial unique constraint on confirmed seats for a show (`WHERE status = 'CONFIRMED'`), returning HTTP `409` on conflict.

---

## 4. Asynchronous Event Pipeline (RabbitMQ)

```text
booking (POST /bookings)
   │ 1. Persist CONFIRMED booking in PostgreSQL
   │ 2. Notify seat-lock (/seats/confirm) -> SSE "BOOKED"
   │ 3. Publish JSON payload to topic exchange "cinebook.events"
   │    (routing key: "booking.confirmed", persistent delivery)
   ▼
RabbitMQ ("booking.confirmed" queue)
   ▼
booking consumer (startConsumer)
   │ 1. Consumes queue events into bounded in-memory telemetry buffer (latest 30)
   │ 2. Persists user ticket alert into PostgreSQL "notifications" table
   │ 3. Pushes real-time SSE "notification" event to connected user streams
   ▼
AdminDashboard ("Recent Consumed booking.confirmed Events") & User Bell UI (🔔)
```

---

## 5. Core API Contracts

| Route Prefix | Backing Service | Auth | Notes |
| :--- | :--- | :--- | :--- |
| `/api/auth/register`, `/api/auth/login` | `auth` | Public | Issues signed JWT (`sub`, `email`, `role`, `name`) |
| `/api/movies`, `/api/theatres`, `/api/shows` | `movie`, `theatre`, `show` | GET public; write `admin` | Catalog & showtime queries (`GET /api/shows/:id/seats`) |
| `/api/seats/stream/:showId` | `seat-lock` | Public SSE stream | Live `seat-update` push events |
| `/api/seats/lock`, `/api/seats/confirm` | `seat-lock` | Authenticated | Atomic `SET NX EX 300` holds & confirm notifications |
| `/api/bookings`, `/api/bookings/user/:id` | `booking` | Authenticated | Checkout workflow & ticket history |
| `/api/bookings/notifications/*` | `booking` | Authenticated | Ticket alerts (`GET /:userId`, `PATCH /:userId/read`, SSE `stream/:userId`) |
| `/api/bookings/events` | `booking` | Admin dashboard | Recent consumed RabbitMQ `booking.confirmed` events |
| `/health`, `/metrics` | All 10 services | Cluster internal | Kubernetes readiness/liveness + Prometheus scraping |

---

## 6. Infrastructure, Security & Observability

- **100% Terraform AWS Provisioning (`terraform/`):**
  - `bootstrap/`: Versioned, encrypted S3 state bucket + DynamoDB lock table.
  - `modules/vpc/`: VPC, Multi-AZ public/private subnets, IGW, NAT Gateway(s), and EKS ELB/internal-ELB subnet tags.
  - `modules/ecr/`: 10 shared ECR repositories (`cinebook/<service>`) with scan-on-push & lifecycle policies.
  - `modules/eks/`: EKS cluster (`API_AND_CONFIG_MAP` access), cluster SG, OIDC provider, managed node group (`SPOT` in `dev`, `ON_DEMAND` in `prod`), `vpc-cni` / `kube-proxy` / `coredns` / `aws-ebs-csi-driver` (with IRSA role), and automated `aws_eks_access_entry` grants.
  - `modules/jenkins/`: Terraform-managed Jenkins CI/CD EC2 instance (IMDSv2, encrypted gp3), Security Group (`8080` restricted CIDR, SSM-first without open port `22`), IAM Instance Profile (ECR push + EKS describe + SSM), and `user_data` installing Docker, Jenkins, Trivy, AWS CLI v2, `kubectl`, and Helm.
  - `modules/acm/`: Optional AWS Certificate Manager (ACM) DNS-validated TLS certificate (`aws_acm_certificate`, optional Route 53 validation) for HTTPS termination on the AWS Load Balancer in front of NGINX Ingress.
  - `envs/dev/` (`10.0.0.0/16`) and `envs/prod/` (`10.1.0.0/16`) wire these reusable modules cleanly with zero manual AWS Console steps.
- **Containers & Kubernetes (`helm/`):**
  - Non-root container users (`appuser` / `nginx-unprivileged` on port `8080`), read-only / hardened Helm defaults via `cinebook-lib` + `cinebook`, HPAs in `values-prod.yaml`, and Kubernetes `Secret` templating (no hardcoded credentials).
- **Observability (`monitoring/`):**
  - Every Node.js service and NGINX frontend exports Prometheus `/metrics`; bundled Grafana dashboard templates (`monitoring/dashboards/`) visualize request rates, latency, error budgets, and pod health alongside Admin Dashboard real-time analytics.

---

## 7. Separated Architecture Map (Layer by Layer)

To keep responsibilities clear for developers and students, every file in CineBook belongs to one of **6 distinct layers**:

### A. Application Codes (`services/*/src/` & `db/`)
- **Frontend UI (React + Vite):** `services/frontend/src/` (`App.jsx`, `components/AdminDashboard.jsx`, `components/PosterArt.jsx`, `styles.css`, `main.jsx`), `services/frontend/index.html`, `services/frontend/vite.config.js`, `services/frontend/nginx.conf`.
- **API Gateway:** `services/api-gateway/src/` (`config/app.config.js`, `index.js` — upstream service map, JWT pass-through, SSE streaming, graceful shutdown).
- **8 Backend Microservices (Node.js + Express — Enterprise Modular Layout):**
  - Each service follows a clean layered structure (`src/config/app.config.js`, `src/config/database.js` or `redis.js`, `src/routes/*.routes.js`, `src/services/*.service.js`, and `src/index.js` bootstrap with live DB/Redis `/health` checks & `SIGTERM`/`SIGINT` graceful shutdown):
    - `services/auth/src/` (`config/`, `services/password.service.js`, `routes/auth.routes.js`)
    - `services/user/src/`, `services/movie/src/`, `services/theatre/src/`, `services/show/src/` (`config/`, `routes/`)
    - `services/seat-lock/src/` (`config/redis.js`, atomic `SET NX EX 300`, Pub/Sub `seat-events:*`, SSE `/seats/stream/:showId`)
    - `services/payment/src/` (`config/`, payment ledger)
    - `services/booking/src/` (`config/`, `services/email.service.js`, `services/notification.service.js`, `services/rabbitmq.service.js`, `routes/booking.routes.js`)
- **Database Schema & Seed Data:** `db/init.sql` (Postgres tables, `uniq_confirmed_show_seat` partial unique index, initial movies/theatres/shows).

### B. Docker Layer (Per-Service Containerization)
- **Container Build Specs:** `services/<10 services>/Dockerfile` (multi-stage builds, non-root `appuser` / `nginx` UID `101`, `/health` & `/metrics`).
- **Build Exclusions & Manifests:** `services/<10 services>/.dockerignore` and `services/<10 services>/package.json`.

### C. Docker Compose Layer (Local Multi-Container Orchestration)
- **Stack Definition:** `docker-compose.yml` (wires 13 containers: 10 microservices + PostgreSQL 16 + Redis 7 + RabbitMQ 3.13 Management with healthchecks and `DATABASE_URL` / `REDIS_URL` / `RABBITMQ_URL` env injection).
- **Local Environment Templates:** `.env.example` (template) and `.env` (git-ignored local credentials).

### D. Kubernetes Layer (AWS EKS + Helm + Observability)
- **Cloud Provisioning (`terraform/`):**
  - `terraform/bootstrap/` (S3 state bucket + DynamoDB lock)
  - `terraform/modules/vpc/`, `modules/ecr/`, `modules/eks/` (`vpc-cni`, `kube-proxy`, `coredns`, `aws-ebs-csi-driver`, OIDC IRSA, Access Entries)
  - `terraform/envs/dev/` & `terraform/envs/prod/`
- **Helm Charts (`helm/`):**
  - `helm/cinebook-lib/` (reusable Deployment, Service, HPA, ConfigMap, ServiceMonitor templates)
  - `helm/cinebook/` (umbrella chart, 10 sub-charts, `values.yaml`, `values-dev.yaml`, `values-prod.yaml`, Ingress + Secrets)
- **Monitoring (`monitoring/`):** `prometheus-values.yaml`, `alerts.yaml`, `dashboards/` (`red-dashboard.json`, `business-dashboard.json`, `infra-dashboard.json`).

### E. Jenkins Deployment Layer (CI/CD Automation)
- **Pipeline Code:** `Jenkinsfile` (9 stages: changed-service detection via `git diff` -> parallel Docker builds -> Trivy CVE gate -> ECR push -> Helm lint -> Dev deploy -> Smoke test -> Manual approval -> Prod deploy).
- **Jenkins AWS Server Provisioning:** `terraform/modules/jenkins/` (`main.tf`, `user_data.sh.tpl`, `variables.tf`, `outputs.tf` creating EC2 + SG + IAM Role + preinstalled CI/CD tools).
- **Setup Guide:** `docs/jenkins-deployment.md`.

### F. Supporting Files (Docs, Load Tests & Workspace Automation)
- **Documentation (`docs/`, `README.md`):** `README.md`, `docs/ARCHITECTURE.md`, `docs/docker-deployment.md`, `docs/kubernetes-deployment.md`, `docs/jenkins-deployment.md`.
- **Error-Based Learning:** `AGENTS.md`, `docs/error-based-learning.template.md`, `docs/log-error.sh`, `.agents/hooks.json`, `.agents/scripts/capture-error.py`, git-ignored `docs/error-based-learning.md`.
- **Performance & Security Load Tests:** `tests/k6/load-test.js` (1,000-VU spike + 100-user double-booking contention).

---

## 8. Configuration Cheat Sheet (Where to Edit Settings)

| What You Want to Configure | Exact File(s) to Edit | Key Settings / Variables |
| :--- | :--- | :--- |
| **Database Credentials (Local Compose)** | `.env` (copied from `.env.example`), `docker-compose.yml` | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL` |
| **Database URL (Kubernetes / EKS)** | `helm/cinebook/values.yaml` (dev), `cinebook-prod-secrets` Secret (prod), Jenkins `cinebook-dev-database-url` | `secrets.databaseUrl` / `DATABASE_URL` (`postgres://user:pass@host:5432/cinebook`) |
| **DB Pool & Service Defaults** *(Spring `application.properties` equivalent)* | `services/<svc>/src/config/app.config.js` & `database.js` | `PG_POOL_MAX`, `idleTimeoutMillis`, `connectionTimeoutMillis`, `port` |
| **Database Tables & Seed Data** | `db/init.sql` | Schema DDL, `uniq_confirmed_show_seat`, initial movies/theatres/shows |
| **Frontend → Backend URL (Local Vite Dev)** | `services/frontend/vite.config.js` | `server.proxy['/api']` -> `http://localhost:3000` |
| **Frontend → Backend URL (Docker / NGINX)** | `services/frontend/nginx.conf`, `services/frontend/Dockerfile`, `docker-compose.yml` | `API_GATEWAY_HOST` (`api-gateway:3000`) used in `proxy_pass http://${API_GATEWAY_HOST};` |
| **Frontend → Backend URL (Kubernetes Ingress)** | `helm/cinebook/templates/configmap.yaml`, `helm/cinebook/templates/ingress.yaml` | `API_GATEWAY_HOST` + Ingress `/api/*` routing to `<release>-api-gateway:3000` |
| **API Gateway → 8 Microservices** | `services/api-gateway/src/config/app.config.js`, `docker-compose.yml`, `helm/cinebook/templates/configmap.yaml` | `AUTH_URL`, `USER_URL`, `MOVIE_URL`, `THEATRE_URL`, `SHOW_URL`, `SEAT_LOCK_URL`, `BOOKING_URL`, `PAYMENT_URL` |
| **Email Notifications (SMTP / Gmail / SES)** | `.env` (local), `helm/cinebook/templates/secret.yaml`, `services/booking/src/config/app.config.js` | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` |
| **HTTPS / ACM SSL Certificate (AWS EKS)** | `terraform/envs/{dev,prod}/terraform.tfvars`, `helm/cinebook/values-prod.yaml`, `docs/kubernetes-deployment.md` | `enable_acm = true`, `acm_domain_name`, `aws-load-balancer-ssl-cert` ARN on `ingress-nginx` |

---

## 9. Deployment Connectivity Handshake (`Terraform -> DB -> Backend -> Frontend`)

Follow this exact **Generate -> Paste -> Verify** sequence so every layer discovers the next layer's URL without errors:

| Stage & Action | What URL / Output Gets Generated | Exact File / Place Where You Paste It |
| :--- | :--- | :--- |
| **1. `terraform apply` (`envs/dev` or `prod`)** | • `eks_cluster_name`<br>• `ecr_repository_urls` (`<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com`)<br>• `jenkins_url` & `jenkins_iam_role_arn`<br>• `acm_certificate_arn` | • Run `aws eks update-kubeconfig --name <eks_cluster_name>`<br>• Paste `<ACCOUNT_ID>` into `Jenkinsfile` (`cinebook-aws-account-id`) & Helm `--set global.imageRegistry`<br>• Paste `jenkins_iam_role_arn` into `terraform/envs/prod/terraform.tfvars` (`extra_cluster_admin_role_arns`)<br>• Paste `acm_certificate_arn` into `ingress-nginx` `--set controller.service.annotations."service.beta.kubernetes.io/aws-load-balancer-ssl-cert"` |
| **2. Deploy DB (`postgres`, `redis`, `rabbitmq`)** | • Local Compose DNS: `postgres:5432`, `redis:6379`, `rabbitmq:5672`<br>• K8s Service DNS (`kubectl get svc -n cinebook-dev`): `cinebook-postgres-postgresql:5432`, `cinebook-redis-master:6379`, `cinebook-rabbitmq:5672` *(or external RDS endpoint)* | • **Local:** `.env` (`POSTGRES_*`, `RABBITMQ_*`) -> auto-wired into `docker-compose.yml` (`DATABASE_URL`, `REDIS_URL`, `RABBITMQ_URL`)<br>• **K8s Dev:** `helm upgrade --set-string secrets.databaseUrl=...` (or `helm/cinebook/values.yaml`)<br>• **K8s Prod:** `kubectl create secret generic cinebook-prod-secrets --from-literal=DATABASE_URL=...`<br>• **Jenkins:** Credentials `cinebook-dev-database-url` & `cinebook-dev-rabbitmq-url`<br>• *(Backend code reads `process.env.DATABASE_URL` in `services/<svc>/src/config/app.config.js` — no code change needed)* |
| **3. Deploy Backend (`api-gateway` + 8 services)** | • Local Compose DNS: `auth:3000` .. `payment:3000` & `api-gateway:3000`<br>• K8s Service DNS: `<release>-auth:3000` .. `<release>-api-gateway:3000` | • **Backend -> Gateway:** `docker-compose.yml` (`AUTH_URL`–`PAYMENT_URL`) or `helm/cinebook/templates/configmap.yaml`<br>• **Gateway -> Frontend:** `API_GATEWAY_HOST` (`api-gateway:3000` in Compose / `<release>-api-gateway:3000` in `configmap.yaml`) consumed by `services/frontend/nginx.conf` (`proxy_pass http://${API_GATEWAY_HOST};`) & `helm/cinebook/templates/ingress.yaml` (`/api/*`) |
| **4. Deploy Frontend + Ingress** | • Local URL: `http://localhost:8080`<br>• K8s LoadBalancer DNS: `kubectl get svc -n ingress-nginx ingress-nginx-controller -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'` | • Paste your domain (`cinebook.yourdomain.com`) into `helm/cinebook/values-prod.yaml` (`ingress.host`) and create a DNS CNAME/Alias pointing that domain to the generated AWS LoadBalancer hostname |


