-- Chantio — table de sauvegarde en ligne (à exécuter une fois dans Supabase → SQL Editor → Run)
-- Une ligne par compte Clerk : toutes les données de l'appli (clients, chantiers, devis, factures, planning…)
-- Sécurité : Row Level Security. Le jeton Clerk (Supabase → Authentication → Third-party auth → Clerk)
-- donne l'identifiant du compte (auth.jwt()->>'sub'). Chaque compte ne voit et ne modifie que SA ligne.

create table if not exists public.chantio_data (
  user_id    text primary key default (auth.jwt() ->> 'sub'),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.chantio_data enable row level security;

revoke all on public.chantio_data from anon;
grant select, insert, update on public.chantio_data to authenticated;

drop policy if exists "lire ses donnees" on public.chantio_data;
create policy "lire ses donnees" on public.chantio_data
  for select to authenticated
  using ((select auth.jwt() ->> 'sub') = user_id);

drop policy if exists "creer ses donnees" on public.chantio_data;
create policy "creer ses donnees" on public.chantio_data
  for insert to authenticated
  with check ((select auth.jwt() ->> 'sub') = user_id);

drop policy if exists "modifier ses donnees" on public.chantio_data;
create policy "modifier ses donnees" on public.chantio_data
  for update to authenticated
  using ((select auth.jwt() ->> 'sub') = user_id)
  with check ((select auth.jwt() ->> 'sub') = user_id);
