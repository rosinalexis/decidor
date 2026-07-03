const bcrypt = require('bcrypt');
const { User } = require('../models');

const SALT_ROUNDS = 12;

function flashAndRedirect(req, res, type, message, target) {
  req.session.flash = { type, message };
  return res.redirect(target);
}

exports.showRegister = (req, res) => {
  res.render('register', { title: 'Inscription' });
};

exports.register = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const confirm = String(req.body.passwordConfirm || '');

    if (!email || !password) {
      return flashAndRedirect(req, res, 'error', 'E-mail et mot de passe sont obligatoires.', '/register');
    }
    if (password.length < 8) {
      return flashAndRedirect(req, res, 'error', 'Le mot de passe doit contenir au moins 8 caractères.', '/register');
    }
    if (password !== confirm) {
      return flashAndRedirect(req, res, 'error', 'Les deux mots de passe ne correspondent pas.', '/register');
    }

    const existing = await User.findOne({ where: { email } });
    if (existing) {
      return flashAndRedirect(req, res, 'error', 'Un compte existe déjà avec cet e-mail.', '/register');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await User.create({ email, passwordHash });

    req.session.userId = user.id;
    req.session.userEmail = user.email;
    return flashAndRedirect(req, res, 'success', 'Bienvenue ! Ton compte est créé.', '/decisions');
  } catch (err) {
    if (err.name === 'SequelizeValidationError') {
      return flashAndRedirect(req, res, 'error', err.errors[0].message, '/register');
    }
    return next(err);
  }
};

exports.showLogin = (req, res) => {
  res.render('login', { title: 'Connexion' });
};

exports.login = async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    const user = await User.findOne({ where: { email } });
    const valid = user && (await bcrypt.compare(password, user.passwordHash));
    if (!valid) {
      // Message volontairement identique que l'e-mail existe ou non
      return flashAndRedirect(req, res, 'error', 'Identifiants incorrects.', '/login');
    }

    req.session.userId = user.id;
    req.session.userEmail = user.email;
    return res.redirect('/decisions');
  } catch (err) {
    return next(err);
  }
};

exports.logout = (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    return res.redirect('/login');
  });
};
