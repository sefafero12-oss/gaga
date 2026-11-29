-- Kaynasalim: basic anonymous matchmaking + Realtime signaling
-- Run this entire file in Supabase Dashboard > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.kaynasalim_queue (
  user_id uuid primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.kaynasalim_matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null,
  user_b uuid not null,
  created_at timestamptz not null default now(),
  constraint kaynasalim_distinct_users check (user_a <> user_b)
);

create index if not exists kaynasalim_queue_created_at_idx
  on public.kaynasalim_queue (created_at);

alter table public.kaynasalim_queue enable row level security;
alter table public.kaynasalim_matches enable row level security;
revoke all on public.kaynasalim_queue from anon, authenticated;
revoke all on public.kaynasalim_matches from anon, authenticated;

create or replace function public.find_or_create_match(p_user_id uuid)
returns table(match_id uuid, peer_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_peer uuid;
  v_match_id uuid;
begin
  -- Serialize queue operations to prevent two clients taking the same person.
  perform pg_advisory_xact_lock(hashtext('kaynasalim_global_match_queue'));

  -- Remove abandoned queue entries and return an existing match for this session.
  delete from public.kaynasalim_queue q
    where q.created_at < now() - interval '3 minutes';

  select m.id,
         case when m.user_a = p_user_id then m.user_b else m.user_a end
    into v_match_id, v_peer
    from public.kaynasalim_matches m
   where m.user_a = p_user_id or m.user_b = p_user_id
   order by m.created_at desc
   limit 1;

  if v_match_id is not null then
    return query select v_match_id, v_peer;
    return;
  end if;

  delete from public.kaynasalim_queue where user_id = p_user_id;

  select q.user_id into v_peer
    from public.kaynasalim_queue q
   where q.user_id <> p_user_id
   order by q.created_at
   limit 1
   for update;

  if v_peer is not null then
    insert into public.kaynasalim_matches(user_a, user_b)
    values (p_user_id, v_peer)
    returning id into v_match_id;

    delete from public.kaynasalim_queue where user_id = v_peer;
    return query select v_match_id, v_peer;
  else
    insert into public.kaynasalim_queue(user_id, created_at)
    values (p_user_id, now())
    on conflict (user_id) do update set created_at = excluded.created_at;
  end if;
end;
$$;

create or replace function public.leave_match_queue(p_user_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.kaynasalim_queue where user_id = p_user_id;
$$;

revoke all on function public.find_or_create_match(uuid) from public;
revoke all on function public.leave_match_queue(uuid) from public;
grant execute on function public.find_or_create_match(uuid) to anon, authenticated;
grant execute on function public.leave_match_queue(uuid) to anon, authenticated;
