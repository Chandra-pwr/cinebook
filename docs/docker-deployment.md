# CineBook — Deep Docker & Docker Compose Deployment Guide

This guide explains how CineBook's **13 containers** (10 microservices + PostgreSQL + Redis + RabbitMQ) are built, secured, networked, and tested locally using Docker and Docker Compose.

---

## 1. Container Architecture (`docker-compose.yml`)

| Tier | Service | Base Image | Internal Port | Host Port | Key Dependencies |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Data** | `postgres` | `postgres:16-alpine` | `5432` | `5432` | Mounts `./db/init.sql` |
| **Data** | `redis` | `redis:7-alpine` | `6379` | `6379` | Stores `seat:{showId}:{seatId}` TTL locks |
| **Data** | `rabbitmq` | `rabbitmq:3.13-management-alpine` | `5672`, `15672` | `5672`, `15672` | Receives `"booking.confirmed"` events |
| **Presentation** | `frontend` | `nginxinc/nginx-unprivileged:1.27-alpine` | `8080` | `8080` | Proxies `/api/` -> `api-gateway:3000` |
| **Presentation** | `api-gateway` | `node:20-alpine` | `3000` | `3000` | Routes `/api/*` to 8 backend services |
| **Application** | `auth`, `user`, `movie`, `theatre`, `show`, `payment` | `node:20-alpine` | `3000` | *(internal)* | PostgreSQL |
| **Application** | `seat-lock` | `node:20-alpine` | `3000` | *(internal)* | Redis (`SET NX EX 300`) |
| **Application** | `booking` | `node:20-alpine` | `3000` | *(internal)* | PostgreSQL, Redis/seat-lock, payment, RabbitMQ |

---

## 2. Multi-Stage Dockerfile & Non-Root Security Design

### Backend Services (`services/<name>/Dockerfile`)
Every Node.js microservice uses a **2-stage build**:
1. **Stage 1 (`deps`):** Installs production-only npm dependencies (`npm install --omit=dev`) so devDependencies are excluded.
2. **Stage 2 (`runner`):** Copies `node_modules`, `package.json`, and `src/` into a clean `node:20-alpine` image, creates non-root user `appuser:appgroup`, sets file ownership, and runs as `USER appuser`.

### Frontend (`services/frontend/Dockerfile`)
1. **Stage 1 (`builder`):** Runs `npm install && npm run build` with Vite to produce static production assets (`/app/dist`).
2. **Stage 2 (`runner`):** Uses `nginxinc/nginx-unprivileged:1.27-alpine` (`USER 101`, listening on unprivileged port `8080`), copies `nginx.conf` and `/app/dist`.

### `.dockerignore`
Every service has `.dockerignore` excluding `node_modules`, `dist`, `.git`, `.env`, and `*.log` so local `node_modules` or secrets are never leaked into the build context.

---

## 3. Step-by-Step Deployment Commands

### Step 1: Configure `.env` (Never Commit Real Passwords)
```bash
cd cinebook
cp .env.example .env
```
Edit `.env` and replace `<POSTGRES_PASSWORD>`, `<RABBITMQ_PASSWORD>`, and `<JWT_SECRET>`:
```ini
POSTGRES_DB=cinebook
POSTGRES_USER=cinebook_app
POSTGRES_PASSWORD=cinebook_dev_pass
RABBITMQ_USER=cinebook_mq
RABBITMQ_PASSWORD=cinebook_mq_pass
JWT_SECRET=cinebook_local_jwt_secret
```

### Step 2: Validate Compose Configuration
```bash
docker compose config
```

### Step 3: Build & Start the Full Stack
```bash
docker compose up --build -d
```
PostgreSQL, Redis, and RabbitMQ use Docker `healthcheck`s; Postgres-dependent services wait for `service_healthy`, and `booking` waits for both Postgres and RabbitMQ to be healthy.

### Step 4: Verify Containers, Health & Metrics
```bash
# Check container states
docker compose ps

# Check API Gateway & Frontend health
curl -s http://localhost:3000/health
curl -s http://localhost:8080/health

# Check Prometheus metrics on API Gateway & Seat-Lock
curl -s http://localhost:3000/metrics | head -n 25
docker compose exec api-gateway wget -qO- http://seat-lock:3000/metrics | grep cinebook_seat_locks_total
```

### Step 5: End-to-End Booking Flow Verification
```bash
# 1. Fetch seeded movies & shows
curl -s http://localhost:3000/api/movies | jq
curl -s http://localhost:3000/api/shows | jq

# 2. Register & login via auth service
curl -s -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Demo User","email":"demo@cinebook.local","password":"Pass123!"}' | jq

# 3. Lock seat A2 for user u1 (HTTP 201, 300s Redis TTL)
curl -i -X POST http://localhost:3000/api/seats/lock \
  -H "Content-Type: application/json" \
  -d '{"showId":1,"seatId":"A2","userId":"u1"}'

# 4. Verify double-booking protection with user u2 (HTTP 409 Conflict)
curl -i -X POST http://localhost:3000/api/seats/lock \
  -H "Content-Type: application/json" \
  -d '{"showId":1,"seatId":"A2","userId":"u2"}'

# 5. Inspect Redis lock directly
docker compose exec redis redis-cli GET "seat:1:A2"
docker compose exec redis redis-cli TTL "seat:1:A2"

# 6. Confirm booking (verifies lock -> calls payment -> saves Postgres -> emits RabbitMQ event)
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -d '{"showId":1,"seatId":"A2","userId":"u1","amount":450}'

# 7. Verify Postgres booking row
docker compose exec postgres psql -U cinebook_app -d cinebook -c "SELECT booking_ref, show_id, seat_id, status FROM bookings;"
```

### Step 6: Useful Operations & Cleanup
```bash
# Follow logs for a specific service
docker compose logs -f booking seat-lock

# Rebuild a single changed service without restarting data tier
docker compose up -d --build seat-lock

# Stop all containers (keeps Postgres volume)
docker compose down

# Stop containers AND delete Postgres volume to re-run db/init.sql from scratch
docker compose down -v
```

---

## 4. Common Docker Troubleshooting
- **`database "cinebook" does not exist` or empty tables:** You started Postgres before fixing `.env`, or a previous volume existed without `init.sql`. Run `docker compose down -v && docker compose up --build -d`.
- **Port `3000`, `8080`, `5432`, `6379`, or `5672` already in use:** Stop conflicting local services (`sudo systemctl stop postgresql redis rabbitmq-server`) or remap host ports in `docker-compose.yml`.
- **`frontend` shows "Unable to reach API Gateway":** Check `docker compose logs api-gateway` and confirm `api-gateway` is listening on port `3000`.
