/**
 * Moteur de calcul multicritère — fonctions pures, sans dépendance Express/Sequelize.
 * Entrées : objets simples (POJO). Sorties : structures prêtes pour la vue.
 *
 * Les trois méthodes (WSM, WPM, AHP) partagent la même forme de sortie :
 * { method, available, ranking, matrix, recommendation, meta }
 * ce qui permet d'en ajouter d'autres sans toucher aux contrôleurs ni au front (OCP).
 */

const EPSILON = 1e-3;

// Indices aléatoires de Saaty (RI) pour n <= 10.
const SAATY_RI = { 1: 0, 2: 0, 3: 0.58, 4: 0.9, 5: 1.12, 6: 1.24, 7: 1.32, 8: 1.41, 9: 1.45, 10: 1.49 };

/* ---------------------------------------------------------------- *
 * Arbre des critères
 * ---------------------------------------------------------------- */

function buildCriteriaIndex(criteria) {
  const byId = new Map();
  const childrenOf = new Map(); // parentId (null => 'root') -> [criterion]
  criteria.forEach((c) => byId.set(c.id, c));
  criteria.forEach((c) => {
    const key = c.parentId || 'root';
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key).push(c);
  });
  const roots = childrenOf.get('root') || [];
  return { byId, childrenOf, roots };
}

function getLeaves(criteria) {
  const { childrenOf } = buildCriteriaIndex(criteria);
  return criteria.filter((c) => !(childrenOf.get(c.id) || []).length);
}

/**
 * Poids effectif d'une feuille = produit des poids relatifs de la racine à la feuille.
 * Retourne Map<leafId, poidsEffectif>.
 */
function computeEffectiveWeights(criteria) {
  const { childrenOf, roots } = buildCriteriaIndex(criteria);
  const effective = new Map();
  const walk = (node, acc) => {
    const children = childrenOf.get(node.id) || [];
    const eff = acc * Number(node.weight);
    if (!children.length) {
      effective.set(node.id, eff);
    } else {
      children.forEach((child) => walk(child, eff));
    }
  };
  roots.forEach((root) => walk(root, 1));
  return effective;
}

/**
 * Vérifie que, pour chaque fratrie, la somme des poids fait 1 (± epsilon).
 * Retourne la liste des groupes invalides : [{ parentName, sum, names }].
 */
function validateSiblingWeights(criteria) {
  const { byId, childrenOf } = buildCriteriaIndex(criteria);
  const invalid = [];
  childrenOf.forEach((siblings, parentKey) => {
    const sum = siblings.reduce((s, c) => s + Number(c.weight), 0);
    if (Math.abs(sum - 1) > EPSILON) {
      invalid.push({
        parentName: parentKey === 'root' ? 'Critères racines' : byId.get(parentKey)?.name || '?',
        sum,
        names: siblings.map((c) => c.name),
      });
    }
  });
  return invalid;
}

/* ---------------------------------------------------------------- *
 * Normalisation Min-Max (0-100, sens bénéfique/coût pris en compte)
 * ---------------------------------------------------------------- */

/**
 * evaluations : [{ criterionId, alternativeId, value }]
 * Retourne { norm: Map<'critId:altId', note 0-100>, raw: Map<'critId:altId', valeur brute> }
 */
function normalizeEvaluations(leaves, alternatives, evaluations) {
  const raw = new Map();
  evaluations.forEach((e) => raw.set(`${e.criterionId}:${e.alternativeId}`, Number(e.value)));

  const norm = new Map();
  leaves.forEach((leaf) => {
    const values = alternatives
      .map((a) => raw.get(`${leaf.id}:${a.id}`))
      .filter((v) => v !== undefined);
    const min = Math.min(...values);
    const max = Math.max(...values);
    alternatives.forEach((a) => {
      const v = raw.get(`${leaf.id}:${a.id}`);
      if (v === undefined) return;
      let score;
      if (max === min) {
        score = 100; // toutes les alternatives sont équivalentes sur ce critère
      } else if (leaf.isBeneficial) {
        score = ((v - min) / (max - min)) * 100;
      } else {
        score = ((max - v) / (max - min)) * 100;
      }
      norm.set(`${leaf.id}:${a.id}`, score);
    });
  });
  return { raw, norm };
}

function findMissingEvaluations(leaves, alternatives, evaluations) {
  const seen = new Set(evaluations.map((e) => `${e.criterionId}:${e.alternativeId}`));
  const missing = [];
  leaves.forEach((leaf) => {
    alternatives.forEach((a) => {
      if (!seen.has(`${leaf.id}:${a.id}`)) missing.push({ criterion: leaf.name, alternative: a.name });
    });
  });
  return missing;
}

/* ---------------------------------------------------------------- *
 * WSM / WPM
 * ---------------------------------------------------------------- */

function computeWSM({ leaves, alternatives, weights, norm, raw }) {
  const scores = alternatives.map((a) => {
    let score = 0;
    leaves.forEach((leaf) => {
      score += (norm.get(`${leaf.id}:${a.id}`) || 0) * (weights.get(leaf.id) || 0);
    });
    return { id: a.id, name: a.name, score };
  });
  return buildMethodResult('WSM', scores, leaves, alternatives, weights, norm, raw);
}

function computeWPM({ leaves, alternatives, weights, norm, raw }) {
  const scores = alternatives.map((a) => {
    let product = 1;
    leaves.forEach((leaf) => {
      const n01 = (norm.get(`${leaf.id}:${a.id}`) || 0) / 100;
      const safe = 0.01 + 0.99 * n01; // remise à l'échelle pour éviter le zéro
      product *= Math.pow(safe, weights.get(leaf.id) || 0);
    });
    return { id: a.id, name: a.name, score: product * 100 };
  });
  return buildMethodResult('WPM', scores, leaves, alternatives, weights, norm, raw);
}

/* ---------------------------------------------------------------- *
 * AHP
 * ---------------------------------------------------------------- */

/**
 * Construit la matrice complète n×n à partir des paires canoniques (a<b).
 * pairs : [{ itemAId, itemBId, value }]. Paire manquante => 1 (égalité).
 */
function buildFullMatrix(ids, pairs) {
  const index = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const matrix = Array.from({ length: n }, () => Array(n).fill(1));
  let filled = 0;
  pairs.forEach((p) => {
    const i = index.get(p.itemAId);
    const j = index.get(p.itemBId);
    if (i === undefined || j === undefined) return;
    matrix[i][j] = Number(p.value);
    matrix[j][i] = 1 / Number(p.value);
    filled += 1;
  });
  const expected = (n * (n - 1)) / 2;
  return { matrix, complete: filled >= expected };
}

/**
 * Priorités par moyenne géométrique des lignes + Ratio de Cohérence.
 */
function prioritiesFromMatrix(matrix) {
  const n = matrix.length;
  const geoMeans = matrix.map((row) => Math.pow(row.reduce((p, v) => p * v, 1), 1 / n));
  const total = geoMeans.reduce((s, v) => s + v, 0);
  const priorities = geoMeans.map((g) => g / total);

  // lambda_max = moyenne de (A·w)_i / w_i
  let lambdaMax = 0;
  for (let i = 0; i < n; i += 1) {
    const rowSum = matrix[i].reduce((s, v, j) => s + v * priorities[j], 0);
    lambdaMax += rowSum / priorities[i];
  }
  lambdaMax /= n;

  const ci = n > 1 ? (lambdaMax - n) / (n - 1) : 0;
  const ri = SAATY_RI[Math.min(n, 10)] || 1.49;
  const cr = n <= 2 || ri === 0 ? 0 : ci / ri;
  return { priorities, lambdaMax, ci, cr, n };
}

/**
 * AHP hiérarchique (conforme au cahier des charges) :
 * - la matrice "criteria" pondère les critères RACINES entre eux ;
 * - sous une racine, on réutilise les poids relatifs saisis manuellement ;
 * - une matrice "alternative" par critère feuille pondère les alternatives.
 */
function computeAHP({ criteria, alternatives, comparisons, raw }) {
  const { childrenOf, roots } = buildCriteriaIndex(criteria);
  const leaves = getLeaves(criteria);

  // 1. Poids AHP des critères racines
  let rootWeights = new Map();
  let criteriaConsistency = null;
  let criteriaComplete = true;
  if (roots.length >= 2) {
    const pairs = comparisons.filter((c) => c.matrixType === 'criteria');
    const { matrix, complete } = buildFullMatrix(roots.map((r) => r.id), pairs);
    criteriaComplete = complete;
    const result = prioritiesFromMatrix(matrix);
    roots.forEach((r, i) => rootWeights.set(r.id, result.priorities[i]));
    criteriaConsistency = { lambdaMax: result.lambdaMax, ci: result.ci, cr: result.cr, n: result.n };
  } else if (roots.length === 1) {
    rootWeights.set(roots[0].id, 1);
  }

  // 2. Poids effectif AHP d'une feuille = poids AHP de sa racine × poids relatifs manuels en dessous
  const leafWeights = new Map();
  const walk = (node, acc, isRoot) => {
    const children = childrenOf.get(node.id) || [];
    const w = isRoot ? rootWeights.get(node.id) || 0 : acc * Number(node.weight);
    if (!children.length) {
      leafWeights.set(node.id, w);
    } else {
      children.forEach((child) => walk(child, w, false));
    }
  };
  roots.forEach((root) => walk(root, 1, true));

  // 3. Priorités des alternatives sur chaque feuille
  const altIds = alternatives.map((a) => a.id);
  const perLeaf = new Map(); // leafId -> { priorities: Map<altId, p>, cr, complete }
  const alternativesConsistency = [];
  let alternativesComplete = true;
  leaves.forEach((leaf) => {
    const pairs = comparisons.filter(
      (c) => c.matrixType === 'alternative' && c.criterionId === leaf.id
    );
    const { matrix, complete } = buildFullMatrix(altIds, pairs);
    if (!complete) alternativesComplete = false;
    const result = prioritiesFromMatrix(matrix);
    const priorities = new Map(altIds.map((id, i) => [id, result.priorities[i]]));
    perLeaf.set(leaf.id, priorities);
    alternativesConsistency.push({
      criterionId: leaf.id,
      criterionName: leaf.name,
      cr: result.cr,
      n: result.n,
      complete,
    });
  });

  // 4. Score final = somme(poids_feuille × priorité_alternative), affiché en %
  const scores = alternatives.map((a) => {
    let score = 0;
    leaves.forEach((leaf) => {
      score += (leafWeights.get(leaf.id) || 0) * (perLeaf.get(leaf.id)?.get(a.id) || 0);
    });
    return { id: a.id, name: a.name, score: score * 100 };
  });

  // Notes "normalisées" affichées pour AHP = priorité de l'alternative sur le critère, en %
  const norm = new Map();
  leaves.forEach((leaf) => {
    alternatives.forEach((a) => {
      norm.set(`${leaf.id}:${a.id}`, (perLeaf.get(leaf.id)?.get(a.id) || 0) * 100);
    });
  });

  const result = buildMethodResult('AHP', scores, leaves, alternatives, leafWeights, norm, raw);
  result.meta.consistency = {
    criteria: criteriaConsistency, // null si une seule racine
    alternatives: alternativesConsistency,
  };
  result.meta.complete = criteriaComplete && alternativesComplete;
  if (!result.meta.complete) {
    result.meta.warning =
      'Certaines comparaisons par paires sont manquantes : elles ont été considérées comme "importance égale" (1).';
  }
  return result;
}

/* ---------------------------------------------------------------- *
 * Sortie commune + recommandation
 * ---------------------------------------------------------------- */

function buildMethodResult(method, scores, leaves, alternatives, weights, norm, raw) {
  const ranking = [...scores]
    .sort((a, b) => b.score - a.score)
    .map((s, i) => ({ ...s, rank: i + 1, score: round2(s.score) }));

  const matrix = {
    leaves: leaves.map((l) => ({
      id: l.id,
      name: l.name,
      unit: l.unit || '',
      isBeneficial: !!l.isBeneficial,
      weight: round4(weights.get(l.id) || 0),
    })),
    rows: alternatives.map((a) => ({
      altId: a.id,
      altName: a.name,
      cells: leaves.map((l) => ({
        raw: raw.has(`${l.id}:${a.id}`) ? raw.get(`${l.id}:${a.id}`) : null,
        norm: round2(norm.get(`${l.id}:${a.id}`) || 0),
      })),
    })),
  };

  const recommendation = buildRecommendation(method, ranking, leaves, weights, norm);

  return { method, available: true, ranking, matrix, recommendation, meta: {} };
}

function buildRecommendation(method, ranking, leaves, weights, norm) {
  if (ranking.length === 0) return '';
  if (ranking.length === 1) {
    return `« ${ranking[0].name} » est la seule alternative évaluée : ajoute au moins une autre option pour obtenir une vraie comparaison.`;
  }
  const [winner, second] = ranking;

  // Les 2 critères qui contribuent le plus au score du gagnant
  const contributions = leaves
    .map((l) => ({
      name: l.name,
      value: (norm.get(`${l.id}:${winner.id}`) || 0) * (weights.get(l.id) || 0),
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 2);

  const strengths = contributions.map((c) => `« ${c.name} »`).join(' et ');
  let text =
    `Selon la méthode ${method}, « ${winner.name} » arrive en tête avec un score de ` +
    `${winner.score.toFixed(1)}/100. Cette alternative se distingue principalement sur les critères ` +
    `${strengths}, qui pèsent le plus dans son résultat.`;

  const gap = winner.score - second.score;
  if (gap < 5) {
    text +=
      ` Attention : l'écart avec « ${second.name} » n'est que de ${gap.toFixed(1)} point${gap >= 2 ? 's' : ''} — ` +
      `les deux options sont quasiment équivalentes. Vérifie tes poids et tes évaluations avant de trancher.`;
  } else {
    text += ` L'écart avec « ${second.name} » (${gap.toFixed(1)} points) conforte ce choix.`;
  }
  return text;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}
function round4(v) {
  return Math.round(v * 10000) / 10000;
}

/* ---------------------------------------------------------------- *
 * Point d'entrée : calcule les 3 méthodes
 * ---------------------------------------------------------------- */

/**
 * criteria     : [{ id, parentId, name, weight, type, unit, isBeneficial }]
 * alternatives : [{ id, name }]
 * evaluations  : [{ criterionId, alternativeId, value }]
 * comparisons  : [{ matrixType, criterionId, itemAId, itemBId, value }]
 */
function computeAll({ criteria, alternatives, evaluations, comparisons }) {
  const leaves = getLeaves(criteria);
  const weights = computeEffectiveWeights(criteria);
  const { raw, norm } = normalizeEvaluations(leaves, alternatives, evaluations);
  const missing = findMissingEvaluations(leaves, alternatives, evaluations);

  const base = { leaves, alternatives, weights, norm, raw };

  const unavailable = (method, reason) => ({
    method,
    available: false,
    reason,
    ranking: [],
    matrix: { leaves: [], rows: [] },
    recommendation: '',
    meta: {},
  });

  const wsm = missing.length
    ? unavailable('WSM', missingMessage(missing))
    : computeWSM(base);
  const wpm = missing.length
    ? unavailable('WPM', missingMessage(missing))
    : computeWPM(base);
  const ahp = computeAHP({ criteria, alternatives, comparisons, raw });

  return { wsm, wpm, ahp };
}

function missingMessage(missing) {
  const examples = missing
    .slice(0, 3)
    .map((m) => `${m.alternative} × ${m.criterion}`)
    .join(', ');
  return `Il manque ${missing.length} évaluation${missing.length > 1 ? 's' : ''} (ex : ${examples}). Complète la grille d'évaluation pour obtenir les résultats WSM/WPM.`;
}

module.exports = {
  EPSILON,
  SAATY_RI,
  buildCriteriaIndex,
  getLeaves,
  computeEffectiveWeights,
  validateSiblingWeights,
  normalizeEvaluations,
  findMissingEvaluations,
  buildFullMatrix,
  prioritiesFromMatrix,
  computeAll,
};
