-- [FASE 3 · PUNTO 2 — REPORTE OPT-IN DE ERRORES, 2026-12-15]
-- Eventos anónimos de campo de EditCoreAI: tipo de fallo,
-- versión, superficie y código corto. Sin contenido del
-- usuario por diseño (la app ni siquiera lo manda).
--
-- Seguridad: RLS activo con UNA sola política — inserción
-- para anon/authenticated. No hay política de lectura,
-- actualización ni borrado para esos roles: la app puede
-- DEJAR eventos, jamás leerlos. La lectura es solo desde el
-- panel de Supabase (service_role) — es la fuente del panel
-- de campo del Punto 3.

create table if not exists public.field_events (
  id bigint generated always as identity primary key,
  recibido_en timestamptz not null default now(),
  cliente_ts timestamptz,
  tipo text not null,
  version text not null default '',
  superficie text not null default '',
  codigo text not null default '',
  detalle jsonb not null default '{}'::jsonb
);

create index if not exists field_events_tipo_idx on public.field_events (tipo, recibido_en desc);
create index if not exists field_events_version_idx on public.field_events (version, recibido_en desc);

alter table public.field_events enable row level security;

drop policy if exists field_events_insert_anon on public.field_events;
create policy field_events_insert_anon
  on public.field_events
  for insert
  to anon, authenticated
  with check (true);
