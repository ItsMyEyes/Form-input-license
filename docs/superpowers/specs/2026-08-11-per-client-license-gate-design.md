# Per-Client License Activation Gate — Design

Date: 2026-08-11

## Purpose

A small Node.js web app that acts as a license activation gate per client. Each
client is identified by a `client_id` segment in the URL (`/{client_id}`).
Visiting that URL:

- If the client's license has already been activated, the browser is
  automatically redirected to that client's configured destination URL.
- If not yet activated, an input form is shown asking for the license key.
  Entering the correct key (assigned to that client_id by an admin) activates
  the client and redirects to its destination URL.

An admin can register clients (client_id + license_key + redirect_url) and
manage activation status through a simple password-protected `/admin` area.

## Tech Stack

- **Node.js + Express**, server-rendered with **EJS** templates (plain HTML
  output, no client-side framework/build step needed).
- **Tailwind CSS via CDN** (`<script src="https://cdn.tailwindcss.com">`) — no
  PostCSS/build pipeline.
- **PostgreSQL** via the `pg` package.
- **express-session** for admin login state (in-memory store is fine — single
  instance, low-traffic internal tool).

## Data Model

One table holds everything — a license key is assigned 1:1 to a client_id at
registration time, so there's no need for a separate "catalog vs. activation"
split.

```sql
CREATE TABLE licenses (
  id            SERIAL PRIMARY KEY,
  client_id     TEXT UNIQUE NOT NULL,
  license_key   TEXT NOT NULL,
  redirect_url  TEXT NOT NULL,
  label         TEXT,
  activated_at  TIMESTAMPTZ,          -- NULL = not yet activated
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- `client_id`: URL-safe identifier used as the `/{client_id}` path segment.
- `license_key`: the exact key the end user must enter to activate this
  client. Not hashed — license keys are handed to customers directly and are
  not authentication secrets in the password sense.
- `redirect_url`: destination the user lands on once activated.
- `activated_at`: NULL until the correct key is submitted for this client_id.

## Public Flow

### `GET /:client_id`

1. Look up the row where `client_id` matches.
2. **No row found** → render a generic "Client tidak dikenal" error page
   (HTTP 404).
3. **Row found, `activated_at` IS NULL** → render the license input form
   (shows the client's `label` if present, a text input for the license key,
   and a submit button).
4. **Row found, `activated_at` IS NOT NULL** → `302` redirect to
   `redirect_url`.

### `POST /:client_id/activate`

Body: `license_key`.

1. Look up the row by `client_id`. Not found → 404 error page (same as GET).
2. Trim input; empty → re-render form with "License key wajib diisi".
3. Compare submitted key to the stored `license_key` (exact string match).
   - **Match** → `UPDATE licenses SET activated_at = now() WHERE client_id = $1`
     → `302` redirect to `redirect_url`.
   - **No match** → re-render form with "License key salah", HTTP 200
     (no DB write), previously submitted value not retained (security —
     don't echo back attempted keys).

## Admin Flow

All `/admin/*` routes except `/admin/login` require an active session
(`req.session.isAdmin === true`).

- `GET /admin/login` — password form.
- `POST /admin/login` — compares submitted password to `ADMIN_PASSWORD` env
  var. Match → set `req.session.isAdmin = true`, redirect to
  `/admin/dashboard`. No match → re-render with "Password salah".
- `POST /admin/logout` — destroy session, redirect to `/admin/login`.
- `GET /admin/dashboard` — table of all clients (`client_id`, `label`,
  activation status, `redirect_url`) + a form to register a new client.
- `POST /admin/clients` — create a new row. Fields: `client_id`,
  `license_key`, `redirect_url`, `label` (optional). Validation:
  none empty (except label), `client_id` unique (DB unique constraint →
  friendly error "Client ID sudah dipakai" on conflict).
- `POST /admin/clients/:id/deactivate` — set `activated_at = NULL` for that
  row (allows re-entering the license key).
- `POST /admin/clients/:id/delete` — delete the row entirely.

## Routing Note

`/:client_id` is a catch-all path segment, so the `/admin/*` router **must be
registered before** the public `/:client_id` route in `server.js` — otherwise
requests to `/admin/login` would be swallowed by the `client_id` handler and
treated as an unknown client instead of reaching the admin router.

## Error Handling

| Case | Behavior |
|---|---|
| Unknown `client_id` (GET or POST) | 404 page, generic message |
| Empty license key submitted | Re-render form, inline validation error |
| Wrong license key submitted | Re-render form, inline error, no DB write |
| Duplicate `client_id` on admin create | Inline error, no DB write |
| DB unreachable | Generic 500 error page |
| Wrong admin password | Inline error on login form, no session created |
| Admin route accessed without session | Redirect to `/admin/login` |

## Project Structure

```
Form-input-license/
  package.json
  .env.example
  .gitignore
  src/
    server.js
    app.js              (Express app factory, no listen() — testable via supertest)
    db.js
    models/
      licenses.js       (DB access layer used by both routers)
    routes/
      public.js         (GET/POST /:client_id, /:client_id/activate)
      admin.js
    middleware/
      requireAdmin.js
    db/
      schema.sql
      seed.sql          (1-2 sample clients for manual testing)
  views/
    license-form.ejs
    not-found.ejs
    error.ejs
    admin/
      login.ejs
      dashboard.ejs
```

## Testing Strategy

TDD, automated, using **Jest + Supertest** against a real local PostgreSQL
test database (`license_gate_test`) — not a mock. Each model function and
route is written test-first: failing test → minimal implementation → passing
test. Tests truncate the `licenses` table between cases for isolation and run
serially (`jest --runInBand`) since they share one physical test database.

Layers covered:
- `src/models/licenses.js` — direct DB-layer tests (CRUD + constraint
  behavior) via `tests/models/licenses.test.js`.
- Public routes (`GET/POST /:client_id`) — HTTP-level tests via Supertest
  against the Express app (no listening port needed) in
  `tests/routes/public.test.js`.
- Admin routes (auth, dashboard listing, create, deactivate, delete) — HTTP
  + session-cookie tests via Supertest in `tests/routes/admin.test.js`.

After all automated tests pass, a short manual smoke pass in the browser
confirms the end-to-end experience (visuals, redirects actually navigating):

1. Apply `schema.sql` to the dev DB, then `seed.sql` for 1-2 sample clients.
2. Visit `/{seeded-client-id}` with no activation → form appears.
3. Submit wrong key → error shown, still on form.
4. Submit correct key → browser redirected to that client's `redirect_url`.
5. Revisit `/{same-client-id}` → auto-redirects immediately, no form.
6. Visit `/unknown-client-id` → 404 page.
7. `/admin/login` with wrong password → rejected; correct password → reaches
   dashboard.
8. Add a new client via dashboard → appears in list, visiting its URL shows
   the form.
9. Deactivate a client via dashboard → visiting its URL shows the form again
   instead of redirecting.
