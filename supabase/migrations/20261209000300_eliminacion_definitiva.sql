begin;

alter table public.movements
  drop constraint movements_user_id_account_id_fkey,
  add constraint movements_user_id_account_id_fkey
    foreign key (user_id, account_id)
    references public.accounts(user_id, id)
    on delete cascade;

grant delete on public.accounts to authenticated;

create policy accounts_delete_own
  on public.accounts
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

commit;