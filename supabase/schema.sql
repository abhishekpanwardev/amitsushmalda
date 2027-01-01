create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (trim(name) <> ''),
  nif text, niss text, extra text,
  created_at timestamptz default now()
);
create table if not exists entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  date date not null default current_date,
  description text,
  debit numeric(12,2) not null default 0 check (debit >= 0),
  credit numeric(12,2) not null default 0 check (credit >= 0),
  created_at timestamptz default now()
);

alter table entries add column if not exists days integer check (days >= 0);

alter table entries add column if not exists method text, add column if not exists account text,
  add column if not exists holder text, add column if not exists txn_id text;

alter table clients enable row level security;
alter table entries enable row level security;

create table if not exists members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null,
  role text not null check (role in ('editor','viewer'))
);
alter table members enable row level security;

create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select case when auth.jwt()->>'email' = 'amitkumar.grak@gmail.com' then 'admin'
  else (select role from members where user_id = auth.uid()) end
$$;

drop policy if exists master_clients on clients;
drop policy if exists master_entries on entries;
drop policy if exists own_row on members;
create policy own_row on members for select to authenticated using (user_id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['clients','entries'] loop
    execute format('drop policy if exists see on %I', t);
    execute format('drop policy if exists change on %I', t);
    execute format('create policy see on %I for select to authenticated using (my_role() is not null)', t);
    execute format('create policy change on %I for all to authenticated using (my_role() in (''admin'',''editor'')) with check (my_role() in (''admin'',''editor''))', t);
  end loop;
end $$;

create or replace view client_totals with (security_invoker = true) as
  select c.*, coalesce(sum(e.debit),0) as debit, coalesce(sum(e.credit),0) as credit
  from clients c left join entries e on e.client_id = c.id
  group by c.id;

create or replace view monthly_totals with (security_invoker = true) as
  select to_char(date,'YYYY-MM') as month, sum(debit) as debit, sum(credit) as credit
  from entries group by 1;

grant select, insert, update, delete on clients, entries to authenticated;
grant select on members, client_totals, monthly_totals to authenticated;
grant all on clients, entries, members, client_totals, monthly_totals to service_role;
