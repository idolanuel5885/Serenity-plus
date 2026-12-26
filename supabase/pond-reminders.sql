-- Reminders for the pond: one notification at the time a person chose, only on a day they haven't sat.
-- Run after pond-sits.sql. The sender is the edge function in supabase/functions/pond-remind; it makes its own signing keys the first time it runs, and they never leave this database.
-- The rules (Ido, 17 Dec 2026): a day runs 4am to 4am on the person's phone; one reminder a day at the chosen time, only if they haven't sat; after three missed days, one a week.

create extension if not exists pg_net;
create schema if not exists pond;
revoke all on schema pond from public, anon, authenticated;

create table if not exists pond.keys (
  one         boolean primary key default true check (one),
  public_key  text,
  private_key text,
  secret      text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
insert into pond.keys default values on conflict do nothing;

create table if not exists pond.push (
  pond     text primary key check (pond ~ '^[pt][a-z0-9]{10}$'),
  -- only the real push services: the sender calls this address
  endpoint text not null check (length(endpoint) < 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  p256dh   text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth     text not null check (auth ~ '^[A-Za-z0-9_-]{20,30}$'),
  minute   integer not null check (minute between 0 and 1439),
  tz       text not null,
  since    timestamptz not null default now(),
  test_at  timestamptz
);

-- what was sent, so nobody gets two in a day, and so the results can tell a return after a reminder from one without
create table if not exists pond.sent (
  pond   text not null,
  day    date not null,
  kind   text not null check (kind in ('daily', 'weekly', 'test')),
  at     timestamptz not null default now(),
  status integer,
  primary key (pond, day, kind)
);
alter table pond.keys enable row level security;
alter table pond.push enable row level security;
alter table pond.sent enable row level security;

-- who should get a reminder at this moment
create or replace function pond.due(p_now timestamptz default now())
returns table (pond text, day date, kind text) language sql stable set search_path = '' as $$
  with p as (
    select s.*, (p_now at time zone s.tz - interval '4 hours')::date as today from pond.push s
  ), t as (
    select p.*, ((p.today + case when p.minute < 240 then 1 else 0 end) + make_interval(mins => p.minute)) at time zone p.tz as target,
           coalesce((select max(x.day) from public.pond_sits x where x.pond = p.pond), (p.since at time zone p.tz - interval '4 hours')::date - 1) as last_sit,
           (select max(x.day) from pond.sent x where x.pond = p.pond and x.kind <> 'test') as last_sent
    from p
  )
  select t.pond, t.today, case when t.today - t.last_sit - 1 < 3 then 'daily' else 'weekly' end
  from t
  where p_now >= t.target and p_now < t.target + interval '90 minutes'      -- after an outage: late is fine, hours late is not
    and t.target > t.since                                                   -- choosing 21:00 at 21:05 means tomorrow
    and t.last_sit < t.today                                                 -- not on a day they already sat
    and (t.last_sent is null or t.last_sent < t.today)
    and (t.today - t.last_sit - 1 < 3 or t.last_sent is null or t.today - t.last_sent >= 7)
  union all
  select s.pond, (p_now at time zone s.tz - interval '4 hours')::date, 'test' from pond.push s where s.test_at <= p_now
$$;

-- take the ones that are due, marking them first: two runs at once can't send the same reminder
create or replace function public.pond_remind_claim()
returns table (pond text, day date, kind text, endpoint text, p256dh text, auth text) language plpgsql security definer set search_path = '' as $$
begin
  return query
  with d as (select * from pond.due()),
       m as (insert into pond.sent as s (pond, day, kind) select d.pond, d.day, d.kind from d
             on conflict on constraint sent_pkey do update set at = now(), status = null where s.kind = 'test'
             returning s.pond, s.day, s.kind),
       c as (update pond.push x set test_at = null from m where x.pond = m.pond and m.kind = 'test' returning x.pond)
  select m.pond, m.day, m.kind, x.endpoint, x.p256dh, x.auth from m join pond.push x on x.pond = m.pond;
end $$;

-- how it went. 404 and 410: this phone no longer takes reminders. Busy or down: forget it was sent, so the next minute tries again
create or replace function public.pond_remind_result(p_pond text, p_day date, p_kind text, p_status integer, p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status in (404, 410) then delete from pond.push x where x.pond = p_pond and x.endpoint = p_endpoint; end if;
  if p_kind <> 'test' and (p_status = 0 or p_status = 429 or p_status >= 500) then
    delete from pond.sent s where s.pond = p_pond and s.day = p_day and s.kind = p_kind;
  else
    update pond.sent s set status = p_status where s.pond = p_pond and s.day = p_day and s.kind = p_kind;
  end if;
end $$;

create or replace function public.pond_remind_keys(p_public text default null, p_private text default null)
returns table (public_key text, private_key text, secret text) language plpgsql security definer set search_path = '' as $$
begin
  if p_public is not null then update pond.keys k set public_key = p_public, private_key = p_private where k.public_key is null; end if;
  return query select k.public_key, k.private_key, k.secret from pond.keys k;
end $$;

-- what the site may do. A pond's id is random and known only to its phone
create or replace function public.pond_remind_public_key() returns text language sql stable security definer set search_path = '' as $$ select k.public_key from pond.keys k $$;

create or replace function public.pond_remind_on(p_pond text, p_endpoint text, p_p256dh text, p_auth text, p_minute integer, p_tz text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_tz) then raise exception 'unknown time zone' using errcode = '22023'; end if;
  insert into pond.push as x (pond, endpoint, p256dh, auth, minute, tz) values (p_pond, p_endpoint, p_p256dh, p_auth, p_minute, p_tz)
  on conflict on constraint push_pkey do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz, minute = excluded.minute,
    since = case when x.minute = excluded.minute then x.since else now() end;
end $$;

create or replace function public.pond_remind_off(p_pond text) returns void language sql security definer set search_path = '' as $$ delete from pond.push x where x.pond = p_pond $$;

-- test ponds only: send one now
create or replace function public.pond_remind_test(p_pond text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update pond.push x set test_at = now() where x.pond = p_pond and p_pond like 't%';
  return found;
end $$;

revoke all on function public.pond_remind_claim(), public.pond_remind_result(text, date, text, integer, text), public.pond_remind_keys(text, text) from public, anon, authenticated;
grant execute on function public.pond_remind_claim(), public.pond_remind_result(text, date, text, integer, text), public.pond_remind_keys(text, text) to service_role;
revoke all on function public.pond_remind_public_key(), public.pond_remind_on(text, text, text, text, integer, text), public.pond_remind_off(text), public.pond_remind_test(text) from public, authenticated;
grant execute on function public.pond_remind_public_key(), public.pond_remind_on(text, text, text, text, integer, text), public.pond_remind_off(text), public.pond_remind_test(text) to anon;

-- every minute: only when someone is due, wake the sender
create or replace function pond.tick(p_force boolean default false) returns void language plpgsql set search_path = '' as $$
begin
  if p_force or exists (select 1 from pond.due()) then
    perform net.http_post(url := 'https://leridspiblqmmtolatsp.supabase.co/functions/v1/pond-remind', body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-pond', (select k.secret from pond.keys k)));
  end if;
end $$;
select cron.schedule('pond-reminders', '* * * * *', 'select pond.tick()');
