-- BOLI Phase 4: private real-time chat and voice messages
alter table public.boli_messages
  add column if not exists message_type text not null default 'text',
  add column if not exists media_path text,
  add column if not exists duration_seconds integer;

alter table public.boli_messages drop constraint if exists boli_messages_message_type_check;
alter table public.boli_messages add constraint boli_messages_message_type_check check (message_type in ('text','voice'));
alter table public.boli_messages drop constraint if exists boli_messages_voice_payload_check;
alter table public.boli_messages add constraint boli_messages_voice_payload_check check (
  (message_type='text' and media_path is null and duration_seconds is null and char_length(btrim(body)) between 1 and 2000)
  or
  (message_type='voice' and media_path is not null and duration_seconds is not null and duration_seconds between 1 and 180 and char_length(btrim(body)) between 1 and 80)
);

drop policy if exists "approved friends can send messages" on public.boli_messages;
create policy "approved friends can send messages"
on public.boli_messages for insert to authenticated
with check (
  sender_id=(select auth.uid())
  and sender_id<>recipient_id
  and exists (
    select 1 from public.boli_friend_requests f
    where f.status='accepted'
      and ((f.sender_id=boli_messages.sender_id and f.receiver_id=boli_messages.recipient_id)
        or (f.sender_id=boli_messages.recipient_id and f.receiver_id=boli_messages.sender_id))
  )
  and (
    (message_type='text' and media_path is null and duration_seconds is null and char_length(btrim(body)) between 1 and 2000)
    or
    (message_type='voice' and media_path is not null and duration_seconds between 1 and 180 and char_length(btrim(body)) between 1 and 80)
  )
);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('boli-voice-messages','boli-voice-messages',false,10485760,array['audio/webm','audio/ogg','audio/mp4'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['audio/webm','audio/ogg','audio/mp4'];

drop policy if exists "BOLI friends upload voice messages" on storage.objects;
create policy "BOLI friends upload voice messages"
on storage.objects for insert to authenticated
with check (
  bucket_id='boli-voice-messages'
  and split_part(name,'/',1)=(select auth.uid())::text
  and exists (
    select 1 from public.boli_friend_requests f
    where f.status='accepted'
      and (
        (f.sender_id=(select auth.uid()) and f.receiver_id::text=split_part(name,'/',2))
        or (f.receiver_id=(select auth.uid()) and f.sender_id::text=split_part(name,'/',2))
      )
  )
);

drop policy if exists "BOLI friends read voice messages" on storage.objects;
create policy "BOLI friends read voice messages"
on storage.objects for select to authenticated
using (
  bucket_id='boli-voice-messages'
  and (split_part(name,'/',1)=(select auth.uid())::text or split_part(name,'/',2)=(select auth.uid())::text)
  and exists (
    select 1 from public.boli_friend_requests f
    where f.status='accepted'
      and (
        (f.sender_id::text=split_part(name,'/',1) and f.receiver_id::text=split_part(name,'/',2))
        or (f.receiver_id::text=split_part(name,'/',1) and f.sender_id::text=split_part(name,'/',2))
      )
      and (f.sender_id=(select auth.uid()) or f.receiver_id=(select auth.uid()))
  )
);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='boli_messages') then
    alter publication supabase_realtime add table public.boli_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='boli_notifications') then
    alter publication supabase_realtime add table public.boli_notifications;
  end if;
end $$;

drop policy if exists "BOLI friends can listen to chat presence" on realtime.messages;
create policy "BOLI friends can listen to chat presence"
on realtime.messages for select to authenticated
using (
  extension='presence'
  and split_part(realtime.topic(),':',1)='boli'
  and split_part(realtime.topic(),':',2)='chat'
  and ((select auth.uid())::text=split_part(realtime.topic(),':',3)
    or (select auth.uid())::text=split_part(realtime.topic(),':',4))
  and exists (
    select 1 from public.boli_friend_requests f
    where f.status='accepted'
      and (
        (f.sender_id::text=split_part(realtime.topic(),':',3) and f.receiver_id::text=split_part(realtime.topic(),':',4))
        or (f.receiver_id::text=split_part(realtime.topic(),':',3) and f.sender_id::text=split_part(realtime.topic(),':',4))
      )
      and (f.sender_id=(select auth.uid()) or f.receiver_id=(select auth.uid()))
  )
);

drop policy if exists "BOLI friends can publish chat presence" on realtime.messages;
create policy "BOLI friends can publish chat presence"
on realtime.messages for insert to authenticated
with check (
  extension='presence'
  and split_part(realtime.topic(),':',1)='boli'
  and split_part(realtime.topic(),':',2)='chat'
  and ((select auth.uid())::text=split_part(realtime.topic(),':',3)
    or (select auth.uid())::text=split_part(realtime.topic(),':',4))
  and exists (
    select 1 from public.boli_friend_requests f
    where f.status='accepted'
      and (
        (f.sender_id::text=split_part(realtime.topic(),':',3) and f.receiver_id::text=split_part(realtime.topic(),':',4))
        or (f.receiver_id::text=split_part(realtime.topic(),':',3) and f.sender_id::text=split_part(realtime.topic(),':',4))
      )
      and (f.sender_id=(select auth.uid()) or f.receiver_id=(select auth.uid()))
  )
);
