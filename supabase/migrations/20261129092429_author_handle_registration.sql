create table sd_private.signup_limits (
  bucket timestamptz not null,
  client_key text not null,
  attempts integer not null,
  primary key (bucket, client_key)
);
alter table sd_private.signup_limits enable row level security;
revoke all on sd_private.signup_limits from public, anon, authenticated;

-- Only the account registration function in this project's Edge runtime can
-- reserve a slot. Keep an hourly HMAC of an address, never the raw address.
create function public.sd_reserve_signup(p_client text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare hour_bucket timestamptz := date_trunc('hour', now());
begin
  if p_client is null or p_client !~ '^[0-9a-f]{64}$' then return false; end if;
  perform pg_advisory_xact_lock(719528604);
  delete from sd_private.signup_limits where bucket < hour_bucket;
  if exists (select 1 from sd_private.signup_limits where bucket=hour_bucket
             and ((client_key='all' and attempts>=80) or (client_key=p_client and attempts>=10))) then
    return false;
  end if;
  insert into sd_private.signup_limits as q values (hour_bucket,'all',1),(hour_bucket,p_client,1)
    on conflict (bucket,client_key) do update set attempts=q.attempts+1;
  return true;
end $$;
revoke all on function public.sd_reserve_signup(text) from public, anon, authenticated;
grant execute on function public.sd_reserve_signup(text) to service_role;
