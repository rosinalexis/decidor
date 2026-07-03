// Protège une route : redirige vers /login si l'utilisateur n'est pas connecté.
function requireAuth(req, res, next) {
  if (!req.session.userId) {
    req.session.flash = { type: 'error', message: 'Connecte-toi pour accéder à cette page.' };
    return res.redirect('/login');
  }
  return next();
}

// Empêche un utilisateur connecté de revoir login/register.
function requireGuest(req, res, next) {
  if (req.session.userId) {
    return res.redirect('/decisions');
  }
  return next();
}

module.exports = { requireAuth, requireGuest };
