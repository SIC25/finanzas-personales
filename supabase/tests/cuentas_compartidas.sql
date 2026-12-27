-- Ejecutar únicamente en una BD de pruebas con las migraciones aplicadas.
-- Todas las filas de prueba se revierten al final.
begin;

insert into auth.users(id, email, email_confirmed_at) values
 ('10000000-0000-4000-8000-000000000001', 'owner-test@example.com', now()),
 ('10000000-0000-4000-8000-000000000002', 'co-test@example.com', now()),
 ('10000000-0000-4000-8000-000000000003', 'reader-test@example.com', now()),
 ('10000000-0000-4000-8000-000000000004', 'other-test@example.com', now()),
 ('10000000-0000-4000-8000-000000000005', 'unconfirmed-test@example.com', null);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
insert into public.accounts(name, account_type, currency, opening_balance_cents, opened_on)
values ('Compartida test', 'yape', 'PEN', 10000, '2026-01-01'), ('Privada test', 'plin', 'PEN', 5000, '2026-01-01');
select set_config('test.shared_id', (select id::text from public.accounts where name='Compartida test'), true);
select set_config('test.private_id', (select id::text from public.accounts where name='Privada test'), true);
insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on)
values (current_setting('test.shared_id')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 500, '2026-01-02'),
 (current_setting('test.private_id')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 100, '2026-01-02');

select public.invite_account(current_setting('test.shared_id')::uuid,'CO-TEST@example.com','co_owner');
select public.invite_account(current_setting('test.shared_id')::uuid,'reader-test@example.com','reader');
select public.invite_account(current_setting('test.shared_id')::uuid,'unconfirmed-test@example.com','reader');
select set_config('test.co_invite', (select id::text from public.account_invitations where email='co-test@example.com'), true);
select set_config('test.reader_invite', (select id::text from public.account_invitations where email='reader-test@example.com'), true);
select set_config('test.unconfirmed_invite', (select id::text from public.account_invitations where email='unconfirmed-test@example.com'), true);

-- Incluso con el UUID de una invitación, un tercero no puede aceptarla ni leer cuentas.
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
do $$
begin
  if exists (select 1 from public.accounts) or exists (select 1 from public.movements)
    or exists (select 1 from public.account_invitations) then raise exception 'Aislamiento de tercero incorrecto'; end if;
  begin
    perform public.accept_account_invite(current_setting('test.co_invite')::uuid);
    raise exception 'Tercero pudo aceptar';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000005', true);
do $$
begin
  if exists (select 1 from public.account_invitations) then raise exception 'Correo sin verificar puede ver invitaciones'; end if;
  begin
    perform public.accept_account_invite(current_setting('test.unconfirmed_invite')::uuid);
    raise exception 'Correo sin verificar pudo aceptar';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  if (select count(*) from public.account_invitations) <> 1 or exists (select 1 from public.accounts) then raise exception 'Invitación filtra datos'; end if;
end $$;
select public.accept_account_invite(current_setting('test.co_invite')::uuid);
do $$
declare n integer;
begin
  if (select count(*) from public.accounts) <> 1 or (select count(*) from public.movements) <> 1
    then raise exception 'Copropietario no ve exclusivamente la cuenta compartida'; end if;
  insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on)
  values (current_setting('test.shared_id')::uuid, (select id from public.categories where movement_type='income' limit 1), 'income', 200, '2026-01-03');
  if not exists (select 1 from public.movements where amount_cents=200 and
    user_id='10000000-0000-4000-8000-000000000001' and created_by=auth.uid())
    then raise exception 'Movimiento no conserva dueño y creador'; end if;
  update public.movements set amount_cents=600 where amount_cents=500;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Copropietario no pudo editar movimiento histórico'; end if;
  delete from public.movements where amount_cents=200;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Copropietario no pudo borrar movimiento'; end if;
  update public.accounts set name='Compartida editada' where id=current_setting('test.shared_id')::uuid;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Copropietario no pudo editar nombre'; end if;
  begin
    update public.accounts set opening_balance_cents=123 where id=current_setting('test.shared_id')::uuid;
    raise exception 'Copropietario cambió la apertura';
  exception when insufficient_privilege then null; end;
  delete from public.accounts where id=current_setting('test.shared_id')::uuid;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Copropietario pudo eliminar cuenta'; end if;
  begin
    perform public.invite_account(current_setting('test.shared_id')::uuid,'other-test@example.com','reader');
    raise exception 'Copropietario pudo invitar';
  exception when insufficient_privilege then null; end;
  begin
    perform public.manage_account_member(current_setting('test.shared_id')::uuid,auth.uid(),'reader');
    raise exception 'Copropietario pudo administrar miembros';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.account_members(account_id, member_id, member_email, role)
    values(current_setting('test.private_id')::uuid,auth.uid(),'co-test@example.com','co_owner');
    raise exception 'Inserción directa de membresía permitida';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
select public.accept_account_invite(current_setting('test.reader_invite')::uuid);
do $$
declare n integer;
begin
  if (select count(*) from public.accounts) <> 1 or (select count(*) from public.movements) <> 1
    then raise exception 'Lector no ve exclusivamente la cuenta compartida'; end if;
  if (select count(*) from public.account_members) <> 1 then raise exception 'Lector puede ver miembros ajenos'; end if;
  begin
    insert into public.movements(account_id, category_id, movement_type, amount_cents, occurred_on)
    values (current_setting('test.shared_id')::uuid, (select id from public.categories where movement_type='expense' limit 1), 'expense', 25, '2026-01-04');
    raise exception 'Lector pudo crear movimiento';
  exception when insufficient_privilege then null; end;
  update public.movements set amount_cents=1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Lector pudo editar movimiento'; end if;
  delete from public.movements;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Lector pudo borrar movimiento'; end if;
  update public.accounts set name='No permitido';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Lector pudo editar cuenta'; end if;
  delete from public.accounts;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Lector pudo eliminar cuenta'; end if;
end $$;
select public.leave_shared_account(current_setting('test.shared_id')::uuid);
do $$ begin
  if exists(select 1 from public.accounts) then raise exception 'Abandono no revocó acceso'; end if;
end $$;

-- Administrador puede cambiar el rol y retirarlo; el saldo/historial permanece.
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select public.manage_account_member(current_setting('test.shared_id')::uuid,'10000000-0000-4000-8000-000000000002','reader');
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$ declare n integer; begin
  update public.movements set amount_cents=1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Cambio de rol no restringió escritura'; end if;
end $$;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select public.manage_account_member(current_setting('test.shared_id')::uuid,'10000000-0000-4000-8000-000000000002',null);
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$ begin
  if exists(select 1 from public.accounts) or exists(select 1 from public.movements) then raise exception 'Revocación no aisló cuenta'; end if;
end $$;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$ begin
  if (select count(*) from public.accounts) <> 2 or (select count(*) from public.movements) <> 2 then raise exception 'Historial o cuenta privada perdidos'; end if;
end $$;
-- El dueño aún puede borrar su cuenta; el borrado en cascada mantiene la regla del MVP.
delete from public.accounts where id=current_setting('test.shared_id')::uuid;
do $$ begin
  if (select count(*) from public.accounts) <> 1 or (select count(*) from public.movements) <> 1
    or exists (select 1 from public.account_invitations) then raise exception 'Cascada incorrecta'; end if;
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  begin
    perform public.invite_account(current_setting('test.private_id')::uuid,'other-test@example.com','reader');
    raise exception 'Anónimo pudo invitar';
  exception when insufficient_privilege then null; end;
end $$;

rollback;
