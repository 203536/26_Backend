var dotenv = require('dotenv');
var mysql = require('mysql');

dotenv.config();
var client = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USERID,
    password: process.env.DB_PASSWD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT
});

module.exports = client;