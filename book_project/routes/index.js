var express = require('express');
var router = express.Router();
var client = require('../db');

/* GET home page. */
router.get('/', function(req, res, next) {
  // host: '127.0.0.1', 이미 db.js에서 설정해서 괜찮음
  // user: 'root',
  // password: '1234',
  // database: 'company',
  // port: '3306',
  client.query('SELECT * FROM book', function(err, results) {
    if (err) {
      console.log('select all query error');
      console.log(err);
    } else{
    //res.send(ejs.render(book_list, { data: result }));
    res.render('book_list', { data: results });
    }
  });
});

module.exports = router;
