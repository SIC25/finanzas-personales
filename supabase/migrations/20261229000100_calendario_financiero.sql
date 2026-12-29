begin;

-- Recordatorios: no generan movimientos ni modifican saldos o métricas.
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  notes text not null default '' check (char_length(notes) <= 500),
  due_on date not null check (due_on between date '1900-01-01' and date '2100-12-31'),
  kind text not null check (kind in ('income','expense','reminder')),
  amount_cents bigint check (amount_cents between 1 and 99999999999),
  currency text not null check (currency in ('PEN','USD','EUR')),
  completed boolean not null default false,
  created_at timestamptz not null default now()
);
create index calendar_events_user_date_idx on public.calendar_events(user_id,due_on);
create index calendar_events_account_date_idx on public.calendar_events(account_id,due_on);
alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from public, anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert(account_id,title,notes,due_on,kind,amount_cents,currency,completed),
      update(account_id,title,notes,due_on,kind,amount_cents,currency,completed)
  on public.calendar_events to authenticated;

-- Recordatorios sin cuenta son privados; los vinculados son visibles a miembros.
create policy calendar_read on public.calendar_events for select to authenticated using (
  (account_id is null and user_id=(select auth.uid())) or
  (account_id is not null and finance_private.account_access(account_id) is not null)
);
create policy calendar_insert on public.calendar_events for insert to authenticated with check (
  user_id=(select auth.uid()) and (account_id is null or (
    finance_private.account_access(account_id)='owner' and
    exists (select 1 from public.accounts a where a.id=calendar_events.account_id and a.user_id=(select auth.uid())
      and a.archived_at is null and a.currency=calendar_events.currency)
  ))
);
create policy calendar_update on public.calendar_events for update to authenticated using (
  user_id=(select auth.uid()) and (account_id is null or finance_private.account_access(account_id)='owner')
) with check (
  user_id=(select auth.uid()) and (account_id is null or (
    finance_private.account_access(account_id)='owner' and
    exists (select 1 from public.accounts a where a.id=calendar_events.account_id and a.user_id=(select auth.uid())
      and a.archived_at is null and a.currency=calendar_events.currency)
  ))
);
create policy calendar_delete on public.calendar_events for delete to authenticated using (
  user_id=(select auth.uid()) and (account_id is null or finance_private.account_access(account_id)='owner')
);
commit;
