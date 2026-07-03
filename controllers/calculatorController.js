const { Criterion, Alternative, Evaluation, PairwiseComparison, Decision } = require('../models');
const engine = require('../services/calculationEngine');

/**
 * Page de résultats : pré-calcule les 3 méthodes (WSM, WPM, AHP) côté serveur
 * et injecte le tout dans window.decisionData (bascule d'onglets sans rechargement).
 */
exports.results = async (req, res) => {
  const decision = await Decision.findOne({
    where: { id: req.params.id, userId: req.session.userId },
  });
  if (!decision) {
    req.session.flash = { type: 'error', message: "Cette décision n'existe pas ou ne t'appartient pas." };
    return res.redirect('/decisions');
  }

  const [criteriaRows, alternativeRows, evaluationRows, comparisonRows] = await Promise.all([
    Criterion.findAll({ where: { decisionId: decision.id }, order: [['id', 'ASC']] }),
    Alternative.findAll({ where: { decisionId: decision.id }, order: [['id', 'ASC']] }),
    Evaluation.findAll({
      include: [{ model: Criterion, where: { decisionId: decision.id }, attributes: [] }],
    }),
    PairwiseComparison.findAll({ where: { decisionId: decision.id } }),
  ]);

  const criteria = criteriaRows.map((c) => c.get({ plain: true }));
  const alternatives = alternativeRows.map((a) => a.get({ plain: true }));
  const evaluations = evaluationRows.map((e) => e.get({ plain: true }));
  const comparisons = comparisonRows.map((p) => p.get({ plain: true }));

  // Pré-conditions structurelles : sans elles, aucun calcul n'a de sens.
  const blockers = [];
  if (alternatives.length < 2) {
    blockers.push('Ajoute au moins 2 alternatives à comparer.');
  }
  if (engine.getLeaves(criteria).length < 1) {
    blockers.push('Ajoute au moins un critère.');
  }
  const weightWarnings = engine.validateSiblingWeights(criteria);
  weightWarnings.forEach((w) => {
    blockers.push(
      `La somme des poids doit faire 100% pour le groupe « ${w.parentName} » (actuellement ${(w.sum * 100).toFixed(1)}% : ${w.names.join(', ')}).`
    );
  });

  if (blockers.length) {
    return res.render('decision-result', {
      title: `Résultats — ${decision.title}`,
      decision,
      blockers,
      data: null,
    });
  }

  const data = engine.computeAll({ criteria, alternatives, evaluations, comparisons });

  return res.render('decision-result', {
    title: `Résultats — ${decision.title}`,
    decision,
    blockers: [],
    data,
  });
};
