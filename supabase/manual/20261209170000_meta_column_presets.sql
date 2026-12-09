-- JÁ APLICADO no Supabase em 09/12/2026 (migration meta_column_presets). Fica aqui só como registro; não rodar de novo.
-- Predefinições de colunas do Gerenciador de Anúncios da Meta (página Colunas Meta)
-- Todos da equipe veem todas; cada pessoa só cria, edita e exclui as suas.
create table if not exists public.meta_column_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  columns text[] not null default '{}',
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.meta_column_presets enable row level security;

create policy "Equipe vê todas as predefinições de colunas"
  on public.meta_column_presets for select
  using (public.is_team_member());

create policy "Cada um cria as suas predefinições de colunas"
  on public.meta_column_presets for insert
  with check (public.is_team_member() and created_by = auth.uid());

create policy "Cada um edita só as suas predefinições de colunas"
  on public.meta_column_presets for update
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

create policy "Cada um exclui só as suas predefinições de colunas"
  on public.meta_column_presets for delete
  using (created_by = auth.uid());

create or replace function public.meta_column_presets_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.created_by := old.created_by; -- dono não muda
  return new;
end $$;

drop trigger if exists meta_column_presets_touch on public.meta_column_presets;
create trigger meta_column_presets_touch before update on public.meta_column_presets
  for each row execute function public.meta_column_presets_touch();

grant select, insert, update, delete on public.meta_column_presets to authenticated;
