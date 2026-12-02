-- BOLI Phase 5 foundation: creator follows and verified-earnings rankings.
-- Earnings remain sourced from the existing wallet ledger; this migration does not mint or alter BOLI.

create table if not exists public.boli_creator_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint boli_creator_follows_pk primary key (follower_id, creator_id),
  constraint boli_creator_follows_no_self check (follower_id <> creator_id)
);

create index if not exists boli_creator_follows_creator_idx
  on public.boli_creator_follows (creator_id, created_at desc);

alter table public.boli_creator_follows enable row level security;

drop policy if exists "BOLI users can read creator follows" on public.boli_creator_follows;
create policy "BOLI users can read creator follows"
  on public.boli_creator_follows for select to authenticated
  using (follower_id = (select auth.uid()));

drop policy if exists "BOLI users can follow creators" on public.boli_creator_follows;
create policy "BOLI users can follow creators"
  on public.boli_creator_follows for insert to authenticated
  with check (
    follower_id = (select auth.uid())
    and creator_id <> (select auth.uid())
    and exists (
      select 1 from public.boli_profiles p
      where p.user_id = creator_id
        and p.status = 'approved'
    )
  );

drop policy if exists "BOLI users can unfollow creators" on public.boli_creator_follows;
create policy "BOLI users can unfollow creators"
  on public.boli_creator_follows for delete to authenticated
  using (follower_id = (select auth.uid()));

-- Aggregate ledger and follows separately so follower counts cannot multiply earnings.
create or replace view public.boli_creator_rankings
with (security_invoker = false)
as
with earnings as (
  select l.user_id as creator_id,
         coalesce(sum(l.amount) filter (where l.amount > 0 and l.event_type in ('reaction_earned', 'reel_boli_earned')), 0)::bigint as verified_boli_earned
  from public.boli_points_ledger l
  group by l.user_id
),
followers as (
  select f.creator_id, count(*)::bigint as follower_count
  from public.boli_creator_follows f
  group by f.creator_id
)
select
  p.user_id as creator_id,
  p.vessel_name,
  p.avatar_path,
  coalesce(e.verified_boli_earned, 0)::bigint as verified_boli_earned,
  coalesce(f.follower_count, 0)::bigint as follower_count
from public.boli_profiles p
left join earnings e on e.creator_id = p.user_id
left join followers f on f.creator_id = p.user_id
where p.status = 'approved';

grant select on public.boli_creator_rankings to authenticated;
