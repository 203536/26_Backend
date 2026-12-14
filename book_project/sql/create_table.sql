-- CREATE DATABASE bookdb;
USE bookdb;

create table book (
    book_id int not null auto_increment primary key,
    title varchar(100) not null,
    author varchar(30) not null,
    publisher varchar(30) not null,
    pub_date date not null,
    tot_page int not null,
    isbn varchar(15) not null,
    price int not null,
    image varchar(100) not null);

create table book_review (
    review_no int not null auto_increment primary key,
    writer varchar(30) not null,
    content varchar(500) not null,
    book_id int not null,
    foreign key (book_id) references book(book_id) );
    
USE bookdb;

alter table book add home_lib varchar(30) not null default '본관';
alter table book add location varchar(30) not null default '본관';
alter table book add status varchar(20) not null default '보관중';

create table book_move (
    move_no int not null auto_increment primary key,
    book_id int not null,
    status varchar(20) not null,
    location varchar(30) not null,
    requester varchar(30),
    move_date datetime not null default current_timestamp,
    foreign key (book_id) references book(book_id) );
    
    desc book;