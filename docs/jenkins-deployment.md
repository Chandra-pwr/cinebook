# CineBook — Deep Jenkins CI/CD Deployment Guide

This guide explains how to set up Jenkins, configure the required agent tools and credentials, and run CineBook's declarative `Jenkinsfile` pipeline from code commit to production approval.

---

## 1. Pipeline Flow (`Jenkinsfile`)

```text
Git Push / Trigger
   │
   ▼
1. Detect Changed Services  (git diff HEAD~1 HEAD across services/*, or BUILD_ALL=true)
   │
   ▼
2. Build Docker Images      (parallel docker build, tagged with git short SHA)
   │
   ▼
3. Trivy Security Scan      (fails pipeline if HIGH or CRITICAL CVEs exist)
   │
   ▼
4. Push Images to ECR       (aws ecr get-login-password -> docker push)
   │
   ▼
5. Helm Lint                (helm dependency update + lint dev & prod values)
   │
   ▼
6. Deploy to Dev            (helm upgrade --install --atomic -> cinebook-dev)
   │
   ▼
7. Smoke Test (Dev)         (rollout status + in-cluster curl /health)
   │
   ▼
8. Manual Approval Gate     (30-min timeout human confirmation)
   │
   ▼
9. Deploy to Prod           (helm upgrade --install --atomic -> cinebook-prod)
```

---

## 2. Step 1 — Prepare the Jenkins Server & Agent Tools

### Terraform-Provisioned Jenkins EC2 (Recommended for AWS)
Terraform ([terraform/modules/jenkins](file:///home/chandraprakash/Downloads/CI-CD/cinebook/terraform/modules/jenkins/main.tf)) automatically provisions the AWS Jenkins EC2 host, Security Group (`8080` restricted to `allowed_jenkins_cidrs`), IAM Instance Profile (SSM + ECR push + EKS `DescribeCluster`), EKS `aws_eks_access_entry` admin binding, and installs `git`, `docker`, `jenkins`, `trivy`, `aws`, `kubectl`, and `helm` via `user_data`. Retrieve the URL and SSM command after `terraform apply`:
```bash
cd cinebook/terraform/envs/dev
terraform output jenkins_url
terraform output jenkins_ssm_command
```

### Required Tools on the Jenkins Agent
The Jenkins agent executing `Jenkinsfile` must have these CLI tools in `$PATH`:
- `git`
- `docker` (with daemon access, e.g. `/var/run/docker.sock`)
- `trivy`
- `aws` (AWS CLI v2)
- `helm`
- `kubectl`

### Required Jenkins Plugins
Install these plugins via **Manage Jenkins -> Plugins**:
- **Pipeline** (`workflow-aggregator`)
- **Git** (`git`)
- **GitHub** (`github`) — required for `githubPush()` webhook trigger
- **Credentials Binding** (`credentials-binding`)
- **AWS Steps / AWS Credentials** (`aws-credentials`)
- **Timestamper** (`timestamper`)

### Quick Local Jenkins Container Setup (Optional)
If running Jenkins via Docker for testing, build a custom agent/controller image or run Jenkins with Docker socket mounted and install the CLI tools (`aws`, `kubectl`, `helm`, `trivy`) inside it:
```bash
docker run -d --name jenkins \
  -p 8081:8080 -p 50000:50000 \
  -v jenkins_home:/var/jenkins_home \
  -v /var/run/docker.sock:/var/run/docker.sock \
  jenkins/jenkins:lts
```
Retrieve the initial admin password:
```bash
docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

---

## 3. Step 2 — Configure Jenkins Credentials (Zero Hardcoded Secrets)

Go to **Manage Jenkins -> Credentials -> System -> Global credentials -> Add Credentials** and create these exact **5 credential IDs** referenced in [Jenkinsfile](file:///home/chandraprakash/Downloads/CI-CD/cinebook/Jenkinsfile):

| Credential ID | Kind | Value to Enter |
| :--- | :--- | :--- |
| `cinebook-aws-account-id` | **Secret text** | Your 12-digit AWS Account ID (e.g., `123456789012`) |
| `cinebook-aws-creds` | **AWS Credentials** | IAM Access Key + Secret Key (with ECR Push + EKS Describe/Cluster permissions) |
| `cinebook-dev-database-url` | **Secret text** | `postgres://cinebook_app:<POSTGRES_PASSWORD>@cinebook-postgres-postgresql:5432/cinebook` |
| `cinebook-dev-rabbitmq-url` | **Secret text** | `amqp://cinebook_mq:<RABBITMQ_PASSWORD>@cinebook-rabbitmq:5672` |
| `cinebook-dev-jwt-secret` | **Secret text** | Strong random JWT signing secret for dev |

> **Production Note:** In `Deploy to Prod`, `values-prod.yaml` disables inline secret creation (`secrets.create: false`) and expects `cinebook-prod-secrets` to already exist in the `cinebook-prod` namespace (managed via `kubectl create secret` or AWS Secrets Manager + External Secrets Operator).

---

## 4. Step 3 — Create & Run the Jenkins Pipeline Job

1. In Jenkins UI, click **New Item** -> enter **`cinebook-cicd`** -> select **Pipeline** -> **OK**.
2. Under **Pipeline**:
   - **Definition:** `Pipeline script from SCM`
   - **SCM:** `Git`
   - **Repository URL:** Your CineBook Git repo URL
   - **Branch Specifier:** `*/main`
   - **Script Path:** `Jenkinsfile`
3. Click **Save**.

### First Pipeline Run (`BUILD_ALL = true`)
1. Click **Build with Parameters** (or **Build Now** once to load parameters, then **Build with Parameters**).
2. Check **`BUILD_ALL`** = **`true`**.
   - **Why?** On the very first deployment, all 10 microservices must be built and pushed to ECR so every pod in `cinebook-dev` has a valid image tag.
3. On subsequent commits, leave `BUILD_ALL=false` — `Jenkinsfile` runs `git diff --name-only HEAD~1 HEAD` and builds **only** the modified services under `services/<name>/`.

### Step 3B — Enable GitHub Webhook (Auto-Trigger on `git push`)
[Jenkinsfile](file:///home/chandraprakash/Downloads/CI-CD/cinebook/Jenkinsfile) already includes `triggers { githubPush() }`. To connect GitHub:

1. **Expose Jenkins publicly** (GitHub cannot send webhooks to `localhost`):
   - If Jenkins runs on EC2/EKS: use `http(s)://<JENKINS_PUBLIC_IP_OR_DOMAIN>:8080`
   - If Jenkins runs locally on port `8081`: expose it temporarily with `ngrok http 8081` (gives `https://<id>.ngrok-free.app`).
2. **In Jenkins Job (`cinebook-cicd` -> Configure -> Build Triggers):**
   - Check **`GitHub hook trigger for GITScm polling`** and save.
3. **In GitHub Repository (`https://github.com/Chandra-pwr/cinebook` -> Settings -> Webhooks -> Add webhook):**
   - **Payload URL:** `https://<JENKINS_PUBLIC_URL>/github-webhook/` *(trailing slash `/` is mandatory)*
   - **Content type:** `application/json`
   - **Which events would you like to trigger this webhook?** Select **`Just the push event`**
   - Check **Active** -> click **Add webhook** (green tick confirms GitHub ping succeeded).

---

## 5. Step 4 — How Each Stage Works & What to Check

1. **Detect Changed Services:**
   - Generates `IMAGE_TAG` via `git rev-parse --short HEAD`.
   - Prints `Changed Services: ...`. If only `README.md` or `docs/` changed, `Build`, `Trivy`, and `Push` stages are cleanly skipped (`when { expression { ... } }`).
2. **Build Docker Images:**
   - Runs `docker build` in **parallel** across changed services.
3. **Trivy Security Scan:**
   - Runs `trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed`.
   - Blocks vulnerable images **before** they ever reach ECR.
4. **Push Images to ECR:**
   - Authenticates Docker to `<ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com` and pushes tagged images.
5. **Helm Lint:**
   - Updates local `cinebook-lib` chart dependencies and lints both `values-dev.yaml` and `values-prod.yaml`.
6. **Deploy to Dev & Smoke Test:**
   - Deploys atomically (`--atomic --timeout 5m`) so any failing pod automatically rolls Helm back to the last working release.
   - Waits for `cinebook-api-gateway`, `cinebook-seat-lock`, and `cinebook-booking` rollouts, then launches an ephemeral `curlimages/curl` pod to verify `/health` inside the cluster.
7. **Manual Approval & Prod Deploy:**
   - Pauses up to 30 minutes for human review before promoting the exact tested `IMAGE_TAG` to `cinebook-prod`.

---

## 6. Common Jenkins Troubleshooting

- **Trivy fails the build with `HIGH`/`CRITICAL` CVEs in base image:**
  Update the base image tag in the service's `Dockerfile` (e.g., newer `node:20-alpine` patch) or `npm update`, rebuild, and re-run.
- **`docker: permission denied` on `/var/run/docker.sock`:**
  Add the `jenkins` user to the host `docker` group (`sudo usermod -aG docker jenkins`) and restart Jenkins.
- **`kubectl` returns `You must be logged in to the server (Unauthorized)` on EKS:**
  Ensure the IAM user/role in `cinebook-aws-creds` is mapped in EKS `aws-auth` ConfigMap or EKS Access Entries (`AmazonEKSClusterAdminPolicy` or namespace RBAC).
- **Single-service commit fails on unchanged services pulling `dev` tag:**
  Make sure you ran `BUILD_ALL=true` at least once, or pass `--reuse-values` after initial install if you do not tag unchanged images with `dev`.
