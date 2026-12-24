-- Finished sits from the pond (serenitypond.app/demo). Run once in the Supabase SQL editor; running it again changes nothing.
-- A sit is a random pond id, the pond's day (4am to 4am on the person's phone), when it began and its length. Nothing about the person.
-- Ids that begin with t are from the test pond (/pondtest).

create table if not exists public.pond_sits (
  id         text primary key check (length(id) between 13 and 24),
  pond       text not null check (pond ~ '^[pt][a-z0-9]{10}$'),
  day        date not null,
  started_at timestamptz not null,
  seconds    integer not null check (seconds between 10 and 3600)
);
create index if not exists pond_sits_pond_day on public.pond_sits (pond, day);

-- the site may add a sit. Nobody but the project's owner can read, change or delete one
alter table public.pond_sits enable row level security;
revoke all on public.pond_sits from anon, authenticated;
grant insert on public.pond_sits to anon;
drop policy if exists "the site adds sits" on public.pond_sits;
create policy "the site adds sits" on public.pond_sits for insert to anon with check (true);

-- one line per person: did they come back? Day 0 is the day of the first sit.
-- calendar: one mark for each day since then, ● sat, · didn't. d1, d3, d7: sat on exactly that day (empty = that day isn't over yet)
create or replace view public.pond_returns with (security_invoker = on) as
with days as (select pond, day, count(*) as sits, sum(seconds) as seconds from public.pond_sits where pond like 'p%' group by pond, day),
     firsts as (select pond, min(day) as first_day, (now() at time zone 'Asia/Jerusalem' - interval '4 hours')::date as today from days group by pond)
select f.pond, f.first_day,
       (select max(day) from days d where d.pond = f.pond) as last_day,
       (select count(*) from days d where d.pond = f.pond) as days_sat,
       (select sum(sits) from days d where d.pond = f.pond) as sits,
       (select round(sum(seconds) / 60.0) from days d where d.pond = f.pond) as minutes,
       (select string_agg(case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + n) then '●' else '·' end, '' order by n)
          from generate_series(0, greatest(f.today - f.first_day, 0)) n) as calendar,
       case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + 1) then true when f.today > f.first_day + 1 then false end as d1,
       case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + 3) then true when f.today > f.first_day + 3 then false end as d3,
       case when exists (select 1 from days d where d.pond = f.pond and d.day = f.first_day + 7) then true when f.today > f.first_day + 7 then false end as d7
from firsts f order by f.first_day, f.pond;
revoke all on public.pond_returns from anon, authenticated;
