begin;

-- Una sola fila representa ambos lados: no puede guardarse media transferencia.
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_id uuid not null,
  destination_id uuid not null,
  source_cents bigint not null check (source_cents between 1 and 99999999999),
  destination_cents bigint not null check (destination_cents between 1 and 99999999999),
  occurred_on date not null,
  description text check (char_length(description) <= 160),
  created_at timestamptz not null default now(),
  check (source_id <> destination_id),
  foreign key (user_id, source_id) references public.accounts(user_id,id),
  foreign key (user_id, destination_id) references public.accounts(user_id,id)
);
create index transfers_source_idx on public.transfers(source_id,occurred_on);
create index transfers_destination_idx on public.transfers(destination_id,occurred_on);
alter table public.transfers enable row level security;
grant select, delete on public.transfers to authenticated;
grant insert(source_id,destination_id,source_cents,destination_cents,occurred_on,description) on public.transfers to authenticated;
create policy transfers_read on public.transfers for select to authenticated using (user_id=auth.uid());
create policy transfers_delete on public.transfers for delete to authenticated using (user_id=auth.uid());
create policy transfers_insert on public.transfers for insert to authenticated with check (
  user_id=auth.uid() and occurred_on <= (now() at time zone 'America/Lima')::date
  and exists (select 1 from public.accounts a join public.accounts b on b.id=destination_id
    where a.id=source_id and a.user_id=auth.uid() and b.user_id=auth.uid()
      and a.archived_at is null and b.archived_at is null and a.account_type<>'credit_card'
      and occurred_on >= greatest(a.opened_on,b.opened_on)
      and (a.currency<>b.currency or source_cents=destination_cents))
);
create table public.balance_adjustments (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 movement_type text not null check(movement_type in ('income','expense')),
 amount_cents bigint not null check(amount_cents between 1 and 99999999999),
 occurred_on date not null, description text not null check(char_length(btrim(description)) between 1 and 160)
);
alter table public.balance_adjustments enable row level security;
grant select,insert,delete on public.balance_adjustments to authenticated;
create policy adjustments_read on public.balance_adjustments for select to authenticated using (finance_private.account_access(account_id) is not null);
create policy adjustments_insert on public.balance_adjustments for insert to authenticated with check (
 finance_private.account_access(account_id)='owner' and occurred_on<=(now() at time zone 'America/Lima')::date
 and exists(select 1 from public.accounts a where a.id=account_id and a.archived_at is null and occurred_on>=a.opened_on)
);
create policy adjustments_delete on public.balance_adjustments for delete to authenticated using(finance_private.account_access(account_id)='owner');

-- Los miembros ven solo su lado, sin UUID/nombre/importe de la otra cuenta.
create function public.transfer_legs()
returns table(id text,account_id uuid,category_id bigint,movement_type text,amount_cents bigint,
  occurred_on date,description text,affects_balance boolean,transfer_id uuid,adjustment_id uuid)
language sql stable security definer set search_path=''
as $$
  select t.id::text||'-out',t.source_id,0::bigint,'expense'::text,t.source_cents,t.occurred_on,
    'Transferencia enviada'::text,true,t.id,null::uuid from public.transfers t
    where finance_private.account_access(t.source_id) is not null
  union all
  select t.id::text||'-in',t.destination_id,0::bigint,'income'::text,t.destination_cents,t.occurred_on,
    'Transferencia recibida'::text,true,t.id,null::uuid from public.transfers t
    where finance_private.account_access(t.destination_id) is not null
  union all
  select a.id::text||'-adj',a.account_id,0::bigint,a.movement_type,a.amount_cents,a.occurred_on,
    'Ajuste: '||a.description,true,null::uuid,a.id from public.balance_adjustments a
    where finance_private.account_access(a.account_id) is not null
$$;
revoke all on function public.transfer_legs() from public,anon;
grant execute on function public.transfer_legs() to authenticated;

-- Categorías globales existentes y categorías específicas de una cuenta.
alter table public.categories add column account_id uuid references public.accounts(id) on delete cascade;
alter table public.categories add column archived_at timestamptz;
alter table public.categories drop constraint categories_movement_type_name_key;
create unique index categories_global_name_idx on public.categories(movement_type,lower(name)) where account_id is null;
create unique index categories_account_name_idx on public.categories(account_id,movement_type,lower(name)) where account_id is not null;
alter policy categories_read on public.categories using (account_id is null or finance_private.account_access(account_id) is not null);
grant insert(account_id,movement_type,name), update(name,archived_at) on public.categories to authenticated;
grant usage,select on sequence public.categories_id_seq to authenticated;
create policy categories_create on public.categories for insert to authenticated
 with check (account_id is not null and finance_private.account_access(account_id)='owner');
create policy categories_edit on public.categories for update to authenticated
 using (account_id is not null and finance_private.account_access(account_id)='owner')
 with check (account_id is not null and finance_private.account_access(account_id)='owner');
create function finance_private.guard_custom_category() returns trigger language plpgsql set search_path='' as $$
begin
 if new.account_id is not null and exists(select 1 from public.categories c where c.account_id is null and c.movement_type=new.movement_type and lower(c.name)=lower(new.name)) then
   raise exception 'La categoría predeterminada ya existe' using errcode='23505';
 end if;
 return new;
end $$;
revoke all on function finance_private.guard_custom_category() from public,anon,authenticated;
create trigger categories_custom_guard before insert or update on public.categories for each row execute function finance_private.guard_custom_category();
create function finance_private.guard_movement_category() returns trigger language plpgsql set search_path='' as $$
declare c public.categories%rowtype;
begin
  select * into c from public.categories where id=new.category_id;
  if not found or (c.account_id is not null and c.account_id<>new.account_id) then
    raise exception 'Categoría no disponible para esta cuenta' using errcode='23514';
  end if;
  if c.archived_at is not null then
    if tg_op='INSERT' then raise exception 'Categoría archivada' using errcode='23514';
    elsif new.category_id is distinct from old.category_id then raise exception 'Categoría archivada' using errcode='23514'; end if;
  end if;
  return new;
end $$;
revoke all on function finance_private.guard_movement_category() from public,anon,authenticated;
create trigger movement_category_guard before insert or update on public.movements
 for each row execute function finance_private.guard_movement_category();

create table public.budgets (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 category_id bigint not null references public.categories(id) on delete cascade,
 month date not null check (extract(day from month)=1), limit_cents bigint not null check(limit_cents between 1 and 99999999999),
 unique(account_id,category_id,month)
);
create table public.savings_goals (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 1 and 80),
 target_cents bigint not null check(target_cents between 1 and 99999999999),
 saved_cents bigint not null default 0 check(saved_cents between 0 and 99999999999), target_date date
);
create table public.recurring_movements (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 category_id bigint not null, movement_type text not null check(movement_type in ('income','expense')),
 amount_cents bigint not null check(amount_cents between 1 and 99999999999),
 description text not null check(char_length(btrim(description)) between 1 and 160),
 frequency text not null check(frequency in ('weekly','monthly')), next_due date not null,
 anchor_day smallint not null check(anchor_day between 1 and 31),
 active boolean not null default true,
 foreign key(category_id,movement_type) references public.categories(id,movement_type) on delete cascade
);
create table public.loan_plans (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references public.accounts(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 1 and 80),
 total_cents bigint not null check(total_cents between 1 and 99999999999),
 paid_cents bigint not null default 0 check(paid_cents>=0 and paid_cents<=total_cents),
 installment_cents bigint not null check(installment_cents between 1 and 99999999999),
 next_due date not null
);
create table public.card_cycles (
 id uuid primary key default gen_random_uuid(), account_id uuid not null unique references public.accounts(id) on delete cascade,
 closing_day smallint not null check(closing_day between 1 and 31),
 due_day smallint not null check(due_day between 1 and 31)
);

-- Consulta por miembros autorizados, gestión exclusivamente por propietario.
do $$
declare t text;
begin
 foreach t in array array['budgets','savings_goals','recurring_movements','loan_plans','card_cycles'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy read_member on public.%I for select to authenticated using (finance_private.account_access(account_id) is not null)',t);
  execute format('create policy owner_manage on public.%I for all to authenticated using (finance_private.account_access(account_id)=''owner'') with check (finance_private.account_access(account_id)=''owner'')',t);
 end loop;
end $$;
create function finance_private.guard_planning_category() returns trigger language plpgsql set search_path='' as $$
declare c public.categories%rowtype;
begin
 select * into c from public.categories where id=new.category_id;
 if not found or (c.account_id is not null and c.account_id<>new.account_id) or c.archived_at is not null then
  raise exception 'Categoría no disponible' using errcode='23514';
 end if;
 if tg_table_name='budgets' and c.movement_type<>'expense' then raise exception 'Presupuesto requiere gasto' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function finance_private.guard_planning_category() from public,anon,authenticated;
create trigger budgets_category_guard before insert or update on public.budgets for each row execute function finance_private.guard_planning_category();
create trigger recurring_category_guard before insert or update on public.recurring_movements for each row execute function finance_private.guard_planning_category();
create function finance_private.guard_card_cycle() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from public.accounts where id=new.account_id and account_type='credit_card') then
  raise exception 'Solo tarjetas de crédito' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function finance_private.guard_card_cycle() from public,anon,authenticated;
create trigger card_cycle_guard before insert or update on public.card_cycles for each row execute function finance_private.guard_card_cycle();

-- Confirmación de cada ocurrencia con bloqueo: un doble clic no duplica el mismo vencimiento.
create function public.post_recurring(p_id uuid,p_due date) returns uuid
language plpgsql set search_path='' as $$
declare r public.recurring_movements%rowtype; m uuid; next_month date;
begin
 select * into r from public.recurring_movements where id=p_id for update;
 if not found or finance_private.account_access(r.account_id) is distinct from 'owner'
  or not r.active or r.next_due<>p_due or p_due>(now() at time zone 'America/Lima')::date then
  raise exception 'Ocurrencia no disponible' using errcode='42501';
 end if;
 insert into public.movements(account_id,category_id,movement_type,amount_cents,occurred_on,description)
 values(r.account_id,r.category_id,r.movement_type,r.amount_cents,r.next_due,r.description) returning id into m;
 next_month := (date_trunc('month',r.next_due)+interval '1 month')::date;
 update public.recurring_movements set next_due=case when r.frequency='weekly' then r.next_due+7
 else next_month+least(r.anchor_day,extract(day from (next_month+interval '1 month - 1 day'))::int)-1 end where id=p_id;
 return m;
end $$;
revoke all on function public.post_recurring(uuid,date) from public,anon;
grant execute on function public.post_recurring(uuid,date) to authenticated;
-- Preferencia voluntaria. El trabajador solo recibe correos verificados y nunca importes.
create table public.notification_preferences (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 last_sent_on date
);
alter table public.notification_preferences enable row level security;
grant select,insert(user_id,enabled),update(user_id,enabled) on public.notification_preferences to authenticated;
create policy notifications_own on public.notification_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create function public.claim_finance_notifications()
returns table(user_id uuid,email text)
language plpgsql security definer set search_path='' as $$
declare hoy date := (now() at time zone 'America/Lima')::date;
begin
 return query
 with candidates as (
   select p.user_id from public.notification_preferences p join auth.users u on u.id=p.user_id
   where p.enabled and p.last_sent_on is distinct from hoy and u.email is not null and u.email_confirmed_at is not null
   and exists (
     select 1 from public.accounts a where a.user_id=p.user_id and a.archived_at is null and (
       exists(select 1 from public.loan_plans l where l.account_id=a.id and l.paid_cents<l.total_cents and l.next_due<=hoy+7)
       or exists(select 1 from public.recurring_movements r where r.account_id=a.id and r.active and r.next_due<=hoy+7)
       or exists(select 1 from public.savings_goals g where g.account_id=a.id and g.saved_cents<g.target_cents and g.target_date<=hoy+7)
       or exists(select 1 from public.card_cycles c cross join generate_series(0,7) as offset_day(n)
         where c.account_id=a.id and a.account_type='credit_card'
         and extract(day from hoy+offset_day.n) in (
           least(c.due_day,extract(day from date_trunc('month',hoy+offset_day.n)+interval '1 month - 1 day')::int),
           least(c.closing_day,extract(day from date_trunc('month',hoy+offset_day.n)+interval '1 month - 1 day')::int)
         ))
       or exists(select 1 from public.budgets b where b.account_id=a.id and b.month=date_trunc('month',hoy)::date
         and b.limit_cents <= (select coalesce(sum(m.amount_cents),0) from public.movements m
           where m.account_id=b.account_id and m.category_id=b.category_id and m.movement_type='expense'
             and m.occurred_on>=b.month and m.occurred_on<=hoy))
     )
   )
   order by p.user_id limit 100 for update of p skip locked
 ), claimed as (
   update public.notification_preferences p set last_sent_on=hoy from candidates c where p.user_id=c.user_id returning p.user_id
 )
 select c.user_id,u.email::text from claimed c join auth.users u on u.id=c.user_id;
end $$;
revoke all on function public.claim_finance_notifications() from public,anon,authenticated;
grant execute on function public.claim_finance_notifications() to service_role;

commit;
