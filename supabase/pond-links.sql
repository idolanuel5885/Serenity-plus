-- Personal links, serenitypond.app/?i=code, so the testers can be told from everyone else. Run after pond-sits.sql; running it again changes nothing.
-- The codes themselves are only in the database, because this repository is public. Someone without a link, or with a code that isn't here, counts as everyone else.
create table if not exists public.pond_links (
  code  text primary key check (code ~ '^[a-z0-9]{4}$'),
  kind  text not null check (kind in ('tester', 'timer')),  -- timer: already uses a timer, counted apart from the ten
  label text not null unique
);
-- only the project's owner sees it: no policy, no rights
alter table public.pond_links enable row level security;
revoke all on public.pond_links from anon, authenticated;

alter table public.pond_sits add column if not exists link text check (link ~ '^[a-z0-9]{4}$');

-- one line per person: did they come back? Day 0 is the day of the first sit.
-- calendar: one mark for each day since then, ● sat, · didn't. d1, d3, d7: sat on exactly that day (empty = that day isn't over yet)
drop view if exists public.pond_returns;
create view public.pond_returns with (security_invoker = on) as
with days as (select pond, day, count(*) as sits, sum(seconds) as seconds from public.pond_sits where pond like 'p%' group by pond, day),
     -- the first link a pond came with. To mark someone by hand, set link on their sits: one is enough
     links as (select distinct on (s.pond) s.pond, l.label, l.kind from public.pond_sits s join public.pond_links l on l.code = s.link order by s.pond, s.started_at),
     firsts as (select pond, min(day) as first_day, (now() at time zone 'Asia/Jerusalem' - interval '4 hours')::date as today from days group by pond)
select coalesce(k.kind, 'everyone else') as who, k.label, f.pond, f.first_day,
       (select max(day) from days d where d.pond = f.pond) as last_day,
       (select count(*) from days d where d.pond = f.pond) as days_sat,
       (select sum(sits) from days d where d.pond = f.pond) as sits,
       (select round(sum(seconds) / 60.0) from days d where d.pond = f.pond) as minutes,
       (select string_agg(case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + n) then '●' else '·' end, '' order by n)
          from generate_series(0, greatest(f.today - f.first_day, 0)) n) as calendar,
       case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + 1) then true when f.today > f.first_day + 1 then false end as d1,
       case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + 3) then true when f.today > f.first_day + 3 then false end as d3,
       case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + 7) then true when f.today > f.first_day + 7 then false end as d7
from firsts f left join links k on k.pond = f.pond
order by case k.kind when 'tester' then 0 when 'timer' then 1 else 2 end, f.first_day, f.pond;
revoke all on public.pond_returns from anon, authenticated;
