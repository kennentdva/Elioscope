-- Community data for Elioscope: anonymous and opt-in.
-- The app adds one plain-text line per shared set or group fight
-- (format in apps/web/app/share-format.ts) and reads back only
-- aggregated summaries of groups with at least 5 different installs.
-- Nobody can read, change or delete the raw lines through the API.

begin;

create schema if not exists community_private;
revoke all on schema community_private from public, anon, authenticated;

create table public.shared_lines (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('s', 'f')),
  line text not null check (char_length(line) <= 400),
  -- Random id of the installation, not of a person; lets us limit and dedupe.
  install text not null check (install ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  constraint shared_lines_format check (
    (kind = 's' and line ~ '^s1\|[0-9]{1,2}\|[mdtshp]{1,6}\|[0-9]{1,3}\|[mfr]\|[0-9]{1,2}:[0-9]{1,7}(,[0-9]{1,2}:[0-9]{1,7}){3,14}\|[0-3]{0,4}$')
    or (kind = 'f' and line ~ '^f1\|[0-9]{1,3}\|[0-9]{1,2}\|[01]\|[0-9]{1,3}\|[^|,]{0,48}\|[0-9]{1,2}:[0-9]{1,3}:[0-9]{1,3}(,[0-9]{1,2}:[0-9]{1,3}:[0-9]{1,3}){1,5}$')
  ),
  unique (install, line)
);
create index shared_lines_created_at on public.shared_lines (created_at);
create index shared_lines_install_day on public.shared_lines (install, created_at);

alter table public.shared_lines enable row level security;
revoke all on public.shared_lines from anon, authenticated;
grant insert (kind, line, install) on public.shared_lines to anon, authenticated;
create policy "anyone can add a line" on public.shared_lines
  for insert to anon, authenticated with check (true);

-- At most 40 lines per install per day. Runs as the table owner to count
-- rows the caller can't read; lives in a schema the API doesn't expose.
create function community_private.limit_lines() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.shared_lines
      where install = new.install and created_at > now() - interval '1 day') >= 40 then
    raise exception 'too many lines today' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function community_private.limit_lines() from public;
create trigger shared_lines_limit before insert on public.shared_lines
  for each row execute function community_private.limit_lines();

create table public.community_summary (
  key text primary key,
  body jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.community_summary enable row level security;
revoke all on public.community_summary from anon, authenticated;
grant select on public.community_summary to anon, authenticated;
create policy "anyone can read the summary" on public.community_summary
  for select to anon, authenticated using (true);

-- Rebuilds the summaries from the last 120 days.
--   sets:<class>:<role code or *>:<level band>  -> {sets, players, slots: {slot: [[item, share], …top 3]}}
--   comp:<level band>:<class.class.…>           -> {fights, players, win_rate, minutes}
-- Sets forged by the engine and left untouched (source f) are left out:
-- the point is what players really wear.
create function community_private.refresh_summary() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.community_summary where true;

  with sets as (
    select install,
      split_part(line, '|', 2)::int as job,
      split_part(line, '|', 3) || '*' as roles,
      (split_part(line, '|', 4)::int / 20) * 20 as band,
      split_part(line, '|', 6) as pieces
    from public.shared_lines
    where kind = 's' and split_part(line, '|', 5) <> 'f' and created_at > now() - interval '120 days'
  ), by_role as (
    select s.install, s.job, s.band, s.pieces, r as role
    from sets s, regexp_split_to_table(s.roles, '') as r
  ), groups as (
    select job, role, band, count(*) as sets, count(distinct install) as players
    from by_role group by job, role, band
    having count(distinct install) >= 5
  ), pieces as (
    select b.job, b.role, b.band, split_part(p, ':', 1)::int as slot, split_part(p, ':', 2)::int as item,
      count(distinct b.install) as players
    from by_role b, regexp_split_to_table(b.pieces, ',') as p
    group by 1, 2, 3, 4, 5
  ), ranked as (
    select p.*, row_number() over (partition by job, role, band, slot order by players desc, item) as n
    from pieces p
  )
  insert into public.community_summary (key, body)
  select format('sets:%s:%s:%s', g.job, g.role, g.band),
    jsonb_build_object('sets', g.sets, 'players', g.players, 'slots', coalesce((
      select jsonb_object_agg(t.slot, t.top) from (
        select r.slot, jsonb_agg(jsonb_build_array(r.item, round(r.players::numeric / g.players, 2)) order by r.n) as top
        from ranked r
        where r.job = g.job and r.role = g.role and r.band = g.band and r.n <= 3
        group by r.slot) t), '{}'::jsonb))
  from groups g;

  with fights as (
    select install,
      (split_part(line, '|', 2)::int / 20) * 20 as band,
      split_part(line, '|', 4) = '1' as won,
      split_part(line, '|', 5)::int as minutes,
      (select string_agg(x.j, '.' order by x.j::int)
       from (select split_part(m, ':', 1) as j from regexp_split_to_table(split_part(line, '|', 7), ',') as m) x) as comp
    from public.shared_lines
    where kind = 'f' and created_at > now() - interval '120 days'
  )
  insert into public.community_summary (key, body)
  select format('comp:%s:%s', band, comp),
    jsonb_build_object('fights', count(*), 'players', count(distinct install),
      'win_rate', round(avg(won::int), 2),
      'minutes', percentile_cont(0.5) within group (order by minutes))
  from fights
  group by band, comp
  having count(distinct install) >= 5;

  insert into public.community_summary (key, body) values ('meta', jsonb_build_object('refreshed', now()));
end $$;
revoke all on function community_private.refresh_summary() from public;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('community-summary', '17 * * * *', 'select community_private.refresh_summary()');

commit;
