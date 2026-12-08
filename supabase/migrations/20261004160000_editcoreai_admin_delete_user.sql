-- EditCoreAI: el administrador puede ELIMINAR las cuentas que nunca usaron
-- la app (se registraron y jamas la abrieron), para mantener sano el panel
-- de usuarios. Guardas: nunca a uno mismo, nunca a otro admin, nunca una
-- cuenta que ya abrio la app (last_seen_at) ni que tenga consumo registrado
-- (kind = 'usage'). El borrado es completo y no se puede deshacer: quita
-- sus movimientos (el regalo de bienvenida), su fila de cuentas y su
-- usuario de autenticacion.

create or replace function public.editcoreai_admin_delete_user(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_acc editcoreai.accounts := editcoreai.require_admin();
  v_uid uuid;
  acc editcoreai.accounts;
begin
  select id into v_uid from auth.users where lower(email) = lower(btrim(coalesce(p_email, '')));
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'USER_NOT_FOUND');
  end if;
  if v_uid = admin_acc.user_id then
    return jsonb_build_object('ok', false, 'error', 'CANNOT_DELETE_SELF');
  end if;
  select * into acc from editcoreai.accounts where user_id = v_uid;
  if acc.user_id is not null then
    if acc.role = 'admin' then
      return jsonb_build_object('ok', false, 'error', 'CANNOT_DELETE_ADMIN');
    end if;
    if acc.last_seen_at is not null then
      return jsonb_build_object('ok', false, 'error', 'USER_HAS_USED_APP');
    end if;
  end if;
  if exists (select 1 from editcoreai.credit_transactions where user_id = v_uid and kind = 'usage') then
    return jsonb_build_object('ok', false, 'error', 'USER_HAS_USAGE');
  end if;
  delete from editcoreai.credit_transactions where user_id = v_uid;
  delete from editcoreai.accounts where user_id = v_uid;
  delete from auth.users where id = v_uid;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.editcoreai_admin_delete_user(text) from public, anon;
grant execute on function public.editcoreai_admin_delete_user(text) to authenticated;
