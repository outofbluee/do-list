-- Hibernate MySQLDialect export from CP03 (a125c48ecf61b36a3e4d81928de5b27f3464f98e).
create table todos (done bit not null, priority integer not null, id bigint not null auto_increment, description varchar(255), name varchar(255), primary key (id)) engine=InnoDB;
