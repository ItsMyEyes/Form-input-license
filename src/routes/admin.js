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
