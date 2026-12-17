create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  google_sub text unique,
  telegram_id bigint unique,
  visitor_id uuid,
  created_at timestamptz not null default now()
);
create table sessions (
  token_hash bytea primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index sessions_user on sessions (user_id);
create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null,
  invite_token text not null unique,
  created_at timestamptz not null default now()
);
create table members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references users,
  joined_at timestamptz not null default now(),
  unique (group_id, user_id),
  unique (group_id, id)
);
create index members_user on members (user_id);
create table entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  group_id uuid not null references groups on delete cascade,
  kind text not null check (kind in ('expense', 'settlement', 'reversal')),
  title text not null,
  amount bigint not null check (amount > 0),
  currency text not null,
  payer_id uuid not null,
  created_by uuid not null references users,
  reverses_id uuid unique references entries,
  created_at timestamptz not null default now(),
  foreign key (group_id, payer_id) references members (group_id, id),
  unique (group_id, id),
  check ((kind = 'reversal') = (reverses_id is not null))
);
create index entries_group on entries (group_id, seq desc);
create table postings (
  entry_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  currency text not null,
  amount bigint not null check (amount <> 0),
  primary key (entry_id, member_id),
  foreign key (group_id, entry_id) references entries (group_id, id) on delete cascade,
  foreign key (group_id, member_id) references members (group_id, id)
);
create index postings_balance on postings (group_id, currency, member_id) include (amount);

create function check_entry_balanced() returns trigger language plpgsql as $$
begin
  if (select coalesce(sum(amount), 0) from postings where entry_id = new.entry_id) <> 0 then
    raise exception 'entry % is not balanced', new.entry_id using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger postings_balanced after insert or update on postings
  deferrable initially deferred for each row execute function check_entry_balanced();

create table idempotency_keys (
  user_id uuid not null references users on delete cascade,
  key uuid not null,
  request_hash bytea not null,
  entry_id uuid references entries on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create table feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users on delete set null,
  message text not null,
  score smallint,
  created_at timestamptz not null default now()
);
create table visits (
  visitor_id uuid not null,
  day date not null default current_date,
  source text,
  campaign text,
  primary key (visitor_id, day)
);
create table activity (
  user_id uuid not null references users on delete cascade,
  day date not null default current_date,
  primary key (user_id, day)
);
