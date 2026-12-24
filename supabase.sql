create table app_data(user_id uuid primary key default auth.uid() references auth.users on delete cascade,
 data jsonb not null, rev bigint not null default 1, updated_at timestamptz default now());
alter table app_data enable row level security;
create policy own on app_data for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- API keys: কোনো policy নেই, তাই browser থেকে সরাসরি পড়া যায় না
create table api_keys(user_id uuid references auth.users on delete cascade, provider text, api_key text not null,
 secret text, updated_at timestamptz default now(), primary key(user_id,provider));
alter table api_keys enable row level security;
create function set_api_key(p text,k text,s text) returns void language sql security definer set search_path=public as
$$insert into api_keys(user_id,provider,api_key,secret) values(auth.uid(),p,k,s)
 on conflict(user_id,provider) do update set api_key=k,secret=s,updated_at=now()$$;
create function my_api_keys() returns table(provider text,hint text) language sql security definer set search_path=public as
$$select provider,'••••'||right(api_key,4) from api_keys where user_id=auth.uid()$$;
revoke execute on function set_api_key,my_api_keys from public,anon;
grant execute on function set_api_key,my_api_keys to authenticated;
