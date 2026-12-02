create table if not exists public.boli_group_post_reactions (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.boli_group_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction_type text not null default 'like' check (reaction_type in ('like')),
 created_at timestamptz not null default now(),
 unique(post_id,user_id)
);
create table if not exists public.boli_group_post_comments (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.boli_group_posts(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 body text not null check (char_length(body) between 1 and 2000),
 created_at timestamptz not null default now()
);
create table if not exists public.boli_group_post_shares (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.boli_group_posts(id) on delete cascade,
 shared_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.boli_group_post_reactions enable row level security;
alter table public.boli_group_post_comments enable row level security;
alter table public.boli_group_post_shares enable row level security;
drop policy if exists "Group members read post reactions" on public.boli_group_post_reactions;
create policy "Group members read post reactions" on public.boli_group_post_reactions for select to authenticated using (exists(select 1 from public.boli_group_posts p join public.boli_group_members m on m.group_id=p.group_id where p.id=post_id and m.user_id=(select auth.uid())));
drop policy if exists "Members react to group posts" on public.boli_group_post_reactions;
create policy "Members react to group posts" on public.boli_group_post_reactions for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.boli_group_posts p join public.boli_group_members m on m.group_id=p.group_id where p.id=post_id and m.user_id=(select auth.uid())));
drop policy if exists "Members remove own post reactions" on public.boli_group_post_reactions;
create policy "Members remove own post reactions" on public.boli_group_post_reactions for delete to authenticated using (user_id=(select auth.uid()));
drop policy if exists "Group members read post comments" on public.boli_group_post_comments;
create policy "Group members read post comments" on public.boli_group_post_comments for select to authenticated using (exists(select 1 from public.boli_group_posts p join public.boli_group_members m on m.group_id=p.group_id where p.id=post_id and m.user_id=(select auth.uid())));
drop policy if exists "Members comment on group posts" on public.boli_group_post_comments;
create policy "Members comment on group posts" on public.boli_group_post_comments for insert to authenticated with check (author_id=(select auth.uid()) and exists(select 1 from public.boli_group_posts p join public.boli_group_members m on m.group_id=p.group_id where p.id=post_id and m.user_id=(select auth.uid())));
drop policy if exists "Authors delete own group post comments" on public.boli_group_post_comments;
create policy "Authors delete own group post comments" on public.boli_group_post_comments for delete to authenticated using (author_id=(select auth.uid()));
drop policy if exists "Group members read post shares" on public.boli_group_post_shares;
create policy "Group members read post shares" on public.boli_group_post_shares for select to authenticated using (exists(select 1 from public.boli_group_posts p join public.boli_group_members m on m.group_id=p.group_id where p.id=post_id and m.user_id=(select auth.uid())));
drop policy if exists "Members share group posts" on public.boli_group_post_shares;
create policy "Members share group posts" on public.boli_group_post_shares for insert to authenticated with check (shared_by=(select auth.uid()) and exists(select 1 from public.boli_group_posts p join public.boli_group_members m on m.group_id=p.group_id where p.id=post_id and m.user_id=(select auth.uid())));
create table if not exists public.boli_reel_shares (
 id uuid primary key default gen_random_uuid(),
 reel_id uuid not null references public.boli_reels(id) on delete cascade,
 shared_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.boli_reel_shares enable row level security;
drop policy if exists "BOLI reel shares visible to members" on public.boli_reel_shares;
create policy "BOLI reel shares visible to members" on public.boli_reel_shares for select to authenticated using (true);
drop policy if exists "Members share BOLI reels" on public.boli_reel_shares;
create policy "Members share BOLI reels" on public.boli_reel_shares for insert to authenticated with check (shared_by=(select auth.uid()));
grant select,insert,delete on public.boli_group_post_reactions to authenticated;
grant select,insert,delete on public.boli_group_post_comments to authenticated;
grant select,insert on public.boli_group_post_shares to authenticated;
grant select,insert on public.boli_reel_shares to authenticated;
