begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('50000000-0000-4000-8000-000000000001','card-owner@example.com',now()),
 ('50000000-0000-4000-8000-000000000002','card-member@example.com',now()),
 ('50000000-0000-4000-8000-000000000003','card-other@example.com',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
insert into public.accounts(name,account_type,currency,opening_balance_cents,opened_on,credit_limit_cents) values
 ('Tarjeta en cuotas','credit_card','PEN',0,'2025-01-01',500000),('Banco cuotas','salary','PEN',100000,'2025-01-01',null);
select set_config('test.card',(select id::text from public.accounts where name='Tarjeta en cuotas'),true);
select set_config('test.bank',(select id::text from public.accounts where name='Banco cuotas'),true);
select set_config('test.cat',(select id::text from public.categories where movement_type='expense' limit 1),true);
select public.save_card_installment('50000000-0000-4000-8000-000000000010',false,current_setting('test.card')::uuid,current_setting('test.cat')::bigint,120000,'2025-01-10','Compra test',true,6::smallint,'2025-01-31',31::smallint);
select set_config('test.mov',(select movement_id::text from public.card_installment_plans where id='50000000-0000-4000-8000-000000000010'),true);
do $$
declare n int;
begin
 if (select count(*) from public.movements where account_id=current_setting('test.card')::uuid)<>1 then raise exception 'Compra duplicada';end if;
 if not exists(select 1 from public.movements where id=current_setting('test.mov')::uuid and amount_cents=120000 and affects_balance) then raise exception 'Compra incorrecta';end if;
 begin
  perform public.save_card_installment('50000000-0000-4000-8000-000000000010',false,current_setting('test.card')::uuid,current_setting('test.cat')::bigint,120000,'2025-01-10','Compra test',true,6::smallint,'2025-01-31',31::smallint);
  raise exception 'Solicitud repetida aceptada';
 exception when unique_violation then null;end;
 if (select count(*) from public.movements where account_id=current_setting('test.card')::uuid)<>1 then raise exception 'Reintento dejó compra huérfana';end if;
 update public.movements set amount_cents=101 where id=current_setting('test.mov')::uuid;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Edición independiente permitida';end if;
 delete from public.movements where id=current_setting('test.mov')::uuid;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Borrado independiente permitido';end if;
 begin
  perform public.save_card_installment('50000000-0000-4000-8000-000000000011',false,current_setting('test.bank')::uuid,current_setting('test.cat')::bigint,200,'2025-01-10','No tarjeta',true,2::smallint,'2025-01-31',31::smallint);
  raise exception 'Cuenta no tarjeta aceptada';
 exception when insufficient_privilege then null;end;
end $$;
select public.save_card_installment('50000000-0000-4000-8000-000000000010',true,current_setting('test.card')::uuid,current_setting('test.cat')::bigint,100001,'2025-01-10','Compra editada',true,3::smallint,'2025-01-31',31::smallint);
do $$ begin
 if not exists(select 1 from public.movements where id=current_setting('test.mov')::uuid and amount_cents=100001) then raise exception 'Compra no actualizada';end if;
 if not exists(select 1 from public.card_installment_plans where installment_count=3) then raise exception 'Calendario no actualizado';end if;
end $$;
insert into public.card_statements(account_id,closed_on,due_on,total_due_cents,minimum_due_cents) values(current_setting('test.card')::uuid,'2025-01-31','2025-02-20',33334,5000);
insert into public.card_statements(account_id,closed_on,due_on,total_due_cents,minimum_due_cents) values(current_setting('test.card')::uuid,'2025-01-31','2025-02-21',33334,6000)
 on conflict(account_id,closed_on) do update set total_due_cents=excluded.total_due_cents,minimum_due_cents=excluded.minimum_due_cents,due_on=excluded.due_on;
do $$ begin
 if (select count(*) from public.movements where account_id=current_setting('test.card')::uuid)<>1 then raise exception 'Estado duplicó deuda';end if;
 if not exists(select 1 from public.card_statements where minimum_due_cents=6000) then raise exception 'Estado no actualizado';end if;
end $$;
select public.invite_account(current_setting('test.card')::uuid,'card-member@example.com','co_owner');
select set_config('test.inv',(select id::text from public.account_invitations where email='card-member@example.com'),true);
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
select public.accept_account_invite(current_setting('test.inv')::uuid);
do $$
declare n int;
begin
 if not exists(select 1 from public.card_installment_plans) or not exists(select 1 from public.card_statements) then raise exception 'Copropietario no puede consultar';end if;
 begin
  perform public.save_card_installment('50000000-0000-4000-8000-000000000010',true,current_setting('test.card')::uuid,current_setting('test.cat')::bigint,200,'2025-01-10','No autorizado',true,2::smallint,'2025-01-31',31::smallint);
  raise exception 'Copropietario editó compra';
 exception when insufficient_privilege then null;end;
 begin
  perform public.delete_card_installment('50000000-0000-4000-8000-000000000010');
  raise exception 'Copropietario eliminó compra';
 exception when insufficient_privilege then null;end;
 update public.movements set amount_cents=200 where id=current_setting('test.mov')::uuid;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Copropietario editó movimiento vinculado';end if;
 update public.card_statements set minimum_due_cents=10;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Copropietario editó estado';end if;
 begin
  insert into public.card_statements(account_id,closed_on,due_on,total_due_cents,minimum_due_cents) values(current_setting('test.card')::uuid,'2025-02-28','2025-03-20',100,10);
  raise exception 'Copropietario creó estado';
 exception when insufficient_privilege then null;end;
 insert into public.movements(account_id,category_id,movement_type,amount_cents,occurred_on) values(current_setting('test.card')::uuid,current_setting('test.cat')::bigint,'expense',100,'2025-02-01');
end $$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.card_installment_plans) or exists(select 1 from public.card_statements) then raise exception 'Tercero accedió a datos';end if;
end $$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
select public.delete_card_installment('50000000-0000-4000-8000-000000000010');
do $$ begin
 if exists(select 1 from public.card_installment_plans) or exists(select 1 from public.movements where id=current_setting('test.mov')::uuid) then raise exception 'Borrado no atómico';end if;
 if (select count(*) from public.movements where account_id=current_setting('test.card')::uuid)<>1 then raise exception 'Se borró movimiento ajeno a cuotas';end if;
end $$;
rollback;
