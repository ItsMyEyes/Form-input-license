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
