-- Match history for each player profile. Locked like the other digu tables: RLS on, no policies,
-- so only the digu edge function (service key) can read or write it.
create table if not exists public.digu_history (
  pid uuid not null references public.digu_players(id) on delete cascade,
  uid text not null,
  at timestamptz not null default now(),
  entry jsonb not null,
  primary key (pid, uid)
);
create index if not exists digu_history_pid_at on public.digu_history (pid, at desc);
alter table public.digu_history enable row level security;
