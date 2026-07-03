const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../services/calculationEngine');

/* Jeu de données de référence : 2 critères racines, 1 sous-arbre, 3 alternatives. */

const criteria = [
  { id: 1, parentId: null, name: 'Coût', weight: 0.6, type: 'quantitative', unit: '€', isBeneficial: false },
  { id: 2, parentId: null, name: 'Qualité', weight: 0.4, type: 'qualitative', unit: null, isBeneficial: true },
  { id: 3, parentId: 2, name: 'Confort', weight: 0.5, type: 'qualitative', unit: null, isBeneficial: true },
  { id: 4, parentId: 2, name: 'Esthétique', weight: 0.5, type: 'qualitative', unit: null, isBeneficial: true },
];

const alternatives = [
  { id: 10, name: 'A' },
  { id: 20, name: 'B' },
  { id: 30, name: 'C' },
];

const evaluations = [
  { criterionId: 1, alternativeId: 10, value: 100 }, // A le moins cher
  { criterionId: 1, alternativeId: 20, value: 200 },
  { criterionId: 1, alternativeId: 30, value: 300 },
  { criterionId: 3, alternativeId: 10, value: 2 },
  { criterionId: 3, alternativeId: 20, value: 10 }, // B le plus confortable
  { criterionId: 3, alternativeId: 30, value: 6 },
  { criterionId: 4, alternativeId: 10, value: 5 },
  { criterionId: 4, alternativeId: 20, value: 5 },
  { criterionId: 4, alternativeId: 30, value: 5 }, // égalité => 100 partout
];

test('poids effectifs = produit des poids des ancêtres', () => {
  const weights = engine.computeEffectiveWeights(criteria);
  assert.equal(weights.get(1), 0.6);
  assert.ok(Math.abs(weights.get(3) - 0.2) < 1e-9);
  assert.ok(Math.abs(weights.get(4) - 0.2) < 1e-9);
  assert.equal(weights.has(2), false); // pas une feuille
});

test('validation des fratries : somme des poids = 1', () => {
  assert.equal(engine.validateSiblingWeights(criteria).length, 0);
  const broken = criteria.map((c) => (c.id === 3 ? { ...c, weight: 0.7 } : c));
  const warnings = engine.validateSiblingWeights(broken);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].parentName, 'Qualité');
});

test('normalisation min-max : sens bénéfique et coût', () => {
  const leaves = engine.getLeaves(criteria);
  const { norm } = engine.normalizeEvaluations(leaves, alternatives, evaluations);
  // Coût : 100 € (min) => 100 ; 300 € (max) => 0
  assert.equal(norm.get('1:10'), 100);
  assert.equal(norm.get('1:30'), 0);
  assert.equal(norm.get('1:20'), 50);
  // Bénéfique : 10 => 100, 2 => 0
  assert.equal(norm.get('3:20'), 100);
  assert.equal(norm.get('3:10'), 0);
  // Égalité partout => 100
  assert.equal(norm.get('4:10'), 100);
});

test('WSM : scores attendus calculés à la main', () => {
  const { wsm } = engine.computeAll({ criteria, alternatives, evaluations, comparisons: [] });
  assert.equal(wsm.available, true);
  const byName = Object.fromEntries(wsm.ranking.map((r) => [r.name, r.score]));
  // A : 100×0.6 + 0×0.2 + 100×0.2 = 80
  // B : 50×0.6 + 100×0.2 + 100×0.2 = 70
  // C : 0×0.6 + 50×0.2 + 100×0.2 = 30
  assert.ok(Math.abs(byName.A - 80) < 0.01);
  assert.ok(Math.abs(byName.B - 70) < 0.01);
  assert.ok(Math.abs(byName.C - 30) < 0.01);
  assert.equal(wsm.ranking[0].name, 'A');
});

test('WPM : ordre cohérent et scores dans [0, 100]', () => {
  const { wpm } = engine.computeAll({ criteria, alternatives, evaluations, comparisons: [] });
  assert.equal(wpm.available, true);
  wpm.ranking.forEach((r) => {
    assert.ok(r.score >= 0 && r.score <= 100);
  });
  assert.equal(wpm.ranking[2].name, 'C'); // C reste dernier
});

test('WSM/WPM indisponibles si une évaluation manque', () => {
  const partial = evaluations.slice(0, -1);
  const { wsm, wpm } = engine.computeAll({ criteria, alternatives, evaluations: partial, comparisons: [] });
  assert.equal(wsm.available, false);
  assert.equal(wpm.available, false);
  assert.match(wsm.reason, /évaluation/);
});

test('AHP : matrice parfaitement cohérente => CR = 0 et priorités 4/7, 2/7, 1/7', () => {
  // A=2B, A=4C, B=2C : cohérence parfaite
  const ids = [10, 20, 30];
  const pairs = [
    { itemAId: 10, itemBId: 20, value: 2 },
    { itemAId: 10, itemBId: 30, value: 4 },
    { itemAId: 20, itemBId: 30, value: 2 },
  ];
  const { matrix, complete } = engine.buildFullMatrix(ids, pairs);
  assert.equal(complete, true);
  const { priorities, cr } = engine.prioritiesFromMatrix(matrix);
  assert.ok(Math.abs(priorities[0] - 4 / 7) < 1e-6);
  assert.ok(Math.abs(priorities[1] - 2 / 7) < 1e-6);
  assert.ok(Math.abs(priorities[2] - 1 / 7) < 1e-6);
  assert.ok(cr < 1e-9);
});

test('AHP : matrice incohérente => CR > 0.1', () => {
  // A>B (3), B>C (3), mais C>A (3) : cycle incohérent
  const ids = [10, 20, 30];
  const pairs = [
    { itemAId: 10, itemBId: 20, value: 3 },
    { itemAId: 20, itemBId: 30, value: 3 },
    { itemAId: 10, itemBId: 30, value: 1 / 3 },
  ];
  const { matrix } = engine.buildFullMatrix(ids, pairs);
  const { cr } = engine.prioritiesFromMatrix(matrix);
  assert.ok(cr > 0.1);
});

test('AHP de bout en bout : scores en %, somme = 100', () => {
  const comparisons = [
    // Critères racines : Coût 2× plus important que Qualité
    { matrixType: 'criteria', criterionId: null, itemAId: 1, itemBId: 2, value: 2 },
    // Alternatives sur chaque feuille (1, 3, 4)
    ...[1, 3, 4].flatMap((critId) => [
      { matrixType: 'alternative', criterionId: critId, itemAId: 10, itemBId: 20, value: 2 },
      { matrixType: 'alternative', criterionId: critId, itemAId: 10, itemBId: 30, value: 4 },
      { matrixType: 'alternative', criterionId: critId, itemAId: 20, itemBId: 30, value: 2 },
    ]),
  ];
  const { ahp } = engine.computeAll({ criteria, alternatives, evaluations, comparisons });
  assert.equal(ahp.available, true);
  assert.equal(ahp.meta.complete, true);
  const total = ahp.ranking.reduce((s, r) => s + r.score, 0);
  assert.ok(Math.abs(total - 100) < 0.1);
  // Mêmes matrices partout => même ordre : A > B > C
  assert.deepEqual(ahp.ranking.map((r) => r.name), ['A', 'B', 'C']);
  assert.equal(ahp.meta.consistency.criteria.cr, 0); // n = 2 => CR = 0
  ahp.meta.consistency.alternatives.forEach((c) => assert.ok(c.cr < 0.1));
});

test('recommandation : cite les 2 critères forts et alerte si écart < 5 points', () => {
  const { wsm } = engine.computeAll({ criteria, alternatives, evaluations, comparisons: [] });
  assert.match(wsm.recommendation, /WSM/);
  assert.match(wsm.recommendation, /Coût/); // critère dominant du gagnant A
  // Écart A (80) vs B (70) = 10 => pas d'alerte
  assert.doesNotMatch(wsm.recommendation, /quasiment équivalentes/);
});
