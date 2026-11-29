create table if not exists public.boli_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 70),
  description text,
  atoll text,
  island text,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.boli_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.boli_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  unique(group_id,user_id)
);
create table if not exists public.boli_group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.boli_groups(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);
create table if not exists public.boli_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text,
  media_path text,
  media_type text check (media_type in ('image','video')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  check (body is not null or media_path is not null)
);
create index if not exists boli_group_members_user_idx on public.boli_group_members(user_id,group_id);
create index if not exists boli_group_posts_group_created_idx on public.boli_group_posts(group_id,created_at desc);
create index if not exists boli_stories_expiry_idx on public.boli_stories(expires_at desc);
alter table public.boli_groups enable row level security;
alter table public.boli_group_members enable row level security;
alter table public.boli_group_posts enable row level security;
alter table public.boli_stories enable row level security;
drop policy if exists "BOLI groups visible to signed in members" on public.boli_groups;
create policy "BOLI groups visible to signed in members" on public.boli_groups for select to authenticated using (true);
drop policy if exists "Members create BOLI groups" on public.boli_groups;
create policy "Members create BOLI groups" on public.boli_groups for insert to authenticated with check (created_by = auth.uid());
drop policy if exists "Group creators update their groups" on public.boli_groups;
create policy "Group creators update their groups" on public.boli_groups for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists "Group creators delete their groups" on public.boli_groups;
create policy "Group creators delete their groups" on public.boli_groups for delete to authenticated using (created_by = auth.uid());
drop policy if exists "Members read group memberships" on public.boli_group_members;
create policy "Members read group memberships" on public.boli_group_members for select to authenticated using (true);
drop policy if exists "Members join public BOLI groups" on public.boli_group_members;
create policy "Members join public BOLI groups" on public.boli_group_members for insert to authenticated with check (
  user_id = auth.uid() and (role = 'member' or exists (select 1 from public.boli_groups g where g.id = group_id and g.created_by = auth.uid()))
);
drop policy if exists "Members leave BOLI groups" on public.boli_group_members;
create policy "Members leave BOLI groups" on public.boli_group_members for delete to authenticated using (user_id = auth.uid() and role <> 'admin');
drop policy if exists "Group members read posts" on public.boli_group_posts;
create policy "Group members read posts" on public.boli_group_posts for select to authenticated using (
  exists (select 1 from public.boli_group_members m where m.group_id = boli_group_posts.group_id and m.user_id = auth.uid())
);
drop policy if exists "Group members create posts" on public.boli_group_posts;
create policy "Group members create posts" on public.boli_group_posts for insert to authenticated with check (
  author_id = auth.uid() and exists (select 1 from public.boli_group_members m where m.group_id = boli_group_posts.group_id and m.user_id = auth.uid())
);
drop policy if exists "Authors delete their group posts" on public.boli_group_posts;
create policy "Authors delete their group posts" on public.boli_group_posts for delete to authenticated using (author_id = auth.uid());
drop policy if exists "Members read active BOLI stories" on public.boli_stories;
create policy "Members read active BOLI stories" on public.boli_stories for select to authenticated using (expires_at > now());
drop policy if exists "Members publish own BOLI stories" on public.boli_stories;
create policy "Members publish own BOLI stories" on public.boli_stories for insert to authenticated with check (user_id = auth.uid() and (media_path is null or (storage.foldername(media_path))[1] = auth.uid()::text) and expires_at <= now() + interval '24 hours' and expires_at > now());
drop policy if exists "Members delete own BOLI stories" on public.boli_stories;
create policy "Members delete own BOLI stories" on public.boli_stories for delete to authenticated using (user_id = auth.uid());

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('boli-stories','boli-stories',false,20971520,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=false,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "BOLI story media is publicly readable" on storage.objects;
create policy "Members read active BOLI story media" on storage.objects for select to authenticated using (
  bucket_id='boli-stories' and (
    (storage.foldername(name))[1]=auth.uid()::text
    or exists (select 1 from public.boli_stories s where s.media_path=name and s.expires_at>now())
  )
);
drop policy if exists "Members upload their own BOLI story media" on storage.objects;
create policy "Members upload their own BOLI story media" on storage.objects for insert to authenticated with check (bucket_id='boli-stories' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Members delete their own BOLI story media" on storage.objects;
create policy "Members delete their own BOLI story media" on storage.objects for delete to authenticated using (bucket_id='boli-stories' and (storage.foldername(name))[1]=auth.uid()::text);

drop policy if exists "Visible BOLI story authors are readable" on public.boli_profiles;
create policy "Visible BOLI story authors are readable" on public.boli_profiles for select to authenticated using (
  exists (select 1 from public.boli_stories s where s.user_id = boli_profiles.user_id and s.expires_at > now())
);
