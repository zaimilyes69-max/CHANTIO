-- Chantio — partage d'équipe (à exécuter une fois dans Supabase → SQL Editor → Run, après supabase.sql)
-- Une équipe = un Chantio commun : mêmes clients, chantiers, devis, factures et planning pour tous ses membres.
-- Un compte appartient à une seule équipe à la fois. Le « patron » invite (par lien) et retire les membres.
-- L'accès à l'appli pour les membres (abonnement du patron, nombre de places) est vérifié par /api/team-access.

create table if not exists public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) between 1 and 80),
  owner_id   text not null default (auth.jwt() ->> 'sub'),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id   uuid not null references public.teams(id) on delete cascade,
  user_id   text not null unique,
  email     text,
  name      text,
  role      text not null default 'membre' check (role in ('patron', 'membre')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table if not exists public.team_invites (
  code       text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  team_id    uuid not null references public.teams(id) on delete cascade,
  created_by text not null default (auth.jwt() ->> 'sub'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by    text,
  used_at    timestamptz
);

-- Équipe du compte connecté (security definer : évite que les règles se lisent elles-mêmes en boucle)
create or replace function public.my_team() returns uuid
language sql stable security definer set search_path = public as $$
  select team_id from public.team_members where user_id = (auth.jwt() ->> 'sub')
$$;

create or replace function public.i_am_patron() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members where user_id = (auth.jwt() ->> 'sub') and role = 'patron')
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;

revoke all on public.teams, public.team_members, public.team_invites from anon, authenticated;
grant select, update (data, updated_at) on public.teams to authenticated;
grant select on public.team_members to authenticated;
grant select, delete on public.team_invites to authenticated;

drop policy if exists "voir son equipe" on public.teams;
create policy "voir son equipe" on public.teams for select to authenticated using (id = (select public.my_team()));
drop policy if exists "modifier son equipe" on public.teams;
create policy "modifier son equipe" on public.teams for update to authenticated
  using (id = (select public.my_team())) with check (id = (select public.my_team()));

drop policy if exists "voir les membres" on public.team_members;
create policy "voir les membres" on public.team_members for select to authenticated using (team_id = (select public.my_team()));

drop policy if exists "voir les invitations" on public.team_invites;
create policy "voir les invitations" on public.team_invites for select to authenticated
  using (team_id = (select public.my_team()) and (select public.i_am_patron()));
drop policy if exists "annuler une invitation" on public.team_invites;
create policy "annuler une invitation" on public.team_invites for delete to authenticated
  using (team_id = (select public.my_team()) and (select public.i_am_patron()));

-- Créer son équipe : les données actuelles du compte deviennent celles de l'équipe
create or replace function public.create_team(p_name text, p_data jsonb, p_email text, p_display text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid text := auth.jwt() ->> 'sub'; tid uuid;
begin
  if uid is null then raise exception 'non connecté'; end if;
  if exists (select 1 from team_members where user_id = uid) then raise exception 'déjà dans une équipe'; end if;
  insert into teams (name, owner_id, data) values (coalesce(nullif(trim(p_name), ''), 'Mon équipe'), uid, coalesce(p_data, '{}'::jsonb)) returning id into tid;
  insert into team_members (team_id, user_id, email, name, role) values (tid, uid, p_email, p_display, 'patron');
  return tid;
end $$;

-- Créer un lien d'invitation (patron seulement)
create or replace function public.create_invite() returns text
language plpgsql security definer set search_path = public as $$
declare uid text := auth.jwt() ->> 'sub'; tid uuid; c text;
begin
  select team_id into tid from team_members where user_id = uid and role = 'patron';
  if tid is null then raise exception 'réservé au patron'; end if;
  insert into team_invites (team_id, created_by) values (tid, uid) returning code into c;
  return c;
end $$;

-- Voir à quelle équipe mène un lien, avant de la rejoindre
create or replace function public.invite_info(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('team', t.name, 'by', (select coalesce(m.name, m.email) from team_members m where m.user_id = i.created_by),
                           'valid', i.used_by is null and i.expires_at > now())
  from team_invites i join teams t on t.id = i.team_id where i.code = p_code
$$;

-- Rejoindre une équipe avec un lien (chaque lien ne sert qu'une fois)
create or replace function public.join_team(p_code text, p_email text, p_display text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid text := auth.jwt() ->> 'sub'; inv team_invites;
begin
  if uid is null then raise exception 'non connecté'; end if;
  select * into inv from team_invites where code = p_code for update;
  if inv.code is null or inv.used_by is not null or inv.expires_at < now() then raise exception 'invitation invalide ou déjà utilisée'; end if;
  if exists (select 1 from team_members where user_id = uid) then raise exception 'déjà dans une équipe'; end if;
  insert into team_members (team_id, user_id, email, name, role) values (inv.team_id, uid, p_email, p_display, 'membre');
  update team_invites set used_by = uid, used_at = now() where code = p_code;
  return inv.team_id;
end $$;

-- Retirer un membre (patron seulement, pas lui-même)
create or replace function public.remove_member(p_user text) returns void
language plpgsql security definer set search_path = public as $$
declare uid text := auth.jwt() ->> 'sub'; tid uuid;
begin
  select team_id into tid from team_members where user_id = uid and role = 'patron';
  if tid is null then raise exception 'réservé au patron'; end if;
  if p_user = uid then raise exception 'le patron ne peut pas se retirer lui-même'; end if;
  delete from team_members where team_id = tid and user_id = p_user;
end $$;

-- Quitter son équipe. Le patron ne peut partir que s'il est seul (l'équipe est alors supprimée)
create or replace function public.leave_team() returns void
language plpgsql security definer set search_path = public as $$
declare uid text := auth.jwt() ->> 'sub'; me team_members;
begin
  select * into me from team_members where user_id = uid;
  if me.user_id is null then return; end if;
  if me.role = 'patron' then
    if exists (select 1 from team_members where team_id = me.team_id and user_id <> uid) then
      raise exception 'retirez d''abord les membres de l''équipe';
    end if;
    delete from teams where id = me.team_id;
  else
    delete from team_members where user_id = uid;
  end if;
end $$;

revoke all on function public.my_team(), public.i_am_patron(), public.create_team(text, jsonb, text, text), public.create_invite(),
  public.invite_info(text), public.join_team(text, text, text), public.remove_member(text), public.leave_team() from public, anon;
grant execute on function public.my_team(), public.i_am_patron(), public.create_team(text, jsonb, text, text), public.create_invite(),
  public.invite_info(text), public.join_team(text, text, text), public.remove_member(text), public.leave_team() to authenticated;
