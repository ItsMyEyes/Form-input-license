const path = require('path');
const express = require('express');
const session = require('express-session');
const publicRouter = require('./routes/public');
const adminRouter = require('./routes/admin');

function createApp() {
  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(
    session({
      secret: process.env.SESSION_SECRET || 'dev-secret',
      resave: false,
      saveUninitialized: false,
    })
  );

  app.use('/admin', adminRouter);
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
