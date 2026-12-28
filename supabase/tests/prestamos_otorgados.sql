begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('60000000-0000-4000-8000-000000000001','loan-owner@example.com',now()),
 ('60000000-0000-4000-8000-000000000002','loan-member@example.com',now()),
 ('60000000-0000-4000-8000-000000000003','loan-other@example.com',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000001',true);
insert into public.accounts(name,account_type,currency,opening_balance_cents,opened_on) values
 ('Loan source','salary','PEN',300000,'2025-01-01'),('Loan target','salary','PEN',0,'2025-01-01');
select set_config('test.source',(select id::text from public.accounts where name='Loan source'),true);
select set_config('test.target',(select id::text from public.accounts where name='Loan target'),true);
select public.save_granted_loan('60000000-0000-4000-8000-000000000010',false,current_setting('test.source')::uuid,'Persona','Nota',200000,'2025-01-02',true,'fixed','[{"due_on":"2025-02-01","principal_cents":100000,"interest_cents":10000},{"due_on":"2025-03-01","principal_cents":100000,"interest_cents":10000}]');
select public.pay_granted_loan('60000000-0000-4000-8000-000000000020','60000000-0000-4000-8000-000000000010',current_setting('test.target')::uuid,55000,'2025-02-01','Pago',true);
do $$ begin
 if not exists(select 1 from public.loan_payment_history() where principal_cents=45000 and interest_cents=10000) then raise exception 'Distribución incorrecta';end if;
 if (select count(*) from public.granted_loan_legs())<>3 then raise exception 'Movimientos incompletos';end if;
 begin
  perform public.pay_granted_loan('60000000-0000-4000-8000-000000000021','60000000-0000-4000-8000-000000000010',current_setting('test.target')::uuid,999999,'2025-02-02','Exceso',true);
  raise exception 'Sobrepago aceptado';
 exception when invalid_parameter_value then null; end;
 if (select count(*) from public.loan_payment_history())<>1 then raise exception 'Sobrepago no revertido';end if;
end $$;
select public.invite_account(current_setting('test.source')::uuid,'loan-member@example.com','co_owner');
select set_config('test.inv',(select id::text from public.account_invitations where email='loan-member@example.com'),true);
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000002',true);
select public.accept_account_invite(current_setting('test.inv')::uuid);
do $$ begin
 if (select count(*) from public.granted_loans)<>1 or (select count(*) from public.granted_loan_legs())<>1 then raise exception 'Acceso compartido incorrecto';end if;
 if exists(select 1 from public.loan_payment_history() where destination_id is not null or description<>'') then raise exception 'Se reveló cuenta no compartida';end if;
 begin
  perform public.manage_granted_loan('60000000-0000-4000-8000-000000000010','reverse','60000000-0000-4000-8000-000000000020',null,'','');
  raise exception 'Editor pudo revertir';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000003',true);
do $$ begin
 if exists(select 1 from public.granted_loans) or exists(select 1 from public.loan_payment_history()) or exists(select 1 from public.granted_loan_legs()) then raise exception 'Fuga de datos';end if;
end $$;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000001',true);
select public.manage_granted_loan('60000000-0000-4000-8000-000000000010','reverse','60000000-0000-4000-8000-000000000020',null,'','');
select public.manage_granted_loan('60000000-0000-4000-8000-000000000010','cancel',null,null,'','');
do $$ begin
 if exists(select 1 from public.granted_loan_legs()) or exists(select 1 from public.granted_allocations) then raise exception 'Anulación incompleta';end if;
end $$;
rollback;
