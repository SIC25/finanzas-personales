-- Solo en BD de pruebas, con migraciones aplicadas. Revierte todos los datos.
begin;
insert into auth.users(id, email, email_confirmed_at) values
 ('30000000-0000-4000-8000-000000000001', 'history-owner@example.com', now()),
 ('30000000-0000-4000-8000-000000000002', 'history-co@example.com', now()),
 ('30000000-0000-4000-8000-000000000003', 'history-reader@example.com', now()),
 ('30000000-0000-4000-8000-000000000004', 'history-other@example.com', now());

set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
insert into public.accounts(name, account_type, currency, opening_balance_cents, opened_on)
values ('Historial test', 'yape', 'PEN', 300000, '2026-01-01');
select set_config('test.history_account', (select id::text from public.accounts where name='Historial test'), true);
insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on, description)
values (current_setting('test.history_account')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 100, '2026-01-02', 'normal');
insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on, description, affects_balance)
values (current_setting('test.history_account')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 200, '2025-12-01', 'historico', false);
select set_config('test.normal_id', (select id::text from public.movements where description='normal'), true);
select set_config('test.history_id', (select id::text from public.movements where description='historico'), true);
do $$
begin
  if not exists(select 1 from public.movements where id=current_setting('test.normal_id')::uuid and affects_balance) then raise exception 'El valor por defecto no es normal'; end if;
  if not exists(select 1 from public.movements where id=current_setting('test.history_id')::uuid and not affects_balance) then raise exception 'Propietario no pudo registrar histórico'; end if;
end $$;
select public.invite_account(current_setting('test.history_account')::uuid, 'history-co@example.com', 'co_owner');
select public.invite_account(current_setting('test.history_account')::uuid, 'history-reader@example.com', 'reader');
select set_config('test.history_co_invite', (select id::text from public.account_invitations where email='history-co@example.com'), true);
select set_config('test.history_reader_invite', (select id::text from public.account_invitations where email='history-reader@example.com'), true);

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000002', true);
select public.accept_account_invite(current_setting('test.history_co_invite')::uuid);
do $$
declare n integer;
begin
  if not exists(select 1 from public.movements where id=current_setting('test.history_id')::uuid and not affects_balance) then raise exception 'Copropietario no puede consultar histórico'; end if;
  begin
    insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on, affects_balance)
    values (current_setting('test.history_account')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 200, '2026-01-02', false);
    raise exception 'Copropietario creó histórico';
  exception when insufficient_privilege then null; end;
  begin
    update public.movements set affects_balance=false where id=current_setting('test.normal_id')::uuid;
    raise exception 'Copropietario convirtió normal a histórico';
  exception when insufficient_privilege then null; end;
  update public.movements set affects_balance=true where id=current_setting('test.history_id')::uuid;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Copropietario convirtió histórico a normal'; end if;
  update public.movements set amount_cents=900 where id=current_setting('test.history_id')::uuid;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Copropietario editó histórico'; end if;
  delete from public.movements where id=current_setting('test.history_id')::uuid;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Copropietario borró histórico'; end if;
  update public.movements set amount_cents=150 where id=current_setting('test.normal_id')::uuid;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Copropietario no puede editar normal'; end if;
  insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on, description)
  values (current_setting('test.history_account')::uuid, (select id from public.categories where movement_type='income' limit 1), 'income', 300, '2026-01-02', 'normal-co');
  delete from public.movements where description='normal-co';
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Copropietario no puede eliminar normal'; end if;
end $$;

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000003', true);
select public.accept_account_invite(current_setting('test.history_reader_invite')::uuid);
do $$
declare n integer;
begin
  if not exists(select 1 from public.movements where id=current_setting('test.history_id')::uuid) then raise exception 'Lector no puede consultar histórico'; end if;
  update public.movements set affects_balance=true where id=current_setting('test.history_id')::uuid;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Lector pudo editar'; end if;
  delete from public.movements where id=current_setting('test.history_id')::uuid;
  get diagnostics n=row_count;
  if n<>0 then raise exception 'Lector pudo eliminar'; end if;
end $$;

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000004', true);
do $$ begin
  if exists(select 1 from public.movements where account_id=current_setting('test.history_account')::uuid) then raise exception 'Tercero puede leer movimientos'; end if;
end $$;

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
do $$
declare n integer;
begin
  update public.movements set affects_balance=false where id=current_setting('test.normal_id')::uuid;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Propietario no pudo convertir normal a histórico'; end if;
  update public.movements set affects_balance=true where id=current_setting('test.history_id')::uuid;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Propietario no pudo convertir histórico a normal'; end if;
  delete from public.movements where id=current_setting('test.normal_id')::uuid;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Propietario no pudo borrar histórico'; end if;
end $$;
rollback;
