-- Finished sits from the pond (serenitypond.app/demo). Run once in the Supabase SQL editor; running it again changes nothing.
-- A sit is a random pond id, the pond's day (4am to 4am on the person's phone), when it began and its length. Nothing about the person.
-- (A tester's link adds its code: pond-links.sql, run after this one.)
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

-- the view pond_returns (did they come back?) is in pond-links.sql, together with the testers' links
