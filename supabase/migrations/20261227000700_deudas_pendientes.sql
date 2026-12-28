begin;
create table public.personal_debts(
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 account_id uuid not null, direction text not null check(direction in ('receivable','payable')),
 person text not null check(length(btrim(person)) between 1 and 120),
 concept text not null check(length(btrim(concept)) between 1 and 160),
 notes text not null default '' check(length(notes)<=500), kind text not null check(kind in ('expense','advance')),
 principal_cents bigint not null check(principal_cents between 1 and 99999999999),
 started_on date not null, due_on date check(due_on is null or due_on>=started_on),
 origin_mode text not null check(origin_mode in ('linked','real','historical','pending')),
 origin_movement_id uuid references public.movements(id), category_id bigint references public.categories(id),
 affects_balance boolean not null, cancelled boolean not null default false, has_receipt boolean not null default false,
 created_at timestamptz not null default now(),
 foreign key(user_id,account_id) references public.accounts(user_id,id)
);
create table public.debt_settlements(
 id uuid primary key, debt_id uuid not null references public.personal_debts(id) on delete cascade,
 account_id uuid not null references public.accounts(id), occurred_on date not null,
 amount_cents bigint not null check(amount_cents between 1 and 99999999999),
 mode text not null check(mode in ('linked','real','historical')), linked_movement_id uuid references public.movements(id),
 affects_balance boolean not null, notes text not null default '' check(length(notes)<=500),
 has_receipt boolean not null default false, created_at timestamptz not null default now(), unique(debt_id,id)
);
create table public.debt_receipts(
 id uuid primary key, debt_id uuid not null references public.personal_debts(id) on delete cascade,
 payment_id uuid, name text not null check(length(name) between 1 and 180),
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png')),
 data text not null check(length(data) between 4 and 700000),
 foreign key(debt_id,payment_id) references public.debt_settlements(debt_id,id) on delete cascade,
 check(id=coalesce(payment_id,debt_id))
);
create index debts_account_idx on public.personal_debts(account_id);
create index debts_movement_idx on public.personal_debts(origin_movement_id);
create index debt_settlements_debt_idx on public.debt_settlements(debt_id);
create index debt_settlements_account_idx on public.debt_settlements(account_id);
create index debt_settlements_movement_idx on public.debt_settlements(linked_movement_id);
alter table public.personal_debts enable row level security;
alter table public.debt_settlements enable row level security;
alter table public.debt_receipts enable row level security;
revoke all on public.personal_debts,public.debt_settlements,public.debt_receipts from public,anon,authenticated;
grant select on public.personal_debts to authenticated;
create policy debts_read on public.personal_debts for select to authenticated using(finance_private.account_access(account_id) is not null);

-- Reserva del importe original: varias personas pueden compartir una misma compra,
-- sin descontar más capital del importe bruto ni volver a generar el movimiento.
create function finance_private.debt_reserved(p_movement uuid)
returns bigint language sql stable security definer set search_path='' as $$
 select coalesce((select sum(d.principal_cents) from public.personal_debts d where d.origin_movement_id=p_movement and not d.cancelled),0)::bigint+
 coalesce((select sum(p.amount_cents) from public.debt_settlements p join public.personal_debts d on d.id=p.debt_id where p.linked_movement_id=p_movement and not d.cancelled),0)::bigint
$$;
create function finance_private.protect_debt_movement()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if finance_private.debt_reserved(old.id)>0 then raise exception 'Movimiento vinculado a una deuda pendiente: gestiona el vínculo desde Deudas' using errcode='22023'; end if;
 if tg_op='DELETE' then return old;else return new;end if;
end $$;
create trigger protect_debt_movement before update or delete on public.movements for each row execute function finance_private.protect_debt_movement();
create function finance_private.protect_debt_account()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.account_type is distinct from old.account_type or new.opened_on is distinct from old.opened_on or new.currency is distinct from old.currency)
 and (exists(select 1 from public.personal_debts where account_id=old.id) or exists(select 1 from public.debt_settlements where account_id=old.id)) then
 raise exception 'Cuenta vinculada a deudas: no se puede cambiar tipo, moneda o apertura' using errcode='22023';end if;
 return new;
end $$;
create trigger protect_debt_account before update on public.accounts for each row execute function finance_private.protect_debt_account();

create function finance_private.save_debt_receipt(p_debt uuid,p_payment uuid,p_name text,p_mime text,p_data text)
returns boolean language plpgsql security definer set search_path='' as $$
declare bytes bytea;
begin
 if p_data is null or p_data='' then return false;end if;
 if p_name is null or length(p_name) not between 1 and 180 or p_mime not in ('application/pdf','image/jpeg','image/png') or length(p_data)>700000 then raise exception 'Comprobante inválido' using errcode='22023';end if;
 bytes:=decode(p_data,'base64');
 if octet_length(bytes)>512000 or
 (p_mime='application/pdf' and substring(bytes from 1 for 5)<>decode('255044462d','hex')) or
 (p_mime='image/jpeg' and substring(bytes from 1 for 3)<>decode('ffd8ff','hex')) or
 (p_mime='image/png' and substring(bytes from 1 for 8)<>decode('89504e470d0a1a0a','hex')) then raise exception 'Comprobante inválido (PDF, JPG, PNG hasta 500 KB)' using errcode='22023';end if;
 insert into public.debt_receipts(id,debt_id,payment_id,name,mime,data) values(coalesce(p_payment,p_debt),p_debt,p_payment,p_name,p_mime,p_data);
 return true;
end $$;
revoke all on function finance_private.debt_reserved(uuid),finance_private.protect_debt_movement(),finance_private.protect_debt_account(),finance_private.save_debt_receipt(uuid,uuid,text,text,text) from public,anon,authenticated;

create function public.create_personal_debt(p_id uuid,p_account uuid,p_direction text,p_person text,p_concept text,p_notes text,p_kind text,p_amount bigint,p_date date,p_due date,p_mode text,p_movement uuid,p_gross bigint,p_category bigint,p_receipt_name text,p_receipt_mime text,p_receipt_data text)
returns void language plpgsql security definer set search_path='' as $$
declare a public.accounts%rowtype; m public.movements%rowtype; v_link uuid; v_affects boolean:=false; v_category bigint; v_receipt boolean; expected text;
begin
 select * into a from public.accounts where id=p_account and user_id=auth.uid() and archived_at is null for share;
 if not found then raise exception 'Solo el administrador de la cuenta puede registrar deudas' using errcode='42501';end if;
 if p_id is null or p_direction is null or p_direction not in ('receivable','payable') or p_kind is null or p_kind not in ('expense','advance') or p_mode is null or p_mode not in ('linked','real','historical','pending') or p_amount is null or p_amount not between 1 and 99999999999 or p_date is null or p_date>(now() at time zone 'America/Lima')::date or (p_due is not null and p_due<p_date) then raise exception 'Datos de deuda inválidos' using errcode='22023';end if;
 if p_direction='receivable' and p_kind='expense' and p_mode='pending' then raise exception 'Para un gasto adelantado vincula o registra la compra; usa adelanto para solo reconocer un importe' using errcode='22023';end if;
 if p_mode='linked' then
  expected:=case when p_direction='payable' and p_kind='advance' then 'income' else 'expense' end;
  select * into m from public.movements where id=p_movement and account_id=p_account and user_id=auth.uid() for update;
  if not found or m.movement_type<>expected or m.occurred_on<>p_date or (p_direction='payable' and p_kind='expense' and m.affects_balance) or finance_private.debt_reserved(m.id)+p_amount>m.amount_cents then raise exception 'Movimiento incompatible, fecha diferente o importe disponible insuficiente' using errcode='22023';end if;
  v_link:=m.id;v_affects:=m.affects_balance;v_category:=m.category_id;
 elsif p_kind='expense' and p_direction='receivable' then
  if p_gross is null or p_gross not between p_amount and 99999999999 then raise exception 'El gasto bruto debe cubrir el importe de la deuda' using errcode='22023';end if;
  v_affects:=p_mode='real';
  if v_affects and p_date<a.opened_on then raise exception 'Fecha anterior a la apertura de la cuenta' using errcode='22023';end if;
  if not exists(select 1 from public.categories where id=p_category and movement_type='expense' and archived_at is null and (account_id is null or account_id=p_account)) then raise exception 'Categoría de gasto no válida' using errcode='22023';end if;
  insert into public.movements(account_id,category_id,movement_type,amount_cents,occurred_on,description,affects_balance)
   values(p_account,p_category,'expense',p_gross,p_date,p_concept,v_affects) returning id into v_link;
  v_category:=p_category;
 elsif p_kind='expense' then
  -- Otra persona cubrió nuestro gasto: se reconoce el gasto pero no hay salida propia hasta liquidar.
  if not exists(select 1 from public.categories where id=p_category and movement_type='expense' and archived_at is null and (account_id is null or account_id=p_account)) then raise exception 'Categoría de gasto no válida' using errcode='22023';end if;
  v_category:=p_category;
 else
  v_affects:=p_mode='real';
  if v_affects and p_date<a.opened_on then raise exception 'Fecha anterior a la apertura de la cuenta' using errcode='22023';end if;
 end if;
 insert into public.personal_debts(id,user_id,account_id,direction,person,concept,notes,kind,principal_cents,started_on,due_on,origin_mode,origin_movement_id,category_id,affects_balance)
 values(p_id,auth.uid(),p_account,p_direction,btrim(p_person),btrim(p_concept),p_notes,p_kind,p_amount,p_date,p_due,p_mode,v_link,v_category,v_affects);
 v_receipt:=finance_private.save_debt_receipt(p_id,null,p_receipt_name,p_receipt_mime,p_receipt_data);
 if v_receipt then update public.personal_debts set has_receipt=true where id=p_id;end if;
end $$;

create function public.settle_personal_debt(p_id uuid,p_debt uuid,p_account uuid,p_amount bigint,p_date date,p_mode text,p_movement uuid,p_notes text,p_receipt_name text,p_receipt_mime text,p_receipt_data text)
returns void language plpgsql security definer set search_path='' as $$
declare d public.personal_debts%rowtype;a public.accounts%rowtype;m public.movements%rowtype;v_affects boolean;v_link uuid;expected text;v_receipt boolean;
begin
 select * into d from public.personal_debts where id=p_debt and user_id=auth.uid() for update;
 if not found or d.cancelled then raise exception 'Solo el administrador puede registrar abonos' using errcode='42501';end if;
 select * into a from public.accounts where id=p_account and user_id=auth.uid() and archived_at is null for share;
 if not found or a.currency<>(select currency from public.accounts where id=d.account_id) then raise exception 'Cuenta de abono no autorizada o moneda diferente' using errcode='42501';end if;
 if p_id is null or p_amount is null or p_amount<1 or p_amount>d.principal_cents-coalesce((select sum(amount_cents) from public.debt_settlements where debt_id=p_debt),0) or p_date is null or p_date<d.started_on or p_date>(now() at time zone 'America/Lima')::date or p_mode is null or p_mode not in ('linked','real','historical') then raise exception 'Monto superior al pendiente o fecha/modo inválido' using errcode='22023';end if;
 if p_mode='linked' then
  expected:=case when d.direction='receivable' then 'income' else 'expense' end;
  select * into m from public.movements where id=p_movement and account_id=p_account and user_id=auth.uid() for update;
  if not found or m.movement_type<>expected or m.occurred_on<>p_date or m.id=d.origin_movement_id or finance_private.debt_reserved(m.id)+p_amount>m.amount_cents then raise exception 'Movimiento incompatible, fecha diferente o importe disponible insuficiente' using errcode='22023';end if;
  v_link:=m.id;v_affects:=m.affects_balance;
 else
  v_affects:=p_mode='real';
  if v_affects and p_date<a.opened_on then raise exception 'Fecha anterior a la apertura de la cuenta' using errcode='22023';end if;
 end if;
 insert into public.debt_settlements(id,debt_id,account_id,occurred_on,amount_cents,mode,linked_movement_id,affects_balance,notes)
 values(p_id,p_debt,p_account,p_date,p_amount,p_mode,v_link,v_affects,p_notes);
 v_receipt:=finance_private.save_debt_receipt(p_debt,p_id,p_receipt_name,p_receipt_mime,p_receipt_data);
 if v_receipt then update public.debt_settlements set has_receipt=true where id=p_id;end if;
end $$;

create function public.manage_personal_debt(p_debt uuid,p_op text,p_payment uuid,p_person text,p_concept text,p_notes text,p_due date)
returns void language plpgsql security definer set search_path='' as $$
declare d public.personal_debts%rowtype;
begin
 select * into d from public.personal_debts where id=p_debt and user_id=auth.uid() for update;
 if not found or d.cancelled then raise exception 'Solo el administrador puede gestionar la deuda' using errcode='42501';end if;
 if p_op='edit' then
  update public.personal_debts set person=btrim(p_person),concept=btrim(p_concept),notes=p_notes,due_on=p_due where id=p_debt;
 elsif p_op='reverse' then
  if not exists(select 1 from public.debt_settlements where id=p_payment and debt_id=p_debt) then raise exception 'Abono no encontrado' using errcode='22023';end if;
  delete from public.debt_settlements where id=p_payment and debt_id=p_debt;
 elsif p_op='cancel' then
  if exists(select 1 from public.debt_settlements where debt_id=p_debt) then raise exception 'Revierte los abonos antes de anular' using errcode='22023';end if;
  -- La compra real original no se borra: se libera su reserva y recupera su clasificación bruta.
  update public.personal_debts set cancelled=true,origin_movement_id=null where id=p_debt;
 else raise exception 'Operación inválida' using errcode='22023';end if;
end $$;

-- Corrección financiera antes del primer abono; el movimiento bruto original no se edita.
create function public.revise_personal_debt(p_debt uuid,p_amount bigint,p_date date)
returns void language plpgsql security definer set search_path='' as $$
declare d public.personal_debts%rowtype; m public.movements%rowtype; a public.accounts%rowtype;
begin
 select * into d from public.personal_debts where id=p_debt and user_id=auth.uid() for update;
 if not found or d.cancelled then raise exception 'Solo el administrador puede corregir la deuda' using errcode='42501';end if;
 if exists(select 1 from public.debt_settlements where debt_id=p_debt) then raise exception 'Revierte los abonos antes de corregir el capital' using errcode='22023';end if;
 select * into a from public.accounts where id=d.account_id and user_id=auth.uid() for share;
 if p_amount is null or p_amount not between 1 and 99999999999 or p_date is null or p_date>(now() at time zone 'America/Lima')::date or (d.due_on is not null and p_date>d.due_on) or (d.affects_balance and p_date<a.opened_on) then raise exception 'Monto o fecha inválidos' using errcode='22023';end if;
 if d.origin_movement_id is not null then
  select * into m from public.movements where id=d.origin_movement_id for update;
  if not found or p_date<>m.occurred_on or finance_private.debt_reserved(m.id)-d.principal_cents+p_amount>m.amount_cents then raise exception 'El importe excede el movimiento vinculado o la fecha no coincide' using errcode='22023';end if;
 end if;
 update public.personal_debts set principal_cents=p_amount,started_on=p_date where id=p_debt;
end $$;
revoke all on function public.revise_personal_debt(uuid,bigint,date) from public,anon,authenticated;
grant execute on function public.revise_personal_debt(uuid,bigint,date) to authenticated;

create function public.debt_payment_history()
returns table(id uuid,debt_id uuid,account_id uuid,occurred_on date,amount_cents bigint,mode text,linked_movement_id uuid,affects_balance boolean,notes text,has_receipt boolean,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select p.id,p.debt_id,case when finance_private.account_access(p.account_id) is not null then p.account_id end,p.occurred_on,p.amount_cents,p.mode,
 case when finance_private.account_access(p.account_id) is not null then p.linked_movement_id end,p.affects_balance,
 case when d.user_id=auth.uid() then p.notes else '' end,d.user_id=auth.uid() and p.has_receipt,p.created_at
 from public.debt_settlements p join public.personal_debts d on d.id=p.debt_id where finance_private.account_access(d.account_id) is not null
$$;
create function public.debt_receipt(p_id uuid)
returns table(name text,mime text,data text) language sql stable security definer set search_path='' as $$
 select r.name,r.mime,r.data from public.debt_receipts r join public.personal_debts d on d.id=r.debt_id where r.id=p_id and d.user_id=auth.uid()
$$;
create function public.debt_movement_allocations()
returns table(movement_id uuid,reserved_cents bigint,metric_reduction_cents bigint) language sql stable security definer set search_path='' as $$
 with v as (
 select d.origin_movement_id as movement_id,d.principal_cents as reserved,
 case when d.direction='payable' and d.kind='expense' then 0::bigint else d.principal_cents end as reduction
 from public.personal_debts d where not d.cancelled and d.origin_movement_id is not null
 union all
 select p.linked_movement_id,p.amount_cents,p.amount_cents from public.debt_settlements p join public.personal_debts d on d.id=p.debt_id where not d.cancelled and p.linked_movement_id is not null
 )
 select v.movement_id,sum(v.reserved)::bigint,sum(v.reduction)::bigint from v join public.movements m on m.id=v.movement_id
 where finance_private.account_access(m.account_id) is not null group by v.movement_id
$$;
create function public.personal_debt_legs()
returns table(id text,account_id uuid,category_id bigint,movement_type text,amount_cents bigint,occurred_on date,description text,affects_balance boolean,debt_id uuid,debt_component text)
language sql stable security definer set search_path='' as $$
 select d.id::text||'-debt-origin',d.account_id,0::bigint,case when d.direction='receivable' then 'expense' else 'income' end,d.principal_cents,d.started_on,'Adelanto de dinero'::text,d.affects_balance,d.id,'origin'::text
 from public.personal_debts d where not d.cancelled and d.kind='advance' and d.origin_mode in ('real','historical') and d.origin_movement_id is null and finance_private.account_access(d.account_id) is not null
 union all
 select d.id::text||'-debt-expense',d.account_id,d.category_id,'expense',d.principal_cents,d.started_on,d.concept,false,d.id,'recognition'
 from public.personal_debts d where not d.cancelled and d.kind='expense' and d.direction='payable' and d.origin_movement_id is null and finance_private.account_access(d.account_id) is not null
 union all
 select p.id::text||'-debt-settlement',p.account_id,0::bigint,case when d.direction='receivable' then 'income' else 'expense' end,p.amount_cents,p.occurred_on,
 case when d.direction='receivable' then 'Devolución de deuda recibida' else 'Pago de deuda pendiente' end,p.affects_balance,
 case when finance_private.account_access(d.account_id) is not null then d.id end,'settlement'
 from public.debt_settlements p join public.personal_debts d on d.id=p.debt_id where not d.cancelled and p.linked_movement_id is null and finance_private.account_access(p.account_id) is not null
$$;
revoke all on function public.create_personal_debt(uuid,uuid,text,text,text,text,text,bigint,date,date,text,uuid,bigint,bigint,text,text,text),public.settle_personal_debt(uuid,uuid,uuid,bigint,date,text,uuid,text,text,text,text),public.manage_personal_debt(uuid,text,uuid,text,text,text,date),public.debt_payment_history(),public.debt_receipt(uuid),public.debt_movement_allocations(),public.personal_debt_legs() from public,anon,authenticated;
grant execute on function public.create_personal_debt(uuid,uuid,text,text,text,text,text,bigint,date,date,text,uuid,bigint,bigint,text,text,text),public.settle_personal_debt(uuid,uuid,uuid,bigint,date,text,uuid,text,text,text,text),public.manage_personal_debt(uuid,text,uuid,text,text,text,date),public.debt_payment_history(),public.debt_receipt(uuid),public.debt_movement_allocations(),public.personal_debt_legs() to authenticated;
commit;
