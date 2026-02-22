# Image Moderation System

A backend service for uploading and moderating images using a clean, event-driven architecture. Images are uploaded directly to object storage via presigned URLs and asynchronously moderated by background workers.

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Key Design Decisions](#key-design-decisions)
- [State Machine](#state-machine)
- [Transactional Outbox Pattern](#transactional-outbox-pattern)
- [Workers](#workers)
- [Project Structure](#project-structure)
- [API](#api)
- [Running Locally](#running-locally)
- [Running in Production](#running-in-production)
- [Environment Variables](#environment-variables)
- [Testing](#testing)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                          Client                                 │
└──────────────┬──────────────────────────────────┬──────────────┘
               │ POST /images                     │ PUT (presigned URL)
               ▼                                  ▼
┌─────────────────────────┐             ┌─────────────────────────┐
│      HTTP API (Fastify) │             │   Object Storage (GCS)  │
│                         │             │                         │
│  POST /images           │             │  quarantine/            │
│  POST /images/:id/      │             │  public/                │
│    complete             │             │                         │
└──────────────┬──────────┘             └─────────────────────────┘
               │                                  ▲
               ▼                                  │ moveToPublic / delete
┌─────────────────────────────────────────────────┴───────────────┐
│                       PostgreSQL                                 │
│                                                                 │
│  images          ─── source of truth for all image state        │
│  outbox_events   ─── pending work items for moderation          │
└───────────────────────────┬─────────────────────────────────────┘
                            │ poll (FOR UPDATE SKIP LOCKED)
               ┌────────────┼───────────────────────────────┐
               ▼            ▼            ▼                   ▼
   ┌──────────────┐ ┌──────────────┐ ┌──────────┐ ┌──────────────────┐
   │  Moderation  │ │   Cleanup    │ │  Retry   │ │   Reconcile      │
   │  Worker      │ │   Worker     │ │  Worker  │ │   Worker         │
   │  (2s poll)   │ │  (5min poll) │ │(10m poll)│ │  (30min poll)    │
   └──────────────┘ └──────────────┘ └──────────┘ └──────────────────┘
```

The system follows **Hexagonal (Ports & Adapters) Architecture**. The domain and use cases are completely isolated from infrastructure. All external dependencies (database, storage, moderation API) are accessed through interfaces (ports), with concrete adapters injected at startup via a composition root.

---

## Key Design Decisions

### 1. Blobs never touch the database

Images are uploaded directly from the client to GCS using a presigned PUT URL. The database only stores metadata and status — never binary content. This avoids memory pressure, bandwidth costs, and keeps the DB fast.

### 2. Database as source of truth

PostgreSQL is the single source of truth for image state. Object storage is considered a side effect. All state transitions go through the `images` table. If storage and DB ever diverge, the reconcile worker corrects it.

### 3. Two-bucket strategy

Objects land in a `quarantine` bucket on upload and are moved to a `public` bucket only after moderation approval. Denied or abandoned objects are deleted from quarantine. This ensures unapproved content is never publicly accessible.

### 4. Eventual consistency, not synchronous moderation

Moderation is asynchronous. `POST /images/:id/complete` only marks the image as `PENDING` and emits an outbox event. The client polls or uses webhooks to learn the final outcome. This decouples upload latency from moderation latency.

### 5. Transactional outbox for reliable event delivery

Status updates and outbox event inserts happen in a **single database transaction**. There is no window where the status is `PENDING` but no event exists (or vice versa). The moderation worker polls the outbox table instead of a message queue, keeping infrastructure simple and reliable.

### 6. Self-healing system

The system is designed to recover from partial failures without manual intervention:

| Failure scenario | Recovery mechanism |
|---|---|
| Client never calls `/complete` | Cleanup worker denies stale `UPLOADING` images after 30min |
| Moderation worker crashes mid-flight | Reconcile worker resets stuck `PROCESSING` images after 15min |
| Moderation API returns an error | Image stays `FAILED`; retry worker re-queues it after 10min |
| Worker restarts | `FOR UPDATE SKIP LOCKED` prevents double-processing |

### 7. Independent worker processes

Each worker runs as its own OS process. They can be scaled, restarted, and deployed independently. All workers are idempotent — restarting any worker produces no incorrect side effects.

### 8. Environment-switched adapters

The composition root (`container.ts`) reads `NODE_ENV` to select implementations:

| Component | Development | Production |
|---|---|---|
| Storage | `InMemoryStorageAdapter` | `GcsStorageAdapter` |
| Moderation | `ConfigurableModerationAdapter` | `MockModerationAdapter` (swap for real API) |
| Database | Real PostgreSQL (local Docker) | Real PostgreSQL (external) |

This means the full application flow works locally without any GCS credentials.

---

## State Machine

```
                ┌─────────────┐
                │  UPLOADING  │  ← created on POST /images
                └──────┬──────┘
                       │ POST /images/:id/complete (HEAD object check passes)
                       ▼
                ┌─────────────┐
                │   PENDING   │  ← outbox event emitted
                └──────┬──────┘
                       │ moderation worker claims event
                       ▼
                ┌─────────────┐
                │ PROCESSING  │  ← moderation API called
                └──────┬──────┘
           ┌───────────┼───────────┐
           │           │           │
           ▼           ▼           ▼
     ┌──────────┐ ┌─────────┐ ┌────────┐
     │PROCESSED │ │ DENIED  │ │ FAILED │
     └──────────┘ └─────────┘ └───┬────┘
                                   │ retry worker re-queues
                                   └──────────► PENDING
```

Transitions are enforced by `assertTransition()` in the domain layer. Invalid transitions throw a `ConflictError` which the HTTP layer maps to a `409` response.

---

## Transactional Outbox Pattern

The outbox pattern guarantees that a status change and its downstream event are always consistent:

```
BEGIN;
  UPDATE images SET status = 'PENDING' WHERE id = $1;
  INSERT INTO outbox_events (image_id, event_type, payload) VALUES (...);
COMMIT;
```

The moderation worker claims events atomically using `FOR UPDATE SKIP LOCKED`, which allows multiple worker instances to run in parallel without processing the same event twice:

```sql
UPDATE outbox_events
SET status = 'PROCESSING', locked_at = now(), locked_by = $workerId, attempt_count = attempt_count + 1
WHERE id = (
  SELECT id FROM outbox_events
  WHERE status = 'PENDING'
  ORDER BY created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING *;
```

---

## Workers

| Worker | Poll interval | Responsibility |
|---|---|---|
| **Moderation** | 2 seconds | Claims outbox events, calls moderation API, moves/deletes objects, updates final status |
| **Cleanup** | 5 minutes | Finds `UPLOADING` images older than 30min, deletes their objects, marks them `DENIED` |
| **Retry** | 10 minutes | Finds `FAILED` images, resets them to `PENDING` with a new outbox event |
| **Reconcile** | 30 minutes | Finds stuck `PROCESSING` images (>15min); resets to `PENDING` if object exists, else `FAILED` |

All workers handle `SIGTERM`/`SIGINT` gracefully: they clear their interval, close the DB connection pool, and exit cleanly.

---

## Project Structure

```
src/
├── domain/
│   ├── image.ts               # ImageStatus, ImageRow, state machine (assertTransition)
│   └── events/
│       └── imageEvents.ts     # Event type constants and OutboxEventRow interface
│
├── ports/                     # Pure TypeScript interfaces (no implementation)
│   ├── IImageRepository.ts
│   ├── IOutboxRepository.ts
│   ├── IStoragePort.ts
│   └── IModerationPort.ts
│
├── useCases/
│   ├── initiateUpload.ts      # Create DB row → get presigned URL
│   └── completeUpload.ts      # HEAD check → atomic PENDING + outbox insert
│
├── http/
│   └── routes/
│       └── imageRoutes.ts     # Fastify plugin: POST /images, POST /images/:id/complete
│
├── workers/
│   ├── moderationWorker.ts    # Core logic (testable)
│   ├── cleanupWorker.ts
│   ├── retryWorker.ts
│   ├── reconcileWorker.ts
│   ├── moderation.ts          # Process entry point (builds container, starts worker)
│   ├── cleanup.ts
│   ├── retry.ts
│   └── reconcile.ts
│
├── infra/
│   ├── db/
│   │   ├── client.ts          # createSql() factory (lazy, no side effects at import)
│   │   ├── imageRepository.ts
│   │   ├── outboxRepository.ts
│   │   └── migrations/
│   │       └── 001_initial.sql
│   ├── gcs/
│   │   └── gcsStorageAdapter.ts
│   └── memory/
│       ├── inMemoryStorageAdapter.ts      # Dev/test storage (no GCS needed)
│       └── configurableModerationAdapter.ts  # Dev/test moderation (controllable decision)
│
├── container.ts               # Composition root — wires all dependencies
└── main.ts                    # HTTP server entry point
```

---

## API

### `POST /images`

Initiates an upload. Creates a DB record and returns a presigned URL for the client to PUT the file directly to GCS.

**Request body:**
```json
{ "contentType": "image/jpeg" }
```

**Response `201`:**
```json
{
  "id": "uuid",
  "presignedUrl": "https://storage.googleapis.com/...",
  "objectKey": "quarantine/uuid"
}
```

### `POST /images/:id/complete`

Called by the client after the PUT to GCS succeeds. Verifies the object exists in quarantine, transitions the image to `PENDING`, and enqueues moderation.

**Response `200`:**
```json
{ "id": "uuid", "status": "PENDING" }
```

**Error responses:**
- `404` — image not found
- `409` — invalid state transition (e.g. already completed or denied)

---

## Running Locally

Prerequisites: Docker, Node.js ≥ 20, npm.

```bash
# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env   # or create .env manually (see Environment Variables)

# Start PostgreSQL and run migration
docker compose up postgres migrate

# Start the API server (with hot reload)
npm run dev

# In separate terminals, start workers
npm run worker:moderation
npm run worker:cleanup
npm run worker:retry
npm run worker:reconcile
```

Or start everything with Docker Compose:

```bash
docker compose up --build
```

### Quick smoke test

```bash
# Initiate upload
RESPONSE=$(curl -s -X POST http://localhost:3000/images \
  -H 'Content-Type: application/json' \
  -d '{"contentType":"image/jpeg"}')

IMAGE_ID=$(echo $RESPONSE | jq -r '.id')
echo "Image ID: $IMAGE_ID"

# Complete upload (in dev, the in-memory adapter auto-adds the object)
curl -s -X POST http://localhost:3000/images/$IMAGE_ID/complete | jq
```

---

## Running in Production

```bash
# Configure production environment
cp .env.prod.example .env.prod
# Edit .env.prod with real DATABASE_URL, GCS_QUARANTINE_BUCKET, GCS_PUBLIC_BUCKET

bash scripts/start-prod.sh
```

The production compose file (`docker-compose.prod.yml`) uses `GcsStorageAdapter` and expects a `GOOGLE_APPLICATION_CREDENTIALS` file for GCS authentication.

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `NODE_ENV` | No | `development` (default) or `production` |
| `GCS_QUARANTINE_BUCKET` | Production | GCS bucket name for incoming uploads |
| `GCS_PUBLIC_BUCKET` | Production | GCS bucket name for approved images |
| `GOOGLE_APPLICATION_CREDENTIALS` | Production | Path to GCP service account JSON |

---

## Testing

Tests are written with [Vitest](https://vitest.dev/) and follow TDD. All unit tests use in-memory fakes — no database or network required.

```bash
npm test           # run all tests
npm test -- --watch  # watch mode
```

Test coverage by layer:

| Layer | Approach |
|---|---|
| Domain (`image.ts`) | Pure unit tests — all state transitions |
| Use cases | Unit tests with mock ports |
| HTTP routes | Fastify `inject()` — no real HTTP |
| Workers | Unit tests with mock ports |
| Repositories | Unit tests with mock `postgres` tagged templates |
