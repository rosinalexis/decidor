const router = require('express').Router();
const authController = require('../controllers/authController');
const { requireGuest } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

router.get('/register', requireGuest, authController.showRegister);
router.post('/register', requireGuest, asyncHandler(authController.register));

router.get('/login', requireGuest, authController.showLogin);
router.post('/login', requireGuest, asyncHandler(authController.login));

router.post('/logout', authController.logout);

module.exports = router;
