var fs = require('fs');
var path = require('path');
var express = require('express');
var multipart = require('connect-multiparty');
var router = express.Router();
var client = require('../db');   // DB 접속은 db.js에서 하고 여기선 가져다 쓰기만 함

// 업로드한 사진이 저장될 폴더 (public/images -> 브라우저에서 /images/파일명 으로 볼 수 있음)
var imageDir = path.join(__dirname, '../public/images');
var multipartMiddleware = multipart({ uploadDir: imageDir });

// 업로드된 사진 파일 이름을 isbn + 확장자로 바꾸는 함수
// connect-multiparty는 임시 이름으로 저장하기 때문에 rename으로 이름을 바꿔줘야 함
// 사진을 안 올리면(size 0) 임시 파일만 지우고 null을 넘김
function saveImage(imgFile, isbn, callback) {
    if (imgFile && imgFile.size > 0 && imgFile.type.indexOf('image') != -1) {
        var newName = isbn + path.extname(imgFile.name);
        fs.rename(imgFile.path, path.join(imageDir, newName), function (err) {
            if (err) {
                console.log('image rename error');
                console.log(err);
            }
            callback(newName);
        });
    } else {
        if (imgFile) {
            fs.unlink(imgFile.path, function (err) { });  // 빈 임시 파일 삭제
        }
        callback(null);
    }
}

// =========================== 도서 목록 페이지 ===========================
// 제적된 책은 목록에서 안 보이게 함 (DB에는 남아 있음)
// pub_date는 그냥 가져오면 날짜 객체라 길게 나와서 date_format으로 yyyy-mm-dd 문자열로 바꿈
router.get('/', function (req, res, next) {
    client.query("SELECT book_id, title, author, publisher, DATE_FORMAT(pub_date, '%Y-%m-%d') AS pub_date, " +
        "home_lib, location, status FROM book WHERE status <> '제적' ORDER BY book_id",
        function (err, results) {
            if (err) {
                console.log('select all query error');
                console.log(err);
            } else {
                res.render('book_list', { data: results, withdrawn: false });
            }
        });
});

// =========================== 제적 도서 목록 ===========================
// 제적된 책만 보여줌 -> 관리 화면에서 상태를 다시 보관중으로 바꾸면 보유 목록으로 복귀
// 목록 화면(book_list.ejs)을 같이 쓰고 withdrawn 값으로 제목/버튼만 다르게 보여줌
router.get('/withdrawn', function (req, res, next) {
    client.query("SELECT book_id, title, author, publisher, DATE_FORMAT(pub_date, '%Y-%m-%d') AS pub_date, " +
        "home_lib, location, status FROM book WHERE status = '제적' ORDER BY book_id",
        function (err, results) {
            if (err) {
                console.log('select withdrawn query error');
                console.log(err);
            } else {
                res.render('book_list', { data: results, withdrawn: true });
            }
        });
});

// =========================== 도서 추가 페이지 ===========================
// book_insert.html은 ejs가 아니라 그냥 html이라서 res.render가 아니라 sendFile로 보냄
router.get('/insert', function (req, res, next) {
    res.sendFile(path.join(__dirname, '../views/book_insert.html'));
});

// 도서 추가 처리 (사진 업로드 때문에 multipart 미들웨어를 거침)
// 처음 등록할 때는 책이 소장 도서관에 있으니까 home_lib와 location에 같은 값을 넣음
router.post('/insert', multipartMiddleware, function (req, res, next) {
    var body = req.body;
    saveImage(req.files.image, body.isbn, function (imageName) {
        client.query('INSERT INTO book (title, author, publisher, pub_date, tot_page, isbn, price, image, home_lib, location) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [body.title, body.author, body.publisher, body.pub_date, body.tot_page,
            body.isbn, body.price, imageName || 'noimage.png', body.home_lib, body.home_lib],
            function (err) {
                if (err) {
                    console.log('insert query error');
                    console.log(err);
                } else {
                    res.redirect('/');
                }
            });
    });
});

// =========================== 도서 수정 페이지 ===========================
router.get('/edit/:id', function (req, res, next) {
    client.query("SELECT book_id, title, author, publisher, DATE_FORMAT(pub_date, '%Y-%m-%d') AS pub_date, " +
        "tot_page, isbn, price, image, home_lib FROM book WHERE book_id = ?",
        [req.params.id], function (err, results) {
            if (err) {
                console.log('select query error');
                console.log(err);
            } else {
                res.render('book_edit', { data: results[0] });
            }
        });
});

// 도서 수정 처리
// 새 사진을 안 올리면 기존 사진 이름(hidden으로 보낸 old_image)을 그대로 씀
router.post('/edit/:id', multipartMiddleware, function (req, res, next) {
    var body = req.body;
    saveImage(req.files.image, body.isbn, function (imageName) {
        client.query('UPDATE book SET title=?, author=?, publisher=?, pub_date=?, tot_page=?, isbn=?, price=?, image=? WHERE book_id=?',
            [body.title, body.author, body.publisher, body.pub_date, body.tot_page,
            body.isbn, body.price, imageName || body.old_image, req.params.id],
            function (err) {
                if (err) {
                    console.log('update query error');
                    console.log(err);
                } else {
                    res.redirect('/review/' + req.params.id);   // 수정 후 그 책의 관리 화면으로 돌아감
                }
            });
    });
});

// =========================== 도서 완전 삭제 ===========================
// book_move, book_review가 book_id를 외래키로 참조하고 있어서
// 책부터 지우면 외래키 에러가 남 -> 자식 테이블(이동이력, 리뷰)부터 지우고 마지막에 책을 지움
// (기록을 남기고 목록에서만 빼고 싶으면 삭제 대신 상태를 '제적'으로 바꾸면 됨)
router.get('/delete/:id', function (req, res, next) {
    var id = req.params.id;
    client.query('DELETE FROM book_move WHERE book_id = ?', [id], function (err) {
        if (err) {
            console.log('delete book_move query error');
            console.log(err);
        } else {
            client.query('DELETE FROM book_review WHERE book_id = ?', [id], function (err) {
                if (err) {
                    console.log('delete book_review query error');
                    console.log(err);
                } else {
                    client.query('DELETE FROM book WHERE book_id = ?', [id], function (err) {
                        if (err) {
                            console.log('delete book query error');
                            console.log(err);
                        } else {
                            res.redirect('/');
                        }
                    });
                }
            });
        }
    });
});

// =========================== 도서 관리 페이지 (도서정보 + 상태변경 + 이동이력 + 관리메모) ===========================
// book_review 테이블은 이용자 리뷰 대신 관리자 업무 메모(수령 확인, 훼손 확인 등)로 활용함
// 쿼리 3개를 순서대로 실행 (도서 정보 -> 리뷰 목록 -> 이동 이력) 후 한 화면에 같이 넘김
router.get('/review/:id', function (req, res, next) {
    var id = req.params.id;
    client.query("SELECT book_id, title, author, publisher, DATE_FORMAT(pub_date, '%Y-%m-%d') AS pub_date, " +
        "tot_page, isbn, price, image, home_lib, location, status FROM book WHERE book_id = ?",
        [id], function (err, book) {
            if (err) {
                console.log('select book query error');
                console.log(err);
            } else {
                client.query('SELECT * FROM book_review WHERE book_id = ? ORDER BY review_no', [id], function (err, reviews) {
                    if (err) {
                        console.log('select review query error');
                        console.log(err);
                    } else {
                        client.query("SELECT move_no, status, location, requester, DATE_FORMAT(move_date, '%Y-%m-%d %H:%i') AS move_date " +
                            'FROM book_move WHERE book_id = ? ORDER BY move_no DESC', [id], function (err, moves) {
                                if (err) {
                                    console.log('select move query error');
                                    console.log(err);
                                } else {
                                    res.render('book_review', { book: book[0], reviews: reviews, moves: moves });
                                }
                            });
                    }
                });
            }
        });
});

// 관리 메모 등록 처리 (book_review 테이블에 저장)
router.post('/review/:id', function (req, res, next) {
    var body = req.body;
    client.query('INSERT INTO book_review (writer, content, book_id) VALUES (?, ?, ?)',
        [body.writer, body.content, req.params.id], function (err) {
            if (err) {
                console.log('insert review query error');
                console.log(err);
            } else {
                res.redirect('/review/' + req.params.id);
            }
        });
});

// =========================== [새 기능] 도서 상태/위치 변경 ===========================
// 버튼을 누르면 1. book 테이블의 현재 상태/위치를 바꾸고 (UPDATE)
//              2. book_move 테이블에 이동 기록을 한 줄 남김 (INSERT, 시간은 DB가 자동 기록)
// 위치는 본관 / 분관 / 본관→분관 / 분관→본관 4가지라 이송 방향도 위치 값으로 표현됨
router.post('/move/:id', function (req, res, next) {
    var body = req.body;
    var id = req.params.id;
    client.query('UPDATE book SET status = ?, location = ? WHERE book_id = ?',
        [body.status, body.location, id], function (err) {
            if (err) {
                console.log('update status query error');
                console.log(err);
            } else {
                client.query('INSERT INTO book_move (book_id, status, location, requester) VALUES (?, ?, ?, ?)',
                    [id, body.status, body.location, body.requester], function (err) {
                        if (err) {
                            console.log('insert move query error');
                            console.log(err);
                        } else {
                            res.redirect('/review/' + id);
                        }
                    });
            }
        });
});

// =========================== 관리 메모 삭제 ===========================
// 잘못 적은 메모를 지우는 용도, 지우고 나서 그 책의 관리 화면으로 돌아감
router.get('/memo/delete/:bookId/:no', function (req, res, next) {
    client.query('DELETE FROM book_review WHERE review_no = ?', [req.params.no], function (err) {
        if (err) {
            console.log('delete memo query error');
            console.log(err);
        } else {
            res.redirect('/review/' + req.params.bookId);
        }
    });
});

// =========================== 이동 이력 삭제 ===========================
// 잘못 기록한 이력 한 줄을 지우는 용도
// (이력만 지워지고 책의 현재 상태/위치는 그대로 -> 현재 상태는 위의 상태 변경으로 바꿈)
router.get('/move/delete/:bookId/:no', function (req, res, next) {
    client.query('DELETE FROM book_move WHERE move_no = ?', [req.params.no], function (err) {
        if (err) {
            console.log('delete move query error');
            console.log(err);
        } else {
            res.redirect('/review/' + req.params.bookId);
        }
    });
});

module.exports = router;
