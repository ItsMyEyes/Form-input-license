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
