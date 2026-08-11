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
