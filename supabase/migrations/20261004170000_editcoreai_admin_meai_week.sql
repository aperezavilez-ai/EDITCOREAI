-- Semana (7 días rodantes) del medidor de ME AI: el resumen de producción
-- (public.editcoreai_admin_meai_summary, montado a mano) entrega hoy y el mes
-- pero no la semana. Esta función la calcula con la misma meai_period y el
-- panel la pide por separado (runtime/credit-ledger.js, adminMeaiBalance).
-- Se aplica a mano en el SQL Editor: el esquema real de producción difiere
-- del de estas migraciones.
create or replace function public.editcoreai_admin_meai_week()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  latest editcoreai.meai_snapshots;
  rate numeric := editcoreai.setting_numeric('panel_usd_rate', 0.00356);
begin
  perform editcoreai.require_admin();
  select * into latest from editcoreai.meai_snapshots order by at desc limit 1;
  return editcoreai.meai_period(now() - interval '7 days', latest, rate);
end;
$$;

revoke all on function public.editcoreai_admin_meai_week() from public, anon;
grant execute on function public.editcoreai_admin_meai_week() to authenticated;
