begin;

-- El dueño financiero permanece en accounts.user_id y movements.user_id.
-- Las invitaciones se aceptan en la aplicación mediante correo verificado.
create schema if not exists finance_private;
revoke all on schema finance_private from public, anon, authenticated;
grant usage on schema finance_private to authenticated;

create table public.account_members (
  account_id uuid not null references public.accounts(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  member_email text not null,
  role text not null check (role in ('co_owner', 'reader')),
  created_at timestamptz not null default now(),
  primary key (account_id, member_id)
);
create index account_members_member_idx on public.account_members(member_id);

create table public.account_invitations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  account_name text not null,
  email text not null check (email = lower(btrim(email)) and char_length(email) <= 254),
  role text not null check (role in ('co_owner', 'reader')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  unique (account_id, email)
);
create index account_invitations_email_idx on public.account_invitations(email);

alter table public.account_members enable row level security;
alter table public.account_invitations enable row level security;
revoke all on public.account_members, public.account_invitations from public, anon, authenticated;
grant select on public.account_members, public.account_invitations to authenticated;

-- Funciones auxiliares no expuestas por PostgREST. Nunca aceptan un ID de usuario externo.
create function finance_private.account_access(p_account uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case when a.user_id = (select auth.uid()) then 'owner' else m.role end
  from public.accounts a
  left join public.account_members m
    on m.account_id = a.id and m.member_id = (select auth.uid())
  where a.id = p_account
    and (a.user_id = (select auth.uid()) or m.member_id is not null)
$$;

create function finance_private.verified_email()
returns text language sql stable security definer set search_path = ''
as $$
  select lower(btrim(u.email)) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

revoke all on function finance_private.account_access(uuid),
  finance_private.verified_email() from public, anon, authenticated;
grant execute on function finance_private.account_access(uuid),
  finance_private.verified_email() to authenticated;

create policy members_read on public.account_members for select to authenticated
  using (member_id = (select auth.uid()) or finance_private.account_access(account_id) = 'owner');

create policy invitations_read on public.account_invitations for select to authenticated
  using (finance_private.account_access(account_id) = 'owner'
    or (email = (select finance_private.verified_email()) and expires_at > now()));

drop policy accounts_read_own on public.accounts;
create policy accounts_read_shared on public.accounts for select to authenticated
  using (finance_private.account_access(id) is not null);

-- El copropietario puede modificar nombre y propósito, no la apertura ni el archivado.
drop policy accounts_update_own on public.accounts;
create policy accounts_update_shared on public.accounts for update to authenticated
  using (finance_private.account_access(id) in ('owner', 'co_owner'))
  with check (finance_private.account_access(id) in ('owner', 'co_owner'));

create function finance_private.guard_account_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if finance_private.account_access(old.id) = 'co_owner' and (
    new.opening_balance_cents is distinct from old.opening_balance_cents
    or new.opened_on is distinct from old.opened_on
    or new.account_type is distinct from old.account_type
    or new.custom_type is distinct from old.custom_type
    or new.currency is distinct from old.currency
    or new.archived_at is distinct from old.archived_at
  ) then raise exception 'Solo el propietario puede cambiar los datos de apertura o archivar.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function finance_private.guard_account_update() from public, anon, authenticated;
create trigger account_shared_guard before update on public.accounts
  for each row execute function finance_private.guard_account_update();

-- La FK compuesta sigue vinculando el movimiento al dueño original de la cuenta.
-- Se registra, además, quién lo creó; nunca se acepta un creador enviado por el cliente.
alter table public.movements add column created_by uuid references auth.users(id) on delete set null;
update public.movements set created_by = user_id;
alter table public.movements alter column created_by set default auth.uid();

create function finance_private.assign_movement_owner()
returns trigger language plpgsql set search_path = ''
as $$
begin
  select a.user_id into new.user_id from public.accounts a where a.id = new.account_id;
  new.created_by := auth.uid();
  return new;
end;
$$;
revoke all on function finance_private.assign_movement_owner() from public, anon, authenticated;
create trigger movement_shared_owner before insert on public.movements
  for each row execute function finance_private.assign_movement_owner();

drop policy movements_read_own on public.movements;
drop policy movements_insert_own on public.movements;
drop policy movements_update_own on public.movements;
drop policy movements_delete_own on public.movements;

create policy movements_read_shared on public.movements for select to authenticated
  using (finance_private.account_access(account_id) is not null);
create policy movements_insert_shared on public.movements for insert to authenticated
  with check (finance_private.account_access(account_id) in ('owner', 'co_owner')
    and exists (select 1 from public.accounts a
      where a.id = movements.account_id and a.user_id = movements.user_id and a.archived_at is null));
create policy movements_update_shared on public.movements for update to authenticated
  using (finance_private.account_access(account_id) in ('owner', 'co_owner'))
  with check (finance_private.account_access(account_id) in ('owner', 'co_owner')
    and exists (select 1 from public.accounts a where a.id = movements.account_id and a.archived_at is null));
create policy movements_delete_shared on public.movements for delete to authenticated
  using (finance_private.account_access(account_id) in ('owner', 'co_owner'));
-- No se puede trasladar un movimiento entre cuentas por UPDATE directo.
revoke update (account_id) on public.movements from authenticated;

-- Todas las operaciones administrativas comprueban la identidad y el rol en la BD.
create function public.invite_account(p_account uuid, p_email text, p_role text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_name text;
begin
  select a.name into v_name from public.accounts a
    where a.id = p_account and a.user_id = auth.uid() and a.archived_at is null for update;
  if not found then raise exception 'Acceso no autorizado.' using errcode = '42501'; end if;
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     or p_role is null or p_role not in ('co_owner', 'reader') then
    raise exception 'Invitación inválida.' using errcode = '22023';
  end if;
  if v_email = finance_private.verified_email() then raise exception 'No puedes invitarte a ti mismo.' using errcode = '22023'; end if;
  if exists (select 1 from public.account_members m where m.account_id = p_account and m.member_email = v_email) then
    raise exception 'El usuario ya tiene acceso.' using errcode = '22023';
  end if;
  insert into public.account_invitations(account_id, account_name, email, role)
  values (p_account, v_name, v_email, p_role)
  on conflict (account_id, email) do update set
    account_name = excluded.account_name, role = excluded.role,
    created_at = now(), expires_at = now() + interval '14 days';
end;
$$;

create function public.accept_account_invite(p_invitation uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_invite public.account_invitations%rowtype;
begin
  select * into v_invite from public.account_invitations
    where id = p_invitation and email = finance_private.verified_email() and expires_at > now()
    for update;
  if not found then raise exception 'Invitación no disponible.' using errcode = '42501'; end if;
  if not exists (select 1 from public.accounts a where a.id = v_invite.account_id
      and a.user_id <> auth.uid() and a.archived_at is null) then
    raise exception 'Cuenta no disponible.' using errcode = '42501';
  end if;
  insert into public.account_members(account_id, member_id, member_email, role)
  values (v_invite.account_id, auth.uid(), v_invite.email, v_invite.role)
  on conflict (account_id, member_id) do nothing;
  delete from public.account_invitations where id = p_invitation;
end;
$$;

create function public.cancel_account_invite(p_invitation uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.account_invitations i where i.id = p_invitation
    and (finance_private.account_access(i.account_id) = 'owner'
      or i.email = finance_private.verified_email());
  if not found then raise exception 'Invitación no disponible.' using errcode = '42501'; end if;
end;
$$;

create function public.manage_account_member(p_account uuid, p_member uuid, p_role text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if finance_private.account_access(p_account) is distinct from 'owner' then
    raise exception 'Acceso no autorizado.' using errcode = '42501';
  end if;
  if p_role is null then
    delete from public.account_members where account_id = p_account and member_id = p_member;
  elsif p_role in ('co_owner', 'reader') then
    update public.account_members set role = p_role where account_id = p_account and member_id = p_member;
  else
    raise exception 'Rol inválido.' using errcode = '22023';
  end if;
  if not found then raise exception 'Miembro no disponible.' using errcode = '42501'; end if;
end;
$$;

create function public.leave_shared_account(p_account uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.account_members where account_id = p_account and member_id = auth.uid();
  if not found then raise exception 'Cuenta compartida no disponible.' using errcode = '42501'; end if;
end;
$$;

revoke all on function public.invite_account(uuid,text,text),
  public.accept_account_invite(uuid), public.cancel_account_invite(uuid),
  public.manage_account_member(uuid,uuid,text), public.leave_shared_account(uuid)
  from public, anon, authenticated;
grant execute on function public.invite_account(uuid,text,text),
  public.accept_account_invite(uuid), public.cancel_account_invite(uuid),
  public.manage_account_member(uuid,uuid,text), public.leave_shared_account(uuid)
  to authenticated;

commit;
