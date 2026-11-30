-- Only the immutable, publicly distributed half-edition can be searched here.
-- Author-owned works continue to require sd_match_chunks and the author's JWT.
create function public.sd_match_lucky_sample(p_vector extensions.vector(1536), p_limit integer default 30)
returns table(ordinal integer, distance double precision)
language sql stable security definer set search_path = '' as $$
  select c.ordinal::integer, c.embedding operator(extensions.<=>) p_vector as distance
  from sd_private.lucky_chunks c
  where exists (select 1 from sd_private.lucky_sample s where s.singleton and s.indexed=19)
  order by distance, c.ordinal
  limit greatest(1, least(19, p_limit));
$$;
revoke all on function public.sd_match_lucky_sample(extensions.vector, integer) from public;
grant execute on function public.sd_match_lucky_sample(extensions.vector, integer) to anon, authenticated;
