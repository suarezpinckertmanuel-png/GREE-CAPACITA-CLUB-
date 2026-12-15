-- Fase 13: panel administrativo.
--
-- - admin_stats(): indicadores del programa para un período (estadísticas).
-- - admin_update_setting(): cambia un parámetro con validación y motivo.
--   Desde ahora los parámetros solo se cambian con esta función.
-- - admin_update_user(): cambia el tipo de usuario y sus tiendas vinculadas.
--
-- No borra ni modifica datos existentes. Todo cambio queda en audit_logs.

-- ---------------------------------------------------------------------
-- Ayuda: ¿la fecha cae dentro del período? (días de Bolivia, inclusivo)
-- ---------------------------------------------------------------------
create or replace function private.in_period(ts timestamptz, p_from date, p_to date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select ts is not null
     and (p_from is null or ts >= (p_from::timestamp at time zone 'America/La_Paz'))
     and (p_to is null or ts < ((p_to + 1)::timestamp at time zone 'America/La_Paz'));
$$;

-- ---------------------------------------------------------------------
-- Estadísticas del programa
-- ---------------------------------------------------------------------
-- "Usuarios activos" = participantes con alguna actividad en el período
-- (venta, check-in, demo o canje). Sin período: últimos 30 días.
create or replace function public.admin_stats(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := p_from;
  v_to date := p_to;
  v_act_from date;
  v_act_to date;
  r jsonb;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter' using errcode = '42501', hint = 'no_permission';
  end if;
  if v_from is not null and v_to is not null and v_from > v_to then
    raise exception 'Período inválido' using errcode = '22023', hint = 'invalid_period';
  end if;
  v_act_from := coalesce(v_from, (now() at time zone 'America/La_Paz')::date - 29);
  v_act_to := case when v_from is null and v_to is null then null else v_to end;

  select jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'users', (
      select jsonb_build_object(
        'total', count(*),
        'pendiente', count(*) filter (where p.status = 'pendiente'),
        'aprobado', count(*) filter (where p.status = 'aprobado'),
        'suspendido', count(*) filter (where p.status = 'suspendido'),
        'rechazado', count(*) filter (where p.status = 'rechazado'),
        'new_in_period', count(*) filter (where private.in_period(p.created_at, v_from, v_to)),
        'approved_in_period', count(*) filter (where private.in_period(p.approved_at, v_from, v_to)),
        'by_role', coalesce((
          select jsonb_object_agg(x.role_code, x.n) from (
            select p2.role_code, count(*) as n from public.profiles p2
            join public.roles r2 on r2.code = p2.role_code and not r2.is_admin
            where p2.status = 'aprobado' group by p2.role_code) x), '{}'::jsonb))
      from public.profiles p
      join public.roles ro on ro.code = p.role_code and not ro.is_admin),
    'active_users', (
      select count(distinct u) from (
        select s.user_id as u from public.sales s where private.in_period(s.created_at, v_act_from, v_act_to)
        union all select c.user_id from public.retail_checkins c where private.in_period(c.created_at, v_act_from, v_act_to)
        union all select d.user_id from public.retail_demos d where private.in_period(d.created_at, v_act_from, v_act_to)
        union all select rd.user_id from public.redemptions rd where private.in_period(rd.created_at, v_act_from, v_act_to)
      ) a),
    'active_basis', case when v_from is null and v_to is null then 'last_30_days' else 'period' end,
    'sales', (
      select jsonb_build_object(
        'registered', count(*) filter (where private.in_period(s.created_at, v_from, v_to)),
        'pendiente', count(*) filter (where s.status = 'pendiente' and private.in_period(s.created_at, v_from, v_to)),
        'en_auditoria', count(*) filter (where s.status = 'en_auditoria' and private.in_period(s.created_at, v_from, v_to)),
        'confirmado', count(*) filter (where s.status = 'confirmado' and private.in_period(s.reviewed_at, v_from, v_to)),
        'rechazado', count(*) filter (where s.status = 'rechazado' and private.in_period(s.reviewed_at, v_from, v_to)),
        'units_confirmed', coalesce(sum(s.units) filter (where s.status = 'confirmado' and private.in_period(s.reviewed_at, v_from, v_to)), 0),
        'btu_confirmed', coalesce(sum(s.total_btu) filter (where s.status = 'confirmado' and private.in_period(s.reviewed_at, v_from, v_to)), 0))
      from public.sales s),
    'points', jsonb_build_object(
      'granted', (select coalesce(sum(l.amount), 0) from public.points_ledger l
                  where l.amount > 0 and l.type <> 'redemption' and private.in_period(l.created_at, v_from, v_to)),
      'redeemed', (select coalesce(sum(rd.points_total), 0) from public.redemptions rd
                   where rd.status not in ('rechazado', 'cancelado') and private.in_period(rd.created_at, v_from, v_to)),
      'deducted', (select coalesce(-sum(l.amount), 0) from public.points_ledger l
                   where l.amount < 0 and l.type <> 'redemption' and private.in_period(l.created_at, v_from, v_to)),
      'balance_now', (select coalesce(sum(b.points), 0) from public.user_balances b)),
    'stamps', jsonb_build_object(
      'granted', (select coalesce(sum(l.amount), 0) from public.stamp_ledger l
                  where l.amount > 0 and private.in_period(l.created_at, v_from, v_to)),
      'balance_now', (select coalesce(sum(b.stamps), 0) from public.user_balances b)),
    'redemptions', (
      select jsonb_build_object(
        'total', count(*),
        'solicitado', count(*) filter (where rd.status = 'solicitado'),
        'aprobado', count(*) filter (where rd.status = 'aprobado'),
        'preparado', count(*) filter (where rd.status = 'preparado'),
        'entregado', count(*) filter (where rd.status = 'entregado'),
        'rechazado', count(*) filter (where rd.status = 'rechazado'),
        'cancelado', count(*) filter (where rd.status = 'cancelado'))
      from public.redemptions rd where private.in_period(rd.created_at, v_from, v_to)),
    'retail', jsonb_build_object(
      'checkins_confirmed', (select count(*) from public.retail_checkins c
                             where c.status = 'confirmado' and private.in_period(c.created_at, v_from, v_to)),
      'demos_confirmed', (select count(*) from public.retail_demos d
                          where d.status = 'confirmado' and private.in_period(d.created_at, v_from, v_to)),
      'demos_with_sale', (select count(*) from public.retail_demos d
                          where d.sale_id is not null and private.in_period(d.created_at, v_from, v_to))),
    -- Trabajo pendiente ahora mismo (no depende del período).
    'pending', jsonb_build_object(
      'users', (select count(*) from public.profiles p where p.status = 'pendiente'),
      'sales', (select count(*) from public.sales s where s.status in ('pendiente', 'en_auditoria')),
      'redemptions', (select count(*) from public.redemptions rd where rd.status in ('solicitado', 'aprobado', 'preparado')),
      'retail', (select count(*) from public.retail_checkins c where c.status = 'pendiente')
              + (select count(*) from public.retail_demos d where d.status = 'pendiente'),
      'milestones', (select count(*) from public.milestone_achievements m where m.delivered_at is null))
  ) into r;
  return r;
end;
$$;

-- ---------------------------------------------------------------------
-- Parámetros: cambio con validación y motivo
-- ---------------------------------------------------------------------
-- Regla: si el parámetro ya tiene un valor, el nuevo debe ser del mismo
-- tipo (número, texto, sí/no, objeto, lista) o vacío (null). Así no se
-- rompe la lógica que lo lee. Los parámetros PENDIENTES (null) aceptan
-- cualquier tipo.
create or replace function public.admin_update_setting(p_key text, p_value jsonb, p_reason text)
returns public.system_settings
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old public.system_settings;
  v_new public.system_settings;
  v_value jsonb := coalesce(p_value, 'null'::jsonb);
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter' using errcode = '42501', hint = 'no_permission';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Falta el motivo' using errcode = '22023', hint = 'reason_required';
  end if;
  select * into v_old from public.system_settings where key = p_key for update;
  if not found then
    raise exception 'Parámetro inexistente' using errcode = 'P0002', hint = 'not_found';
  end if;
  if v_old.value is not null and jsonb_typeof(v_old.value) <> 'null' and jsonb_typeof(v_value) <> 'null'
     and jsonb_typeof(v_old.value) <> jsonb_typeof(v_value) then
    raise exception 'Tipo de valor distinto' using errcode = '22023', hint = 'type_mismatch';
  end if;
  if v_old.value is not distinct from v_value then
    return v_old;
  end if;

  update public.system_settings
     set value = v_value, updated_by = (select auth.uid())
   where key = p_key
  returning * into v_new;

  perform private.log_action('setting.changed', 'system_settings', p_key,
    jsonb_build_object('from', v_old.value, 'to', v_value, 'reason', trim(p_reason)));
  return v_new;
end;
$$;

-- Desde ahora los parámetros solo se cambian con admin_update_setting().
revoke update on public.system_settings from authenticated;

-- ---------------------------------------------------------------------
-- Usuarios: tipo de usuario y tiendas vinculadas
-- ---------------------------------------------------------------------
-- p_store_ids = tiendas a las que queda vinculado (las demás se desactivan,
-- no se borran). p_primary_store debe estar entre ellas; si es null se
-- mantiene la actual (si sigue vinculada) o la única tienda elegida.
-- Mainter no puede cambiar su propio tipo (evita quedarse sin acceso).
create or replace function public.admin_update_user(
  p_user_id uuid, p_role_code text, p_store_ids uuid[], p_primary_store uuid default null)
returns public.profiles
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_p public.profiles;
  v_stores uuid[] := coalesce(p_store_ids, '{}');
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter' using errcode = '42501', hint = 'no_permission';
  end if;
  select * into v_p from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Usuario inexistente' using errcode = 'P0002', hint = 'not_found';
  end if;
  if not exists (select 1 from public.roles r where r.code = p_role_code and r.is_active) then
    raise exception 'Tipo de usuario inválido' using errcode = '22023', hint = 'invalid_role';
  end if;
  if p_user_id = (select auth.uid()) and p_role_code <> v_p.role_code then
    raise exception 'No puede cambiar su propio tipo' using errcode = '42501', hint = 'own_account';
  end if;
  if exists (select 1 from unnest(v_stores) s(id) where not exists (select 1 from public.stores st where st.id = s.id)) then
    raise exception 'Tienda inexistente' using errcode = '22023', hint = 'invalid_store';
  end if;
  if p_primary_store is not null and not (p_primary_store = any (v_stores)) then
    raise exception 'La tienda principal debe estar vinculada' using errcode = '22023', hint = 'invalid_primary';
  end if;

  -- Vínculos: activar los elegidos, desactivar el resto (sin borrar historial).
  insert into public.store_users (store_id, user_id, is_active)
  select s.id, p_user_id, true from unnest(v_stores) s(id)
  on conflict (store_id, user_id) do update set is_active = true where public.store_users.is_active = false;
  update public.store_users su set is_active = false
   where su.user_id = p_user_id and su.is_active and not (su.store_id = any (v_stores));

  update public.profiles
     set role_code = p_role_code,
         primary_store_id = coalesce(p_primary_store,
           case when v_p.primary_store_id = any (v_stores) then v_p.primary_store_id end,
           case when cardinality(v_stores) = 1 then v_stores[1] end)
   where id = p_user_id
  returning * into v_p;
  return v_p;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos de ejecución
-- ---------------------------------------------------------------------
revoke all on function public.admin_stats(date, date) from public, anon;
revoke all on function public.admin_update_setting(text, jsonb, text) from public, anon;
revoke all on function public.admin_update_user(uuid, text, uuid[], uuid) from public, anon;
grant execute on function public.admin_stats(date, date) to authenticated;
grant execute on function public.admin_update_setting(text, jsonb, text) to authenticated;
grant execute on function public.admin_update_user(uuid, text, uuid[], uuid) to authenticated;
revoke all on function private.in_period(timestamptz, date, date) from public, anon, authenticated;
