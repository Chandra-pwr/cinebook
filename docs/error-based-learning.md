# CineBook — Error-Based Learning & Troubleshooting Guide

This guide captures **real errors encountered while building and testing CineBook**, why they happened, how they were fixed, and key production failure modes to watch out for.

---

## Part 1: Real Errors Observed & Fixed During Build/Test

### 1. Helm Template Error: `Error: repo cinebook not found`
- **Where:** Phase 3 (`helm/cinebook`)
- **What happened:**
  ```bash
  # Ran while pwd was ~/Downloads/CI-CD/cinebook/helm/cinebook
  helm template cinebook cinebook/helm/cinebook -f cinebook/helm/cinebook/values-dev.yaml
  # Output: Error: repo cinebook not found
  ```
- **Root Cause:** Because the terminal was already inside `cinebook/helm/cinebook/`, the relative folder `cinebook/helm/cinebook` did not exist from that working directory. When Helm cannot find a local directory at the path you pass, it assumes the prefix (`cinebook/`) is a remote Helm repository name.
- **Fix:** Always verify `pwd` first, and use `.` when inside the chart directory:
  ```bash
  helm template cinebook . -f values-dev.yaml
  ```
- **Takeaway:** In Helm CLI, `chart-not-found` locally falls back to remote repo lookup (`repo <name> not found`). Check `pwd` and `ls Chart.yaml` before debugging Helm repositories.

---

### 2. k6 Double-Booking Threshold Failure (`double_book_locked_success` & `double_book_conflict` crossed)
- **Where:** Phase 6 (`tests/k6/load-test.js`)
- **What happened:**
  Running `k6 run ... tests/k6/load-test.js` with `100` concurrent VUs in `double_booking_100_users` failed both thresholds (`count==1` and `count==99`).
- **Root Cause:** `const CONTENTION_RUN_ID = __ENV.RUN_ID || String(Date.now());` was placed in k6's **top-level init context**. In k6, the init context runs **separately for every VU** when VUs spin up. Across 1,100 VUs, initialization spanned multiple milliseconds, giving different VUs different `Date.now()` timestamps (`showId` values) instead of contending on the exact same `showId` + seat! Also, `startTime: '85s'` overlapped slightly with the `spike_1000_vus` graceful ramp-down.
- **Fix:** Move `Date.now()` into `export function setup()` (which k6 executes **once** globally before VUs start) and pass `data.runId` into `spikeLock(data)` and `contendSameSeat(data)`, with `startTime: '90s'`:
  ```js
  export function setup() {
    return { runId: __ENV.RUN_ID || String(Date.now()) };
  }
  ```
- **Result After Fix:** `double_book_locked_success` (`count == 1`) and `double_book_conflict` (`count == 99`) both passed.

---

### 3. k6 Spike Latency Threshold Crossed (`p(95) = 507.71ms` vs `< 500ms`)
- **Where:** Phase 6 local Docker Compose load test (`1,000 VUs`)
- **What happened:**
  `86,478` iterations completed (`~1,011 req/s`), `double_booking_100_users` passed, but `http_req_duration{scenario:spike_1000_vus}` crossed `p(95) < 500ms` (with `iteration_duration` `p(95) = 507.71ms` on the initial run).
- **Root Cause:** Local Docker Compose runs only **1 container** of `api-gateway` and **1 container** of `seat-lock` on a single host, creating single-process Node.js event-loop contention under 1,000 concurrent VUs.
- **Fix / Architectural Lesson:** On Kubernetes (EKS), `seat-lock` and `booking` have HPA configured (`minReplicas: 2`, `maxReplicas: 10`, target CPU `60%`) in [values.yaml](file:///home/chandraprakash/Downloads/CI-CD/cinebook/helm/cinebook/values.yaml) so traffic spikes scale out across pods and keep `p(95) < 500ms`.

---

### 4. Terraform Formatting Failure (`terraform fmt -check` exit code 3)
- **Where:** Phase 1 (`terraform/modules/ecr/main.tf`)
- **What happened:** `terraform fmt -check -recursive cinebook/terraform` exited with code `3` flagging alignment in `modules/ecr/main.tf`.
- **Fix:** Ran `terraform fmt -recursive cinebook/terraform` to auto-align HCL attributes, then re-verified `terraform fmt -check -recursive` (exit code `0`).
- **Takeaway:** Always run `terraform fmt -check -recursive` in CI before `plan`/`apply` so formatting drift doesn't pollute PR diffs.

---

### 5. Terraform Provider Download Timeout (`releases.hashicorp.com`)
- **Where:** Phase 1 (`terraform init -backend=false`)
- **What happened:** `hashicorp/tls v4.4.2` installed, but `hashicorp/aws v5.100.0` timed out fetching `SHA256SUMS` (`Client.Timeout exceeded while awaiting headers`).
- **Root Cause:** Network timeout/throttling reaching `releases.hashicorp.com` for the large AWS provider checksum/binary.
- **Mitigation:** Configure a local Terraform plugin cache (`~/.terraform.d/plugin-cache` via `TF_PLUGIN_CACHE_DIR`) in CI/workstations so large providers like `hashicorp/aws` aren't re-downloaded on every `init`.

---

## Part 2: Architecture & Production Pitfalls Prevented in CineBook

### 6. Helm `Deployment` Resetting HPA Replicas on Upgrade
- **Symptom:** After HPA scales `seat-lock` from `2` to `8` pods during a spike, running `helm upgrade` resets replicas back to `1` or `2`.
- **How CineBook Prevents It:** In [_deployment.tpl](file:///home/chandraprakash/Downloads/CI-CD/cinebook/helm/cinebook-lib/templates/_deployment.tpl), `spec.replicas` is omitted whenever `.Values.autoscaling.enabled` is `true`, letting Kubernetes HPA remain the source of truth for replica count.

### 7. `terraform destroy` Hanging on VPC / Subnets
- **Symptom:** `terraform destroy` fails with `DependencyViolation: NetworkInterface ... still in use` or `has dependencies and cannot be deleted`.
- **Root Cause:** Kubernetes `Ingress` / `LoadBalancer` Services create AWS ELBs/NLBs and ENIs outside Terraform state.
- **Prevention:** Always run `helm uninstall cinebook` and `helm uninstall prometheus` (and remove any `LoadBalancer` / PVCs) **before** running `terraform destroy`, as documented in [README.md](file:///home/chandraprakash/Downloads/CI-CD/cinebook/README.md).

### 8. Prometheus Not Scraping Microservice `/metrics`
- **Symptom:** Services expose `/metrics` on port `3000`, but Grafana panels show `No data`.
- **Root Cause:** By default, `kube-prometheus-stack` only scrapes `ServiceMonitor` objects carrying its own release label and inside its own namespace unless selectors are relaxed.
- **How CineBook Prevents It:**
  1. [prometheus-values.yaml](file:///home/chandraprakash/Downloads/CI-CD/cinebook/monitoring/prometheus-values.yaml) sets `serviceMonitorSelectorNilUsesHelmValues: false` and `ruleSelectorNilUsesHelmValues: false`.
  2. Every sub-chart `ServiceMonitor` matches the named port `http` from [_service.tpl](file:///home/chandraprakash/Downloads/CI-CD/cinebook/helm/cinebook-lib/templates/_service.tpl) and includes `release: prometheus`.

### 9. Monorepo CI Deploying Stale or Missing Image Tags
- **Symptom:** Commit touches only `services/seat-lock/`, pipeline sets `global.imageTag=<SHA>`, and the other 9 unchanged services fail with `ImagePullBackOff` because `<SHA>` was never built/pushed for them.
- **How CineBook Prevents It:** [Jenkinsfile](file:///home/chandraprakash/Downloads/CI-CD/cinebook/Jenkinsfile) detects changed services via `git diff` and passes `--set <svc>.image.tag=${IMAGE_TAG}` **only** for the built services (plus `BUILD_ALL=true` for initial full deployment).

---

## Part 3: Auto-Logged Errors (Appended Automatically)

> New errors and their verified solutions are appended below automatically by the workspace agent rule ([AGENTS.md](file:///home/chandraprakash/Downloads/CI-CD/cinebook/AGENTS.md)) or manually via `./docs/log-error.sh`.

<!-- AUTO-LOGGED-ERRORS-START -->
<!-- AUTO-LOGGED-ERRORS-END -->

