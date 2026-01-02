const router = require('express').Router();

router.post('/sendTask', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.sendTask(req, res);
});

router.post('/uploadFile', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.uploadFile(req, res);
});

router.post('/attachFile', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.attachFileToTask(req, res);
});

router.get('/getPlace', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.getPlace(req, res);
});

router.post('/sendMessage', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.sendMessage(req, res);
});

router.post('/sendFile', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.sendFile(req, res);
});

router.get('/updateGroups', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.loadCarsGroups(req, res);
});

router.get('/updateInfo', function (req, res) {
    const loctracker = require('../controllers/index');
    loctracker.loadCarsInfo(req, res);
});

module.exports = router;
