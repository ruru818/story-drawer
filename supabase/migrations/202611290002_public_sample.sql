-- A single, immutable index of the pinned public edition. Author-owned manuscripts
-- and conversations continue to live behind the policies of the author workspace.
create schema if not exists sd_private;
revoke all on schema sd_private from public, anon, authenticated;

create table sd_private.lucky_sample (
  singleton boolean primary key default true check (singleton),
  seed_token uuid default gen_random_uuid(),
  lease uuid,
  lease_until timestamptz,
  source text,
  layout jsonb not null,
  indexed smallint not null default 0 check (indexed in (0,19)),
  check ((indexed = 0) = (source is null))
);
create table sd_private.lucky_chunks (
  ordinal smallint primary key check (ordinal between 0 and 18),
  embedding extensions.vector(1536) not null
);
revoke all on sd_private.lucky_sample, sd_private.lucky_chunks from public, anon, authenticated;
insert into sd_private.lucky_sample(layout) values ('[[0,263,0],[263,508,0],[508,773,0],[773,1032,0],[1032,1312,0],[1312,1597,0],[1597,1773,0],[1773,2108,0],[2108,2449,0],[2449,2819,0],[2819,3032,0],[3032,3307,0],[3307,3601,0],[3601,3879,0],[3879,4096,0],[4096,4375,0],[4375,4612,0],[4612,4803,0],[4803,5085,0]]'::jsonb);

create function public.sd_lucky_sample_status() returns integer
language sql stable security definer set search_path = '' as $$
  select indexed::integer from sd_private.lucky_sample where singleton;
$$;

-- The one-time token can only issue a lease for publishing this specific edition.
-- Deployment reads it as the database owner and supplies it to the Render server.
create function public.sd_claim_lucky_sample(p_token uuid, p_lease uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare s sd_private.lucky_sample;
begin
  select * into strict s from sd_private.lucky_sample where singleton for update;
  if s.indexed=19 then return 'ready'; end if;
  if p_token is null or p_token is distinct from s.seed_token or p_lease is null then
    raise insufficient_privilege;
  end if;
  if s.lease_until > clock_timestamp() then return 'busy'; end if;
  update sd_private.lucky_sample set lease=p_lease, lease_until=clock_timestamp()+interval '4 minutes' where singleton;
  return 'claimed';
end $$;

create function public.sd_store_lucky_sample(p_lease uuid, p_source text, p_layout jsonb, p_vectors jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare s sd_private.lucky_sample;
begin
  select * into strict s from sd_private.lucky_sample where singleton for update;
  if p_lease is null or p_lease is distinct from s.lease or s.indexed=19 then
    raise insufficient_privilege;
  end if;
  if encode(sha256(convert_to(p_source,'UTF8')),'hex') is distinct from
        '11f11827e26d63348f65a4e3c8e5cbe9032cf1a2788d831ce322867da38b2efa'
      or p_layout is distinct from s.layout
      or jsonb_typeof(p_vectors) is distinct from 'array' or jsonb_array_length(p_vectors) <> 19 then
    raise exception 'public edition mismatch';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_vectors) as v
    where case when jsonb_typeof(v)='array' then jsonb_array_length(v)<>1536 else true end
  ) then
    raise exception 'incomplete public embedding';
  end if;
  for i in 0..18 loop
    insert into sd_private.lucky_chunks(ordinal,embedding) values(i,(p_vectors->>i)::extensions.vector(1536));
  end loop;
  if exists (select 1 from sd_private.lucky_chunks where extensions.vector_norm(embedding)=0) then
    raise exception 'invalid public embedding';
  end if;
  update sd_private.lucky_sample set source=p_source,indexed=19,seed_token=null,lease=null,lease_until=null where singleton;
  return 19;
end $$;

create function public.sd_attach_lucky_sample(p_book uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare b public.sd_books; s sd_private.lucky_sample;
begin
  select * into strict b from public.sd_books where id=p_book and owner_id=auth.uid() for update;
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

revoke all on function public.sd_lucky_sample_status(), public.sd_claim_lucky_sample(uuid,uuid),
  public.sd_store_lucky_sample(uuid,text,jsonb,jsonb), public.sd_attach_lucky_sample(uuid) from public, anon, authenticated;
grant execute on function public.sd_lucky_sample_status() to anon, authenticated;
grant execute on function public.sd_claim_lucky_sample(uuid,uuid), public.sd_store_lucky_sample(uuid,text,jsonb,jsonb) to anon;
grant execute on function public.sd_attach_lucky_sample(uuid) to authenticated;
