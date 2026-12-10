-- Market prices shared between players, per Wakfu server: anonymous and opt-in
-- (its own switch, apart from the Comunidad one). The app adds the cheapest
-- offer it read per piece and page (apps/web/app/market-share-logic.ts) and
-- reads back one price per piece and server, so nobody has to scan what someone
-- else scanned a moment ago. Nobody can read, change or delete the raw reports.
--
-- Not applied yet: the owner reviews it first (2026-12-09).

begin;

create table public.market_reports (
  id bigint generated always as identity primary key,
  -- Server name as the app normalises it: lower case, no accents, single spaces.
  -- Not a fixed list: the game files carry no list of servers to check against.
  server text not null check (server ~ '^[a-z][a-z0-9]*( [a-z0-9]+)*$' and char_length(server) <= 24),
  item_id integer not null check (item_id between 1 and 10000000),
  kamas bigint not null check (kamas between 1 and 100000000000),
  -- Sockets of that offer as shard icon codes: colour × 10, + 1 with a shard in it.
  sockets smallint[] not null default '{}' check (
    coalesce(array_length(sockets, 1), 0) <= 4 and sockets <@ array[10, 11, 20, 21, 30, 31, 40, 41]::smallint[]),
  sublimation boolean not null default false,
  -- When the page was read in the game; future timestamps or reports older than
  -- two days are refused rather than shown as fresh.
  seen_at timestamptz not null check (seen_at <= now() and seen_at > now() - interval '2 days'),
  -- Random id of the installation, not of a person; lets us limit and weigh reports.
  install text not null check (install ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  unique (install, server, item_id, seen_at)
);
create index market_reports_recent on public.market_reports (server, item_id, seen_at desc);
create index market_reports_install_hour on public.market_reports (install, created_at);

alter table public.market_reports enable row level security;
revoke all on public.market_reports from anon, authenticated;
grant insert (server, item_id, kamas, sockets, sublimation, seen_at, install) on public.market_reports to anon, authenticated;
create policy "anyone can add a report" on public.market_reports
  for insert to anon, authenticated with check (true);

-- At most 3000 reports per install per hour: a full scan of a big list is a few
-- hundred pieces; more than that is not a player turning pages.
create function community_private.limit_market_reports() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.market_reports
      where install = new.install and created_at > now() - interval '1 hour') >= 3000 then
    raise exception 'too many market reports this hour' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function community_private.limit_market_reports() from public;
create trigger market_reports_limit before insert on public.market_reports
  for each row execute function community_private.limit_market_reports();

-- One price per server and piece, what the app reads.
--   kamas: median of each install's lowest report within 24 h of the newest one,
--          so one wrong or fake report does not set the price when others saw it;
--   seen_at: the newest report; installs: how many installs saw it in that window;
--   sockets / sublimation: those of the newest report at that price or below.
create table public.market_latest (
  server text not null,
  item_id integer not null,
  kamas bigint not null,
  sockets smallint[] not null,
  sublimation boolean not null,
  seen_at timestamptz not null,
  installs integer not null,
  primary key (server, item_id)
);
alter table public.market_latest enable row level security;
revoke all on public.market_latest from anon, authenticated;
grant select on public.market_latest to anon, authenticated;
create policy "anyone can read the prices" on public.market_latest
  for select to anon, authenticated using (true);

create function community_private.refresh_market_latest() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.market_latest where true;
  with newest as (
    select server, item_id, max(seen_at) as seen_at
    from public.market_reports
    where seen_at > now() - interval '30 days'
    group by server, item_id
  ), per_install as (
    select r.server, r.item_id, r.install, min(r.kamas) as kamas
    from public.market_reports r
    join newest n using (server, item_id)
    where r.seen_at > n.seen_at - interval '24 hours'
    group by r.server, r.item_id, r.install
  ), priced as (
    select server, item_id,
      percentile_disc(0.5) within group (order by kamas) as kamas,
      count(*) as installs
    from per_install
    group by server, item_id
  )
  insert into public.market_latest (server, item_id, kamas, sockets, sublimation, seen_at, installs)
  select p.server, p.item_id, p.kamas, o.sockets, o.sublimation, n.seen_at, p.installs
  from priced p
  join newest n using (server, item_id)
  cross join lateral (
    select r.sockets, r.sublimation from public.market_reports r
    where r.server = p.server and r.item_id = p.item_id
      and r.seen_at > n.seen_at - interval '24 hours'
    order by abs(r.kamas - p.kamas) asc, r.seen_at desc limit 1
  ) o;
  -- Reports older than 30 days no longer count for anything.
  delete from public.market_reports where seen_at < now() - interval '30 days';
end $$;
revoke all on function community_private.refresh_market_latest() from public;

select cron.schedule('market-latest', '*/10 * * * *', 'select community_private.refresh_market_latest()');

commit;
