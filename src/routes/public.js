const express = require('express');
const { findByClientId, activateByClientId } = require('../models/licenses');

const router = express.Router();

function renderNotFound(res, clientId) {
  return res.status(404).render('not-found', { clientId });
}

function renderLicenseForm(res, license, error) {
  return res.status(200).render('license-form', {
    clientId: license.client_id,
    label: license.label,
    error,
  });
}

router.get('/:clientId', async (req, res, next) => {
  try {
    const license = await findByClientId(req.params.clientId);
    if (!license) {
      return renderNotFound(res, req.params.clientId);
    }
    if (license.activated_at) {
      return res.redirect(302, license.redirect_url);
    }
    return renderLicenseForm(res, license, null);
  } catch (err) {
    next(err);
  }
});

router.post('/:clientId/activate', async (req, res, next) => {
  try {
    const license = await findByClientId(req.params.clientId);
    if (!license) {
      return renderNotFound(res, req.params.clientId);
    }
    const submittedKey = (req.body.license_key || '').trim();
    if (!submittedKey) {
      return renderLicenseForm(res, license, 'License key wajib diisi.');
    }
    if (submittedKey !== license.license_key) {
      return renderLicenseForm(res, license, 'License key salah.');
    }
    await activateByClientId(license.client_id);
    return res.redirect(302, license.redirect_url);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
