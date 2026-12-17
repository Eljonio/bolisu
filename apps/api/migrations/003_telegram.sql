alter table users add column telegram_group_id uuid references groups on delete set null;
create table telegram_links (
  token_hash bytea primary key,
  user_id uuid not null references users on delete cascade,
  group_id uuid not null references groups on delete cascade,
  expires_at timestamptz not null default now() + interval '1 hour'
);
create table telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);
-- The draft id doubles as the idempotency key of the expense it becomes.
create table telegram_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  group_id uuid not null references groups on delete cascade,
  title text not null,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);
