-- Run once in Supabase SQL Editor (after schema.sql)
create table if not exists employees (
  id uuid primary key default gen_random_uuid(),
  name text not null, work text not null,
  joined_on date not null, left_on date,
  salaries jsonb not null,
  phone text, notes text
);
create table if not exists salary_payments (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  date date not null,
  amount_inr numeric(12,2) not null check (amount_inr > 0),
  amount_eur numeric(12,2),
  method text, txn_id text
);
do $$ declare t text; begin
  foreach t in array array['employees','salary_payments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists admin_only on %I', t);
    execute format('create policy admin_only on %I for all to authenticated using (my_role() = ''admin'') with check (my_role() = ''admin'')', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
