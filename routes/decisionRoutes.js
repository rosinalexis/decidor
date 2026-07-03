const router = require('express').Router();
const decisionController = require('../controllers/decisionController');
const calculatorController = require('../controllers/calculatorController');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

// Toutes les routes de décision sont protégées.
router.use(requireAuth);

// Dashboard + CRUD décision
router.get('/', asyncHandler(decisionController.dashboard));
router.post('/', asyncHandler(decisionController.create));
router.get('/:id/edit', asyncHandler(decisionController.edit));
router.post('/:id', asyncHandler(decisionController.update));
router.post('/:id/delete', asyncHandler(decisionController.remove));

// Critères
router.post('/:id/criteria', asyncHandler(decisionController.addCriterion));
router.post('/:id/criteria/:criterionId', asyncHandler(decisionController.updateCriterion));
router.post('/:id/criteria/:criterionId/delete', asyncHandler(decisionController.deleteCriterion));

// Alternatives
router.post('/:id/alternatives', asyncHandler(decisionController.addAlternative));
router.post('/:id/alternatives/:alternativeId/delete', asyncHandler(decisionController.deleteAlternative));

// Évaluations + matrices AHP
router.post('/:id/evaluations', asyncHandler(decisionController.saveEvaluations));
router.post('/:id/ahp', asyncHandler(decisionController.saveAhpMatrix));

// Résultats
router.get('/:id/results', asyncHandler(calculatorController.results));

module.exports = router;
