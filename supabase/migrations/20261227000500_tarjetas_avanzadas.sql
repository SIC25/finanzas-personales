begin;

-- La compra en cuotas se registra en movements UNA vez por el importe completo.
-- Este registro complementario solo describe su calendario de facturación.
create table public.card_installment_plans (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  movement_id uuid not null unique references public.movements(id) on delete cascade,
  installment_count smallint not null check(installment_count between 2 and 60),
  first_closing_on date not null,
  closing_day smallint not null check(closing_day between 1 and 31),
  created_at timestamptz not null default now()
);
create index card_installment_account_idx on public.card_installment_plans(account_id);
alter table public.card_installment_plans enable row level security;
revoke all on public.card_installment_plans from public,anon,authenticated;
grant select on public.card_installment_plans to authenticated;
create policy card_installment_read on public.card_installment_plans for select to authenticated
 using (finance_private.account_access(account_id) is not null);

-- Fotografía del estado emitido por el banco; no modifica ni duplica la deuda.
create table public.card_statements (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  closed_on date not null,
  due_on date not null check(due_on >= closed_on),
  total_due_cents bigint not null check(total_due_cents between 0 and 99999999999),
  minimum_due_cents bigint not null check(minimum_due_cents between 0 and total_due_cents),
  created_at timestamptz not null default now(),
  unique(account_id,closed_on)
);
alter table public.card_statements enable row level security;
revoke all on public.card_statements from public,anon,authenticated;
grant select,insert,update,delete on public.card_statements to authenticated;
create policy card_statements_read on public.card_statements for select to authenticated
 using (finance_private.account_access(account_id) is not null);
create policy card_statements_manage on public.card_statements for all to authenticated
 using(finance_private.account_access(account_id)='owner')
 with check (
  finance_private.account_access(account_id)='owner'
  and closed_on <= (now() at time zone 'America/Lima')::date
  and exists(select 1 from public.accounts a where a.id=account_id and a.account_type='credit_card' and a.archived_at is null)
 );

-- Impide modificar o borrar solamente el movimiento vinculado desde la API normal.
-- La compra y calendario deben modificarse en la misma transacción.
alter policy movements_update_shared on public.movements
 using (
  (finance_private.account_access(account_id)='owner' or (finance_private.account_access(account_id)='co_owner' and affects_balance))
  and not exists(select 1 from public.card_installment_plans p where p.movement_id=movements.id)
 )
 with check(
  (finance_private.account_access(account_id)='owner' or (finance_private.account_access(account_id)='co_owner' and affects_balance))
  and exists(select 1 from public.accounts a where a.id=movements.account_id and a.archived_at is null)
  and not exists(select 1 from public.card_installment_plans p where p.movement_id=movements.id)
 );
alter policy movements_delete_shared on public.movements using (
  (finance_private.account_access(account_id)='owner' or (finance_private.account_access(account_id)='co_owner' and affects_balance))
  and not exists(select 1 from public.card_installment_plans p where p.movement_id=movements.id)
);

create function public.save_card_installment(
 p_id uuid, p_edit boolean, p_account uuid, p_category bigint, p_amount bigint,
 p_occurred date, p_description text, p_affects_balance boolean,
 p_count smallint, p_first_close date, p_closing_day smallint
) returns uuid
language plpgsql security definer set search_path='' as $$
declare a public.accounts%rowtype; p public.card_installment_plans%rowtype; mid uuid;
begin
 if auth.uid() is null then raise exception 'Sesión requerida' using errcode='42501'; end if;
 select * into a from public.accounts where id=p_account and user_id=auth.uid() for share;
 if not found or a.account_type<>'credit_card' or a.archived_at is not null then
  raise exception 'Solo el propietario de una tarjeta activa puede gestionar cuotas' using errcode='42501';
 end if;
 if p_id is null or p_edit is null or p_affects_balance is null or p_amount is null or p_count is null
  or p_count not between 2 and 60 or p_amount not between p_count and 99999999999
  or p_occurred is null or p_occurred>(now() at time zone 'America/Lima')::date
  or (p_affects_balance and p_occurred<a.opened_on)
  or p_first_close is null or p_first_close<p_occurred
  or p_closing_day is null or p_closing_day not between 1 and 31
  or p_description is null or char_length(btrim(p_description)) not between 1 and 160
  or not exists(select 1 from public.categories c where c.id=p_category and c.movement_type='expense'
      and (c.account_id is null or c.account_id=p_account) and c.archived_at is null) then
  raise exception 'Datos de compra o calendario inválidos' using errcode='23514';
 end if;

 if p_edit then
  select * into p from public.card_installment_plans where id=p_id and account_id=p_account for update;
  if not found then raise exception 'Compra no disponible' using errcode='42501'; end if;
  update public.movements set category_id=p_category,amount_cents=p_amount,occurred_on=p_occurred,
   description=btrim(p_description),affects_balance=p_affects_balance where id=p.movement_id and account_id=p_account;
  if not found then raise exception 'Movimiento vinculado no disponible' using errcode='23514'; end if;
  update public.card_installment_plans set installment_count=p_count,first_closing_on=p_first_close,closing_day=p_closing_day where id=p_id;
 else
  -- El identificador de la solicitud evita compras duplicadas por un reintento.
  insert into public.movements(account_id,category_id,movement_type,amount_cents,occurred_on,description,affects_balance)
   values(p_account,p_category,'expense',p_amount,p_occurred,btrim(p_description),p_affects_balance) returning id into mid;
  insert into public.card_installment_plans(id,account_id,movement_id,installment_count,first_closing_on,closing_day)
   values(p_id,p_account,mid,p_count,p_first_close,p_closing_day);
 end if;
 return p_id;
end $$;
revoke all on function public.save_card_installment(uuid,boolean,uuid,bigint,bigint,date,text,boolean,smallint,date,smallint) from public,anon,authenticated;
grant execute on function public.save_card_installment(uuid,boolean,uuid,bigint,bigint,date,text,boolean,smallint,date,smallint) to authenticated;

create function public.delete_card_installment(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare p public.card_installment_plans%rowtype;
begin
 select * into p from public.card_installment_plans where id=p_id for update;
 if not found or auth.uid() is null or not exists(select 1 from public.accounts a where a.id=p.account_id and a.user_id=auth.uid()) then
  raise exception 'Solo el propietario puede eliminar la compra' using errcode='42501';
 end if;
 delete from public.card_installment_plans where id=p_id;
 delete from public.movements where id=p.movement_id and account_id=p.account_id;
 if not found then raise exception 'Movimiento vinculado no disponible' using errcode='23514';end if;
end $$;
revoke all on function public.delete_card_installment(uuid) from public,anon,authenticated;
grant execute on function public.delete_card_installment(uuid) to authenticated;

insert into public.categories(movement_type,name) values ('expense','Intereses'),('expense','Comisiones')
 on conflict do nothing;

commit;
