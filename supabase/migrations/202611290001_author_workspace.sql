create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.sd_books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 160),
  source text not null check (octet_length(source) between 1 and 2097152),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  layout jsonb not null,
  chunk_count integer not null check (chunk_count between 1 and 16000),
  indexed integer not null default 0 check (indexed between 0 and chunk_count),
  next_offset integer not null default 0,
  lease uuid,
  lease_until timestamptz,
  embedding_model text not null default 'text-embedding-3-large',
  recipe text not null default 'group400-v1',
  created_at timestamptz not null default now(),
  unique (owner_id, content_hash)
);
create table public.sd_chunks (
  book_id uuid not null references public.sd_books on delete cascade,
  ordinal integer not null,
  start_pos integer not null,
  end_pos integer not null check (end_pos > start_pos),
  section integer not null,
  embedding extensions.vector(1536) not null,
  primary key (book_id, ordinal)
);
create table public.sd_analysis (
  book_id uuid not null references public.sd_books on delete cascade,
  ordinal integer not null,
  result jsonb not null,
  primary key (book_id, ordinal),
  foreign key (book_id, ordinal) references public.sd_chunks on delete cascade
);
create table public.sd_turns (
  id uuid primary key,
  book_id uuid not null references public.sd_books on delete cascade,
  question text not null,
  answer text not null,
  citations jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index sd_turns_book_time on public.sd_turns (book_id, created_at);

alter table public.sd_books enable row level security;
create policy author_books on public.sd_books for select to authenticated using (owner_id = (select auth.uid()));
alter table public.sd_chunks enable row level security;
create policy author_chunks on public.sd_chunks for select to authenticated using
  (book_id in (select id from public.sd_books where owner_id = (select auth.uid())));
alter table public.sd_analysis enable row level security;
create policy author_analysis on public.sd_analysis to authenticated using
  (book_id in (select id from public.sd_books where owner_id = (select auth.uid())))
  with check (book_id in (select id from public.sd_books where owner_id = (select auth.uid())));
alter table public.sd_turns enable row level security;
create policy author_turns on public.sd_turns to authenticated using
  (book_id in (select id from public.sd_books where owner_id = (select auth.uid())))
  with check (book_id in (select id from public.sd_books where owner_id = (select auth.uid())));

revoke all on public.sd_books, public.sd_chunks, public.sd_analysis, public.sd_turns from public, anon, authenticated;
grant select on public.sd_books, public.sd_chunks, public.sd_analysis, public.sd_turns to authenticated;
grant insert on public.sd_analysis, public.sd_turns to authenticated;
grant usage on schema extensions to authenticated;

-- Serialize a batch and keep its vector rows and cursor in one transaction. Every
-- definer function explicitly binds its operation to the user from the signed JWT.
create function public.sd_begin_book(p_title text, p_source text, p_hash text, p_layout jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  insert into public.sd_books(owner_id,title,source,content_hash,layout,chunk_count)
    values(auth.uid(),p_title,p_source,p_hash,p_layout,jsonb_array_length(p_layout))
    on conflict (owner_id,content_hash) do nothing returning id into result;
  if result is null then
    select id into strict result from public.sd_books
      where owner_id=auth.uid() and content_hash=p_hash and source=p_source and layout=p_layout;
  end if;
  return result;
end $$;

create function public.sd_claim_batch(p_book uuid, p_lease uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare b public.sd_books;
begin
  select * into strict b from public.sd_books where id=p_book and owner_id=auth.uid() for update;
  if b.indexed=b.chunk_count then return b.indexed; end if;
  if b.lease_until > clock_timestamp() then return -1; end if;
  update public.sd_books set lease=p_lease, lease_until=clock_timestamp()+interval '2 minutes' where id=b.id;
  return b.indexed;
end $$;

create function public.sd_release_batch(p_book uuid, p_lease uuid)
returns void language sql security definer set search_path = '' as $$
  update public.sd_books set lease=null, lease_until=null
    where id=p_book and owner_id=auth.uid() and lease=p_lease;
$$;

create function public.sd_store_batch(p_book uuid, p_lease uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare b public.sd_books; r jsonb; first_pos integer; last_pos integer;
begin
  select * into strict b from public.sd_books where id=p_book and owner_id=auth.uid() for update;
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

create function public.sd_match_chunks(p_book uuid, p_vector extensions.vector(1536), p_limit integer default 12)
returns table(ordinal integer, distance double precision)
language sql stable security invoker set search_path = '' as $$
  select c.ordinal, c.embedding operator(extensions.<=>) p_vector as distance
    from public.sd_chunks c join public.sd_books b on b.id=c.book_id
    where c.book_id=p_book and b.owner_id=(select auth.uid()) and b.indexed=b.chunk_count
    order by distance, c.ordinal limit greatest(1,least(48,p_limit));
$$;

revoke all on function public.sd_begin_book(text,text,text,jsonb), public.sd_claim_batch(uuid,uuid),
  public.sd_release_batch(uuid,uuid), public.sd_store_batch(uuid,uuid,jsonb),
  public.sd_match_chunks(uuid,extensions.vector,integer) from public, anon;
grant execute on function public.sd_begin_book(text,text,text,jsonb), public.sd_claim_batch(uuid,uuid),
  public.sd_release_batch(uuid,uuid), public.sd_store_batch(uuid,uuid,jsonb),
  public.sd_match_chunks(uuid,extensions.vector,integer) to authenticated;
