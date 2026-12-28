begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('40000000-0000-4000-8000-000000000001','plan-owner@example.com',now()),
 ('40000000-0000-4000-8000-000000000002','plan-member@example.com',now()),
 ('40000000-0000-4000-8000-000000000003','plan-other@example.com',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
insert into public.accounts(name,account_type,currency,opening_balance_cents,opened_on,credit_limit_cents) values
 ('Banco test','salary','PEN',100000,'2025-01-01',null),
 ('Tarjeta plan','credit_card','PEN',20000,'2025-01-01',50000),
 ('Divisa test','salary','USD',0,'2025-01-01',null);
select set_config('test.bank',(select id::text from public.accounts where name='Banco test'),true);
select set_config('test.card',(select id::text from public.accounts where name='Tarjeta plan'),true);
select set_config('test.fx',(select id::text from public.accounts where name='Divisa test'),true);
insert into public.transfers(source_id,destination_id,source_cents,destination_cents,occurred_on)
values(current_setting('test.bank')::uuid,current_setting('test.card')::uuid,10000,10000,'2025-01-03'),
(current_setting('test.bank')::uuid,current_setting('test.fx')::uuid,3700,1000,'2025-01-03');
insert into public.balance_adjustments(account_id,movement_type,amount_cents,occurred_on,description)
values(current_setting('test.bank')::uuid,'income',500,'2025-01-03','Conciliación');
do $$
begin
 if (select count(*) from public.transfer_legs())<>5 then raise exception 'Faltan lados';end if;
 begin
  insert into public.transfers(source_id,destination_id,source_cents,destination_cents,occurred_on) values(current_setting('test.bank')::uuid,current_setting('test.card')::uuid,100,200,'2025-01-03');
  raise exception 'Se aceptó transferencia de moneda igual con importes distintos';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.transfers(source_id,destination_id,source_cents,destination_cents,occurred_on) values(current_setting('test.card')::uuid,current_setting('test.bank')::uuid,100,100,'2025-01-03');
  raise exception 'Se aceptó tarjeta como origen';
 exception when insufficient_privilege then null;end;
end $$;
insert into public.categories(account_id,movement_type,name) values(current_setting('test.bank')::uuid,'expense','Curso test');
select set_config('test.custom_cat',(select id::text from public.categories where name='Curso test'),true);
do $$
begin
 begin
  insert into public.movements(account_id,category_id,movement_type,amount_cents,occurred_on) values(current_setting('test.card')::uuid,current_setting('test.custom_cat')::bigint,'expense',100,'2025-01-03');
  raise exception 'Se aceptó categoría ajena a la cuenta';
 exception when check_violation then null;end;
end $$;
insert into public.budgets(account_id,category_id,month,limit_cents) values(current_setting('test.bank')::uuid,current_setting('test.custom_cat')::bigint,'2025-01-01',1000);
insert into public.savings_goals(account_id,name,target_cents,saved_cents) values(current_setting('test.bank')::uuid,'Meta test',5000,2000);
insert into public.loan_plans(account_id,name,total_cents,paid_cents,installment_cents,next_due) values(current_setting('test.bank')::uuid,'Préstamo test',5000,1000,500,'2025-01-03');
insert into public.card_cycles(account_id,closing_day,due_day) values(current_setting('test.card')::uuid,31,5);
insert into public.recurring_movements(account_id,category_id,movement_type,amount_cents,description,frequency,next_due,anchor_day)
values(current_setting('test.bank')::uuid,current_setting('test.custom_cat')::bigint,'expense',200,'Recurrencia test','monthly','2025-01-31',31);
select set_config('test.rec',(select id::text from public.recurring_movements where description='Recurrencia test'),true);
select public.post_recurring(current_setting('test.rec')::uuid,'2025-01-31');
do $$
begin
 if not exists(select 1 from public.recurring_movements where next_due='2025-02-28') then raise exception 'Fecha incorrecta';end if;
 begin
  perform public.post_recurring(current_setting('test.rec')::uuid,'2025-01-31');
  raise exception 'Duplicó recurrencia';
 exception when insufficient_privilege then null;end;
end $$;
insert into public.notification_preferences(user_id,enabled) values(auth.uid(),true) on conflict(user_id) do update set user_id=excluded.user_id,enabled=excluded.enabled;
select public.invite_account(current_setting('test.bank')::uuid,'plan-member@example.com','co_owner');
select set_config('test.invite',(select id::text from public.account_invitations where email='plan-member@example.com'),true);
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
select public.accept_account_invite(current_setting('test.invite')::uuid);
do $$
declare n int;
begin
 if (select count(*) from public.transfer_legs())<>3 or exists(select 1 from public.transfers) then raise exception 'Se filtró la otra cuenta';end if;
 if not exists(select 1 from public.budgets) or not exists(select 1 from public.categories where name='Curso test') then raise exception 'Miembro no pudo consultar';end if;
 update public.budgets set limit_cents=500;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Copropietario editó presupuesto';end if;
 begin
  insert into public.balance_adjustments(account_id,movement_type,amount_cents,occurred_on,description)
  values(current_setting('test.bank')::uuid,'income',100,'2025-01-03','No autorizado');
  raise exception 'Copropietario creó ajuste';
 exception when insufficient_privilege then null;end;
 begin
  perform public.post_recurring(current_setting('test.rec')::uuid,'2025-02-28');
  raise exception 'Copropietario ejecutó recurrencia';
 exception when insufficient_privilege then null;end;
 begin
  perform public.claim_finance_notifications();
  raise exception 'Miembro accedió a destinatarios de correo';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.transfer_legs()) or exists(select 1 from public.budgets) or exists(select 1 from public.categories where name='Curso test') then raise exception 'Datos financieros de otro usuario visibles';end if;
end $$;
reset role;
set local role service_role;
do $$
begin
 if (select count(*) from public.claim_finance_notifications())<>1 then raise exception 'No se encontró el aviso';end if;
 if exists(select 1 from public.claim_finance_notifications()) then raise exception 'Se reclamó aviso dos veces';end if;
end $$;
rollback;
