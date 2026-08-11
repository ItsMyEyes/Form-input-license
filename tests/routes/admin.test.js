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
