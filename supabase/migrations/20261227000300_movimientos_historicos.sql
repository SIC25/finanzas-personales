begin;

-- Se mantiene exactamente el comportamiento de todos los movimientos existentes.
alter table public.movements add column affects_balance boolean not null default true;
grant insert (affects_balance), update (affects_balance) on public.movements to authenticated;

-- Propietario = administrador de la cuenta. Los copropietarios solo gestionan
-- movimientos normales. Los lectores pueden consultar históricos, pero no modificarlos.
-- USING protege la fila anterior; WITH CHECK protege el nuevo estado, incluso desde la API.
alter policy movements_insert_shared on public.movements
  with check (
    (finance_private.account_access(account_id) = 'owner'
      or (finance_private.account_access(account_id) = 'co_owner' and affects_balance))
    and exists (select 1 from public.accounts a
      where a.id = movements.account_id and a.user_id = movements.user_id and a.archived_at is null)
  );

alter policy movements_update_shared on public.movements
  using (
    finance_private.account_access(account_id) = 'owner'
    or (finance_private.account_access(account_id) = 'co_owner' and affects_balance)
  )
  with check (
    (finance_private.account_access(account_id) = 'owner'
      or (finance_private.account_access(account_id) = 'co_owner' and affects_balance))
    and exists (select 1 from public.accounts a where a.id = movements.account_id and a.archived_at is null)
  );

alter policy movements_delete_shared on public.movements
  using (
    finance_private.account_access(account_id) = 'owner'
    or (finance_private.account_access(account_id) = 'co_owner' and affects_balance)
  );

commit;
