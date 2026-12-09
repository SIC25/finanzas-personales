begin;

create table public.profiles (
  user_id uuid primary key default auth.uid()
    references auth.users(id) on delete cascade,
  name text check (char_length(name) <= 100),
  contact_phone text check (char_length(contact_phone) <= 25),
  recovery_email text check (char_length(recovery_email) <= 254),
  created_at timestamptz not null default now()
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  purpose text check (char_length(purpose) <= 120),
  account_type text not null
    check (account_type in ('yape', 'plin', 'salary', 'credit_card', 'other')),
  custom_type text,
  currency text not null default 'PEN' check (currency in ('PEN', 'USD', 'EUR')),
  opening_balance_cents bigint not null
    check (opening_balance_cents between 0 and 99999999999),
  opened_on date not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  check (
    (account_type = 'other' and custom_type is not null
      and char_length(btrim(custom_type)) between 1 and 60)
    or (account_type <> 'other' and custom_type is null)
  )
);

create table public.categories (
  id bigint generated always as identity primary key,
  movement_type text not null check (movement_type in ('income', 'expense')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  unique (movement_type, name),
  unique (id, movement_type)
);

create table public.movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  account_id uuid not null,
  category_id bigint not null,
  movement_type text not null check (movement_type in ('income', 'expense')),
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  occurred_on date not null,
  description text check (char_length(description) <= 160),
  created_at timestamptz not null default now(),
  foreign key (user_id, account_id)
    references public.accounts(user_id, id),
  foreign key (category_id, movement_type)
    references public.categories(id, movement_type)
);

create index movements_account_history_idx
  on public.movements (user_id, account_id, occurred_on desc, created_at desc);

insert into public.categories (movement_type, name)
values
  ('income', 'Sueldo'),
  ('income', 'Ventas'),
  ('income', 'Servicios prestados'),
  ('income', 'Bonos'),
  ('income', 'Reembolsos'),
  ('income', 'Otros ingresos'),
  ('expense', 'Alimentación'),
  ('expense', 'Transporte'),
  ('expense', 'Vivienda'),
  ('expense', 'Servicios'),
  ('expense', 'Salud'),
  ('expense', 'Estudios'),
  ('expense', 'Entretenimiento'),
  ('expense', 'Compras'),
  ('expense', 'Otros gastos');

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.movements enable row level security;

revoke all on table public.profiles, public.accounts, public.categories, public.movements
  from public, anon, authenticated;

grant select on table public.profiles, public.accounts, public.categories, public.movements
  to authenticated;

grant insert (name, contact_phone, recovery_email),
      update (name, contact_phone, recovery_email)
  on public.profiles to authenticated;

grant insert (name, purpose, account_type, custom_type, currency, opening_balance_cents, opened_on),
      update (name, purpose, account_type, custom_type, opening_balance_cents, opened_on, archived_at)
  on public.accounts to authenticated;

grant insert (account_id, category_id, movement_type, amount_cents, occurred_on, description),
      update (account_id, category_id, movement_type, amount_cents, occurred_on, description)
  on public.movements to authenticated;

grant delete on public.movements to authenticated;

create policy profiles_own on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy accounts_read_own on public.accounts
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy accounts_insert_own on public.accounts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and archived_at is null);

create policy accounts_update_own on public.accounts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy categories_read on public.categories
  for select to authenticated using (true);

create policy movements_read_own on public.movements
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy movements_insert_own on public.movements
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.accounts as account
      where account.id = movements.account_id
        and account.user_id = movements.user_id
        and account.archived_at is null
    )
  );

create policy movements_update_own on public.movements
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy movements_delete_own on public.movements
  for delete to authenticated
  using (user_id = (select auth.uid()));

insert into public.profiles (user_id)
select id from auth.users;

commit;