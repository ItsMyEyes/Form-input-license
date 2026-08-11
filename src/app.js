const path = require('path');
const express = require('express');
const publicRouter = require('./routes/public');

function createApp() {
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));

  app.use(express.json());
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
