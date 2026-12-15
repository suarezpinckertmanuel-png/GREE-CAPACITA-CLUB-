-- =====================================================================
-- GREE Capacita · Fase 6: inventario y números de serie
--
-- - products: modelos de equipos GREE (con BTU, base del cálculo de puntos).
-- - inventory_items: cada equipo con su número de serie, producto y tienda.
-- - inventory_imports: historial de cargas masivas (archivo CSV).
-- - admin_import_inventory(): carga validada en el servidor (solo Mainter).
-- - check_serial(): valida un serial para registrar una venta (Fase 7).
-- Solo crea objetos nuevos: no borra ni modifica nada existente.
--
-- Regla abierta (NO se decide aquí): reutilización de números de serie.
-- Por ahora un serial existe una sola vez y, una vez vendido, no vuelve a
-- estar disponible; el parámetro inventory.serial_reuse queda "pendiente".
-- =====================================================================

create type public.inventory_status as enum ('disponible', 'vendido', 'bloqueado');

create table public.products (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$'),
  name       text not null check (length(trim(name)) between 2 and 160),
  btu        integer not null check (btu between 1000 and 1000000),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.products is 'Modelos de equipos GREE. Los BTU son la base del cálculo de puntos.';

create table public.inventory_imports (
  id          uuid primary key default gen_random_uuid(),
  file_name   text,
  rows_total  integer not null,
  rows_ok     integer not null,
  rows_error  integer not null,
  errors      jsonb not null default '[]'::jsonb,
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create table public.inventory_items (
  id         uuid primary key default gen_random_uuid(),
  serial     text not null unique check (serial ~ '^[A-Z0-9][A-Z0-9/._-]{3,49}$'),
  product_id uuid not null references public.products (id),
  store_id   uuid not null references public.stores (id),
  status     public.inventory_status not null default 'disponible',
  notes      text check (length(notes) <= 300),
  import_id  uuid references public.inventory_imports (id),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.inventory_items.serial is 'Número de serie normalizado (mayúsculas, sin espacios).';
create index inventory_items_product_idx on public.inventory_items (product_id);
create index inventory_items_store_idx on public.inventory_items (store_id, status);
create index inventory_items_import_idx on public.inventory_items (import_id);
create index inventory_items_created_by_idx on public.inventory_items (created_by);
create index inventory_imports_created_by_idx on public.inventory_imports (created_by);

insert into public.system_settings (key, value, description) values
  ('inventory.serial_reuse', 'null', 'PENDIENTE: si un número de serie puede reutilizarse (devoluciones, cambios).'),
  ('inventory.import_max_rows', '5000', 'Máximo de filas por archivo de importación.');

-- ---------------------------------------------------------------------
-- Funciones de ayuda
-- ---------------------------------------------------------------------
create or replace function private.normalize_serial(input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(coalesce(input, ''), '\s', '', 'g')), '');
$$;

create or replace function private.normalize_code(input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(trim(coalesce(input, ''))), '');
$$;

-- Normaliza códigos de producto y seriales antes de guardar.
create or replace function private.normalize_inventory_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'products' then
    new.code := private.normalize_code(new.code);
    new.name := trim(new.name);
  else
    new.serial := private.normalize_serial(new.serial);
  end if;
  return new;
end;
$$;

create trigger products_normalize before insert or update on public.products
  for each row execute function private.normalize_inventory_row();
create trigger inventory_items_normalize before insert or update on public.inventory_items
  for each row execute function private.normalize_inventory_row();
create trigger products_touch before update on public.products
  for each row execute function private.touch_updated_at();
create trigger inventory_items_touch before update on public.inventory_items
  for each row execute function private.touch_updated_at();

-- Protege el inventario: por la API (incluido Mainter) no se puede cambiar el
-- serial, el producto ni la tienda de un equipo, ni marcarlo como vendido o
-- "desvenderlo". Eso solo lo harán los procesos de venta del servidor (Fase 7).
create or replace function private.guard_inventory_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new; -- procesos internos del servidor
  end if;
  if new.serial is distinct from old.serial
     or new.product_id is distinct from old.product_id
     or new.store_id is distinct from old.store_id
     or new.import_id is distinct from old.import_id
     or new.created_by is distinct from old.created_by then
    raise exception 'Estos datos del equipo no se pueden modificar' using errcode = '42501', hint = 'immutable_field';
  end if;
  if new.status is distinct from old.status
     and (new.status = 'vendido' or old.status = 'vendido') then
    raise exception 'El estado vendido solo lo cambia el sistema de ventas' using errcode = '42501', hint = 'sold_locked';
  end if;
  return new;
end;
$$;

create trigger inventory_items_guard before update on public.inventory_items
  for each row execute function private.guard_inventory_item();

-- Auditoría: productos (alta/cambios) y cambios de estado de equipos.
create trigger products_audit after insert or update on public.products
  for each row execute function private.audit_admin_table();
create trigger inventory_items_audit after update on public.inventory_items
  for each row execute function private.audit_admin_table();

-- ---------------------------------------------------------------------
-- Importación masiva (y alta individual) de números de serie
-- p_rows: [{"serial": "...", "product_code": "...", "store_code": "..."}, ...]
-- Devuelve: {"import_id", "rows_total", "rows_ok", "errors": [{"row", "serial", "error"}]}
-- Las filas válidas se guardan; las inválidas se informan sin guardar.
-- ---------------------------------------------------------------------
create or replace function public.admin_import_inventory(p_rows jsonb, p_file_name text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_max int := coalesce((select (value #>> '{}')::int from public.system_settings where key = 'inventory.import_max_rows'), 5000);
  v_total int;
  v_import_id uuid := gen_random_uuid();
  v_errors jsonb := '[]'::jsonb;
  v_ok int := 0;
  v_row jsonb;
  v_idx int := 0;
  v_serial text;
  v_product_id uuid;
  v_store_id uuid;
  v_seen text[] := '{}';
  v_error text;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede cargar inventario' using errcode = '42501', hint = 'not_admin';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Formato inválido' using errcode = 'P0001', hint = 'invalid_format';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total = 0 then
    raise exception 'El archivo no tiene filas' using errcode = 'P0001', hint = 'empty';
  end if;
  if v_total > v_max then
    raise exception 'Demasiadas filas' using errcode = 'P0001', hint = 'too_many_rows';
  end if;

  insert into public.inventory_imports (id, file_name, rows_total, rows_ok, rows_error, created_by)
  values (v_import_id, left(p_file_name, 200), v_total, 0, 0, (select auth.uid()));

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_idx := v_idx + 1;
    v_error := null;
    v_serial := private.normalize_serial(v_row ->> 'serial');
    v_product_id := null;
    v_store_id := null;

    if v_serial is null then
      v_error := 'Falta el número de serie';
    elsif v_serial !~ '^[A-Z0-9][A-Z0-9/._-]{3,49}$' then
      v_error := 'Número de serie con formato no válido';
    elsif v_serial = any (v_seen) then
      v_error := 'Serial repetido dentro del archivo';
    elsif exists (select 1 from public.inventory_items i where i.serial = v_serial) then
      v_error := 'El serial ya existe en el inventario';
    else
      select p.id into v_product_id from public.products p
      where p.code = private.normalize_code(v_row ->> 'product_code') and p.is_active;
      select s.id into v_store_id from public.stores s
      where upper(s.code) = private.normalize_code(v_row ->> 'store_code') and s.is_active;
      if v_product_id is null then
        v_error := 'Producto inexistente o inactivo';
      elsif v_store_id is null then
        v_error := 'Tienda inexistente o inactiva';
      end if;
    end if;

    if v_serial is not null then
      v_seen := array_append(v_seen, v_serial);
    end if;

    if v_error is null then
      insert into public.inventory_items (serial, product_id, store_id, import_id, created_by)
      values (v_serial, v_product_id, v_store_id, v_import_id, (select auth.uid()));
      v_ok := v_ok + 1;
    else
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'serial', coalesce(v_serial, ''), 'error', v_error);
    end if;
  end loop;

  update public.inventory_imports
  set rows_ok = v_ok, rows_error = v_total - v_ok, errors = v_errors
  where id = v_import_id;

  perform private.log_action('inventory.import', 'inventory_imports', v_import_id::text,
    jsonb_build_object('file', p_file_name, 'total', v_total, 'ok', v_ok, 'errors', v_total - v_ok));

  return jsonb_build_object('import_id', v_import_id, 'rows_total', v_total, 'rows_ok', v_ok, 'errors', v_errors);
end;
$$;

-- ---------------------------------------------------------------------
-- Validación de un número de serie para registrar una venta (Fase 7).
-- Solo usuarios aprobados con permiso sales.register. Devuelve un resultado
-- sin exponer el resto del inventario:
--   ok · not_found · other_store · used · blocked
-- ---------------------------------------------------------------------
create or replace function public.check_serial(p_serial text, p_store_id uuid)
returns table (result text, product_name text, product_btu integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item record;
begin
  if not private.has_permission('sales.register') then
    raise exception 'No tienes permiso para registrar ventas' using errcode = '42501', hint = 'no_permission';
  end if;

  select i.status, i.store_id, p.name, p.btu into v_item
  from public.inventory_items i
  join public.products p on p.id = i.product_id
  where i.serial = private.normalize_serial(p_serial);

  if not found then
    return query select 'not_found'::text, null::text, null::integer;
  elsif v_item.status = 'vendido' then
    return query select 'used'::text, null::text, null::integer;
  elsif v_item.status = 'bloqueado' then
    return query select 'blocked'::text, null::text, null::integer;
  elsif v_item.store_id is distinct from p_store_id then
    return query select 'other_store'::text, null::text, null::integer;
  else
    return query select 'ok'::text, v_item.name::text, v_item.btu::integer;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------
revoke all on public.products, public.inventory_items, public.inventory_imports from anon;
revoke insert, delete, truncate on public.inventory_items from authenticated;
revoke insert, update, delete, truncate on public.inventory_imports from authenticated;

revoke all on function private.normalize_serial(text), private.normalize_code(text),
  private.normalize_inventory_row(), private.guard_inventory_item()
  from public, anon, authenticated;
revoke all on function public.admin_import_inventory(jsonb, text) from public, anon;
grant execute on function public.admin_import_inventory(jsonb, text) to authenticated;
revoke all on function public.check_serial(text, uuid) from public, anon;
grant execute on function public.check_serial(text, uuid) to authenticated;

alter table public.products          enable row level security;
alter table public.inventory_items   enable row level security;
alter table public.inventory_imports enable row level security;

-- Productos: cualquier usuario con sesión puede ver el catálogo de modelos.
create policy products_select on public.products for select to authenticated using (true);
create policy products_admin_insert on public.products for insert to authenticated
  with check ((select private.is_admin()));
create policy products_admin_update on public.products for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Equipos con serial: solo Mainter los ve (los usuarios validan con check_serial).
create policy inventory_items_admin_select on public.inventory_items for select to authenticated
  using ((select private.is_admin()));
create policy inventory_items_admin_update on public.inventory_items for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Historial de importaciones: solo Mainter.
create policy inventory_imports_admin_select on public.inventory_imports for select to authenticated
  using ((select private.is_admin()));
