begin;

alter table public.accounts add column credit_limit_cents bigint;
alter table public.accounts add constraint accounts_credit_limit_valid check (
  credit_limit_cents is null or (
    account_type = 'credit_card' and credit_limit_cents between 1 and 99999999999
  )
);
grant insert (credit_limit_cents), update (credit_limit_cents) on public.accounts to authenticated;

-- Las tarjetas antiguas pueden conservar NULL hasta que el propietario configure su línea.
-- Las nuevas tarjetas deben registrar un límite positivo.
create function finance_private.guard_credit_limit()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.account_type = 'credit_card' and new.credit_limit_cents is null then
      raise exception 'La tarjeta necesita un límite de crédito.' using errcode = '23514';
    end if;
  else
    if new.credit_limit_cents is distinct from old.credit_limit_cents
      and auth.uid() is not null and auth.uid() is distinct from old.user_id then
      raise exception 'Solo el propietario puede cambiar el límite de crédito.' using errcode = '42501';
    end if;
    if new.account_type = 'credit_card' and new.credit_limit_cents is null
      and (old.account_type <> 'credit_card' or old.credit_limit_cents is not null) then
      raise exception 'La tarjeta necesita un límite de crédito.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function finance_private.guard_credit_limit() from public, anon, authenticated;
create trigger accounts_credit_limit_guard before insert or update on public.accounts
  for each row execute function finance_private.guard_credit_limit();

commit;
