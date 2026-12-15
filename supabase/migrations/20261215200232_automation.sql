-- Fase 14: auditorías y procesos automáticos.
--
-- - Confirmación automática de ventas a los N días (sales.auto_confirm_days,
--   30 por defecto), que corre todos los días en el servidor (pg_cron). No
--   depende de que alguien tenga la app abierta.
--   Condiciones (TEMPORAL, configurable: sales.auto_confirm_enabled):
--     * la venta sigue "pendiente" (las que están en auditoría las decide Mainter);
--     * no tiene auditorías abiertas;
--     * tiene foto de etiqueta y de comprobante;
--     * el participante sigue aprobado;
--     * sus equipos siguen asignados a esta venta (no anulados, estado "vendido").
--   Los puntos y sellos se otorgan con el mismo mecanismo que una confirmación
--   manual (trigger existente). Queda en audit_logs como "sale.auto_confirmed".
-- - automation_runs: historial de cada ejecución de los procesos automáticos.
-- - El cierre semanal del ranking también queda registrado en ese historial.
--
-- No borra ni modifica datos existentes.

insert into public.system_settings (key, value, description) values
  ('sales.auto_confirm_enabled', 'true',
   'TEMPORAL (confirmar con Mainter): confirmación automática de ventas activada. Solo confirma ventas pendientes (no en auditoría), con las 2 fotos, de participantes aprobados y con sus equipos en regla.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Historial de procesos automáticos
-- ---------------------------------------------------------------------
create table public.automation_runs (
  id          bigint generated always as identity primary key,
  job         text not null check (job in ('auto_confirm_sales', 'close_weekly_ranking')),
  trigger     text not null check (trigger in ('programado', 'manual')),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  affected    integer not null default 0,
  failed      integer not null default 0,
  details     jsonb not null default '{}'::jsonb,
  run_by      uuid references auth.users (id)
);
comment on table public.automation_runs is 'Cada ejecución de un proceso automático (programado o lanzado por Mainter).';
create index automation_runs_job_idx on public.automation_runs (job, started_at desc);
create index automation_runs_run_by_idx on public.automation_runs (run_by);

revoke all on public.automation_runs from anon;
revoke insert, update, delete, truncate on public.automation_runs from authenticated;
alter table public.automation_runs enable row level security;
create policy automation_runs_admin_select on public.automation_runs for select to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------
-- ¿Qué impide confirmar automáticamente una venta? (lista vacía = nada)
-- ---------------------------------------------------------------------
create or replace function private.auto_confirm_blockers(p_sale_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when s.status <> 'pendiente' then 'no_pendiente' end,
    case when exists (select 1 from public.audit_queue q where q.sale_id = s.id and q.status = 'abierta')
         then 'auditoria_abierta' end,
    case when not (exists (select 1 from public.sale_photos f where f.sale_id = s.id and f.kind = 'etiqueta')
               and exists (select 1 from public.sale_photos f where f.sale_id = s.id and f.kind = 'comprobante'))
         then 'sin_fotos' end,
    case when p.status is distinct from 'aprobado' then 'usuario_no_aprobado' end,
    case when not exists (select 1 from public.sale_items i where i.sale_id = s.id)
           or exists (select 1 from public.sale_items i
                      join public.inventory_items ii on ii.id = i.inventory_item_id
                      where i.sale_id = s.id and (i.voided or ii.status <> 'vendido'))
         then 'equipos_no_validos' end
  ], null)
  from public.sales s
  left join public.profiles p on p.id = s.user_id
  where s.id = p_sale_id;
$$;

-- ---------------------------------------------------------------------
-- Proceso: confirmar las ventas que cumplen las condiciones
-- ---------------------------------------------------------------------
create or replace function private.auto_confirm_due_sales(p_trigger text default 'programado')
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_enabled boolean := coalesce((private.setting('sales.auto_confirm_enabled') #>> '{}')::boolean, false);
  v_days int := coalesce((private.setting('sales.auto_confirm_days') #>> '{}')::int, 30);
  v_run bigint;
  v_ok int := 0;
  v_failed int := 0;
  v_skipped int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_sale record;
begin
  insert into public.automation_runs (job, trigger, run_by, details)
  values ('auto_confirm_sales', p_trigger, (select auth.uid()), jsonb_build_object('days', v_days, 'enabled', v_enabled))
  returning id into v_run;

  if not v_enabled or v_days is null or v_days < 1 then
    update public.automation_runs
       set finished_at = now(), details = details || jsonb_build_object('skipped', 'desactivado')
     where id = v_run;
    return 0;
  end if;

  for v_sale in
    select s.id from public.sales s
    where s.status = 'pendiente' and s.created_at <= now() - make_interval(days => v_days)
    order by s.created_at
    for update skip locked
  loop
    if cardinality(private.auto_confirm_blockers(v_sale.id)) > 0 then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    begin
      update public.sales
         set status = 'confirmado',
             status_reason = format('Confirmación automática: %s días sin observaciones.', v_days),
             reviewed_by = null,
             reviewed_at = now()
       where id = v_sale.id and status = 'pendiente';
      perform private.log_action('sale.auto_confirmed', 'sales', v_sale.id::text,
        jsonb_build_object('days', v_days, 'run_id', v_run, 'trigger', p_trigger));
      v_ok := v_ok + 1;
    exception when others then
      v_failed := v_failed + 1;
      v_errors := v_errors || jsonb_build_object('sale_id', v_sale.id, 'error', left(sqlerrm, 200));
    end;
  end loop;

  update public.automation_runs
     set finished_at = now(), affected = v_ok, failed = v_failed,
         details = details || jsonb_build_object('skipped_with_blockers', v_skipped, 'errors', v_errors)
   where id = v_run;
  return v_ok;
end;
$$;

-- Cierre semanal del ranking con registro en el historial (lo usa pg_cron).
create or replace function private.cron_close_weeks(p_trigger text default 'programado')
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_run bigint;
  v_n int;
begin
  insert into public.automation_runs (job, trigger, run_by)
  values ('close_weekly_ranking', p_trigger, (select auth.uid())) returning id into v_run;
  v_n := private.close_due_weeks();
  update public.automation_runs set finished_at = now(), affected = v_n where id = v_run;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- Funciones para el panel Mainter
-- ---------------------------------------------------------------------
-- Ejecutar ahora la confirmación automática (mismas reglas que el proceso diario).
create or replace function public.admin_run_auto_confirm()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter' using errcode = '42501', hint = 'no_permission';
  end if;
  return private.auto_confirm_due_sales('manual');
end;
$$;

-- Ventas pendientes con su fecha de confirmación automática y lo que la impide.
create or replace function public.admin_auto_confirm_preview(p_limit int default 100)
returns table (
  sale_id uuid, full_name text, member_code text, store_name text, units integer,
  created_at timestamptz, due_at timestamptz, blockers text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_days int := coalesce((private.setting('sales.auto_confirm_days') #>> '{}')::int, 30);
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter' using errcode = '42501', hint = 'no_permission';
  end if;
  return query
    select s.id, p.full_name, p.member_code, st.name, s.units, s.created_at,
           s.created_at + make_interval(days => v_days), private.auto_confirm_blockers(s.id)
    from public.sales s
    join public.profiles p on p.id = s.user_id
    join public.stores st on st.id = s.store_id
    where s.status = 'pendiente'
    order by s.created_at
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke all on function private.auto_confirm_blockers(uuid), private.auto_confirm_due_sales(text),
  private.cron_close_weeks(text) from public, anon, authenticated;
revoke all on function public.admin_run_auto_confirm(), public.admin_auto_confirm_preview(int) from public, anon;
grant execute on function public.admin_run_auto_confirm(), public.admin_auto_confirm_preview(int) to authenticated;

-- ---------------------------------------------------------------------
-- Programación (pg_cron). Horas en UTC: 04:15 UTC = 00:15 en Bolivia.
-- cron.schedule con un nombre existente actualiza ese trabajo.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gree-auto-confirm-sales', '15 4 * * *', 'select private.auto_confirm_due_sales()');
    perform cron.schedule('gree-close-weekly-ranking', '5 4 * * 1', 'select private.cron_close_weeks()');
  end if;
end $$;
