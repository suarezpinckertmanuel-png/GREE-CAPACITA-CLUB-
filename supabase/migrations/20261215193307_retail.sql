-- =====================================================================
-- GREE Capacita · Fase 12: funciones Retail
--
-- - Niveles Retail por tienda (Bronze 10+, Silver 30+, Gold 60+ unidades en
--   los últimos 90 días; parámetros retail.levels y retail.levels_window_days).
-- - Check-in de exhibición: +2 puntos, máximo 1 por tienda por semana.
-- - Demo: +3 puntos; +2 adicionales si termina en venta confirmada;
--   máximo 3 demos por semana por usuario.
-- - Ranking Retail de tiendas por porcentaje de stock confirmado.
-- - Igual que las ventas: los puntos se acreditan cuando Mainter CONFIRMA el
--   check-in o la demo (con foto como respaldo), nunca solo desde la app.
-- Solo agrega objetos nuevos y permisos. No borra nada.
--
-- Reglas abiertas / interpretaciones (configurables, NO definitivas):
-- - retail.levels_basis: TEMPORAL "inventory_loaded" = "compras" de la tienda =
--   equipos cargados a su inventario en la ventana de días.
-- - retail.ranking_formula: TEMPORAL "confirmed_over_loaded" = equipos de la
--   tienda con venta confirmada ÷ equipos cargados, en la ventana de días.
-- - Check-ins y demos esperan revisión de Mainter antes de dar puntos.
-- =====================================================================

create type public.retail_status as enum ('pendiente', 'confirmado', 'rechazado');

-- Permisos del socio retail (definidos en el programa: check-in y demos; además
-- consultar y canjear sus puntos). Solo se agregan, no se quita ninguno.
insert into public.role_permissions (role_code, permission_code)
select 'socio_retail', code from public.permissions
where code in ('retail.checkin', 'retail.demo', 'points.view', 'history.view', 'rankings.view',
               'rewards.view', 'redemptions.request')
on conflict do nothing;

update public.system_settings
set value = '{"basis": "confirmed_over_loaded", "window_days": 90}',
    description = 'TEMPORAL (pendiente de confirmar por Mainter): % de stock confirmado = equipos de la tienda con venta confirmada ÷ equipos cargados a la tienda, en los últimos window_days días.'
where key = 'retail.ranking_formula' and value is not distinct from 'null'::jsonb;

insert into public.system_settings (key, value, description) values
  ('retail.levels_basis', '"inventory_loaded"',
   'TEMPORAL (pendiente de confirmar por Mainter): las "compras" de la tienda son los equipos cargados a su inventario en la ventana de días.'),
  ('retail.checkin_photo_required', 'true', 'El check-in de exhibición exige una foto.'),
  ('retail.demo_photo_required', 'false', 'La demo exige una foto.'),
  ('retail.demo_max_days_old', '7', 'Días hacia atrás permitidos para registrar una demo.')
on conflict (key) do nothing;

create table public.retail_checkins (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id),
  store_id       uuid not null references public.stores (id),
  week_start     date not null check (extract(isodow from week_start) = 1),
  photo_path     text check (length(photo_path) <= 300),
  notes          text check (length(notes) <= 300),
  status         public.retail_status not null default 'pendiente',
  status_reason  text check (length(status_reason) <= 300),
  reviewed_by    uuid references auth.users (id),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);
comment on table public.retail_checkins is 'Check-ins de exhibición. Máximo 1 por tienda por semana (los rechazados no cuentan).';
-- Impide el doble registro aunque lleguen dos pedidos al mismo tiempo.
create unique index retail_checkins_one_per_week on public.retail_checkins (store_id, week_start)
  where status <> 'rechazado';
create index retail_checkins_user_idx on public.retail_checkins (user_id, created_at desc);
create index retail_checkins_status_idx on public.retail_checkins (status, created_at);
create index retail_checkins_reviewed_by_idx on public.retail_checkins (reviewed_by);

create table public.retail_demos (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id),
  store_id       uuid not null references public.stores (id),
  demo_date      date not null,
  week_start     date not null check (extract(isodow from week_start) = 1),
  customer_name  text check (length(customer_name) <= 160),
  notes          text check (length(notes) <= 300),
  photo_path     text check (length(photo_path) <= 300),
  status         public.retail_status not null default 'pendiente',
  status_reason  text check (length(status_reason) <= 300),
  sale_id        uuid unique references public.sales (id),
  sale_linked_at timestamptz,
  reviewed_by    uuid references auth.users (id),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);
comment on table public.retail_demos is 'Demos de producto. Máximo por semana por usuario (retail.demo_max_per_week).';
comment on column public.retail_demos.sale_id is 'Venta confirmada en la que terminó la demo (bono adicional, una sola vez).';
create index retail_demos_user_week_idx on public.retail_demos (user_id, week_start);
create index retail_demos_store_idx on public.retail_demos (store_id);
create index retail_demos_status_idx on public.retail_demos (status, created_at);
create index retail_demos_reviewed_by_idx on public.retail_demos (reviewed_by);

-- ---------------------------------------------------------------------
-- Fotos Retail: bucket privado. Ruta: <id del usuario>/<archivo>.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('retail-photos', 'retail-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy retail_photos_upload_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'retail-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and ((select private.has_permission('retail.checkin')) or (select private.has_permission('retail.demo')))
  );
create policy retail_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'retail-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

-- ---------------------------------------------------------------------
-- Funciones internas
-- ---------------------------------------------------------------------

-- ¿El usuario está vinculado (activo) a la tienda y la tienda está activa?
create or replace function private.linked_to_store(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.store_users su
    join public.stores s on s.id = su.store_id and s.is_active
    where su.store_id = p_store_id and su.user_id = (select auth.uid()) and su.is_active
  );
$$;

-- La foto debe estar subida por el usuario, en su carpeta, y no usada antes.
create or replace function private.valid_retail_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_path is not null
    and split_part(p_path, '/', 1) = (select auth.uid())::text
    and exists (select 1 from storage.objects o
                where o.bucket_id = 'retail-photos' and o.name = p_path and o.owner_id = (select auth.uid())::text)
    and not exists (select 1 from public.retail_checkins c where c.photo_path = p_path)
    and not exists (select 1 from public.retail_demos d where d.photo_path = p_path);
$$;

-- Nivel Retail de una tienda según unidades en la ventana de días.
create or replace function private.retail_level(p_units integer)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with l as (select coalesce(private.setting('retail.levels'), '{"bronze":10,"silver":30,"gold":60}') as v)
  select case
    when p_units >= (v ->> 'gold')::int then 'gold'
    when p_units >= (v ->> 'silver')::int then 'silver'
    when p_units >= (v ->> 'bronze')::int then 'bronze'
    else null end
  from l;
$$;

-- ---------------------------------------------------------------------
-- Registrar check-in de exhibición
-- Errores (hint): no_permission, not_linked, photo_required, invalid_photo,
--   already_checked_in.
-- ---------------------------------------------------------------------
create or replace function public.submit_checkin(p_store_id uuid, p_photo_path text default null, p_notes text default null)
returns public.retail_checkins
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_week date := private.week_of(now());
  v_row public.retail_checkins;
  v_photo text := nullif(trim(p_photo_path), '');
begin
  if not private.has_permission('retail.checkin') then
    raise exception 'Tu tipo de usuario no puede hacer check-in' using errcode = '42501', hint = 'no_permission';
  end if;
  if not private.linked_to_store(p_store_id) then
    raise exception 'No estás vinculado a esa tienda' using errcode = '42501', hint = 'not_linked';
  end if;
  if v_photo is null and coalesce((private.setting('retail.checkin_photo_required') #>> '{}')::boolean, true) then
    raise exception 'La foto de la exhibición es obligatoria' using errcode = 'P0001', hint = 'photo_required';
  end if;
  if v_photo is not null and not private.valid_retail_photo(v_photo) then
    raise exception 'Fotografía no válida' using errcode = 'P0001', hint = 'invalid_photo';
  end if;
  if length(coalesce(p_notes, '')) > 300 then
    raise exception 'Nota demasiado larga' using errcode = 'P0001', hint = 'invalid_notes';
  end if;

  begin
    insert into public.retail_checkins (user_id, store_id, week_start, photo_path, notes)
    values (v_uid, p_store_id, v_week, v_photo, nullif(trim(p_notes), ''))
    returning * into v_row;
  exception when unique_violation then
    raise exception 'Esta tienda ya tiene check-in esta semana' using errcode = 'P0001', hint = 'already_checked_in';
  end;
  perform private.log_action('retail.checkin_created', 'retail_checkins', v_row.id::text,
    jsonb_build_object('store_id', p_store_id, 'week_start', v_week));
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- Registrar demo
-- Errores (hint): no_permission, not_linked, invalid_date, photo_required,
--   invalid_photo, demo_limit.
-- ---------------------------------------------------------------------
create or replace function public.submit_demo(
  p_store_id uuid, p_demo_date date, p_customer_name text default null, p_notes text default null,
  p_photo_path text default null
)
returns public.retail_demos
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_max_old int := coalesce((private.setting('retail.demo_max_days_old') #>> '{}')::int, 7);
  v_max int := coalesce((private.setting('retail.demo_max_per_week') #>> '{}')::int, 3);
  v_week date;
  v_row public.retail_demos;
  v_photo text := nullif(trim(p_photo_path), '');
begin
  if not private.has_permission('retail.demo') then
    raise exception 'Tu tipo de usuario no puede registrar demos' using errcode = '42501', hint = 'no_permission';
  end if;
  if not private.linked_to_store(p_store_id) then
    raise exception 'No estás vinculado a esa tienda' using errcode = '42501', hint = 'not_linked';
  end if;
  if p_demo_date is null or p_demo_date > v_today or p_demo_date < v_today - v_max_old then
    raise exception 'Fecha de demo no válida' using errcode = 'P0001', hint = 'invalid_date';
  end if;
  if v_photo is null and coalesce((private.setting('retail.demo_photo_required') #>> '{}')::boolean, false) then
    raise exception 'La foto de la demo es obligatoria' using errcode = 'P0001', hint = 'photo_required';
  end if;
  if v_photo is not null and not private.valid_retail_photo(v_photo) then
    raise exception 'Fotografía no válida' using errcode = 'P0001', hint = 'invalid_photo';
  end if;
  if length(coalesce(p_customer_name, '')) > 160 or length(coalesce(p_notes, '')) > 300 then
    raise exception 'Texto demasiado largo' using errcode = 'P0001', hint = 'invalid_notes';
  end if;

  v_week := date_trunc('week', p_demo_date)::date;
  -- Bloquea al usuario: dos demos enviadas a la vez no superan el límite.
  perform 1 from public.profiles where id = v_uid for update;
  if (select count(*) from public.retail_demos
      where user_id = v_uid and week_start = v_week and status <> 'rechazado') >= v_max then
    raise exception 'Llegaste al máximo de demos de esa semana' using errcode = 'P0001', hint = 'demo_limit';
  end if;

  insert into public.retail_demos (user_id, store_id, demo_date, week_start, customer_name, notes, photo_path)
  values (v_uid, p_store_id, p_demo_date, v_week, nullif(trim(p_customer_name), ''), nullif(trim(p_notes), ''), v_photo)
  returning * into v_row;
  perform private.log_action('retail.demo_created', 'retail_demos', v_row.id::text,
    jsonb_build_object('store_id', p_store_id, 'demo_date', p_demo_date));
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- Mainter revisa check-ins y demos. Al confirmar se acreditan los puntos.
-- Errores (hint): not_admin, not_found, own_record, invalid_action,
--   reason_required, invalid_transition.
-- ---------------------------------------------------------------------
create or replace function public.admin_review_retail(p_kind text, p_id uuid, p_action text, p_reason text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(trim(p_reason), '');
  v_user uuid;
  v_status public.retail_status;
  v_store uuid;
  v_points numeric;
  v_row jsonb;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede revisar' using errcode = '42501', hint = 'not_admin';
  end if;
  if p_kind not in ('checkin', 'demo') or p_action not in ('confirmar', 'rechazar') then
    raise exception 'Acción no válida' using errcode = 'P0001', hint = 'invalid_action';
  end if;
  if p_action = 'rechazar' and length(coalesce(v_reason, '')) < 5 then
    raise exception 'Escribe el motivo' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if length(coalesce(v_reason, '')) > 300 then
    raise exception 'Motivo demasiado largo' using errcode = 'P0001', hint = 'reason_required';
  end if;

  if p_kind = 'checkin' then
    select user_id, status, store_id into v_user, v_status, v_store from public.retail_checkins where id = p_id for update;
  else
    select user_id, status, store_id into v_user, v_status, v_store from public.retail_demos where id = p_id for update;
  end if;
  if v_user is null then
    raise exception 'Registro no encontrado' using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_user = v_uid then
    raise exception 'No puedes revisar tu propio registro' using errcode = '42501', hint = 'own_record';
  end if;
  if v_status <> 'pendiente' then
    raise exception 'Ya fue revisado' using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  if p_kind = 'checkin' then
    update public.retail_checkins
    set status = case when p_action = 'confirmar' then 'confirmado' else 'rechazado' end::public.retail_status,
        status_reason = v_reason, reviewed_by = v_uid, reviewed_at = now()
    where id = p_id returning to_jsonb(retail_checkins.*) into v_row;
    if p_action = 'confirmar' then
      v_points := coalesce((private.setting('retail.checkin_points') #>> '{}')::numeric, 2);
      perform private.add_points(v_user, v_points, 'retail_checkin', 'retail_checkin:' || p_id, 'retail_checkin', p_id,
        'Check-in de exhibición confirmado');
    end if;
  else
    update public.retail_demos
    set status = case when p_action = 'confirmar' then 'confirmado' else 'rechazado' end::public.retail_status,
        status_reason = v_reason, reviewed_by = v_uid, reviewed_at = now()
    where id = p_id returning to_jsonb(retail_demos.*) into v_row;
    if p_action = 'confirmar' then
      v_points := coalesce((private.setting('retail.demo_points') #>> '{}')::numeric, 3);
      perform private.add_points(v_user, v_points, 'demo', 'retail_demo:' || p_id, 'retail_demo', p_id,
        'Demo confirmada');
    end if;
  end if;

  perform private.log_action('retail.' || p_kind || '_' || case when p_action = 'confirmar' then 'confirmed' else 'rejected' end,
    case when p_kind = 'checkin' then 'retail_checkins' else 'retail_demos' end, p_id::text,
    jsonb_build_object('reason', v_reason, 'user_id', v_user));
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- Mainter vincula una demo confirmada con la venta confirmada en la que
-- terminó (misma tienda). Da el bono una sola vez.
-- Errores (hint): not_admin, not_found, own_record, demo_not_confirmed,
--   sale_not_confirmed, other_store, already_linked, sale_already_used.
-- ---------------------------------------------------------------------
create or replace function public.admin_link_demo_sale(p_demo_id uuid, p_sale_id uuid)
returns public.retail_demos
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_demo public.retail_demos;
  v_sale public.sales;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede vincular ventas' using errcode = '42501', hint = 'not_admin';
  end if;
  select * into v_demo from public.retail_demos where id = p_demo_id for update;
  select * into v_sale from public.sales where id = p_sale_id;
  if v_demo.id is null or v_sale.id is null then
    raise exception 'Demo o venta no encontrada' using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_demo.user_id = v_uid then
    raise exception 'No puedes revisar tu propio registro' using errcode = '42501', hint = 'own_record';
  end if;
  if v_demo.status <> 'confirmado' then
    raise exception 'Primero confirma la demo' using errcode = 'P0001', hint = 'demo_not_confirmed';
  end if;
  if v_sale.status <> 'confirmado' then
    raise exception 'La venta no está confirmada' using errcode = 'P0001', hint = 'sale_not_confirmed';
  end if;
  if v_sale.store_id <> v_demo.store_id then
    raise exception 'La venta es de otra tienda' using errcode = 'P0001', hint = 'other_store';
  end if;
  if v_demo.sale_id is not null then
    raise exception 'La demo ya tiene una venta' using errcode = 'P0001', hint = 'already_linked';
  end if;
  if exists (select 1 from public.retail_demos where sale_id = p_sale_id) then
    raise exception 'Esa venta ya está vinculada a otra demo' using errcode = 'P0001', hint = 'sale_already_used';
  end if;

  update public.retail_demos set sale_id = p_sale_id, sale_linked_at = now() where id = p_demo_id returning * into v_demo;
  perform private.add_points(v_demo.user_id, coalesce((private.setting('retail.demo_sale_bonus_points') #>> '{}')::numeric, 2),
    'demo', 'retail_demo_sale:' || p_demo_id, 'retail_demo', p_demo_id, 'Demo terminó en venta confirmada');
  perform private.log_action('retail.demo_sale_linked', 'retail_demos', p_demo_id::text, jsonb_build_object('sale_id', p_sale_id));
  return v_demo;
end;
$$;

-- ---------------------------------------------------------------------
-- Resumen Retail de las tiendas del usuario (Mainter: todas las tiendas).
-- ---------------------------------------------------------------------
create or replace function public.retail_store_summary()
returns table (
  store_id uuid, store_name text, city text, units_window integer, window_days integer, level text,
  next_level text, next_level_units integer, checkin_status text, demos_this_week integer, demo_max_per_week integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := private.is_admin();
  v_days int := coalesce((private.setting('retail.levels_window_days') #>> '{}')::int, 90);
  v_levels jsonb := coalesce(private.setting('retail.levels'), '{"bronze":10,"silver":30,"gold":60}');
  v_week date := private.week_of(now());
  v_max int := coalesce((private.setting('retail.demo_max_per_week') #>> '{}')::int, 3);
begin
  if not (v_admin or private.has_permission('retail.checkin') or private.has_permission('retail.demo')) then
    raise exception 'Tu tipo de usuario no usa funciones Retail' using errcode = '42501', hint = 'no_permission';
  end if;
  return query
  with my_stores as (
    select s.id, s.name, s.city from public.stores s
    where s.is_active and (v_admin or exists (
      select 1 from public.store_users su where su.store_id = s.id and su.user_id = v_uid and su.is_active))
  ), units as (
    select ms.id, (select count(*)::int from public.inventory_items i
                   where i.store_id = ms.id and i.created_at >= now() - make_interval(days => v_days)) as u
    from my_stores ms
  )
  select ms.id, ms.name, ms.city, u.u, v_days, private.retail_level(u.u),
         case when u.u < (v_levels ->> 'bronze')::int then 'bronze'
              when u.u < (v_levels ->> 'silver')::int then 'silver'
              when u.u < (v_levels ->> 'gold')::int then 'gold' end,
         case when u.u < (v_levels ->> 'bronze')::int then (v_levels ->> 'bronze')::int
              when u.u < (v_levels ->> 'silver')::int then (v_levels ->> 'silver')::int
              when u.u < (v_levels ->> 'gold')::int then (v_levels ->> 'gold')::int end,
         (select c.status::text from public.retail_checkins c
          where c.store_id = ms.id and c.week_start = v_week and c.status <> 'rechazado' limit 1),
         (select count(*)::int from public.retail_demos d
          where d.user_id = v_uid and d.week_start = v_week and d.status <> 'rechazado'),
         v_max
  from my_stores ms join units u on u.id = ms.id
  order by ms.name;
end;
$$;

-- ---------------------------------------------------------------------
-- Ranking Retail de tiendas (fórmula TEMPORAL configurable).
-- ---------------------------------------------------------------------
create or replace function public.retail_ranking()
returns table (
  rank_position integer, store_id uuid, store_name text, city text, units_loaded integer,
  units_confirmed integer, pct numeric, level text, is_mine boolean, formula text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := private.is_admin();
  v_formula jsonb := coalesce(private.setting('retail.ranking_formula'), '{"basis":"confirmed_over_loaded","window_days":90}');
  v_days int := coalesce((v_formula ->> 'window_days')::int, 90);
  v_level_days int := coalesce((private.setting('retail.levels_window_days') #>> '{}')::int, 90);
begin
  if not (v_admin or private.has_permission('rankings.view') or private.has_permission('retail.checkin')) then
    raise exception 'Tu tipo de usuario no puede ver rankings' using errcode = '42501', hint = 'no_permission';
  end if;
  return query
  with base as (
    select s.id, s.name, s.city,
      (select count(*)::int from public.inventory_items i
        where i.store_id = s.id and i.created_at >= now() - make_interval(days => v_days)) as loaded,
      (select count(*)::int from public.inventory_items i
        where i.store_id = s.id and i.created_at >= now() - make_interval(days => v_days)
          and exists (select 1 from public.sale_items si join public.sales sa on sa.id = si.sale_id
                      where si.inventory_item_id = i.id and not si.voided and sa.status = 'confirmado')) as confirmed,
      (select count(*)::int from public.inventory_items i
        where i.store_id = s.id and i.created_at >= now() - make_interval(days => v_level_days)) as level_units
    from public.stores s where s.is_active
  ), scored as (
    select b.*, case when b.loaded > 0 then round(b.confirmed::numeric * 100 / b.loaded, 1) else 0 end as p
    from base b where b.loaded > 0
  )
  select (rank() over (order by sc.p desc, sc.confirmed desc))::int, sc.id, sc.name, sc.city, sc.loaded, sc.confirmed,
         sc.p, private.retail_level(sc.level_units),
         exists (select 1 from public.store_users su where su.store_id = sc.id and su.user_id = v_uid and su.is_active),
         coalesce(v_formula ->> 'basis', 'confirmed_over_loaded')
  from scored sc
  order by 1, sc.name;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------
revoke all on public.retail_checkins, public.retail_demos from anon;
revoke insert, update, delete, truncate on public.retail_checkins, public.retail_demos from authenticated;

revoke all on function private.linked_to_store(uuid), private.valid_retail_photo(text), private.retail_level(integer)
  from public, anon, authenticated;
revoke all on function public.submit_checkin(uuid, text, text), public.submit_demo(uuid, date, text, text, text),
  public.admin_review_retail(text, uuid, text, text), public.admin_link_demo_sale(uuid, uuid),
  public.retail_store_summary(), public.retail_ranking() from public, anon;
grant execute on function public.submit_checkin(uuid, text, text), public.submit_demo(uuid, date, text, text, text),
  public.admin_review_retail(text, uuid, text, text), public.admin_link_demo_sale(uuid, uuid),
  public.retail_store_summary(), public.retail_ranking() to authenticated;

alter table public.retail_checkins enable row level security;
alter table public.retail_demos    enable row level security;
create policy retail_checkins_select on public.retail_checkins for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy retail_demos_select on public.retail_demos for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
