# CineBook — Deep Docker & Docker Compose Deployment Guide

This guide provides **complete, zero-gap step-by-step instructions** to run all **13 CineBook containers** (10 microservices + PostgreSQL 16 + Redis 7 + RabbitMQ 3.13) locally with Docker and Docker Compose, verify every integration (DB, Redis Lock, SSE Real-Time Seat Sync, RabbitMQ, Bell + Email Notifications), and avoid common pitfalls.

---

## 1. Container Architecture (`docker-compose.yml`)

| Tier | Service | Base Image | Internal Port | Host Port | Key Dependencies |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Data** | `postgres` | `postgres:16-alpine` | `5432` | `5432` | Mounts `./db/init.sql` (`postgres_data` volume) |
| **Data** | `redis` | `redis:7-alpine` | `6379` | `6379` | Stores `seat:{showId}:{seatId}` TTL locks & Pub/Sub |
| **Data** | `rabbitmq` | `rabbitmq:3.13-management-alpine` | `5672`, `15672` | `5672`, `15672` | Topic exchange `cinebook.events` (`booking.confirmed`) |
| **Presentation** | `frontend` | `nginxinc/nginx-unprivileged:1.27-alpine` | `8080` | `8080` | React SPA + NGINX `/api/` proxy (`proxy_buffering off` for SSE) |
| **Presentation** | `api-gateway` | `node:20-alpine` | `3000` | `3000` | Routes `/api/*` + SSE streaming to 8 services |
| **Application** | `auth`, `user`, `movie`, `theatre`, `show`, `payment` | `node:20-alpine` | `3000` | *(internal)* | PostgreSQL (`SELECT 1` `/health` probe) |
| **Application** | `seat-lock` | `node:20-alpine` | `3000` | *(internal)* | Redis (`SET NX EX 300`, `PING` `/health`, SSE `/seats/stream/:showId`) |
| **Application** | `booking` | `node:20-alpine` | `3000` | *(internal)* | PostgreSQL, `seat-lock`, `payment`, RabbitMQ, `nodemailer` SMTP |

---

## 2. Multi-Stage Dockerfile & Non-Root Security Design

### Backend Services (`services/<name>/Dockerfile`)
Every Node.js microservice uses a **2-stage build**:
1. **Stage 1 (`deps`):** Installs production-only npm dependencies (`npm install --omit=dev`).
2. **Stage 2 (`runner`):** Copies `node_modules`, `package.json`, and `src/` (`config/`, `routes/`, `services/`, `telemetry.js`, `index.js`) into `node:20-alpine`, runs as non-root `USER appuser`, and launches `node src/index.js`.

### Frontend (`services/frontend/Dockerfile`)
1. **Stage 1 (`builder`):** Runs `npm install && npm run build` with Vite (`/app/dist`).
2. **Stage 2 (`runner`):** Uses `nginxinc/nginx-unprivileged:1.27-alpine` (`USER 101`, port `8080`), copies `nginx.conf` template and `/app/dist`.

### `.dockerignore`
Every service excludes `node_modules`, `dist`, `.git`, `.env`, and `*.log` so local artifacts or secrets never enter the Docker build context.

---

## 3. Step-by-Step Local Deployment (Zero-Gap Checklist)

### Step 0: Pre-Flight Checks (Before First Run)
Run these checks in your terminal so port conflicts or missing tools do not break startup:
```bash
# 1. Verify Docker Engine & Compose v2 are installed and daemon is running
docker --version && docker compose version && docker info >/dev/null && echo "DOCKER_OK"

# 2. Check required host ports are FREE (8080, 3000, 5432, 6379, 5672, 15672)
ss -tulpn | grep -E ':(8080|3000|5432|6379|5672|15672)\b' || echo "ALL_PORTS_FREE"
```
> If PostgreSQL, Redis, or RabbitMQ is already running natively on your OS (`5432`/`6379`/`5672`), stop it first (`sudo systemctl stop postgresql redis rabbitmq-server`) before starting Docker Compose.

### Step 1: Create & Configure `.env` (Never Commit Real Passwords)
```bash
cd cinebook
cp .env.example .env
```
Edit `.env` and fill in your local credentials (all placeholders `<...>` must be replaced):
```ini
POSTGRES_DB=cinebook
POSTGRES_USER=cinebook_app
POSTGRES_PASSWORD=cinebook_dev_pass

RABBITMQ_USER=cinebook_mq
RABBITMQ_PASSWORD=cinebook_mq_pass

JWT_SECRET=cinebook_local_jwt_secret_change_me

# Optional permanent accounts auto-seeded on auth startup
BOOTSTRAP_USER_NAME=CineBook User
BOOTSTRAP_USER_EMAIL=user@cinebook.local
BOOTSTRAP_USER_PASSWORD=user123

BOOTSTRAP_ADMIN_NAME=CineBook Admin
BOOTSTRAP_ADMIN_EMAIL=admin@cinebook.local
BOOTSTRAP_ADMIN_PASSWORD=admin123

# Optional real email delivery (leave SMTP_USER/SMTP_PASS blank for Preview Outbox mode)
# Note: Gmail requires a 16-character Google App Password (normal password fails with 535)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="CineBook × Cloudblitz <no-reply@cinebook.local>"
```
> **Important:** If you run `docker compose up` once with wrong `.env` DB passwords and change `.env` later, Postgres keeps the old password inside `postgres_data`. Reset the volume with `docker compose down -v` so `db/init.sql` and `.env` initialize cleanly.

### Step 2: Validate Compose Configuration
```bash
docker compose config --quiet && echo "COMPOSE_CONFIG_VALID"
```

### Step 3: Build Images & Start All 13 Containers
```bash
docker compose up --build -d
```
- `postgres`, `redis`, and `rabbitmq` start first and pass Docker `healthcheck`s.
- Backend services wait for `service_healthy` before listening.
- *(If `docker.io` pulls fail on Wi-Fi with IPv6 DNS timeout `lookup registry-1.docker.io ... i/o timeout`, switch DNS to `8.8.8.8`/`1.1.1.1` or build from cached local `:latest` images.)*

### Step 4: Wait & Verify All Container States + Real Health Probes
```bash
# 1. Confirm all 13 containers are Up / Healthy
docker compose ps

# 2. Check Frontend NGINX health
curl -sf http://localhost:8080/health && echo ""

# 3. Check aggregate backend health (verifies live Postgres SELECT 1 + Redis PING on every service)
curl -sf http://localhost:8080/api/services/health | jq

# 4. Check Prometheus metrics endpoints
curl -sf http://localhost:3000/metrics | head -n 20
docker compose exec api-gateway wget -qO- http://seat-lock:3000/metrics | grep cinebook_seat_locks_total
```
Confirm every service in `/api/services/health` shows `"status": "ok"` and `"database": "up"` (or `"redisStatus": "ready"` for `seat-lock`).

### Step 5: Verify Real-Time Features End-to-End
1. **UI & Two-Tab Live Seat Sync:**
   - Open `http://localhost:8080` in **two browser tabs** on the same movie show.
   - Sign in as `user@cinebook.local` (or **Sign up** with a new account) and click a seat in Tab 1 — Tab 2 updates immediately (`● Live Seat Sync`).
2. **CLI Lock, Conflict (`409`), Booking, Notifications & Email Outbox Check:**
   ```bash
   # 1. Fetch seeded movies & shows
   curl -sf http://localhost:8080/api/movies | jq '.movies | length'
   curl -sf http://localhost:8080/api/shows | jq '.shows | length'

   # 2. Lock seat A2 for user u1 (HTTP 201, 300s Redis TTL)
   curl -i -X POST http://localhost:8080/api/seats/lock \
     -H "Content-Type: application/json" \
     -d '{"showId":1,"seatId":"A2","userId":"u1"}'

   # 3. Verify double-booking protection with user u2 (HTTP 409 Conflict)
   curl -i -X POST http://localhost:8080/api/seats/lock \
     -H "Content-Type: application/json" \
     -d '{"showId":1,"seatId":"A2","userId":"u2"}'

   # 4. Verify SSE stream responds with 200 text/event-stream
   curl -sN --max-time 2 -D - http://localhost:8080/api/seats/stream/1 | head -n 10 || true

   # 5. Confirm booking -> triggers Postgres insert + RabbitMQ event + Notification + Email Outbox
   curl -i -X POST http://localhost:8080/api/bookings \
     -H "Content-Type: application/json" \
     -d '{"showId":1,"seatId":"A2","userId":"u1","amount":450}'

   # 6. Verify Postgres booking, in-app notification & email outbox
   docker compose exec postgres psql -U cinebook_app -d cinebook \
     -c "SELECT booking_ref, show_id, seat_id, status FROM bookings ORDER BY id DESC LIMIT 5;"
   curl -sf http://localhost:8080/api/bookings/notifications/u1 | jq
   curl -sf http://localhost:8080/api/bookings/emails/u1 | jq
   ```

### Step 6: Useful Operations & Cleanup
```bash
# Follow logs for specific services
docker compose logs -f booking seat-lock api-gateway

# Apply .env change (e.g., new SMTP creds) cleanly without rebuilding images
docker compose up -d booking

# Rebuild a single changed service
docker compose up -d --build seat-lock

# Stop all containers (keeps Postgres volume)
docker compose down

# Stop containers AND delete Postgres volume (resets database & re-runs db/init.sql)
docker compose down -v
```

---

## 4. Common Docker Troubleshooting
- **`database "cinebook" does not exist` or empty tables:** Postgres initialized before `.env` was fixed. Run `docker compose down -v && docker compose up --build -d`.
- **Port `3000`, `8080`, `5432`, `6379`, or `5672` already in use:** Stop conflicting local services or remap host ports in `docker-compose.yml`.
- **`frontend` shows old UI or stale assets after rebuild:** Run Hard Reload (**`Ctrl + Shift + R`**) in Chrome.
- **Gmail SMTP shows `FAILED` (`535-5.7.8 Username and Password not accepted`):** Ensure `SMTP_USER` is the full `@gmail.com` address, `SMTP_PASS` is a 16-char Google App Password, and run `docker compose up -d booking` after saving `.env`.

---

## 5. Where to Edit Configuration Settings (Docker / Local)

| Setting | File to Edit | What to Change |
| :--- | :--- | :--- |
| **DB / RabbitMQ / JWT / Gmail SMTP** | `.env` (copied from `.env.example`) | `POSTGRES_*`, `RABBITMQ_*`, `JWT_SECRET`, `BOOTSTRAP_*`, `SMTP_*` |
| **Container Ports & Env Wiring** | `docker-compose.yml` | Host port mappings (`8080`, `3000`, `5432`) and container `DATABASE_URL` / service URLs |
| **Frontend -> Backend Proxy URL** | `services/frontend/nginx.conf`, `services/frontend/vite.config.js` | `proxy_pass http://${API_GATEWAY_HOST};` (`api-gateway:3000`) or Vite `/api` proxy |
| **Service DB Pool & App Defaults** | `services/<service>/src/config/app.config.js` | `PG_POOL_MAX`, timeouts, `port`, service defaults |
| **PostgreSQL Tables & Seed Movies** | `db/init.sql` | Table DDL, indexes (`uniq_confirmed_show_seat`), initial movies/theatres/shows |

---

## 6. Local Connectivity Flow (`DB -> Backend -> Frontend`)

| Step | Generated Endpoint / Value | Exact File Where It Is Pasted / Wired |
| :--- | :--- | :--- |
| **1. DB Starts** | `postgres:5432`, `redis:6379`, `rabbitmq:5672` | Credentials in `.env` -> pasted into `docker-compose.yml` (`DATABASE_URL`, `REDIS_URL`, `RABBITMQ_URL`) for every backend service |
| **2. Backend Starts** | `auth:3000` .. `payment:3000`, `api-gateway:3000` | `docker-compose.yml` (`AUTH_URL`–`PAYMENT_URL`) -> `services/api-gateway/src/config/app.config.js` |
| **3. Frontend Connects** | `http://localhost:8080` (`proxy_pass http://${API_GATEWAY_HOST}`) | `services/frontend/Dockerfile` (`API_GATEWAY_HOST=api-gateway:3000`) -> `services/frontend/nginx.conf` (or `vite.config.js` `http://localhost:3000` when running `npm run dev`) |
