-- JÁ APLICADO em 10/12/2026 via apply_migration "account_health_reports" — não rodar de novo.
create table if not exists public.account_health_reports (
  id uuid primary key default gen_random_uuid(),
  sent_at timestamptz not null default now(),
  is_test boolean not null default false,
  channel_id text,
  message_id text,
  thread_id text,
  items jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb
);
create index if not exists account_health_reports_sent_idx on public.account_health_reports (is_test, sent_at desc);
alter table public.account_health_reports enable row level security;
create policy "team reads health reports" on public.account_health_reports for select using (public.is_team_member());
