-- One-time codes that carry a session to another device or to the installed app.
-- Only a hash is stored, like session tokens.
create table signin_codes (
  code_hash bytea primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index signin_codes_user on signin_codes (user_id);
