-- EditCoreAI: el periodo de ME AI ya no muere cuando cambia el limite.
-- La version anterior solo calculaba el consumo del periodo si el
-- snapshot base tenia EXACTAMENTE el mismo limit_panel que el ultimo:
-- tras cualquier recarga (que sube el limite) TODOS los periodos
-- devolvian NULL y el panel mostraba «Midiendo...» durante semanas,
-- aunque hubiera lecturas de sobra. El limite no es el contador: lo
-- que mide el consumo es used_panel, que es acumulativo y no se
-- toca al recargar. La guarda correcta es contra un REINICIO del
-- contador (si el used nuevo fuera MENOR que el base, la resta no
-- significa nada y se devuelve NULL, como antes).
-- Todo lo demas de meai_period queda identico a la migracion
-- 20261004120000: mismo reparto usuarios / admin-servidor / resto.

create or replace function editcoreai.meai_period(p_start timestamptz, latest editcoreai.meai_snapshots, p_rate numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  base editcoreai.meai_snapshots;
  v_from timestamptz;
  v_meai numeric;
  v_users_panel numeric;
  v_users_real numeric;
  v_users_charged numeric;
  v_admin_panel numeric;
  v_requests bigint;
begin
  select * into base from editcoreai.meai_snapshots
   where taken_at <= p_start and taken_at >= p_start - interval '1 hour'
   order by taken_at desc limit 1;
  if base.id is null then
    select * into base from editcoreai.meai_snapshots where taken_at >= p_start order by taken_at asc limit 1;
  end if;
  v_from := greatest(p_start, coalesce(base.taken_at, p_start));
  if base.id is not null and latest.id is not null and latest.used_panel >= base.used_panel then
    v_meai := greatest(latest.used_panel - base.used_panel, 0);
  end if;
  select coalesce(sum(ct.provider_cost) filter (where a.role <> 'admin'), 0),
         coalesce(sum(ct.real_cost) filter (where a.role <> 'admin'), 0),
         coalesce(-sum(ct.amount) filter (where a.role <> 'admin'), 0),
         coalesce(sum(ct.provider_cost) filter (where a.role = 'admin'), 0),
         count(*)
    into v_users_panel, v_users_real, v_users_charged, v_admin_panel, v_requests
    from editcoreai.credit_transactions ct
    join editcoreai.accounts a on a.user_id = ct.user_id
   where ct.kind = 'usage' and ct.created_at >= v_from;
  return jsonb_build_object(
    'since', v_from,
    'complete', base.id is not null and base.taken_at <= p_start,
    'meai_panel', v_meai,
    'meai_real', round(v_meai * p_rate, 6),
    'users_panel', v_users_panel,
    'users_real', v_users_real,
    'users_charged', v_users_charged,
    'users_profit', v_users_charged - v_users_real,
    'admin_proxy_panel', v_admin_panel,
    'admin_other_panel', case when v_meai is null then null else greatest(v_meai - v_users_panel - v_admin_panel, 0) end,
    'requests', v_requests
  );
end;
$$;

revoke all on function editcoreai.meai_period(timestamptz, editcoreai.meai_snapshots, numeric) from public, anon, authenticated;
