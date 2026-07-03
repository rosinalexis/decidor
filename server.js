require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const { sequelize } = require('./models');
const authRoutes = require('./routes/authRoutes');
const decisionRoutes = require('./routes/decisionRoutes');

const PORT = Number(process.env.PORT || 3000);

async function waitForDatabase(retries = 30, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await sequelize.authenticate();
      return;
    } catch (err) {
      console.log(`Base de données non prête (essai ${attempt}/${retries}) : ${err.message}`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error('Impossible de se connecter à la base de données.');
}

async function start() {
  await waitForDatabase();
  await sequelize.sync();

  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.set('trust proxy', 1);

  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  // Sessions persistantes stockées en MySQL
  const MySQLStore = MySQLStoreFactory(session);
  const sessionStore = new MySQLStore({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    createDatabaseTable: true,
  });

  app.use(
    session({
      secret: process.env.SESSION_SECRET,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7 jours
      },
    })
  );

  // Variables communes aux vues + messages flash (consommés une fois)
  app.use((req, res, next) => {
    res.locals.currentUser = req.session.userId
      ? { id: req.session.userId, email: req.session.userEmail }
      : null;
    res.locals.flash = req.session.flash || null;
    delete req.session.flash;
    next();
  });

  app.get('/', (req, res) => res.redirect(req.session.userId ? '/decisions' : '/login'));
  app.use('/', authRoutes);
  app.use('/decisions', decisionRoutes);

  // 404
  app.use((req, res) => {
    res.status(404).render('error', {
      title: 'Page introuvable',
      message: "La page demandée n'existe pas.",
    });
  });

  // Gestionnaire d'erreurs global : jamais de stack trace côté client
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).render('error', {
      title: 'Erreur interne',
      message: err.userMessage || 'Une erreur inattendue est survenue. Réessaie plus tard.',
    });
  });

  app.listen(PORT, () => {
    console.log(`Décidor démarré sur http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Échec du démarrage :', err);
  process.exit(1);
});
