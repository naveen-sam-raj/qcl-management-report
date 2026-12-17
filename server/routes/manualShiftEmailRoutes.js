const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { getStatus, sendEmail } = require('../controllers/manualShiftEmailController');

router.get('/status', protect, getStatus);
router.post('/send', protect, sendEmail);

module.exports = router;
