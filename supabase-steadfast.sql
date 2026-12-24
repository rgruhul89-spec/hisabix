create table if not exists sf_orders(user_id uuid references auth.users on delete cascade, cid text, invoice text,
 cod numeric default 0, charge numeric default 0, status text default 'pending', updated_at timestamptz default now(), primary key(user_id,cid));
alter table sf_orders enable row level security;
drop policy if exists own_read on sf_orders;
create policy own_read on sf_orders for select to authenticated using(user_id=auth.uid());
