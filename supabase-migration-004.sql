-- Migration 004: daily push reminders
-- Run this in the Supabase SQL editor

-- One row per device/browser a player has turned reminders on for.
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  remind_time time not null        -- Eastern Time, on a 5-minute boundary (matches the cron)
    check (extract(minute from remind_time)::int % 5 = 0 and extract(second from remind_time) = 0),
  last_sent_date date,             -- ET date of the last reminder sent
  created_at timestamptz default now()
);

-- No direct anon access: endpoints act as send-tokens, so they must not be
-- readable by anyone with the anon key. The client goes through the
-- security-definer functions below (knowing the endpoint is the proof of
-- ownership); the Netlify function uses the service role key.
alter table push_subscriptions enable row level security;

create or replace function save_push_subscription(
  p_player_id uuid, p_endpoint text, p_p256dh text, p_auth text,
  p_remind_time time
) returns void language sql security definer set search_path = public as $$
  insert into push_subscriptions (player_id, endpoint, p256dh, auth, remind_time)
  values (p_player_id, p_endpoint, p_p256dh, p_auth, p_remind_time)
  on conflict (endpoint) do update set
    player_id = excluded.player_id, p256dh = excluded.p256dh, auth = excluded.auth,
    remind_time = excluded.remind_time, last_sent_date = null;
$$;

create or replace function get_push_subscription(p_endpoint text)
returns table (player_id uuid, remind_time time)
language sql security definer set search_path = public as $$
  select player_id, remind_time from push_subscriptions where endpoint = p_endpoint;
$$;

create or replace function delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint;
$$;

grant execute on function save_push_subscription(uuid, text, text, text, time) to anon;
grant execute on function get_push_subscription(text) to anon;
grant execute on function delete_push_subscription(text) to anon;
