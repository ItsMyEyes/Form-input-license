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
