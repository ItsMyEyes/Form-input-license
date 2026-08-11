# Per-Client License Activation Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Node.js/Express app where visiting `/{client_id}` either auto-redirects to that client's configured URL (if already activated) or shows a license-key input form (if not), with a password-protected `/admin` area to register clients and manage activation.

**Architecture:** Express app (`src/app.js`, testable without a listening port) with two routers — a public router for the `/{client_id}` activation gate and an admin router for CRUD + session-based login — backed by a single PostgreSQL table (`licenses`) accessed through a small model module. Views are server-rendered EJS with Tailwind CSS loaded from CDN.

**Tech Stack:** Node.js, Express, EJS, PostgreSQL (`pg`), `express-session`, Jest + Supertest for TDD.

## Global Constraints

- Server-rendered EJS views, no client-side framework or JS build step.
- Tailwind CSS via CDN script tag only — no PostCSS/Tailwind CLI build pipeline.
- PostgreSQL via the `pg` package; one table `licenses` (see schema in Task 1) — no separate activation table.
- License key comparison is an exact string match; keys are stored in plaintext (not hashed) — see spec's "Data Model" section for rationale.
- Admin session auth uses `express-session` with the default in-memory store and a password from `ADMIN_PASSWORD` env var — no user accounts/roles.
- `/admin/*` routes must be mounted before the public `/:client_id` catch-all route in `src/app.js` (see spec's "Routing Note").
- All behavior is covered by automated Jest + Supertest tests run against a real local PostgreSQL test database (`license_gate_test`), test-first (red → green) — see spec's "Testing Strategy".
- Tests run serially (`jest --runInBand`) and truncate the `licenses` table between cases, since all test files share one physical test database.
- Full spec: `docs/superpowers/specs/2026-08-11-per-client-license-gate-design.md`.

---

### Task 1: Project scaffolding, environment config, and DB schema

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `.env.test`
- Create: `jest.config.js`
- Create: `tests/env.setup.js`
- Create: `src/db/schema.sql`
- Create: `src/db/seed.sql`
- Create: `src/db.js`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: `src/db.js` exports `{ pool }` — a `pg.Pool` instance configured from `process.env.DATABASE_URL`, used by every later task's model/route code and every test file. `tests/env.setup.js` loads `.env.test` before any test file runs (wired via `jest.config.js`'s `setupFiles`), so `process.env.DATABASE_URL` points at `license_gate_test` for the whole test run.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "form-input-license",
  "version": "1.0.0",
  "private": true,
  "description": "Per-client license activation gate",
  "main": "src/server.js",
  "scripts": {
    "start": "node src/server.js",
    "test": "jest --runInBand"
  },
  "dependencies": {
    "dotenv": "^16.4.5",
    "ejs": "^3.1.10",
    "express": "^4.19.2",
    "express-session": "^1.18.0",
    "pg": "^8.12.0"
  },
  "devDependencies": {
    "jest": "^29.7.0",
    "supertest": "^7.0.0"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run: `npm install`
Expected: `node_modules/` created, `package-lock.json` created, no errors.

- [ ] **Step 3: Create `.gitignore`**

```
node_modules/
.env
```

- [ ] **Step 4: Create `.env.example`**

```
PORT=3000
DATABASE_URL=postgres://postgres:postgres@localhost:5432/license_gate
SESSION_SECRET=change-me
ADMIN_PASSWORD=change-me
```

- [ ] **Step 5: Create `.env.test`**

Local-only dummy credentials for the automated test database (not a real secret):

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/license_gate_test
SESSION_SECRET=test-session-secret
ADMIN_PASSWORD=test-admin-password
```

- [ ] **Step 6: Create `src/db/schema.sql`**

```sql
CREATE TABLE IF NOT EXISTS licenses (
  id            SERIAL PRIMARY KEY,
  client_id     TEXT UNIQUE NOT NULL,
  license_key   TEXT NOT NULL,
  redirect_url  TEXT NOT NULL,
  label         TEXT,
  activated_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- [ ] **Step 7: Create `src/db/seed.sql`**

```sql
INSERT INTO licenses (client_id, license_key, redirect_url, label)
VALUES
  ('demo-client', 'DEMO-KEY-12345', 'https://example.com/dashboard/demo', 'Demo Client')
ON CONFLICT (client_id) DO NOTHING;
```

- [ ] **Step 8: Create `src/db.js`**

```js
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

module.exports = { pool };
```

- [ ] **Step 9: Create the dev and test PostgreSQL databases, apply schema**

Run:

```bash
PGPASSWORD=postgres psql -h localhost -U postgres -c "CREATE DATABASE license_gate;"
PGPASSWORD=postgres psql -h localhost -U postgres -c "CREATE DATABASE license_gate_test;"
PGPASSWORD=postgres psql -h localhost -U postgres -d license_gate -f src/db/schema.sql
PGPASSWORD=postgres psql -h localhost -U postgres -d license_gate_test -f src/db/schema.sql
```

Expected: both `CREATE DATABASE` commands succeed (or report the DB already
exists if re-run), both schema applications print `CREATE TABLE`.

Verify: `PGPASSWORD=postgres psql -h localhost -U postgres -d license_gate_test -c "\d licenses"` shows the 7 columns from Step 6.

- [ ] **Step 10: Create `jest.config.js`**

```js
module.exports = {
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/tests/env.setup.js'],
};
```

- [ ] **Step 11: Create `tests/env.setup.js`**

```js
require('dotenv').config({ path: '.env.test' });
```

- [ ] **Step 12: Commit**

```bash
git add package.json package-lock.json .gitignore .env.example .env.test jest.config.js tests/env.setup.js src/db/schema.sql src/db/seed.sql src/db.js
git commit -m "chore: scaffold project, env config, and DB schema"
```

---

### Task 2: Licenses model (DB access layer)

**Files:**
- Create: `src/models/licenses.js`
- Test: `tests/models/licenses.test.js`

**Interfaces:**
- Consumes: `src/db.js`'s `{ pool }`.
- Produces (used by routes in Tasks 3-6):
  - `findByClientId(clientId: string): Promise<Row|null>`
  - `activateByClientId(clientId: string): Promise<Row|null>`
  - `createLicense({ clientId, licenseKey, redirectUrl, label }): Promise<Row>` — throws (Postgres error with `.code === '23505'`) on duplicate `clientId`.
  - `listLicenses(): Promise<Row[]>`
  - `deactivateById(id: number|string): Promise<Row|null>`
  - `deleteById(id: number|string): Promise<void>`
  - `Row` shape: `{ id, client_id, license_key, redirect_url, label, activated_at, created_at }`.

- [ ] **Step 1: Write the failing tests**

Create `tests/models/licenses.test.js`:

```js
const { pool } = require('../../src/db');
const {
  findByClientId,
  activateByClientId,
  createLicense,
  listLicenses,
  deactivateById,
  deleteById,
} = require('../../src/models/licenses');

beforeEach(async () => {
  await pool.query('TRUNCATE TABLE licenses RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

describe('licenses model', () => {
  test('findByClientId returns null when no match', async () => {
    const result = await findByClientId('missing');
    expect(result).toBeNull();
  });

  test('createLicense inserts a new row with activated_at null', async () => {
    const row = await createLicense({
      clientId: 'acme',
      licenseKey: 'KEY-1',
      redirectUrl: 'https://acme.example.com',
      label: 'Acme Corp',
    });
    expect(row.client_id).toBe('acme');
    expect(row.activated_at).toBeNull();
  });

  test('findByClientId returns the row when it exists', async () => {
    await createLicense({
      clientId: 'acme',
      licenseKey: 'KEY-1',
      redirectUrl: 'https://acme.example.com',
      label: 'Acme Corp',
    });
    const row = await findByClientId('acme');
    expect(row).not.toBeNull();
    expect(row.license_key).toBe('KEY-1');
  });

  test('activateByClientId sets activated_at', async () => {
    await createLicense({
      clientId: 'acme',
      licenseKey: 'KEY-1',
      redirectUrl: 'https://acme.example.com',
    });
    const activated = await activateByClientId('acme');
    expect(activated.activated_at).not.toBeNull();
  });

  test('listLicenses returns all rows', async () => {
    await createLicense({ clientId: 'a', licenseKey: 'K1', redirectUrl: 'https://a.example.com' });
    await createLicense({ clientId: 'b', licenseKey: 'K2', redirectUrl: 'https://b.example.com' });
    const rows = await listLicenses();
    expect(rows).toHaveLength(2);
  });

  test('deactivateById resets activated_at to null', async () => {
    const created = await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    await activateByClientId('acme');
    const deactivated = await deactivateById(created.id);
    expect(deactivated.activated_at).toBeNull();
  });

  test('deleteById removes the row', async () => {
    const created = await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    await deleteById(created.id);
    const row = await findByClientId('acme');
    expect(row).toBeNull();
  });

  test('createLicense rejects duplicate client_id', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    await expect(
      createLicense({ clientId: 'acme', licenseKey: 'KEY-2', redirectUrl: 'https://other.example.com' })
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/models/licenses.test.js`
Expected: FAIL — `Cannot find module '../../src/models/licenses'`.

- [ ] **Step 3: Write minimal implementation**

Create `src/models/licenses.js`:

```js
const { pool } = require('../db');

async function findByClientId(clientId) {
  const result = await pool.query(
    'SELECT * FROM licenses WHERE client_id = $1',
    [clientId]
  );
  return result.rows[0] || null;
}

async function activateByClientId(clientId) {
  const result = await pool.query(
    'UPDATE licenses SET activated_at = now() WHERE client_id = $1 RETURNING *',
    [clientId]
  );
  return result.rows[0] || null;
}

async function createLicense({ clientId, licenseKey, redirectUrl, label }) {
  const result = await pool.query(
    `INSERT INTO licenses (client_id, license_key, redirect_url, label)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [clientId, licenseKey, redirectUrl, label || null]
  );
  return result.rows[0];
}

async function listLicenses() {
  const result = await pool.query(
    'SELECT * FROM licenses ORDER BY created_at DESC'
  );
  return result.rows;
}

async function deactivateById(id) {
  const result = await pool.query(
    'UPDATE licenses SET activated_at = NULL WHERE id = $1 RETURNING *',
    [id]
  );
  return result.rows[0] || null;
}

async function deleteById(id) {
  await pool.query('DELETE FROM licenses WHERE id = $1', [id]);
}

module.exports = {
  findByClientId,
  activateByClientId,
  createLicense,
  listLicenses,
  deactivateById,
  deleteById,
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest tests/models/licenses.test.js`
Expected: PASS — 7 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/models/licenses.js tests/models/licenses.test.js
git commit -m "feat: add licenses DB access model"
```

---

### Task 3: Public license routes and views (GET/POST `/:client_id`)

**Files:**
- Create: `src/app.js`
- Create: `src/routes/public.js`
- Create: `views/partials/head.ejs`
- Create: `views/partials/foot.ejs`
- Create: `views/license-form.ejs`
- Create: `views/not-found.ejs`
- Create: `views/error.ejs`
- Test: `tests/routes/public.test.js`

**Interfaces:**
- Consumes: `src/models/licenses.js`'s `findByClientId`, `activateByClientId`.
- Produces: `src/app.js` exports `{ createApp }` — `createApp(): express.Express`, used by every route test file (Task 3-6) via `supertest(createApp())`, and by `src/server.js` (Task 7).

- [ ] **Step 1: Write the failing tests**

Create `tests/routes/public.test.js`:

```js
const request = require('supertest');
const { pool } = require('../../src/db');
const { createApp } = require('../../src/app');
const { createLicense, findByClientId } = require('../../src/models/licenses');

const app = createApp();

beforeEach(async () => {
  await pool.query('TRUNCATE TABLE licenses RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

describe('GET /:clientId', () => {
  test('returns 404 for unknown client', async () => {
    const res = await request(app).get('/unknown-client');
    expect(res.status).toBe(404);
  });

  test('shows the license form when not activated', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    const res = await request(app).get('/acme');
    expect(res.status).toBe(200);
    expect(res.text).toContain('License Key');
  });

  test('redirects to redirect_url when already activated', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    await request(app).post('/acme/activate').send({ license_key: 'KEY-1' });
    const res = await request(app).get('/acme');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://acme.example.com');
  });
});

describe('POST /:clientId/activate', () => {
  test('returns 404 for unknown client', async () => {
    const res = await request(app).post('/unknown-client/activate').send({ license_key: 'X' });
    expect(res.status).toBe(404);
  });

  test('rejects empty license key', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    const res = await request(app).post('/acme/activate').send({ license_key: '' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('wajib diisi');
  });

  test('rejects wrong license key without activating', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    const res = await request(app).post('/acme/activate').send({ license_key: 'WRONG' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('salah');
    const license = await findByClientId('acme');
    expect(license.activated_at).toBeNull();
  });

  test('activates and redirects on correct key', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    const res = await request(app).post('/acme/activate').send({ license_key: 'KEY-1' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://acme.example.com');
    const license = await findByClientId('acme');
    expect(license.activated_at).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/routes/public.test.js`
Expected: FAIL — `Cannot find module '../../src/app'`.

- [ ] **Step 3: Write the view partials**

Create `views/partials/head.ejs`:

```html
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><%= typeof title !== 'undefined' ? title : 'License Gate' %></title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="min-h-screen bg-slate-100 flex items-center justify-center p-4">
```

Create `views/partials/foot.ejs`:

```html
</body>
</html>
```

Create `views/license-form.ejs`:

```html
<%- include('partials/head', { title: 'Aktivasi License' }) %>
  <div class="w-full max-w-md bg-white rounded-xl shadow p-8">
    <h1 class="text-xl font-semibold text-slate-800 mb-1">Aktivasi License</h1>
    <p class="text-slate-500 text-sm mb-6"><%= label ? label : clientId %></p>

    <% if (error) { %>
      <div class="mb-4 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
        <%= error %>
      </div>
    <% } %>

    <form method="POST" action="/<%= clientId %>/activate" class="space-y-4">
      <div>
        <label for="license_key" class="block text-sm font-medium text-slate-700 mb-1">License Key</label>
        <input
          type="text"
          id="license_key"
          name="license_key"
          class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          autocomplete="off"
          required
        />
      </div>
      <button
        type="submit"
        class="w-full rounded-md bg-indigo-600 text-white text-sm font-medium py-2 hover:bg-indigo-700"
      >
        Aktivasi
      </button>
    </form>
  </div>
<%- include('partials/foot') %>
```

Create `views/not-found.ejs`:

```html
<%- include('partials/head', { title: 'Client Tidak Ditemukan' }) %>
  <div class="w-full max-w-md bg-white rounded-xl shadow p-8 text-center">
    <h1 class="text-xl font-semibold text-slate-800 mb-2">Client Tidak Ditemukan</h1>
    <p class="text-slate-500 text-sm">
      <% if (clientId) { %>
        Client ID "<%= clientId %>" tidak dikenal.
      <% } else { %>
        Halaman yang Anda tuju tidak ditemukan.
      <% } %>
    </p>
  </div>
<%- include('partials/foot') %>
```

Create `views/error.ejs`:

```html
<%- include('partials/head', { title: 'Terjadi Kesalahan' }) %>
  <div class="w-full max-w-md bg-white rounded-xl shadow p-8 text-center">
    <h1 class="text-xl font-semibold text-slate-800 mb-2">Terjadi Kesalahan</h1>
    <p class="text-slate-500 text-sm"><%= message %></p>
  </div>
<%- include('partials/foot') %>
```

- [ ] **Step 4: Write the public router**

Create `src/routes/public.js`:

```js
const express = require('express');
const { findByClientId, activateByClientId } = require('../models/licenses');

const router = express.Router();

router.get('/:clientId', async (req, res, next) => {
  try {
    const license = await findByClientId(req.params.clientId);
    if (!license) {
      return res.status(404).render('not-found', { clientId: req.params.clientId });
    }
    if (license.activated_at) {
      return res.redirect(302, license.redirect_url);
    }
    return res.render('license-form', {
      clientId: license.client_id,
      label: license.label,
      error: null,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:clientId/activate', async (req, res, next) => {
  try {
    const license = await findByClientId(req.params.clientId);
    if (!license) {
      return res.status(404).render('not-found', { clientId: req.params.clientId });
    }
    const submittedKey = (req.body.license_key || '').trim();
    if (!submittedKey) {
      return res.status(200).render('license-form', {
        clientId: license.client_id,
        label: license.label,
        error: 'License key wajib diisi.',
      });
    }
    if (submittedKey !== license.license_key) {
      return res.status(200).render('license-form', {
        clientId: license.client_id,
        label: license.label,
        error: 'License key salah.',
      });
    }
    await activateByClientId(license.client_id);
    return res.redirect(302, license.redirect_url);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
```

- [ ] **Step 5: Write the app factory**

Create `src/app.js`:

```js
const path = require('path');
const express = require('express');
const publicRouter = require('./routes/public');

function createApp() {
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));

  app.use(express.urlencoded({ extended: false }));

  app.use('/', publicRouter);

  app.use((req, res) => {
    res.status(404).render('not-found', { clientId: null });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render('error', { message: 'Terjadi kesalahan pada server.' });
  });

  return app;
}

module.exports = { createApp };
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx jest tests/routes/public.test.js`
Expected: PASS — 7 tests passing.

- [ ] **Step 7: Commit**

```bash
git add src/app.js src/routes/public.js views tests/routes/public.test.js
git commit -m "feat: add public license activation gate routes and views"
```

---

### Task 4: Admin authentication and dashboard listing

**Files:**
- Create: `src/middleware/requireAdmin.js`
- Create: `src/routes/admin.js`
- Create: `views/admin/login.ejs`
- Create: `views/admin/dashboard.ejs`
- Modify: `src/app.js` (mount admin router before the public router)
- Test: `tests/routes/admin.test.js`

**Interfaces:**
- Consumes: `src/models/licenses.js`'s `listLicenses`; `src/app.js`'s `createApp`.
- Produces: `src/middleware/requireAdmin.js` exports `{ requireAdmin }` — an Express middleware used by every protected admin route in this and later tasks. `src/routes/admin.js` mounted at `/admin`, exposing `GET /admin/login`, `POST /admin/login`, `POST /admin/logout`, `GET /admin/dashboard` (extended with more routes in Tasks 5-6).

- [ ] **Step 1: Write the failing tests**

Create `tests/routes/admin.test.js`:

```js
const request = require('supertest');
const { pool } = require('../../src/db');
const { createApp } = require('../../src/app');
const { createLicense } = require('../../src/models/licenses');

const app = createApp();

beforeEach(async () => {
  await pool.query('TRUNCATE TABLE licenses RESTART IDENTITY');
});

afterAll(async () => {
  await pool.end();
});

async function loginAgent() {
  const agent = request.agent(app);
  await agent.post('/admin/login').send({ password: process.env.ADMIN_PASSWORD });
  return agent;
}

describe('admin auth', () => {
  test('GET /admin/dashboard redirects to login when not authenticated', async () => {
    const res = await request(app).get('/admin/dashboard');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/login');
  });

  test('POST /admin/login with wrong password re-renders login with error', async () => {
    const res = await request(app).post('/admin/login').send({ password: 'wrong' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('Password salah');
  });

  test('POST /admin/login with correct password redirects to dashboard and allows access', async () => {
    const agent = request.agent(app);
    const loginRes = await agent.post('/admin/login').send({ password: process.env.ADMIN_PASSWORD });
    expect(loginRes.status).toBe(302);
    expect(loginRes.headers.location).toBe('/admin/dashboard');

    const dashboardRes = await agent.get('/admin/dashboard');
    expect(dashboardRes.status).toBe(200);
  });

  test('dashboard lists registered clients', async () => {
    await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com', label: 'Acme' });
    const agent = await loginAgent();
    const res = await agent.get('/admin/dashboard');
    expect(res.text).toContain('acme');
    expect(res.text).toContain('Acme');
  });

  test('POST /admin/logout clears session and blocks further dashboard access', async () => {
    const agent = await loginAgent();
    await agent.post('/admin/logout');
    const res = await agent.get('/admin/dashboard');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/login');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/routes/admin.test.js`
Expected: FAIL — `Cannot find module '../../src/routes/admin'` (or 404s, since `/admin` isn't mounted yet).

- [ ] **Step 3: Write the requireAdmin middleware**

Create `src/middleware/requireAdmin.js`:

```js
function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) {
    return next();
  }
  return res.redirect('/admin/login');
}

module.exports = { requireAdmin };
```

- [ ] **Step 4: Write the admin login/dashboard view**

Create `views/admin/login.ejs`:

```html
<%- include('../partials/head', { title: 'Admin Login' }) %>
  <div class="w-full max-w-sm bg-white rounded-xl shadow p-8">
    <h1 class="text-xl font-semibold text-slate-800 mb-6">Admin Login</h1>
    <% if (error) { %>
      <div class="mb-4 rounded-md bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
        <%= error %>
      </div>
    <% } %>
    <form method="POST" action="/admin/login" class="space-y-4">
      <div>
        <label for="password" class="block text-sm font-medium text-slate-700 mb-1">Password</label>
        <input
          type="password"
          id="password"
          name="password"
          class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          required
        />
      </div>
      <button
        type="submit"
        class="w-full rounded-md bg-indigo-600 text-white text-sm font-medium py-2 hover:bg-indigo-700"
      >
        Login
      </button>
    </form>
  </div>
<%- include('../partials/foot') %>
```

Create `views/admin/dashboard.ejs`:

```html
<%- include('../partials/head', { title: 'Admin Dashboard' }) %>
  <div class="w-full max-w-4xl bg-white rounded-xl shadow p-8 space-y-8">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-semibold text-slate-800">Client Licenses</h1>
      <form method="POST" action="/admin/logout">
        <button type="submit" class="text-sm text-slate-500 hover:text-slate-700">Logout</button>
      </form>
    </div>

    <table class="w-full text-sm text-left">
      <thead>
        <tr class="border-b border-slate-200 text-slate-500">
          <th class="py-2 pr-4">Client ID</th>
          <th class="py-2 pr-4">Label</th>
          <th class="py-2 pr-4">Redirect URL</th>
          <th class="py-2 pr-4">Status</th>
        </tr>
      </thead>
      <tbody>
        <% clients.forEach(function(client) { %>
          <tr class="border-b border-slate-100">
            <td class="py-2 pr-4 font-mono"><%= client.client_id %></td>
            <td class="py-2 pr-4"><%= client.label || '-' %></td>
            <td class="py-2 pr-4 truncate max-w-xs"><%= client.redirect_url %></td>
            <td class="py-2 pr-4">
              <% if (client.activated_at) { %>
                <span class="text-green-600">Aktif</span>
              <% } else { %>
                <span class="text-slate-400">Belum aktif</span>
              <% } %>
            </td>
          </tr>
        <% }) %>
        <% if (clients.length === 0) { %>
          <tr>
            <td colspan="4" class="py-4 text-slate-400 text-center">Belum ada client.</td>
          </tr>
        <% } %>
      </tbody>
    </table>
  </div>
<%- include('../partials/foot') %>
```

- [ ] **Step 5: Write the admin router**

Create `src/routes/admin.js`:

```js
const express = require('express');
const { requireAdmin } = require('../middleware/requireAdmin');
const { listLicenses } = require('../models/licenses');

const router = express.Router();

router.get('/login', (req, res) => {
  res.render('admin/login', { error: null });
});

router.post('/login', (req, res) => {
  const password = req.body.password || '';
  if (password === process.env.ADMIN_PASSWORD) {
    req.session.isAdmin = true;
    return res.redirect('/admin/dashboard');
  }
  return res.render('admin/login', { error: 'Password salah.' });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

router.get('/dashboard', requireAdmin, async (req, res, next) => {
  try {
    const clients = await listLicenses();
    res.render('admin/dashboard', { clients });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
```

- [ ] **Step 6: Wire session middleware and mount the admin router**

Modify `src/app.js` — add the `express-session` import and admin router import,
initialize the session middleware, and mount `/admin` **before** the public
router (per the Global Constraints routing rule). Full replacement content:

```js
const path = require('path');
const express = require('express');
const session = require('express-session');
const publicRouter = require('./routes/public');
const adminRouter = require('./routes/admin');

function createApp() {
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));

  app.use(express.urlencoded({ extended: false }));
  app.use(
    session({
      secret: process.env.SESSION_SECRET || 'dev-secret',
      resave: false,
      saveUninitialized: false,
    })
  );

  app.use('/admin', adminRouter);
  app.use('/', publicRouter);

  app.use((req, res) => {
    res.status(404).render('not-found', { clientId: null });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render('error', { message: 'Terjadi kesalahan pada server.' });
  });

  return app;
}

module.exports = { createApp };
```

- [ ] **Step 7: Run tests to verify they pass**

Run: `npx jest tests/routes/admin.test.js tests/routes/public.test.js`
Expected: PASS — all admin tests pass, and public tests still pass (confirming the admin mount didn't break the `/:clientId` catch-all).

- [ ] **Step 8: Commit**

```bash
git add src/middleware/requireAdmin.js src/routes/admin.js src/app.js views/admin tests/routes/admin.test.js
git commit -m "feat: add admin login and dashboard listing"
```

---

### Task 5: Admin — create client

**Files:**
- Modify: `src/routes/admin.js` (add `POST /clients`)
- Modify: `views/admin/dashboard.ejs` (add the "add client" form)
- Modify: `tests/routes/admin.test.js` (add `describe('POST /admin/clients', ...)`)

**Interfaces:**
- Consumes: `src/models/licenses.js`'s `createLicense`, `listLicenses`.
- Produces: `POST /admin/clients` — body `{ client_id, license_key, redirect_url, label }`, used only by the dashboard form (no other task depends on this route's internals beyond its path and field names).

- [ ] **Step 1: Write the failing tests**

Append to `tests/routes/admin.test.js` (after the `describe('admin auth', ...)` block, same file — add the `findByClientId` import alongside the existing `createLicense` import at the top):

```js
const { createLicense, findByClientId } = require('../../src/models/licenses');
```

(replacing the existing `const { createLicense } = require('../../src/models/licenses');` line)

```js
describe('POST /admin/clients', () => {
  test('redirects to login when not authenticated', async () => {
    const res = await request(app).post('/admin/clients').send({
      client_id: 'acme', license_key: 'KEY-1', redirect_url: 'https://acme.example.com',
    });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/login');
  });

  test('creates a new client and shows it on the dashboard', async () => {
    const agent = await loginAgent();
    const res = await agent.post('/admin/clients').send({
      client_id: 'acme',
      license_key: 'KEY-1',
      redirect_url: 'https://acme.example.com',
      label: 'Acme Corp',
    });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/dashboard');

    const dashboard = await agent.get('/admin/dashboard');
    expect(dashboard.text).toContain('acme');

    const license = await findByClientId('acme');
    expect(license.license_key).toBe('KEY-1');
  });

  test('rejects duplicate client_id with inline error', async () => {
    const agent = await loginAgent();
    await agent.post('/admin/clients').send({
      client_id: 'acme', license_key: 'KEY-1', redirect_url: 'https://acme.example.com',
    });
    const res = await agent.post('/admin/clients').send({
      client_id: 'acme', license_key: 'KEY-2', redirect_url: 'https://other.example.com',
    });
    expect(res.status).toBe(200);
    expect(res.text).toContain('sudah dipakai');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/routes/admin.test.js`
Expected: FAIL — `POST /admin/clients` returns 404 (route doesn't exist yet).

- [ ] **Step 3: Add the create-client route**

Modify `src/routes/admin.js` — add `createLicense` to the model import and add
a new route after `GET /dashboard`:

```js
const { listLicenses, createLicense } = require('../models/licenses');
```

(replacing the existing `const { listLicenses } = require('../models/licenses');` line)

```js
router.post('/clients', requireAdmin, async (req, res, next) => {
  try {
    const { client_id: clientId, license_key: licenseKey, redirect_url: redirectUrl, label } = req.body;
    if (!clientId || !licenseKey || !redirectUrl) {
      const clients = await listLicenses();
      return res.status(200).render('admin/dashboard', {
        clients,
        error: 'Client ID, License Key, dan Redirect URL wajib diisi.',
      });
    }
    await createLicense({ clientId, licenseKey, redirectUrl, label });
    return res.redirect('/admin/dashboard');
  } catch (err) {
    if (err.code === '23505') {
      const clients = await listLicenses();
      return res.status(200).render('admin/dashboard', {
        clients,
        error: 'Client ID sudah dipakai.',
      });
    }
    return next(err);
  }
});
```

(insert this block directly after the `router.get('/dashboard', ...)` handler, before `module.exports = router;`)

- [ ] **Step 4: Update the dashboard view — error banner and add-client form**

Modify `views/admin/dashboard.ejs` — replace its full contents with:

```html
<%- include('../partials/head', { title: 'Admin Dashboard' }) %>
  <div class="w-full max-w-4xl bg-white rounded-xl shadow p-8 space-y-8">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-semibold text-slate-800">Client Licenses</h1>
      <form method="POST" action="/admin/logout">
        <button type="submit" class="text-sm text-slate-500 hover:text-slate-700">Logout</button>
      </form>
    </div>

    <% if (typeof error !== 'undefined' && error) { %>
      <div class="rounded-md bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
        <%= error %>
      </div>
    <% } %>

    <table class="w-full text-sm text-left">
      <thead>
        <tr class="border-b border-slate-200 text-slate-500">
          <th class="py-2 pr-4">Client ID</th>
          <th class="py-2 pr-4">Label</th>
          <th class="py-2 pr-4">Redirect URL</th>
          <th class="py-2 pr-4">Status</th>
        </tr>
      </thead>
      <tbody>
        <% clients.forEach(function(client) { %>
          <tr class="border-b border-slate-100">
            <td class="py-2 pr-4 font-mono"><%= client.client_id %></td>
            <td class="py-2 pr-4"><%= client.label || '-' %></td>
            <td class="py-2 pr-4 truncate max-w-xs"><%= client.redirect_url %></td>
            <td class="py-2 pr-4">
              <% if (client.activated_at) { %>
                <span class="text-green-600">Aktif</span>
              <% } else { %>
                <span class="text-slate-400">Belum aktif</span>
              <% } %>
            </td>
          </tr>
        <% }) %>
        <% if (clients.length === 0) { %>
          <tr>
            <td colspan="4" class="py-4 text-slate-400 text-center">Belum ada client.</td>
          </tr>
        <% } %>
      </tbody>
    </table>

    <div class="border-t border-slate-200 pt-6">
      <h2 class="text-base font-semibold text-slate-800 mb-4">Tambah Client Baru</h2>
      <form method="POST" action="/admin/clients" class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Client ID</label>
          <input type="text" name="client_id" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">License Key</label>
          <input type="text" name="license_key" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Redirect URL</label>
          <input type="url" name="redirect_url" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Label (opsional)</label>
          <input type="text" name="label" class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div class="col-span-2">
          <button type="submit" class="rounded-md bg-indigo-600 text-white text-sm font-medium px-4 py-2 hover:bg-indigo-700">
            Tambah Client
          </button>
        </div>
      </form>
    </div>
  </div>
<%- include('../partials/foot') %>
```

Also update `src/routes/admin.js`'s `GET /dashboard` handler to pass `error: null` so the view's `typeof error !== 'undefined'` check is unnecessary — replace:

```js
router.get('/dashboard', requireAdmin, async (req, res, next) => {
  try {
    const clients = await listLicenses();
    res.render('admin/dashboard', { clients });
  } catch (err) {
    next(err);
  }
});
```

with:

```js
router.get('/dashboard', requireAdmin, async (req, res, next) => {
  try {
    const clients = await listLicenses();
    res.render('admin/dashboard', { clients, error: null });
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx jest tests/routes/admin.test.js tests/routes/public.test.js tests/models/licenses.test.js`
Expected: PASS — full suite green.

- [ ] **Step 6: Commit**

```bash
git add src/routes/admin.js views/admin/dashboard.ejs tests/routes/admin.test.js
git commit -m "feat: add admin create-client route and form"
```

---

### Task 6: Admin — deactivate and delete client

**Files:**
- Modify: `src/routes/admin.js` (add `POST /clients/:id/deactivate` and `POST /clients/:id/delete`)
- Modify: `views/admin/dashboard.ejs` (add action buttons per row)
- Modify: `tests/routes/admin.test.js` (add two more `describe` blocks)

**Interfaces:**
- Consumes: `src/models/licenses.js`'s `deactivateById`, `deleteById`, `activateByClientId` (test-only, to seed an activated row).
- Produces: `POST /admin/clients/:id/deactivate`, `POST /admin/clients/:id/delete` — no later task depends on these.

- [ ] **Step 1: Write the failing tests**

Append to `tests/routes/admin.test.js` — update the model import at the top
to also pull in `activateByClientId` and `deactivateById`... deleteById is
only used inside `src/routes/admin.js`, not directly in tests, so the test
file's import line becomes:

```js
const { createLicense, findByClientId, activateByClientId } = require('../../src/models/licenses');
```

Then append these two blocks at the end of the file:

```js
describe('POST /admin/clients/:id/deactivate', () => {
  test('resets an activated client back to inactive', async () => {
    const created = await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    await activateByClientId('acme');
    const agent = await loginAgent();
    const res = await agent.post(`/admin/clients/${created.id}/deactivate`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/dashboard');
    const license = await findByClientId('acme');
    expect(license.activated_at).toBeNull();
  });
});

describe('POST /admin/clients/:id/delete', () => {
  test('removes the client', async () => {
    const created = await createLicense({ clientId: 'acme', licenseKey: 'KEY-1', redirectUrl: 'https://acme.example.com' });
    const agent = await loginAgent();
    const res = await agent.post(`/admin/clients/${created.id}/delete`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/dashboard');
    const license = await findByClientId('acme');
    expect(license).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest tests/routes/admin.test.js`
Expected: FAIL — both new routes return 404.

- [ ] **Step 3: Add the deactivate and delete routes**

Modify `src/routes/admin.js` — update the model import to include
`deactivateById` and `deleteById`:

```js
const { listLicenses, createLicense, deactivateById, deleteById } = require('../models/licenses');
```

Add these two routes directly before `module.exports = router;`:

```js
router.post('/clients/:id/deactivate', requireAdmin, async (req, res, next) => {
  try {
    await deactivateById(req.params.id);
    return res.redirect('/admin/dashboard');
  } catch (err) {
    next(err);
  }
});

router.post('/clients/:id/delete', requireAdmin, async (req, res, next) => {
  try {
    await deleteById(req.params.id);
    return res.redirect('/admin/dashboard');
  } catch (err) {
    next(err);
  }
});
```

- [ ] **Step 4: Add action buttons to the dashboard table**

Modify `views/admin/dashboard.ejs` — replace the table `<thead>`/`<tbody>`
section with (adds an "Aksi" column):

```html
    <table class="w-full text-sm text-left">
      <thead>
        <tr class="border-b border-slate-200 text-slate-500">
          <th class="py-2 pr-4">Client ID</th>
          <th class="py-2 pr-4">Label</th>
          <th class="py-2 pr-4">Redirect URL</th>
          <th class="py-2 pr-4">Status</th>
          <th class="py-2 pr-4">Aksi</th>
        </tr>
      </thead>
      <tbody>
        <% clients.forEach(function(client) { %>
          <tr class="border-b border-slate-100">
            <td class="py-2 pr-4 font-mono"><%= client.client_id %></td>
            <td class="py-2 pr-4"><%= client.label || '-' %></td>
            <td class="py-2 pr-4 truncate max-w-xs"><%= client.redirect_url %></td>
            <td class="py-2 pr-4">
              <% if (client.activated_at) { %>
                <span class="text-green-600">Aktif</span>
              <% } else { %>
                <span class="text-slate-400">Belum aktif</span>
              <% } %>
            </td>
            <td class="py-2 pr-4 space-x-2">
              <% if (client.activated_at) { %>
                <form method="POST" action="/admin/clients/<%= client.id %>/deactivate" class="inline">
                  <button type="submit" class="text-amber-600 hover:underline">Deactivate</button>
                </form>
              <% } %>
              <form method="POST" action="/admin/clients/<%= client.id %>/delete" class="inline">
                <button type="submit" class="text-red-600 hover:underline">Delete</button>
              </form>
            </td>
          </tr>
        <% }) %>
        <% if (clients.length === 0) { %>
          <tr>
            <td colspan="5" class="py-4 text-slate-400 text-center">Belum ada client.</td>
          </tr>
        <% } %>
      </tbody>
    </table>
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx jest`
Expected: PASS — entire suite green (models, public routes, admin routes).

- [ ] **Step 6: Commit**

```bash
git add src/routes/admin.js views/admin/dashboard.ejs tests/routes/admin.test.js
git commit -m "feat: add admin deactivate and delete client actions"
```

---

### Task 7: Server entry point and manual smoke test

**Files:**
- Create: `src/server.js`

**Interfaces:**
- Consumes: `src/app.js`'s `createApp`.
- Produces: nothing consumed by other tasks (final task — this is the process entry point run via `npm start`).

- [ ] **Step 1: Create `src/server.js`**

```js
require('dotenv').config();
const { createApp } = require('./app');

const app = createApp();
const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`License gate listening on port ${port}`);
});
```

- [ ] **Step 2: Run the full automated test suite one more time**

Run: `npx jest`
Expected: PASS — all tests across all files green.

- [ ] **Step 3: Create a `.env` for local manual testing**

Copy `.env.example` to `.env` (this file is gitignored):

```bash
cp .env.example .env
```

Edit `.env`'s `DATABASE_URL` to point at `license_gate` (the dev DB created in
Task 1), and set `ADMIN_PASSWORD` to a password of your choice, e.g.
`local-dev-admin`.

- [ ] **Step 4: Seed the dev database and start the server**

Run:

```bash
PGPASSWORD=postgres psql -h localhost -U postgres -d license_gate -f src/db/seed.sql
npm start
```

Expected: console prints `License gate listening on port 3000`.

- [ ] **Step 5: Manual smoke test in the browser**

With the server running, verify each of the following (per the spec's
"Testing Strategy" manual checklist):

1. Visit `http://localhost:3000/demo-client` (seeded, not yet activated) →
   license form appears.
2. Submit a wrong key (e.g. `WRONG`) → error "License key salah." shown, still
   on the form.
3. Submit the correct key `DEMO-KEY-12345` → browser redirects to
   `https://example.com/dashboard/demo`.
4. Revisit `http://localhost:3000/demo-client` → redirects immediately, no
   form shown.
5. Visit `http://localhost:3000/no-such-client` → "Client Tidak Ditemukan"
   page (404).
6. Visit `http://localhost:3000/admin/dashboard` while logged out → redirected
   to `/admin/login`.
7. Log in with the wrong password → "Password salah." shown.
8. Log in with the correct password (from `.env`) → reaches the dashboard,
   shows `demo-client` as "Aktif".
9. Use the "Tambah Client Baru" form to add a new client → appears in the
   table as "Belum aktif"; visiting its URL shows the license form.
10. Click "Deactivate" on `demo-client` → status flips to "Belum aktif";
    revisiting `http://localhost:3000/demo-client` shows the form again
    instead of redirecting.

- [ ] **Step 6: Commit**

```bash
git add src/server.js
git commit -m "feat: add server entry point"
```

---

## Post-Implementation Review

After all 7 tasks are complete and committed, run a full code review pass
across the entire diff (all commits from Task 1 through Task 7) — not
per-task — covering correctness, the spec's error-handling table, and
reuse/simplification opportunities. Fix any confirmed findings, re-run
`npx jest` to confirm the suite is still green, and commit the fixes
separately before considering the feature finalized.
