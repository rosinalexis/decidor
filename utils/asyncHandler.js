// Enveloppe un handler async pour router toute erreur vers le
// gestionnaire d'erreurs Express (évite les try/catch répétés — DRY).
module.exports = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};
