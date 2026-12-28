begin;
insert into public.categories(movement_type,name) values('income','Intereses de préstamos') on conflict do nothing;

create table public.granted_loans(
 id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 source_id uuid not null, borrower text not null check(length(btrim(borrower)) between 1 and 120),
 description text not null default '' check(length(description)<=500),
 principal_cents bigint not null check(principal_cents between 1 and 99999999999),
 started_on date not null, affects_balance boolean not null,
 mode text not null check(mode in ('none','fixed','simple','declining','single','custom')),
 cancelled boolean not null default false,
 created_at timestamptz not null default now(),
 foreign key(user_id,source_id) references public.accounts(user_id,id)
);
create table public.granted_installments(
 id uuid primary key default gen_random_uuid(), loan_id uuid not null references public.granted_loans(id) on delete cascade,
 number integer not null check(number between 1 and 60), due_on date not null, original_due_on date not null,
 principal_cents bigint not null check(principal_cents between 0 and 99999999999),
 interest_cents bigint not null check(interest_cents between 0 and 99999999999),
 check(principal_cents+interest_cents>0), unique(loan_id,number),unique(loan_id,id)
);
create table public.granted_payments(
 id uuid primary key, loan_id uuid not null references public.granted_loans(id) on delete cascade,
 destination_id uuid not null references public.accounts(id),
 occurred_on date not null, principal_cents bigint not null default 0 check(principal_cents>=0),
 interest_cents bigint not null default 0 check(interest_cents>=0),
 affects_balance boolean not null, description text not null default '' check(length(description)<=500),
 created_at timestamptz not null default now(), unique(loan_id,id)
);
create table public.granted_allocations(
 loan_id uuid not null, payment_id uuid not null, installment_id uuid not null,
 principal_cents bigint not null check(principal_cents>=0), interest_cents bigint not null check(interest_cents>=0),
 check(principal_cents+interest_cents>0),primary key(payment_id,installment_id),
 foreign key(loan_id,payment_id) references public.granted_payments(loan_id,id) on delete cascade,
 foreign key(loan_id,installment_id) references public.granted_installments(loan_id,id) on delete cascade
);
create index granted_loans_source_idx on public.granted_loans(source_id);
create index granted_payments_destination_idx on public.granted_payments(destination_id);
create index granted_allocations_installment_idx on public.granted_allocations(installment_id);
alter table public.granted_loans enable row level security;
alter table public.granted_installments enable row level security;
alter table public.granted_payments enable row level security;
alter table public.granted_allocations enable row level security;
revoke all on public.granted_loans,public.granted_installments,public.granted_payments,public.granted_allocations from anon,authenticated;
grant select on public.granted_loans,public.granted_installments,public.granted_allocations to authenticated;
create policy loan_read on public.granted_loans for select to authenticated using(finance_private.account_access(source_id) is not null);
create policy installment_read on public.granted_installments for select to authenticated using(exists(select 1 from public.granted_loans l where l.id=loan_id));
create policy allocation_read on public.granted_allocations for select to authenticated using(exists(select 1 from public.granted_loans l where l.id=loan_id));

-- Las escrituras se hacen exclusivamente mediante RPC atómicas con bloqueo de préstamo.
create function finance_private.protect_granted_loan_accounts()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.account_type is distinct from old.account_type or new.opened_on is distinct from old.opened_on or new.currency is distinct from old.currency)
 and (exists(select 1 from public.granted_loans where source_id=old.id) or exists(select 1 from public.granted_payments where destination_id=old.id)) then
  raise exception 'Cuenta con préstamos vinculados: no se puede cambiar el tipo, moneda o apertura' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function finance_private.protect_granted_loan_accounts() from public,anon,authenticated;
create trigger protect_granted_loan_accounts before update on public.accounts for each row execute function finance_private.protect_granted_loan_accounts();

create function public.save_granted_loan(p_id uuid,p_edit boolean,p_source uuid,p_borrower text,p_description text,p_principal bigint,p_started date,p_affects boolean,p_mode text,p_schedule jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare a public.accounts%rowtype; l public.granted_loans%rowtype; r record; v_n int:=0; v_principal numeric:=0; v_total numeric:=0; v_previous date;
begin
 select * into a from public.accounts where id=p_source and user_id=auth.uid() and archived_at is null and account_type<>'credit_card' for update;
 if not found then raise exception 'Permiso insuficiente' using errcode='42501'; end if;
 if p_id is null or p_edit is null or p_principal is null or p_principal not between 1 and 99999999999 or p_started is null or p_started>(now() at time zone 'America/Lima')::date or p_affects is null or (p_affects and p_started<a.opened_on) or p_mode is null or p_mode not in ('none','fixed','simple','declining','single','custom') or jsonb_typeof(p_schedule) is distinct from 'array' or jsonb_array_length(p_schedule) not between 1 and 60 then raise exception 'Datos de préstamo inválidos' using errcode='22023'; end if;
 if p_edit then
  select * into l from public.granted_loans where id=p_id and user_id=auth.uid() for update;
  if not found or l.cancelled then raise exception 'Permiso insuficiente' using errcode='42501'; end if;
  if exists(select 1 from public.granted_payments where loan_id=p_id) then raise exception 'El préstamo ya tiene pagos' using errcode='22023'; end if;
  update public.granted_loans set source_id=p_source,borrower=p_borrower,description=p_description,principal_cents=p_principal,started_on=p_started,affects_balance=p_affects,mode=p_mode where id=p_id;
  delete from public.granted_installments where loan_id=p_id;
 else
  insert into public.granted_loans(id,user_id,source_id,borrower,description,principal_cents,started_on,affects_balance,mode) values(p_id,auth.uid(),p_source,p_borrower,p_description,p_principal,p_started,p_affects,p_mode);
 end if;
 for r in select * from jsonb_to_recordset(p_schedule) as x(due_on date,principal_cents bigint,interest_cents bigint) loop
  if r.due_on is null or r.due_on<p_started or (v_previous is not null and r.due_on<=v_previous) or r.principal_cents is null or r.interest_cents is null or r.principal_cents not between 0 and 99999999999 or r.interest_cents not between 0 and 99999999999 or r.principal_cents+r.interest_cents<=0 or (p_mode='none' and r.interest_cents<>0) then raise exception 'Cronograma inválido' using errcode='22023'; end if;
  v_n:=v_n+1; v_principal:=v_principal+r.principal_cents; v_total:=v_total+r.principal_cents+r.interest_cents; v_previous:=r.due_on;
  insert into public.granted_installments(loan_id,number,due_on,original_due_on,principal_cents,interest_cents) values(p_id,v_n,r.due_on,r.due_on,r.principal_cents,r.interest_cents);
 end loop;
 if v_principal<>p_principal or v_total>99999999999 or (p_mode='single' and v_n<>1) then raise exception 'El cronograma no cuadra' using errcode='22023'; end if;
end $$;

create function public.pay_granted_loan(p_id uuid,p_loan uuid,p_destination uuid,p_amount bigint,p_date date,p_description text,p_affects boolean)
returns void language plpgsql security definer set search_path='' as $$
declare l public.granted_loans%rowtype; a public.accounts%rowtype; r record; remaining bigint; ip bigint; cp bigint; ti bigint:=0; tc bigint:=0;
begin
 select * into l from public.granted_loans where id=p_loan and user_id=auth.uid() for update;
 if not found or l.cancelled then raise exception 'Permiso insuficiente' using errcode='42501'; end if;
 select * into a from public.accounts where id=p_destination and user_id=auth.uid() and archived_at is null and account_type<>'credit_card' for share;
 if not found or a.currency<>(select currency from public.accounts where id=l.source_id) then raise exception 'Cuenta de destino no válida' using errcode='42501'; end if;
 if p_amount is null or p_amount not between 1 and 99999999999 or p_date is null or p_date<l.started_on or p_date>(now() at time zone 'America/Lima')::date or p_affects is null or (p_affects and p_date<a.opened_on) or exists(select 1 from public.granted_payments where loan_id=p_loan and occurred_on>p_date) then raise exception 'Importe o fecha inválidos' using errcode='22023'; end if;
 insert into public.granted_payments(id,loan_id,destination_id,occurred_on,description,affects_balance) values(p_id,p_loan,p_destination,p_date,p_description,p_affects);
 remaining:=p_amount;
 for r in select i.id,i.principal_cents-coalesce(sum(x.principal_cents),0)::bigint as principal,i.interest_cents-coalesce(sum(x.interest_cents),0)::bigint as interest
  from public.granted_installments i left join public.granted_allocations x on x.installment_id=i.id where i.loan_id=p_loan group by i.id order by i.number loop
  exit when remaining=0;
  ip:=least(remaining,r.interest); remaining:=remaining-ip;
  cp:=least(remaining,r.principal); remaining:=remaining-cp;
  if ip+cp>0 then
   insert into public.granted_allocations values(p_loan,p_id,r.id,cp,ip);
   ti:=ti+ip; tc:=tc+cp;
  end if;
 end loop;
 if remaining<>0 then raise exception 'El pago supera la deuda pendiente' using errcode='22023'; end if;
 update public.granted_payments set principal_cents=tc,interest_cents=ti where id=p_id;
end $$;

create function public.manage_granted_loan(p_loan uuid,p_op text,p_item uuid,p_due date,p_borrower text,p_description text)
returns void language plpgsql security definer set search_path='' as $$
declare l public.granted_loans%rowtype; i public.granted_installments%rowtype;
begin
 select * into l from public.granted_loans where id=p_loan and user_id=auth.uid() for update;
 if not found or l.cancelled then raise exception 'Permiso insuficiente' using errcode='42501'; end if;
 if p_op='metadata' then update public.granted_loans set borrower=p_borrower,description=p_description where id=p_loan;
 elsif p_op='cancel' then
  if exists(select 1 from public.granted_payments where loan_id=p_loan) then raise exception 'Revierte los pagos primero' using errcode='22023'; end if;
  update public.granted_loans set cancelled=true where id=p_loan;
 elsif p_op='reverse' then
  if p_item is null or p_item is distinct from (select id from public.granted_payments where loan_id=p_loan order by occurred_on desc,created_at desc,id desc limit 1) then raise exception 'Solo se puede revertir el último pago' using errcode='22023'; end if;
  delete from public.granted_payments where id=p_item and loan_id=p_loan;
 elsif p_op='due' then
  select * into i from public.granted_installments where id=p_item and loan_id=p_loan;
  if not found or p_due is null or p_due<l.started_on or exists(select 1 from public.granted_installments x where x.loan_id=p_loan and ((x.number<i.number and x.due_on>=p_due) or (x.number>i.number and x.due_on<=p_due))) or i.principal_cents+i.interest_cents <= (select coalesce(sum(principal_cents+interest_cents),0) from public.granted_allocations where installment_id=i.id) then raise exception 'Fecha o cuota no válida' using errcode='22023'; end if;
  update public.granted_installments set due_on=p_due where id=p_item;
 else raise exception 'Operación inválida' using errcode='22023';
 end if;
end $$;

create function public.loan_payment_history()
returns table(id uuid,loan_id uuid,destination_id uuid,occurred_on date,principal_cents bigint,interest_cents bigint,affects_balance boolean,description text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select p.id,p.loan_id,case when finance_private.account_access(p.destination_id) is not null then p.destination_id end,p.occurred_on,p.principal_cents,p.interest_cents,p.affects_balance,case when l.user_id=auth.uid() then p.description else '' end,p.created_at
 from public.granted_payments p join public.granted_loans l on l.id=p.loan_id where finance_private.account_access(l.source_id) is not null
$$;
create function public.granted_loan_legs()
returns table(id text,account_id uuid,category_id bigint,movement_type text,amount_cents bigint,occurred_on date,description text,affects_balance boolean,loan_id uuid,loan_component text)
language sql stable security definer set search_path='' as $$
 select l.id::text||'-loan',l.source_id,0::bigint,'expense'::text,l.principal_cents,l.started_on,'Desembolso de préstamo'::text,l.affects_balance,l.id,'disbursement'::text from public.granted_loans l where not l.cancelled and finance_private.account_access(l.source_id) is not null
 union all
 select p.id::text||'-capital',p.destination_id,0::bigint,'income',p.principal_cents,p.occurred_on,'Recuperación de capital',p.affects_balance,case when finance_private.account_access(l.source_id) is not null then l.id end,'principal' from public.granted_payments p join public.granted_loans l on l.id=p.loan_id where not l.cancelled and p.principal_cents>0 and finance_private.account_access(p.destination_id) is not null
 union all
 select p.id::text||'-interest',p.destination_id,(select c.id from public.categories c where c.account_id is null and c.movement_type='income' and lower(c.name)='intereses de préstamos'),'income',p.interest_cents,p.occurred_on,'Interés de préstamo cobrado',p.affects_balance,case when finance_private.account_access(l.source_id) is not null then l.id end,'interest' from public.granted_payments p join public.granted_loans l on l.id=p.loan_id where not l.cancelled and p.interest_cents>0 and finance_private.account_access(p.destination_id) is not null
$$;
revoke all on function public.save_granted_loan(uuid,boolean,uuid,text,text,bigint,date,boolean,text,jsonb),public.pay_granted_loan(uuid,uuid,uuid,bigint,date,text,boolean),public.manage_granted_loan(uuid,text,uuid,date,text,text),public.loan_payment_history(),public.granted_loan_legs() from public,anon;
grant execute on function public.save_granted_loan(uuid,boolean,uuid,text,text,bigint,date,boolean,text,jsonb),public.pay_granted_loan(uuid,uuid,uuid,bigint,date,text,boolean),public.manage_granted_loan(uuid,text,uuid,date,text,text),public.loan_payment_history(),public.granted_loan_legs() to authenticated;
commit;
