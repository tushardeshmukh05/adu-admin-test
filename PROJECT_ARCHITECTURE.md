# Adu-Admin — Project Architecture

This document is the canonical reference for the Adu-Admin project. It describes architecture, responsibilities, data flow, and guidelines so new developers and AI-assisted changes can work safely and consistently.

---

## 1. Project Overview

**What this project does**

Adu-Admin is a Node.js backend service that exposes **admin APIs for user management**. It provides listing users with search, filtering, sorting, and pagination, and bulk activate/deactivate actions. It is part of the larger “Adu” ecosystem and depends on shared packages `adu-core` and `adu-framework`.

**Primary use cases**

- **User listing:** Admin clients request a paginated, sortable, filterable list of users (e.g. for admin dashboards).
- **Bulk user actions:** Admin clients activate or deactivate multiple users in one request.

**Target users or systems**

- Internal admin UIs or other services that need to manage users (list and change active status).
- Consumed via HTTP REST APIs; no direct end-user UI in this repo.

---

## 2. Tech Stack

| Category        | Technology        | Purpose / Notes |
|----------------|-------------------|-----------------|
| Runtime        | Node.js           | Server runtime. |
| Web framework  | Express 5.x       | HTTP server and routing. |
| Validation     | Joi 17.x          | Request body/query validation. |
| HTTP status    | http-status       | Status codes in responses/errors. |
| Env/config     | dotenv            | Load `.env` into `process.env`. |
| Database       | PostgreSQL        | Via `adu-core` (connection + `PgQuery`). |
| Shared libs    | adu-core          | DB connection (`pgConnect`), query execution (`PgQuery`). |
| Shared libs    | adu-framework     | Express app, `requestHandler`, `errorHandler`, validators, `APIError`. |

**Why these choices**

- **Express:** Standard, lightweight HTTP layer.
- **Joi:** Strong, schema-based validation aligned with `adu-framework`’s validator and `requestHandler`.
- **adu-core / adu-framework:** Centralize DB access, app setup, error handling, and request/validation patterns across Adu services.

---

## 3. Folder & File Structure

```
Adu-Admin/
├── index.js                    # Application entry point
├── package.json
├── .env                        # Environment variables (not committed with secrets)
├── routes/
│   └── index.routes.js        # Route definitions and handler wiring
├── controllers/
│   └── user/
│       ├── userData.js        # GET /users/data — list users
│       └── userBulkAction.js  # POST /users/bulk-action — bulk activate/deactivate
└── validators/
    ├── user.js                # Validation for user list (query params)
    └── userBulkAction.js      # Validation for bulk action (body)
```

**Folder roles**

| Path           | Responsibility |
|----------------|----------------|
| **/**          | Entry point and app bootstrap (DB, Express, routes, global error handler). |
| **routes/**    | Define HTTP methods/paths and map them to controller modules via `requestHandler`. |
| **controllers/** | Request handling: validation reference, DB access, response shape. One file per “action” (e.g. userData, userBulkAction). |
| **validators/**  | Joi schemas for request validation; referenced by controller `validate` property. |

**Important files**

- **index.js:** Starts server only after `pgConnect()` succeeds; mounts routes at `/`; uses `adu-framework`’s `errorHandler`; logs uncaught errors.
- **routes/index.routes.js:** Single place where URL and HTTP method are tied to controllers.
- **controllers/user/*.js:** Each exports `validate` (Joi schema) and `handler` (async function). Handlers use `PgQuery` and throw `APIError` on failure.
- **validators/*.js:** Export schemas used by controllers; no business logic.

---

## 4. Architecture & Design

**Pattern**

- **MVC-style request flow:** Routes → Controller (validation + handler) → Database → JSON response. There are no separate “model” or “service” layers in this repo; DB access lives inside controllers and uses `adu-core`’s `PgQuery` and the shared `adu_users` table.

**Component interaction**

1. **index.js** loads env, creates Express app from `adu-framework`, mounts `routes`, adds `errorHandler`, then calls `pgConnect()` and listens on `PORT`.
2. **routes** use `requestHandler(controllerModule)`. The framework runs the controller’s `validate` then invokes `handler(req, …)`.
3. **Controllers** read `req.query` or `req.body`, run SQL via `PgQuery`, and return a plain object `{ status, message, data }` or throw `APIError`.
4. **Validators** are referenced by controller’s `validate`; the framework enforces them before the handler runs.
5. **adu-core** provides the DB connection and `PgQuery`; **adu-framework** provides `app`, `requestHandler`, `errorHandler`, and shared validator helpers.

**Separation of concerns**

- **Routes:** Only URL/method and which controller to use.
- **Validators:** Only schema definitions; no DB or business logic.
- **Controllers:** Validation reference + single handler; they contain both “service” and “response” logic for that action. Shared DB/connection logic is in `adu-core`.

---

## 5. Core Functionalities

### 5.1 User list (GET /users/data)

**Purpose:** Return a paginated, sortable, filterable list of users for admin UIs.

**Flow:**

1. Client sends GET with query params: `search`, `is_active`, `offset`, `limit`, `sort_column`, `sort_order`.
2. `requestHandler(usersData)` runs `userListValidator` (from `validators/user.js`). Invalid requests are rejected before the handler.
3. Handler in `userData.js` builds a SQL `WHERE` from `search` (ILIKE on user_name, email, full name) and `is_active`. Order and pagination use `sort_column`, `sort_order`, `limit`, `offset`.
4. Two queries run: one for the page of rows, one for total count. Results are mapped to a uniform shape (id, email, name, is_active, created_at).
5. Response: `{ status: true, message: '...', data: { items: [...], records: total } }`. On DB/other errors, handler throws `APIError` (500).

**Allowed sort columns:** `name`, `created_at` (enforced by validator). Default sort: `created_at`, order default `1` (ASC).

### 5.2 Bulk user action (POST /users/bulk-action)

**Purpose:** Activate or deactivate multiple users in one request.

**Flow:**

1. Client sends POST with body: `{ action: 'activate' | 'deactivate', user_ids: number[] }`.
2. `requestHandler(userBulkAction)` runs `bulkActionValidator` (from `validators/userBulkAction.js`). Invalid body is rejected.
3. Handler in `userBulkAction.js` selects users where `id IN (user_ids)` and `is_active` is the *opposite* of the target state (so only “eligible” users are updated).
4. If none eligible, returns `{ status: false, message: '...', data: [] }` without error.
5. Otherwise runs `UPDATE adu_users SET is_active = ? WHERE id = ANY(?)` and returns updated rows. Success response: `{ status: true, message: '...', data: updatedUsers }`.
6. On DB/other errors, handler throws `APIError` (500).

---

## 6. Data Flow & State Management

**How data enters**

- **User list:** Query parameters (validated by Joi, then read in handler).
- **Bulk action:** JSON body (validated by Joi, then read in handler).

**Processing and storage**

- All persistence is in PostgreSQL via `adu-core`’s `PgQuery`. No in-memory state or cache in this service.
- Controllers build responses as plain objects; the framework (and possibly middleware in `adu-framework`) send them as JSON.

**State**

- This service is stateless: no server-side sessions or app-level state. Any “who is the admin” context would come from `adu-framework` (e.g. `user` passed to handler); auth is not implemented inside Adu-Admin itself.

---

## 7. APIs / Interfaces

All routes are prefixed by the mount path `/` (so effectively `/users/...`).

| Method | Path                 | Purpose              | Input (validated) | Output (success) |
|--------|----------------------|----------------------|-------------------|-------------------|
| GET    | /users/data          | List users           | Query: `search` (string), `is_active` (bool, optional), `offset`, `limit`, `sort_column`, `sort_order` | `{ status: true, message, data: { items: User[], records: number } }` |
| POST   | /users/bulk-action   | Bulk activate/deactivate | Body: `action` ('activate' \| 'deactivate'), `user_ids` (number[]) | `{ status: true, message, data: User[] }` or `{ status: false, message, data: [] }` if none eligible |

**User list query defaults**

- `offset`: 0  
- `limit`: 10 (max 200)  
- `sort_column`: `created_at`  
- `sort_order`: 1 (ASC); -1 = DESC  

**Response shape (success)**

- `status`: boolean  
- `message`: string  
- `data`: array or object (items + records for list; array for bulk action)  

Errors are handled by `adu-framework`’s `errorHandler` (typically JSON with status code; `APIError` carries HTTP status and message).

---

## 8. Configuration & Environment

**Environment variables**

| Variable      | Purpose                    | Example / notes |
|---------------|----------------------------|------------------|
| PORT          | HTTP server port           | Default 3002 if unset |
| ENVIRONMENT   | Environment label          | e.g. Dev |
| DB_USER       | PostgreSQL user            | Used by adu-core |
| HOST          | PostgreSQL host            | Server IP/hostname |
| DB_NAME       | PostgreSQL database name   | |
| PASSWORD      | PostgreSQL password       | Sensitive |
| DB_PORT       | PostgreSQL port            | e.g. 5432 |
| SSL           | Use SSL for DB             | true/false |
| DATABASE_URL  | Full PostgreSQL URL        | Alternative to individual DB_* vars |

**Config files**

- **.env:** Loaded by `dotenv` in `index.js`; holds all of the above. Must not be committed with real credentials; use `.env.example` with placeholders if needed.

**Secrets**

- Database credentials and `DATABASE_URL` are sensitive. They should live only in environment or `.env`, and `.env` should be in `.gitignore`.

---

## 9. Error Handling & Logging

**Error handling**

- **Validation:** Done by `adu-framework` before the handler; invalid requests return 4xx with validation details (exact format defined in adu-framework).
- **Business/DB errors:** Controllers catch errors, then throw `APIError(httpStatus.INTERNAL_SERVER_ERROR, message, …)`. The global `errorHandler` from `adu-framework` turns these into HTTP responses.
- **Process-level:** `index.js` registers `uncaughtException` and `unhandledRejection` and logs to console; it does not exit the process.

**Logging**

- No dedicated logger library; `console.log` / `console.error` are used (e.g. server start, DB connection failure, uncaught errors). For production, consider aligning with adu-framework or org logging standards.

---

## 10. Assumptions & Constraints

**Assumptions**

- **adu-core** and **adu-framework** are available (e.g. via `npm link` or local path in `package.json`) and expose the APIs used: `pgConnect`, `PgQuery`, `app`, `errorHandler`, `requestHandler`, `validator.commonListingParameters`, `APIError`.
- PostgreSQL has a table `adu_users` with at least: `id`, `email`, `first_name`, `last_name`, `user_name`, `is_active`, `created_at`.
- Admin authentication/authorization (if any) is handled inside `adu-framework` (e.g. middleware before `requestHandler`); this repo does not implement auth.
- List endpoint `sort_column` is constrained by the validator to `name` or `created_at`; the handler maps `name` to SQL `CONCAT(first_name, ' ', last_name)`.

**Constraints**

- **SQL injection:** In `userData.js`, `search`, `is_active`, `sort_column`, `sort_order`, `limit`, and `offset` are interpolated into SQL strings. Validation and type coercion reduce risk but parameterized queries (or adu-core helpers that support them) would be safer for all dynamic parts.
- **Bulk action:** Uses parameterized queries (`$1`, `$2`); safe.
- **Scalability:** Single process, single DB; no caching or queue. Suitable for admin tooling, not high-throughput public APIs.

---

## 11. Guidelines for Future Changes

**Rules to follow**

1. **New routes:** Add method/path and `requestHandler(controller)` in `routes/index.routes.js` only. Do not put route logic in controllers.
2. **New actions:** Add a new controller under `controllers/<domain>/` that exports `validate` and `handler`. Add a validator in `validators/` and reference it in the controller.
3. **Validation:** Use Joi; for list-style APIs, prefer `commonListingParameters` from `adu-framework` and restrict `sort_column` to a whitelist. Keep validators in `validators/` and free of DB/business logic.
4. **DB access:** Use only `PgQuery` from `adu-core`. Prefer parameterized queries for all user-controlled input; avoid string interpolation for dynamic SQL.
5. **Errors:** Use `APIError` from `adu-framework` with appropriate HTTP status; let `errorHandler` format the response.
6. **Response shape:** Keep success responses as `{ status, message, data }` for consistency.

**Where to change what**

| Change type           | Files to touch |
|-----------------------|----------------|
| New endpoint          | `routes/index.routes.js`, new controller, new validator (if needed). |
| Change list params    | `validators/user.js`, `controllers/user/userData.js` (query reading + SQL). |
| Change bulk action    | `validators/userBulkAction.js`, `controllers/user/userBulkAction.js`. |
| New env variable      | `.env`, and any code that reads it (often in adu-core for DB). |
| Port or app bootstrap | `index.js`. |

**What not to break**

- The contract that controllers export `{ validate, handler }` and that `requestHandler(controller)` runs validation then handler.
- The fact that the server only listens after `pgConnect()` resolves.
- The global `errorHandler` and its position after routes.
- Existing response shape for current endpoints (clients may depend on `data.items`, `data.records`, etc.).

**Extending safely**

- Add new routes and controllers without modifying existing handler logic when possible.
- For new list endpoints, reuse the validator pattern and whitelist sort columns.
- When adding new DB tables or columns, document them (e.g. in this file or a DATA_MODELS section) and keep queries in controllers or, if complexity grows, consider a dedicated data layer.

---

## 12. Quick Start for New Developers

**Prerequisites**

- Node.js (version compatible with Express 5 and project dependencies).
- Access to `adu-core` and `adu-framework` (local packages or npm link).
- PostgreSQL instance with `adu_users` (or run migrations from the owning team).

**Setup**

1. Clone the repo and install dependencies:
   ```bash
   npm install
   ```
2. If using local packages:
   ```bash
   npm run link
   ```
   (Links `adu-core` and `adu-framework` from parent directories.)
3. Copy or create `.env` with required variables (see Section 8). Do not commit real credentials.
4. Ensure PostgreSQL is reachable and `adu_users` exists.

**Run**

- Development (no auto-reload):
  ```bash
  npm run dev
  ```
  Or run the entry point directly:
  ```bash
  node index.js
  ```
- For auto-reload during development, use `nodemon index.js` (if nodemon is installed).

**Verify**

- Server logs: `Server running at http://localhost:3002` (or your `PORT`).
- GET `http://localhost:PORT/users/data?limit=5` — should return JSON with `data.items` and `data.records`.
- POST `http://localhost:PORT/users/bulk-action` with body `{ "action": "activate", "user_ids": [1] }` — should return success or “no users eligible”.

**Common commands**

| Command        | Purpose |
|----------------|--------|
| `npm install`  | Install dependencies. |
| `npm run dev`  | Start server (node index.js). |
| `npm run link` | Link local adu-core and adu-framework. |
| `npm test`     | Placeholder; no tests defined yet. |

---

*Document version: 1.0 — reflects the codebase as of the last review. Update this file when architecture, routes, or conventions change.*
