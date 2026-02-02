const express = require('express');
const router = express.Router();
const { requestHandler } = require('adu-framework');
const usersData = require('../controllers/user/userData');
const userBulkAction = require('../controllers/user/userBulkAction');

router.get('/users/data', requestHandler(usersData));
router.post('/users/bulk-action', requestHandler(userBulkAction));

module.exports = router;