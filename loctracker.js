const app = require('./app');
const http = require('http');
const config = require('config');

const port = config.get('port') || '3000';
console.log('port=' + port);
app.set('port', port);

const server = http.createServer(app);

server.listen(port);
server.on('error', onError);

function onError (error) {
    if (error.syscall !== 'listen') {
        throw error;
    }

    const bind = (typeof port === 'string') ? 'Pipe ' + port : 'Port ' + port;

    switch (error.code) {
    case 'EACCES':
        console.error(bind + ' requires elevated privileges');
        process.exit(1);
    case 'EADDRINUSE':
        console.error(bind + ' is already in use');
        process.exit(1);
    default:
        throw error;
    }
}
