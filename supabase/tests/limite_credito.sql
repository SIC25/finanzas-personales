-- Ejecutar en base de datos de prueba con las migraciones aplicadas.
begin;
insert into auth.users(id, email, email_confirmed_at) values
 ('20000000-0000-4000-8000-000000000001', 'credit-owner@example.com', now()),
 ('20000000-0000-4000-8000-000000000002', 'credit-co@example.com', now());
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);

do $$
begin
  begin
    insert into public.accounts(name, account_type, currency, opening_balance_cents, opened_on)
    values ('Sin limite', 'credit_card', 'PEN', 0, '2026-01-01');
    raise exception 'Tarjeta sin límite aceptada';
  exception when check_violation then null; end;
  begin
    insert into public.accounts(name, account_type, currency, opening_balance_cents, opened_on, credit_limit_cents)
    values ('Limite cero', 'credit_card', 'PEN', 0, '2026-01-01', 0);
    raise exception 'Límite cero aceptado';
  exception when check_violation then null; end;
  begin
    insert into public.accounts(name, account_type, currency, opening_balance_cents, opened_on, credit_limit_cents)
    values ('Cuenta no tarjeta', 'yape', 'PEN', 0, '2026-01-01', 100);
    raise exception 'Límite en cuenta no tarjeta aceptado';
  exception when check_violation then null; end;
end $$;

insert into public.accounts(name, account_type, currency, opening_balance_cents, opened_on, credit_limit_cents)
values ('Tarjeta test', 'credit_card', 'PEN', 100000, '2026-01-01', 500000);
select set_config('test.credit_id', (select id::text from public.accounts where name='Tarjeta test'), true);
update public.accounts set credit_limit_cents=600000 where id=current_setting('test.credit_id')::uuid;
do $$
begin
  if not exists (select 1 from public.accounts where credit_limit_cents=600000) then
    raise exception 'Propietario no pudo editar límite';
  end if;
  begin
    update public.accounts set credit_limit_cents=null where id=current_setting('test.credit_id')::uuid;
    raise exception 'Límite eliminado incorrectamente';
  exception when check_violation then null; end;
end $$;

select public.invite_account(current_setting('test.credit_id')::uuid, 'credit-co@example.com', 'co_owner');
select set_config('test.credit_invite', (select id::text from public.account_invitations where email='credit-co@example.com'), true);
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);
select public.accept_account_invite(current_setting('test.credit_invite')::uuid);
do $$
begin
  if not exists (select 1 from public.accounts where credit_limit_cents=600000) then
    raise exception 'Copropietario no puede consultar límite';
  end if;
  begin
    update public.accounts set credit_limit_cents=800000 where id=current_setting('test.credit_id')::uuid;
    raise exception 'Copropietario pudo editar límite';
  exception when insufficient_privilege then null; end;
  -- El registro de gastos reales no se bloquea aunque se supere la línea.
  insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on)
  values (current_setting('test.credit_id')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 700000, '2026-01-02');
end $$;
rollback;
