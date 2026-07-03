const { sequelize, Decision, Criterion, Alternative, Evaluation, PairwiseComparison } = require('../models');
const engine = require('../services/calculationEngine');

/* ---------------------------------------------------------------- *
 * Helpers
 * ---------------------------------------------------------------- */

// Une décision n'est accessible qu'à son créateur (jamais de confiance dans l'id client).
async function findOwnedDecision(decisionId, userId) {
  return Decision.findOne({ where: { id: decisionId, userId } });
}

function flash(req, type, message) {
  req.session.flash = { type, message };
}

function notFound(req, res) {
  flash(req, 'error', "Cette décision n'existe pas ou ne t'appartient pas.");
  return res.redirect('/decisions');
}

// Parse une valeur de Saaty envoyée par le formulaire ("3", "1/3", "0.5"…)
function parseSaaty(input) {
  const str = String(input || '').trim();
  if (!str) return null;
  let value;
  if (str.includes('/')) {
    const [num, den] = str.split('/').map(Number);
    if (!num || !den) return null;
    value = num / den;
  } else {
    value = Number(str.replace(',', '.'));
  }
  if (!Number.isFinite(value) || value < 1 / 9 - 1e-9 || value > 9 + 1e-9) return null;
  return value;
}

// Construit l'arbre imbriqué des critères pour la vue (récursif).
function buildTree(criteria) {
  const { childrenOf, roots } = engine.buildCriteriaIndex(criteria);
  const toNode = (c) => ({
    ...c,
    children: (childrenOf.get(c.id) || []).map(toNode),
  });
  return roots.map(toNode);
}

/* ---------------------------------------------------------------- *
 * Dashboard + CRUD décision
 * ---------------------------------------------------------------- */

exports.dashboard = async (req, res) => {
  const decisions = await Decision.findAll({
    where: { userId: req.session.userId },
    order: [['createdAt', 'DESC']],
    include: [
      { model: Criterion, attributes: ['id'] },
      { model: Alternative, attributes: ['id'] },
    ],
  });
  res.render('dashboard', { title: 'Mes décisions', decisions });
};

exports.create = async (req, res) => {
  const title = String(req.body.title || '').trim();
  if (!title) {
    flash(req, 'error', 'Le titre de la décision est obligatoire.');
    return res.redirect('/decisions');
  }
  const decision = await Decision.create({
    userId: req.session.userId,
    title,
    description: String(req.body.description || '').trim() || null,
  });
  return res.redirect(`/decisions/${decision.id}/edit`);
};

exports.update = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  const title = String(req.body.title || '').trim();
  if (!title) {
    flash(req, 'error', 'Le titre de la décision est obligatoire.');
    return res.redirect(`/decisions/${decision.id}/edit`);
  }
  await decision.update({ title, description: String(req.body.description || '').trim() || null });
  flash(req, 'success', 'Décision mise à jour.');
  return res.redirect(`/decisions/${decision.id}/edit`);
};

exports.remove = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  await decision.destroy();
  flash(req, 'success', 'Décision supprimée.');
  return res.redirect('/decisions');
};

/* ---------------------------------------------------------------- *
 * Page d'édition (critères, alternatives, évaluations, matrices AHP)
 * ---------------------------------------------------------------- */

exports.edit = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);

  const [criteriaRows, alternatives, evaluations, comparisons] = await Promise.all([
    Criterion.findAll({ where: { decisionId: decision.id }, order: [['id', 'ASC']] }),
    Alternative.findAll({ where: { decisionId: decision.id }, order: [['id', 'ASC']] }),
    Evaluation.findAll({
      include: [{ model: Criterion, where: { decisionId: decision.id }, attributes: [] }],
    }),
    PairwiseComparison.findAll({ where: { decisionId: decision.id } }),
  ]);

  const criteria = criteriaRows.map((c) => c.get({ plain: true }));
  const tree = buildTree(criteria);
  const leaves = engine.getLeaves(criteria);
  const roots = tree;
  const weightWarnings = engine.validateSiblingWeights(criteria);

  // Map 'critId:altId' -> valeur, pour pré-remplir la grille
  const evalMap = {};
  evaluations.forEach((e) => {
    evalMap[`${e.criterionId}:${e.alternativeId}`] = e.value;
  });

  // Map des comparaisons AHP : 'matrixKey:aId:bId' -> valeur
  const pairMap = {};
  comparisons.forEach((p) => {
    const key = p.matrixType === 'criteria' ? 'criteria' : `alt_${p.criterionId}`;
    pairMap[`${key}:${p.itemAId}:${p.itemBId}`] = p.value;
  });

  res.render('decision-form', {
    title: decision.title,
    decision,
    tree,
    criteria,
    leaves,
    roots,
    alternatives: alternatives.map((a) => a.get({ plain: true })),
    evalMap,
    pairMap,
    weightWarnings,
  });
};

/* ---------------------------------------------------------------- *
 * Critères
 * ---------------------------------------------------------------- */

exports.addCriterion = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  try {
    const parentId = req.body.parentId ? Number(req.body.parentId) : null;
    if (parentId) {
      const parent = await Criterion.findOne({ where: { id: parentId, decisionId: decision.id } });
      if (!parent) {
        flash(req, 'error', 'Critère parent introuvable.');
        return res.redirect(`/decisions/${decision.id}/edit`);
      }
    }
    await Criterion.create({
      decisionId: decision.id,
      parentId,
      name: String(req.body.name || '').trim(),
      description: String(req.body.description || '').trim() || null,
      weight: Number(String(req.body.weight || '1').replace(',', '.')),
      type: req.body.type === 'qualitative' ? 'qualitative' : 'quantitative',
      unit: String(req.body.unit || '').trim() || null,
      isBeneficial: req.body.isBeneficial !== '0',
    });
    flash(req, 'success', 'Critère ajouté. Pense à équilibrer les poids de la fratrie (somme = 1).');
  } catch (err) {
    if (err.name === 'SequelizeValidationError') {
      flash(req, 'error', err.errors[0].message);
    } else {
      throw err;
    }
  }
  return res.redirect(`/decisions/${decision.id}/edit#criteres`);
};

exports.updateCriterion = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  const criterion = await Criterion.findOne({
    where: { id: req.params.criterionId, decisionId: decision.id },
  });
  if (!criterion) {
    flash(req, 'error', 'Critère introuvable.');
    return res.redirect(`/decisions/${decision.id}/edit#criteres`);
  }
  try {
    await criterion.update({
      name: String(req.body.name || '').trim(),
      description: String(req.body.description || '').trim() || null,
      weight: Number(String(req.body.weight || '1').replace(',', '.')),
      type: req.body.type === 'qualitative' ? 'qualitative' : 'quantitative',
      unit: String(req.body.unit || '').trim() || null,
      isBeneficial: req.body.isBeneficial !== '0',
    });
    flash(req, 'success', 'Critère mis à jour.');
  } catch (err) {
    if (err.name === 'SequelizeValidationError') {
      flash(req, 'error', err.errors[0].message);
    } else {
      throw err;
    }
  }
  return res.redirect(`/decisions/${decision.id}/edit#criteres`);
};

exports.deleteCriterion = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  const criterion = await Criterion.findOne({
    where: { id: req.params.criterionId, decisionId: decision.id },
  });
  if (criterion) {
    await sequelize.transaction(async (t) => {
      // Les FK cascade suppriment sous-critères + évaluations + matrices liées ;
      // on nettoie aussi les paires où ce critère apparaît comme item de la matrice racine.
      await PairwiseComparison.destroy({
        where: { decisionId: decision.id, matrixType: 'criteria' },
        transaction: t,
      });
      await criterion.destroy({ transaction: t });
    });
    flash(req, 'success', 'Critère supprimé (la matrice AHP des critères a été réinitialisée).');
  }
  return res.redirect(`/decisions/${decision.id}/edit#criteres`);
};

/* ---------------------------------------------------------------- *
 * Alternatives
 * ---------------------------------------------------------------- */

exports.addAlternative = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  try {
    await Alternative.create({
      decisionId: decision.id,
      name: String(req.body.name || '').trim(),
      description: String(req.body.description || '').trim() || null,
    });
    flash(req, 'success', 'Alternative ajoutée.');
  } catch (err) {
    if (err.name === 'SequelizeValidationError') {
      flash(req, 'error', err.errors[0].message);
    } else {
      throw err;
    }
  }
  return res.redirect(`/decisions/${decision.id}/edit#alternatives`);
};

exports.deleteAlternative = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);
  const alternative = await Alternative.findOne({
    where: { id: req.params.alternativeId, decisionId: decision.id },
  });
  if (alternative) {
    await sequelize.transaction(async (t) => {
      // Les matrices AHP d'alternatives contiennent cet id : on les réinitialise.
      await PairwiseComparison.destroy({
        where: { decisionId: decision.id, matrixType: 'alternative' },
        transaction: t,
      });
      await alternative.destroy({ transaction: t });
    });
    flash(req, 'success', 'Alternative supprimée (les matrices AHP des alternatives ont été réinitialisées).');
  }
  return res.redirect(`/decisions/${decision.id}/edit#alternatives`);
};

/* ---------------------------------------------------------------- *
 * Évaluations (grille critère feuille × alternative)
 * ---------------------------------------------------------------- */

exports.saveEvaluations = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);

  const criteria = (
    await Criterion.findAll({ where: { decisionId: decision.id } })
  ).map((c) => c.get({ plain: true }));
  const leaves = engine.getLeaves(criteria);
  const alternatives = await Alternative.findAll({ where: { decisionId: decision.id } });

  const leafIds = new Set(leaves.map((l) => l.id));
  const altIds = new Set(alternatives.map((a) => a.id));

  const updates = [];
  // Champs attendus : eval_<criterionId>_<alternativeId>
  Object.entries(req.body).forEach(([field, rawValue]) => {
    const match = field.match(/^eval_(\d+)_(\d+)$/);
    if (!match) return;
    const criterionId = Number(match[1]);
    const alternativeId = Number(match[2]);
    if (!leafIds.has(criterionId) || !altIds.has(alternativeId)) return; // anti-injection d'ids
    const value = Number(String(rawValue).replace(',', '.'));
    if (!Number.isFinite(value)) return;
    updates.push({ criterionId, alternativeId, value });
  });

  await sequelize.transaction(async (t) => {
    for (const u of updates) {
      await Evaluation.upsert(u, { transaction: t });
    }
  });

  flash(req, 'success', `${updates.length} évaluation${updates.length > 1 ? 's' : ''} enregistrée${updates.length > 1 ? 's' : ''}.`);
  return res.redirect(`/decisions/${decision.id}/edit#evaluations`);
};

/* ---------------------------------------------------------------- *
 * Matrices AHP (comparaisons par paires)
 * ---------------------------------------------------------------- */

exports.saveAhpMatrix = async (req, res) => {
  const decision = await findOwnedDecision(req.params.id, req.session.userId);
  if (!decision) return notFound(req, res);

  const matrixType = req.body.matrixType === 'criteria' ? 'criteria' : 'alternative';
  const criterionId = matrixType === 'alternative' ? Number(req.body.criterionId) : null;

  // Valide les ids autorisés selon le type de matrice
  let validIds;
  if (matrixType === 'criteria') {
    const criteria = (
      await Criterion.findAll({ where: { decisionId: decision.id } })
    ).map((c) => c.get({ plain: true }));
    const { roots } = engine.buildCriteriaIndex(criteria);
    validIds = new Set(roots.map((r) => r.id));
  } else {
    const leaf = await Criterion.findOne({ where: { id: criterionId, decisionId: decision.id } });
    if (!leaf) {
      flash(req, 'error', 'Critère introuvable pour cette matrice AHP.');
      return res.redirect(`/decisions/${decision.id}/edit#ahp`);
    }
    const alternatives = await Alternative.findAll({ where: { decisionId: decision.id } });
    validIds = new Set(alternatives.map((a) => a.id));
  }

  const pairs = [];
  let invalidCount = 0;
  // Champs attendus : pair_<aId>_<bId> (triangle supérieur uniquement, aId < bId)
  Object.entries(req.body).forEach(([field, rawValue]) => {
    const match = field.match(/^pair_(\d+)_(\d+)$/);
    if (!match) return;
    const itemAId = Number(match[1]);
    const itemBId = Number(match[2]);
    if (itemAId >= itemBId || !validIds.has(itemAId) || !validIds.has(itemBId)) return;
    const value = parseSaaty(rawValue);
    if (value === null) {
      invalidCount += 1;
      return;
    }
    pairs.push({ decisionId: decision.id, matrixType, criterionId, itemAId, itemBId, value });
  });

  // Delete + insert : l'index unique ne protège pas quand criterionId est NULL
  // (matrice des critères), et le formulaire poste toujours la matrice complète.
  await sequelize.transaction(async (t) => {
    await PairwiseComparison.destroy({
      where: { decisionId: decision.id, matrixType, criterionId },
      transaction: t,
    });
    await PairwiseComparison.bulkCreate(pairs, { transaction: t });
  });

  if (invalidCount) {
    flash(req, 'error', `Matrice enregistrée, mais ${invalidCount} valeur${invalidCount > 1 ? 's' : ''} hors échelle de Saaty (1/9 à 9) ont été ignorées.`);
  } else {
    flash(req, 'success', 'Matrice AHP enregistrée.');
  }
  return res.redirect(`/decisions/${decision.id}/edit#ahp`);
};
