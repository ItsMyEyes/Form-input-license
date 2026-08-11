const express = require('express');
const { requireAdmin } = require('../middleware/requireAdmin');
const { listLicenses, createLicense, deactivateById, deleteById } = require('../models/licenses');

const router = express.Router();

async function renderDashboard(res, error = null) {
  const clients = await listLicenses();
  return res.status(200).render('admin/dashboard', { clients, error });
}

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
    await renderDashboard(res);
  } catch (err) {
    next(err);
  }
});

router.post('/clients', requireAdmin, async (req, res, next) => {
  try {
    const clientId = (req.body.client_id || '').trim();
    const licenseKey = (req.body.license_key || '').trim();
    const redirectUrl = (req.body.redirect_url || '').trim();
    const { label } = req.body;
    if (!clientId || !licenseKey || !redirectUrl) {
      return await renderDashboard(res, 'Client ID, License Key, dan Redirect URL wajib diisi.');
    }
    await createLicense({ clientId, licenseKey, redirectUrl, label });
    return res.redirect('/admin/dashboard');
  } catch (err) {
    if (err.code === '23505') {
      return await renderDashboard(res, 'Client ID sudah dipakai.');
    }
    return next(err);
  }
});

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

module.exports = router;
