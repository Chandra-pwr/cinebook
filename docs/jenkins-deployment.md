# CineBook — Deep Jenkins CI/CD Deployment Guide

This guide gives **complete, zero-gap step-by-step instructions** to provision the Jenkins CI/CD server via Terraform (or locally with Docker), verify all CLI tools and IAM/EKS permissions, configure credentials, connect GitHub webhooks, and run [Jenkinsfile](../Jenkinsfile) cleanly from commit to Production approval.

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

## 2. Step 0 — Cluster Prerequisites Before Running Pipeline

`Jenkinsfile` deploys the **CineBook microservices** — it assumes AWS infrastructure and EKS cluster prerequisites are already ready (see [kubernetes-deployment.md](./kubernetes-deployment.md)):
1. **EKS cluster & 10 ECR repositories** created by Terraform (`cinebook-dev-eks`, optional `cinebook-prod-eks`).
2. **Ingress, Metrics Server, Prometheus** installed in the cluster.
3. **Data Tier running** in `cinebook-dev` (`cinebook-postgres`, `cinebook-redis`, `cinebook-rabbitmq`).
4. **(If deploying to Prod)** `cinebook-prod-secrets` Kubernetes Secret already created in `cinebook-prod`.

---

## 3. Step 1 — Prepare the Jenkins Server & Verify Agent Tools

### Option A: Terraform-Provisioned Jenkins EC2 (Recommended for AWS)
Terraform ([terraform/modules/jenkins/main.tf](../terraform/modules/jenkins/main.tf)) provisions the AWS EC2 server, Security Group (`8080` restricted to `allowed_jenkins_cidrs`), IAM Instance Profile (SSM + ECR push + EKS `DescribeCluster`), EKS `aws_eks_access_entry` cluster-admin binding, and automatically runs [user_data.sh.tpl](../terraform/modules/jenkins/user_data.sh.tpl) to install `git`, `docker`, `jenkins`, `trivy`, `aws`, `kubectl`, and `helm`.

After `terraform apply` finishes in `terraform/envs/dev`:
```bash
cd cinebook/terraform/envs/dev
terraform output jenkins_url
terraform output jenkins_ssm_command
```
Connect over AWS SSM Session Manager (no SSH port `22` needed) and verify bootstrap finished cleanly:
```bash
# Wait 3–4 minutes after EC2 launch for cloud-init user_data to finish installing tools
sudo cloud-init status --wait

# Verify all 6 required tools work as the jenkins user
sudo -u jenkins bash -c '
  for cmd in git docker trivy aws kubectl helm; do
    command -v "$cmd" && "$cmd" --version 2>&1 | head -n1 || exit 1
  done
  docker ps >/dev/null && echo "JENKINS_DOCKER_OK"
  aws sts get-caller-identity
  aws eks update-kubeconfig --region ap-south-1 --name cinebook-dev-eks
  kubectl get nodes
'

# Retrieve initial Jenkins admin unlock password
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```
*(If deploying to a separate `cinebook-prod-eks` cluster, copy `terraform output -raw jenkins_iam_role_arn` into `terraform/envs/prod/terraform.tfvars` -> `extra_cluster_admin_role_arns` and run `terraform apply` in `envs/prod` so Jenkins automatically gets EKS access on Prod too.)*

### Option B: Quick Local Jenkins Container Setup (Optional)
If running Jenkins locally via Docker, ensure `aws`, `kubectl`, `helm`, and `trivy` are installed inside the container/agent alongside Docker socket access:
```bash
docker run -d --name jenkins \
  -p 8081:8080 -p 50000:50000 \
  -v jenkins_home:/var/jenkins_home \
  -v /var/run/docker.sock:/var/run/docker.sock \
  jenkins/jenkins:lts

docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

### Required Jenkins Plugins
Install these plugins via **Manage Jenkins -> Plugins -> Available plugins**:
- **Pipeline** (`workflow-aggregator`)
- **Git** (`git`)
- **GitHub** (`github`) — required for `githubPush()` webhook trigger
- **Credentials Binding** (`credentials-binding`)
- **AWS Steps / AWS Credentials** (`aws-credentials`)
- **Timestamper** (`timestamper`)

---

## 4. Step 2 — Configure Jenkins Credentials (Zero Hardcoded Secrets)

Go to **Manage Jenkins -> Credentials -> System -> Global credentials -> Add Credentials** and create these exact **5 credential IDs** referenced in [Jenkinsfile](../Jenkinsfile):

| Credential ID | Kind | Value to Enter |
| :--- | :--- | :--- |
| `cinebook-aws-account-id` | **Secret text** | Your 12-digit AWS Account ID (e.g., `123456789012`) |
| `cinebook-aws-creds` | **AWS Credentials** | IAM Access Key + Secret Key with ECR Push + EKS permissions *(on EC2 with Instance Profile, use an IAM CI user or update `Jenkinsfile` to rely on Instance Profile)* |
| `cinebook-dev-database-url` | **Secret text** | `postgres://cinebook_app:<POSTGRES_PASSWORD>@cinebook-postgres-postgresql:5432/cinebook` |
| `cinebook-dev-rabbitmq-url` | **Secret text** | `amqp://cinebook_mq:<RABBITMQ_PASSWORD>@cinebook-rabbitmq:5672` |
| `cinebook-dev-jwt-secret` | **Secret text** | Strong random JWT signing secret for dev |

> **Production Note:** In `Deploy to Prod`, `values-prod.yaml` sets `secrets.create: false` and reads `cinebook-prod-secrets` directly inside the `cinebook-prod` namespace (including `SMTP_*` keys if using live email notifications).

---

## 5. Step 3 — Create & Run the Jenkins Pipeline Job

1. In Jenkins UI, click **New Item** -> enter **`cinebook-cicd`** -> select **Pipeline** -> **OK**.
2. Under **Pipeline**:
   - **Definition:** `Pipeline script from SCM`
   - **SCM:** `Git`
   - **Repository URL:** `https://github.com/<YOUR_USER>/cinebook.git`
   - **Branch Specifier:** `*/main`
   - **Script Path:** `Jenkinsfile`
3. Click **Save**.

### Mandatory First Pipeline Run (`BUILD_ALL = true`)
1. Click **Build Now** once (this loads the declarative `parameters` into Jenkins UI), or click **Build with Parameters**.
2. Check **`BUILD_ALL`** = **`true`** and verify **`PROD_CLUSTER_NAME`** (`cinebook-dev-eks`, or `cinebook-prod-eks` if using a dedicated Prod cluster).
   - **Why?** On the very first deployment, all 10 microservices must be built, scanned, and pushed to ECR so every pod in `cinebook-dev` has a valid commit-SHA tag.
3. On subsequent commits, leave `BUILD_ALL=false` — `Jenkinsfile` checks `git diff --name-only HEAD~1 HEAD` and builds **only** changed services under `services/<name>/`.

### Step 3B — Enable GitHub Webhook (Auto-Trigger on `git push`)
[Jenkinsfile](../Jenkinsfile) already includes `triggers { githubPush() }`:
1. **Confirm Jenkins UI URL is reachable by GitHub:**
   - AWS EC2 Jenkins: `http://<JENKINS_PUBLIC_IP>:8080` (ensure `allowed_jenkins_cidrs` or GitHub webhook IP ranges allow `/github-webhook/`).
   - Local Docker Jenkins: `ngrok http 8081`.
2. **Jenkins Job (`cinebook-cicd` -> Configure -> Build Triggers):**
   - Check **`GitHub hook trigger for GITScm polling`** and save.
3. **GitHub Repository (`Settings -> Webhooks -> Add webhook`):**
   - **Payload URL:** `http(s)://<JENKINS_PUBLIC_HOST>/github-webhook/` *(trailing slash `/` is mandatory)*
   - **Content type:** `application/json`
   - **Events:** **`Just the push event`** -> check **Active** -> **Add webhook** (verify green ping checkmark).

---

## 6. Step 4 — How Each Stage Works & What to Check

1. **Detect Changed Services:** Reads short commit SHA (`IMAGE_TAG`) and modified `services/<name>/` folders (`When` skips build/scan/push cleanly if only `docs/` changed).
2. **Build Docker Images:** Parallel `docker build` per changed service (`services/<svc>`).
3. **Trivy Security Scan:** Fails build on `HIGH,CRITICAL` CVEs (`--exit-code 1 --ignore-unfixed`) before images ever reach ECR.
4. **Push Images to ECR:** `aws ecr get-login-password` -> `docker push`.
5. **Helm Lint:** Runs `helm dependency update` on sub-charts and lints both `values-dev.yaml` and `values-prod.yaml`.
6. **Deploy to Dev & Smoke Test:** `helm upgrade --install --atomic` into `cinebook-dev`, verifies `rollout status` on `api-gateway`, `seat-lock`, `booking`, and executes an in-cluster `curl /health` pod check.
7. **Manual Approval & Prod Deploy:** Pauses up to 30 minutes before promoting the verified `IMAGE_TAG` to `cinebook-prod`.

---

## 7. Common Jenkins Troubleshooting

- **Trivy fails the build with `HIGH`/`CRITICAL` CVEs:** Update base image version in the service's `Dockerfile` (e.g., newer `node:20-alpine` patch) or run `npm audit fix`, commit, and re-run.
- **`docker: permission denied` on `/var/run/docker.sock`:** Run `sudo usermod -aG docker jenkins && sudo systemctl restart jenkins`.
- **`kubectl` returns `Unauthorized` or cannot describe EKS cluster:** Ensure the Jenkins IAM role ARN (or `cinebook-aws-creds` IAM user) has an EKS Access Entry (`AmazonEKSClusterAdminPolicy`) configured by Terraform [modules/eks/main.tf](../terraform/modules/eks/main.tf).
- **Single-service commit fails with `ImagePullBackOff` on other services:** Run one pipeline execution with `BUILD_ALL=true` first so all 10 services exist in ECR.

---

## 8. Where to Edit Configuration Settings (Jenkins CI/CD)

| Setting | File / Location to Edit | What to Change |
| :--- | :--- | :--- |
| **Pipeline Stages, Region & Namespaces** | `Jenkinsfile` | `AWS_REGION`, `EKS_CLUSTER_DEV`, `PROD_CLUSTER_NAME`, `DEV_NAMESPACE`, `PROD_NAMESPACE`, `TRIVY_SEVERITY` |
| **AWS Account, Creds & Dev DB/JWT** | **Jenkins UI -> Manage Jenkins -> Credentials** | `cinebook-aws-account-id`, `cinebook-aws-creds`, `cinebook-dev-database-url`, `cinebook-dev-rabbitmq-url`, `cinebook-dev-jwt-secret` |
| **Jenkins AWS EC2, Security Group & Tools** | `terraform/envs/dev/terraform.tfvars`, `terraform/modules/jenkins/` | `enable_jenkins`, `allowed_jenkins_cidrs`, `jenkins_instance_type`, `user_data.sh.tpl` |
| **Webhook Trigger & Branch** | GitHub Repo Settings -> Webhooks + Jenkins Job Config | Payload URL `http(s)://<JENKINS_URL>/github-webhook/`, push trigger |

---

## 9. Jenkins Connectivity Handshake (Where Generated Outputs Are Pasted)

1. **Terraform -> Jenkins:** From `terraform/envs/dev` (`terraform output`), paste `jenkins_url` into your browser & GitHub webhook, and paste `jenkins_iam_role_arn` into `terraform/envs/prod/terraform.tfvars` (`extra_cluster_admin_role_arns`) if deploying to a separate Prod EKS cluster.
2. **AWS + DB -> Jenkins Credentials:** Paste AWS Account ID, IAM credentials, `DATABASE_URL`, `RABBITMQ_URL`, and `JWT_SECRET` into the 5 Jenkins Credentials (`cinebook-aws-account-id`, `cinebook-aws-creds`, `cinebook-dev-database-url`, `cinebook-dev-rabbitmq-url`, `cinebook-dev-jwt-secret`).
3. **Backend <-> Frontend in CI/CD:** `Jenkinsfile` deploys `helm/cinebook`, which automatically links `frontend`, `api-gateway`, and the 8 backend services via `templates/configmap.yaml` and `templates/ingress.yaml` — then run `kubectl get svc -n ingress-nginx` to get the live public app URL.
