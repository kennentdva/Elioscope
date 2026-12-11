-- Market reports carry the time the player's PC read the page (`seen_at`). A PC clock a few
-- seconds ahead of the database made `seen_at <= now()` fail, and one bad row rejects the
-- whole page. Times up to 10 minutes ahead are taken as "now"; further ahead is still refused
-- by the check, as a clock that wrong is not a fresh price.
--
-- Pending: the Supabase connection of the agents is read-only; the owner applies it in the
-- SQL editor of `ndqaptldjharlkybiidu`.

begin;

create function community_private.clamp_market_report_time() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.seen_at > now() and new.seen_at <= now() + interval '10 minutes' then
    new.seen_at := now();
  end if;
  return new;
end $$;
revoke all on function community_private.clamp_market_report_time() from public;

-- Before-insert triggers run in name order and the check runs after all of them.
create trigger market_reports_clamp_time before insert on public.market_reports
  for each row execute function community_private.clamp_market_report_time();

commit;
