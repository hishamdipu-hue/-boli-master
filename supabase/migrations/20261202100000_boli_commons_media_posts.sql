alter table public.boli_group_posts
  alter column body drop not null;
alter table public.boli_group_posts
  add column if not exists media_path text,
  add column if not exists media_type text;
alter table public.boli_group_posts
  drop constraint if exists boli_group_posts_body_check;
alter table public.boli_group_posts
  add constraint boli_group_posts_content_check
  check ((body is not null and char_length(body) between 1 and 3000) or media_path is not null),
  add constraint boli_group_posts_media_type_check
  check (media_type is null or media_type in ('image','video'));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('boli-community','boli-community',false,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=false,file_size_limit=52428800,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "BOLI community post media upload" on storage.objects;
create policy "BOLI community post media upload" on storage.objects
for insert to authenticated with check (
  bucket_id='boli-community'
  and (storage.foldername(name))[1]=auth.uid()::text
  and (storage.foldername(name))[2]='posts'
);
drop policy if exists "BOLI community post media read" on storage.objects;
create policy "BOLI community post media read" on storage.objects
for select to authenticated using (
  bucket_id='boli-community'
  and exists (
    select 1 from public.boli_group_posts p
    join public.boli_group_members m on m.group_id=p.group_id
    where p.media_path=name and m.user_id=auth.uid()
  )
);
drop policy if exists "BOLI community post media delete" on storage.objects;
create policy "BOLI community post media delete" on storage.objects
for delete to authenticated using (
  bucket_id='boli-community' and (storage.foldername(name))[1]=auth.uid()::text
);
