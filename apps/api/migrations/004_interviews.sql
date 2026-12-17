create table interviews (
  id uuid primary key,
  mode text not null check (mode in ('self', 'call')),
  shared_by text,
  qualifies boolean not null,
  seconds integer not null,
  commitment text not null check (commitment in ('intro', 'trial', 'none')),
  answers jsonb not null,
  created_at timestamptz not null default now()
);
