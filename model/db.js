const sql = require('mssql');
const config = require('config');
const logger = require('../../core/logger');

const dbConfig = {
    server: config.get('server'),
    database: config.get('db'),
    user: config.get('user'),
    password: config.get('password'),
    port: config.get('sql_port'),
    requestTimeout: 300000,
    options: {
        encrypt: true,
        enableArithAbort: true
    }
};

let pool;

async function reconnect () {
    try {
        await pool.connect();
        logger.log.info('Sql server connected');
        logger.dev_log('Sql server connected');
    } catch (error) {
        logger.log.error(error.message);
        logger.dev_log(error.message);
        process.exit(1);
    }
}

async function conn () {
    pool = new sql.ConnectionPool(dbConfig);
    try {
        await pool.connect();
        logger.log.info('Sql server connected');
        logger.dev_log('Sql server connected');
        require('../controllers');
    } catch (error) {
        logger.log.error(error.message);
        logger.dev_log(error.message);
        process.exit(1);
    }

    pool.on('error', error => {
        logger.log.error('SQL Server error: ' + error.message);
        logger.dev_log('SQL Server error: ' + error.message);
    });
}

const shutDown = function (msg, callback) {
    pool.close(function () {
        logger.log.info('sql server disconnected ' + msg);
        logger.dev_log('sql server disconnected ' + msg);
        callback();
    });
};

process.on('SIGINT', function () {
    shutDown('app terminated', function () {
        process.exit(0);
    });
});

conn();

module.exports.pool = pool;
module.exports.reconnect = reconnect;
