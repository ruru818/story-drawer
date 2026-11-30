-- All author-owned access requires both a Google identity and an OAuth login
-- on the signed Supabase session. Linking Google alone does not confer access
-- on a password session. The original owner UUID and manuscripts are retained.
create function public.sd_google_author_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
    and ((select auth.jwt())->'amr') @> '[{"method":"oauth"}]'::jsonb
    and exists (select 1 from auth.identities i where i.user_id=u.id and i.provider='google')
    and not exists (select 1 from auth.identities i where i.user_id=u.id
                    and i.provider not in ('google','email','phone'));
$$;
revoke all on function public.sd_google_author_id() from public, anon;
grant execute on function public.sd_google_author_id() to authenticated;

-- Existing policies on the other author tables already check access to sd_books.
create policy google_author on public.sd_books as restrictive for select to authenticated
  using (owner_id = (select public.sd_google_author_id()));

-- SECURITY DEFINER RPCs must check the same session themselves.

create or replace function public.sd_begin_book(p_title text, p_source text, p_hash text, p_layout jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if public.sd_google_author_id() is null then raise insufficient_privilege; end if;
  insert into public.sd_books(owner_id,title,source,content_hash,layout,chunk_count)
    values(public.sd_google_author_id(),p_title,p_source,p_hash,p_layout,jsonb_array_length(p_layout))
    on conflict (owner_id,content_hash) do nothing returning id into result;
  if result is null then
    select id into strict result from public.sd_books
      where owner_id=public.sd_google_author_id() and content_hash=p_hash and source=p_source and layout=p_layout;
  end if;
  return result;
end $$;

create or replace function public.sd_claim_batch(p_book uuid, p_lease uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare b public.sd_books;
begin
  select * into strict b from public.sd_books where id=p_book and owner_id=public.sd_google_author_id() for update;
  if b.indexed=b.chunk_count then return b.indexed; end if;
  if b.lease_until > clock_timestamp() then return -1; end if;
  update public.sd_books set lease=p_lease, lease_until=clock_timestamp()+interval '2 minutes' where id=b.id;
  return b.indexed;
end $$;

create or replace function public.sd_release_batch(p_book uuid, p_lease uuid)
returns void language sql security definer set search_path = '' as $$
  update public.sd_books set lease=null, lease_until=null
    where id=p_book and owner_id=public.sd_google_author_id() and lease=p_lease;
$$;

create or replace function public.sd_store_batch(p_book uuid, p_lease uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare b public.sd_books; r jsonb; first_pos integer; last_pos integer;
begin
  select * into strict b from public.sd_books where id=p_book and owner_id=public.sd_google_author_id() for update;
  if b.lease is null or b.lease is distinct from p_lease or jsonb_typeof(p_rows) is distinct from 'array'
      or jsonb_array_length(p_rows) not between 1 and 32 then raise exception 'invalid batch'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    first_pos := (r->>'start_pos')::integer; last_pos := (r->>'end_pos')::integer;
    if b.layout->b.indexed is distinct from jsonb_build_array(first_pos,last_pos,(r->>'section')::integer)
        or b.indexed <> (r->>'ordinal')::integer or first_pos <> b.next_offset or last_pos > length(b.source)
        then raise exception 'invalid range'; end if;
    insert into public.sd_chunks values(b.id,b.indexed,first_pos,last_pos,(r->>'section')::integer,
                                       (r->>'embedding')::extensions.vector(1536));
    b.indexed := b.indexed + 1; b.next_offset := last_pos;
  end loop;
  if b.indexed=b.chunk_count and b.next_offset <> length(b.source) then raise exception 'incomplete source'; end if;
  update public.sd_books set indexed=b.indexed,next_offset=b.next_offset,lease=null,lease_until=null where id=b.id;
  return b.indexed;
end $$;

create or replace function public.sd_attach_lucky_sample(p_book uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare b public.sd_books; s sd_private.lucky_sample;
begin
  select * into strict b from public.sd_books where id=p_book and owner_id=public.sd_google_author_id() for update;
  select * into strict s from sd_private.lucky_sample where singleton;
  if s.indexed=0 then return 0; end if;
  if b.source is distinct from s.source or b.layout is distinct from s.layout or
      b.embedding_model <> 'text-embedding-3-large' or b.recipe <> 'group400-v1' then
    raise exception 'book is not the indexed public edition';
  end if;
  if b.indexed=b.chunk_count then return b.indexed; end if;
  insert into public.sd_chunks(book_id,ordinal,start_pos,end_pos,section,embedding)
    select b.id, c.ordinal, (s.layout->c.ordinal::integer->>0)::integer, (s.layout->c.ordinal::integer->>1)::integer,
      (s.layout->c.ordinal::integer->>2)::integer, c.embedding from sd_private.lucky_chunks c
    on conflict (book_id,ordinal) do update set start_pos=excluded.start_pos,end_pos=excluded.end_pos,
      section=excluded.section,embedding=excluded.embedding;
  update public.sd_books set indexed=b.chunk_count,next_offset=length(b.source),lease=null,lease_until=null where id=b.id;
  return b.chunk_count;
end $$;
