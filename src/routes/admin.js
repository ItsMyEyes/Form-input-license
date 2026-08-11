const express = require('express');
const { requireAdmin } = require('../middleware/requireAdmin');
const { listLicenses, createLicense, deactivateById, deleteById } = require('../models/licenses');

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
    res.render('admin/dashboard', { clients, error: null });
  } catch (err) {
    next(err);
  }
});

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
