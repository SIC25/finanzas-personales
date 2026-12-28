begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('70000000-0000-4000-8000-000000000001','debt-owner@example.com',now()),
 ('70000000-0000-4000-8000-000000000002','debt-member@example.com',now()),
 ('70000000-0000-4000-8000-000000000003','debt-other@example.com',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
insert into public.accounts(name,account_type,currency,opening_balance_cents,opened_on) values
 ('Debt bank','salary','PEN',100000,'2025-01-01'),('Debt target','salary','PEN',0,'2025-01-01'),('Debt USD','salary','USD',0,'2025-01-01');
select set_config('test.a',(select id::text from public.accounts where name='Debt bank'),true);
select set_config('test.b',(select id::text from public.accounts where name='Debt target'),true);
select set_config('test.usd',(select id::text from public.accounts where name='Debt USD'),true);
select set_config('test.cat',(select id::text from public.categories where movement_type='expense' limit 1),true);
select set_config('test.income',(select id::text from public.categories where movement_type='income' limit 1),true);
-- 120 soles de compra, de los cuales 80 son reembolsables. No se crea otra salida.
select public.create_personal_debt('70000000-0000-4000-8000-000000000010',current_setting('test.a')::uuid,'receivable','Juan','Cena','', 'expense',8000,'2025-02-01','2025-02-20','real',null,12000,current_setting('test.cat')::bigint,null,null,null);
select set_config('test.mov',(select origin_movement_id::text from public.personal_debts where id='70000000-0000-4000-8000-000000000010'),true);
do $$ begin
 if (select count(*) from public.movements where account_id=current_setting('test.a')::uuid)<>1 then raise exception 'Compra duplicada';end if;
 if not exists(select 1 from public.debt_movement_allocations() where movement_id=current_setting('test.mov')::uuid and reserved_cents=8000 and metric_reduction_cents=8000) then raise exception 'Reclasificación errónea';end if;
 begin
  perform public.create_personal_debt('70000000-0000-4000-8000-000000000011',current_setting('test.a')::uuid,'receivable','Otra','Exceso','','expense',4001,'2025-02-01',null,'linked',current_setting('test.mov')::uuid,null,null,null,null,null);
  raise exception 'Sobreasignación aceptada';
 exception when invalid_parameter_value then null;end;
 begin
  update public.movements set amount_cents=100 where id=current_setting('test.mov')::uuid;
  raise exception 'Edición de vínculo aceptada';
 exception when invalid_parameter_value then null;end;
end $$;
select public.revise_personal_debt('70000000-0000-4000-8000-000000000010',7000,'2025-02-01');
do $$ begin
 if not exists(select 1 from public.debt_movement_allocations() where movement_id=current_setting('test.mov')::uuid and metric_reduction_cents=7000) then raise exception 'Corrección no reflejada';end if;
end $$;
select public.revise_personal_debt('70000000-0000-4000-8000-000000000010',8000,'2025-02-01');
-- Cobro parcial en cuenta diferente con comprobante privado.
select public.settle_personal_debt('70000000-0000-4000-8000-000000000020','70000000-0000-4000-8000-000000000010',current_setting('test.b')::uuid,3000,'2025-02-05','real',null,'Abono','ticket.pdf','application/pdf','JVBERi0x');
do $$ begin
 if not exists(select 1 from public.personal_debt_legs() where account_id=current_setting('test.b')::uuid and amount_cents=3000 and debt_component='settlement' and movement_type='income' and affects_balance) then raise exception 'Abono real no reflejado';end if;
 if not exists(select 1 from public.debt_receipt('70000000-0000-4000-8000-000000000020') where mime='application/pdf') then raise exception 'Comprobante no disponible';end if;
 begin
  perform public.settle_personal_debt('70000000-0000-4000-8000-000000000021','70000000-0000-4000-8000-000000000010',current_setting('test.b')::uuid,5001,'2025-02-06','real',null,'',null,null,null);
  raise exception 'Sobrepago aceptado';
 exception when invalid_parameter_value then null;end;
 begin
  perform public.settle_personal_debt('70000000-0000-4000-8000-000000000021','70000000-0000-4000-8000-000000000010',current_setting('test.usd')::uuid,100,'2025-02-06','real',null,'',null,null,null);
  raise exception 'Mezcla de moneda aceptada';
 exception when insufficient_privilege then null;end;
end $$;
-- El otro cobro ya se registró como ingreso: se vincula sin generar otro movimiento.
insert into public.movements(account_id,category_id,movement_type,amount_cents,occurred_on,description,affects_balance)
 values(current_setting('test.b')::uuid,current_setting('test.income')::bigint,'income',5000,'2025-02-06','Devolución registrada',true);
select set_config('test.refund',(select id::text from public.movements where description='Devolución registrada'),true);
select public.settle_personal_debt('70000000-0000-4000-8000-000000000021','70000000-0000-4000-8000-000000000010',current_setting('test.b')::uuid,5000,'2025-02-06','linked',current_setting('test.refund')::uuid,'',null,null,null);
do $$ begin
 if not exists(select 1 from public.debt_movement_allocations() where movement_id=current_setting('test.refund')::uuid and metric_reduction_cents=5000) then raise exception 'Ingreso vinculado no reclasificado';end if;
 if (select count(*) from public.personal_debt_legs())<>1 then raise exception 'Abono vinculado duplicado';end if;
end $$;
-- Gasto pagado por otra persona: se reconoce el gasto y se paga posteriormente sin contarlo dos veces.
select public.create_personal_debt('70000000-0000-4000-8000-000000000012',current_setting('test.a')::uuid,'payable','Carlos','Transporte','','expense',6000,'2025-02-03',null,'pending',null,null,current_setting('test.cat')::bigint,null,null,null);
select public.settle_personal_debt('70000000-0000-4000-8000-000000000022','70000000-0000-4000-8000-000000000012',current_setting('test.a')::uuid,2000,'2025-02-07','historical',null,'',null,null,null);
do $$ begin
 if not exists(select 1 from public.personal_debt_legs() where debt_id='70000000-0000-4000-8000-000000000012' and debt_component='recognition' and amount_cents=6000 and not affects_balance) then raise exception 'Reconocimiento incorrecto';end if;
 if not exists(select 1 from public.personal_debt_legs() where id='70000000-0000-4000-8000-000000000022-debt-settlement' and not affects_balance) then raise exception 'Historico afectó saldo';end if;
end $$;
-- Adelanto histórico por cobrar: sin saldo y sin nuevo gasto.
select public.create_personal_debt('70000000-0000-4000-8000-000000000013',current_setting('test.a')::uuid,'receivable','Andrea','Adelanto','','advance',2000,'2025-02-03',null,'historical',null,null,null,null,null,null);
select public.invite_account(current_setting('test.a')::uuid,'debt-member@example.com','co_owner');
select set_config('test.inv',(select id::text from public.account_invitations where email='debt-member@example.com'),true);
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
select public.accept_account_invite(current_setting('test.inv')::uuid);
do $$ begin
 if (select count(*) from public.personal_debts)<>3 then raise exception 'Consulta compartida no disponible';end if;
 if exists(select 1 from public.debt_payment_history() where id='70000000-0000-4000-8000-000000000020' and (account_id is not null or has_receipt or notes<>'')) then raise exception 'Cuenta/comprobante privado revelado';end if;
 if exists(select 1 from public.debt_receipt('70000000-0000-4000-8000-000000000020')) then raise exception 'Fuga de comprobante';end if;
 begin
  perform public.manage_personal_debt('70000000-0000-4000-8000-000000000012','reverse','70000000-0000-4000-8000-000000000022','','','',null);
  raise exception 'Editor pudo modificar deuda';
 exception when insufficient_privilege then null;end;
 begin
  perform public.create_personal_debt('70000000-0000-4000-8000-000000000014',current_setting('test.a')::uuid,'receivable','Otro','Prueba','','advance',100,'2025-02-01',null,'historical',null,null,null,null,null,null);
  raise exception 'Editor pudo crear registro histórico';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.personal_debts) or exists(select 1 from public.debt_payment_history()) or exists(select 1 from public.debt_movement_allocations()) or exists(select 1 from public.personal_debt_legs()) then raise exception 'Fuga de información a tercero';end if;
end $$;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
select public.manage_personal_debt('70000000-0000-4000-8000-000000000010','reverse','70000000-0000-4000-8000-000000000021','','','',null);
select public.manage_personal_debt('70000000-0000-4000-8000-000000000010','reverse','70000000-0000-4000-8000-000000000020','','','',null);
select public.manage_personal_debt('70000000-0000-4000-8000-000000000010','cancel',null,'','','',null);
do $$ begin
 if exists(select 1 from public.debt_movement_allocations() where movement_id in(current_setting('test.mov')::uuid,current_setting('test.refund')::uuid)) then raise exception 'Reserva no liberada';end if;
 if not exists(select 1 from public.movements where id=current_setting('test.mov')::uuid and amount_cents=12000) then raise exception 'Se borró la compra original';end if;
 if exists(select 1 from public.debt_receipt('70000000-0000-4000-8000-000000000020')) then raise exception 'Comprobante huérfano';end if;
end $$;
rollback;
