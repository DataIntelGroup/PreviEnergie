-- Renforcement des règles d'accès.

-- ---------------------------------------------------------------- équipe
-- Un membre de l'équipe suspendu perd ses droits tout de suite.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role in ('admin', 'support') and not suspended from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'admin' and not suspended from public.profiles where id = auth.uid()), false)
$$;

-- Un administrateur ne peut pas se suspendre lui-même : il perdrait l'accès
-- au back-office sans personne pour le rétablir.
create function public.guard_self_suspend() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.suspended and not old.suspended and new.id = auth.uid() then
    raise exception 'Tu ne peux pas suspendre ton propre compte' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard_self_suspend before update on public.profiles
  for each row execute function public.guard_self_suspend();

-- ---------------------------------------------------------------- compte créé avec un numéro
-- Le numéro vient de l'adresse interne elle-même, plus des données libres
-- envoyées à l'inscription : impossible d'occuper le numéro d'un autre.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_days integer;
  v_phone_only boolean := coalesce(lower(new.email) like '%@telephone.previenergie.invalid', false);
  v_phone text := split_part(coalesce(new.email, ''), '@', 1);
begin
  if v_phone_only and v_phone !~ '^(01|05|07|21|25|27)[0-9]{8}$' then
    raise exception 'Numéro invalide' using errcode = '22023';
  end if;
  select (value #>> '{}')::integer into v_days from public.settings where key = 'trialDays';
  insert into public.profiles (id, email, phone, channels, source, trial_ends_at)
  values (
    new.id,
    case when v_phone_only then null else new.email end,
    case when v_phone_only then v_phone end,
    case when v_phone_only then array['push'] else array['push', 'email'] end,
    nullif(new.raw_user_meta_data ->> 'source', ''),
    now() + make_interval(days => coalesce(v_days, 14))
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------- partage de compteur
-- L'adresse email d'un compte n'est pas vérifiée à l'inscription : la
-- connaître ne suffit plus pour accepter une invitation. Il faut aussi le
-- code que le propriétaire envoie lui-même à son proche. Le code vit dans une
-- table à part, lisible par le propriétaire seul (pas par l'invité).
create table public.meter_share_codes (
  share_id    uuid primary key references public.meter_shares (id) on delete cascade,
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  code        text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_at  timestamptz not null default now()
);
alter table public.meter_share_codes enable row level security;
revoke all on public.meter_share_codes from public, anon, authenticated;
grant select on public.meter_share_codes to authenticated;
grant all on public.meter_share_codes to service_role;
create policy share_codes_read on public.meter_share_codes for select to authenticated
  using (owner_id = auth.uid());

create function public.create_share_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.meter_share_codes (share_id, owner_id) values (new.id, new.owner_id)
  on conflict (share_id) do nothing;
  return new;
end $$;
create trigger meter_shares_code after insert on public.meter_shares
  for each row when (new.status = 'pending') execute function public.create_share_code();

insert into public.meter_share_codes (share_id, owner_id)
select id, owner_id from public.meter_shares where status = 'pending'
on conflict (share_id) do nothing;

drop function public.accept_share(uuid);
create function public.accept_share(p_share uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
begin
  update public.meter_shares s
  set member_id = auth.uid(), status = 'accepted', accepted_at = now()
  where s.id = p_share and s.status = 'pending' and lower(s.email) = public.my_email()
    and s.owner_id <> auth.uid()
    and exists (select 1 from public.meter_share_codes c where c.share_id = s.id and c.code = v_code);
  if not found then
    raise exception 'Code incorrect ou invitation introuvable : demande le code à la personne qui t''invite' using errcode = 'P0002';
  end if;
  delete from public.meter_share_codes where share_id = p_share;
end $$;

-- ---------------------------------------------------------------- notifications
-- Le serveur envoie des requêtes à l'adresse d'abonnement : on n'accepte que
-- les services de notification des navigateurs, jamais une adresse libre.
create or replace function public.register_push(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if p_endpoint is null or length(p_endpoint) > 1000
     or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)(:443)?/' then
    raise exception 'Abonnement invalide' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 200))
  on conflict (endpoint) do update
    set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end $$;

-- L'abonnement passe uniquement par register_push.
drop policy push_insert on public.push_subscriptions;
revoke insert, update on public.push_subscriptions from authenticated;

-- ---------------------------------------------------------------- droits
-- Tables créées après la première migration : Supabase ouvre tout par défaut.
-- La RLS bloquait déjà ; on retire aussi les droits inutiles.
revoke all on public.meter_shares, public.bills from anon;
revoke insert, update, delete, truncate, references, trigger on public.meter_shares from authenticated;
revoke update, truncate, references, trigger on public.bills from authenticated;

revoke execute on function public.guard_self_suspend(), public.create_share_code(),
  public.accept_share(uuid, text) from public, anon, authenticated;
grant execute on function public.accept_share(uuid, text) to authenticated, service_role;

-- Prochaines tables et fonctions : fermées tant qu'on ne les ouvre pas.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
