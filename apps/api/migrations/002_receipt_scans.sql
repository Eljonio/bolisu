create table receipt_scans (
  user_id uuid not null references users on delete cascade,
  day date not null default current_date,
  scans integer not null default 1,
  primary key (user_id, day)
);
