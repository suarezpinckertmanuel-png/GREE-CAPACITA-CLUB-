-- =====================================================================
-- GREE Capacita · Fase 7: registro de ventas
--
-- - sales: una venta (factura/nota) con su tienda, fecha, cliente y estado.
-- - sale_items: cada equipo vendido (número de serie validado contra inventario).
-- - sale_photos: fotos de etiqueta y comprobante en el bucket PRIVADO sale-photos.
-- - audit_queue: ventas enviadas a auditoría (al azar, sin fotos, volumen, manual).
-- - submit_sale(): registro validado en el servidor.
-- - admin_review_sale(): Mainter confirma, rechaza o envía a auditoría.
-- Solo crea objetos nuevos (y reemplaza el guard de inventario por una versión
-- equivalente que distingue procesos del servidor). No borra nada.
--
-- Las ventas confirmadas NO generan puntos todavía: eso es la Fase 8.
-- Reglas abiertas (no se deciden aquí): verificación del cliente, devoluciones,
-- cancelaciones, reversión de una venta confirmada y reutilización de seriales.
-- =====================================================================

create type public.sale_status as enum ('pendiente', 'en_auditoria', 'confirmado', 'rechazado');

create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id),
  store_id        uuid not null references public.stores (id),
  sale_date       date not null,
  invoice_number  text check (length(invoice_number) <= 60),
  customer_name   text check (length(customer_name) <= 160),
  customer_phone  text check (length(customer_phone) <= 30),
  units           integer not null check (units > 0),
  total_btu       integer not null check (total_btu > 0),
  status          public.sale_status not null default 'pendiente',
  status_reason   text check (length(status_reason) <= 300),
  audit_reasons   text[] not null default '{}',
  reviewed_by     uuid references auth.users (id),
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.sales is 'Ventas registradas. Solo se crean y cambian con submit_sale() y admin_review_sale().';
create index sales_user_idx on public.sales (user_id, created_at desc);
create index sales_store_idx on public.sales (store_id);
create index sales_status_idx on public.sales (status, created_at desc);
create index sales_reviewed_by_idx on public.sales (reviewed_by);

create table public.sale_items (
  id                uuid primary key default gen_random_uuid(),
  sale_id           uuid not null references public.sales (id),
  inventory_item_id uuid not null references public.inventory_items (id),
  serial            text not null,
  product_id        uuid not null references public.products (id),
  btu               integer not null check (btu > 0),
  voided            boolean not null default false,
  created_at        timestamptz not null default now()
);
comment on column public.sale_items.voided is 'true cuando la venta fue rechazada: el equipo deja de contar para esa venta.';
-- Un equipo solo puede estar en UNA venta vigente (evita ventas duplicadas).
create unique index sale_items_one_active_sale on public.sale_items (inventory_item_id) where not voided;
create index sale_items_sale_idx on public.sale_items (sale_id);
create index sale_items_product_idx on public.sale_items (product_id);

create table public.sale_photos (
  id           uuid primary key default gen_random_uuid(),
  sale_id      uuid not null references public.sales (id),
  kind         text not null check (kind in ('etiqueta', 'comprobante')),
  storage_path text not null unique,
  uploaded_by  uuid not null references auth.users (id),
  created_at   timestamptz not null default now()
);
create index sale_photos_sale_idx on public.sale_photos (sale_id);
create index sale_photos_uploaded_by_idx on public.sale_photos (uploaded_by);

create table public.audit_queue (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales (id),
  reason      text not null check (reason in ('aleatoria', 'sin_fotos', 'volumen', 'manual')),
  notes       text check (length(notes) <= 300),
  status      text not null default 'abierta' check (status in ('abierta', 'cerrada')),
  resolution  text check (resolution in ('confirmada', 'rechazada')),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  resolved_by uuid references auth.users (id),
  resolved_at timestamptz,
  unique (sale_id, reason)
);
comment on table public.audit_queue is 'Historial de auditorías de ventas. La selección aleatoria se hace en el servidor.';
create index audit_queue_open_idx on public.audit_queue (status, created_at);
create index audit_queue_created_by_idx on public.audit_queue (created_by);
create index audit_queue_resolved_by_idx on public.audit_queue (resolved_by);

create trigger sales_touch before update on public.sales
  for each row execute function private.touch_updated_at();

insert into public.system_settings (key, value, description) values
  ('sales.max_units_per_sale', '50', 'Máximo de equipos en una sola venta.'),
  ('sales.max_photos_per_sale', '6', 'Máximo de fotografías por venta.'),
  ('sales.max_days_old', 'null', 'PENDIENTE: antigüedad máxima de la fecha de venta en días (null = sin límite).'),
  ('sales.customer_data_required', 'false', 'PENDIENTE: verificación del cliente. Por ahora los datos del cliente son opcionales.');

-- ---------------------------------------------------------------------
-- Guard de inventario: misma regla que en la Fase 6, pero reconoce también
-- a las funciones del servidor (submit_sale, admin_review_sale), que corren
-- con el usuario dueño de la base y no con el rol de la API.
-- ---------------------------------------------------------------------
create or replace function private.guard_inventory_item()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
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

-- ---------------------------------------------------------------------
-- Fotografías: bucket privado. Ruta: <id del usuario>/<archivo>.
-- Solo JPG/PNG/WebP, máximo 5 MB. Sin borrado ni reemplazo por la API.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sale-photos', 'sale-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy sale_photos_upload_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sale-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.has_permission('photos.upload'))
  );
create policy sale_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'sale-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

-- Número aleatorio entre 0 y 1 con generador criptográfico (servidor).
create or replace function private.secure_random()
returns numeric
language sql
volatile
set search_path = ''
as $$
  select (('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)::numeric / 4294967296;
$$;

create or replace function private.setting(p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select value from public.system_settings where key = p_key;
$$;

-- ---------------------------------------------------------------------
-- Registrar una venta
-- p_serials: lista de números de serie (uno por equipo).
-- p_photos: [{"path": "<uid>/<archivo>", "kind": "etiqueta" | "comprobante"}]
-- Errores (hint): no_permission, invalid_store, invalid_date, too_old,
--   no_items, too_many_items, duplicate_in_sale, serial_not_found,
--   serial_other_store, serial_used, serial_blocked, customer_required,
--   invalid_customer, invalid_photo, too_many_photos.
--   El detalle (detail) trae el número de serie cuando corresponde.
-- ---------------------------------------------------------------------
create or replace function public.submit_sale(
  p_store_id uuid,
  p_sale_date date,
  p_serials text[],
  p_invoice_number text default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_photos jsonb default '[]'::jsonb
)
returns public.sales
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_max_units int := coalesce((private.setting('sales.max_units_per_sale') #>> '{}')::int, 50);
  v_max_photos int := coalesce((private.setting('sales.max_photos_per_sale') #>> '{}')::int, 6);
  v_max_days int := (private.setting('sales.max_days_old') #>> '{}')::int;
  v_customer_required boolean := coalesce((private.setting('sales.customer_data_required') #>> '{}')::boolean, false);
  v_random_pct numeric := coalesce((private.setting('audit.random_pct') #>> '{}')::numeric, 0.20);
  v_audit_units int := coalesce((private.setting('audit.min_units_forced') #>> '{}')::int, 10);
  v_require_photos boolean := coalesce((private.setting('audit.require_photos') #>> '{}')::boolean, true);
  v_serials text[];
  v_serial text;
  v_item record;
  v_items jsonb := '[]'::jsonb;
  v_total_btu int := 0;
  v_photo jsonb;
  v_path text;
  v_kinds text[] := '{}';
  v_paths text[] := '{}';
  v_reasons text[] := '{}';
  v_sale public.sales;
  v_reason text;
begin
  if not private.has_permission('sales.register') then
    raise exception 'No tienes permiso para registrar ventas' using errcode = '42501', hint = 'no_permission';
  end if;

  if not exists (select 1 from public.stores s where s.id = p_store_id and s.is_active) then
    raise exception 'Tienda no válida' using errcode = 'P0001', hint = 'invalid_store';
  end if;

  if p_sale_date is null or p_sale_date > (now() at time zone 'America/La_Paz')::date then
    raise exception 'Fecha de venta no válida' using errcode = 'P0001', hint = 'invalid_date';
  end if;
  if v_max_days is not null and p_sale_date < (now() at time zone 'America/La_Paz')::date - v_max_days then
    raise exception 'La venta es demasiado antigua' using errcode = 'P0001', hint = 'too_old';
  end if;

  -- Cliente (verificación pendiente de definir: por ahora opcional y configurable)
  if length(trim(coalesce(p_customer_name, ''))) > 160 or length(trim(coalesce(p_customer_phone, ''))) > 30
     or length(trim(coalesce(p_invoice_number, ''))) > 60 then
    raise exception 'Datos del cliente demasiado largos' using errcode = 'P0001', hint = 'invalid_customer';
  end if;
  if v_customer_required and (nullif(trim(p_customer_name), '') is null or nullif(trim(p_customer_phone), '') is null) then
    raise exception 'Faltan los datos del cliente' using errcode = 'P0001', hint = 'customer_required';
  end if;

  -- Equipos
  select coalesce(array_agg(private.normalize_serial(s) order by ord), '{}')
  into v_serials
  from unnest(coalesce(p_serials, '{}')) with ordinality as t(s, ord)
  where private.normalize_serial(s) is not null;

  if cardinality(v_serials) = 0 then
    raise exception 'Agrega al menos un número de serie' using errcode = 'P0001', hint = 'no_items';
  end if;
  if cardinality(v_serials) > v_max_units then
    raise exception 'Demasiados equipos en una sola venta' using errcode = 'P0001', hint = 'too_many_items';
  end if;
  if cardinality(v_serials) <> (select count(distinct s) from unnest(v_serials) s) then
    raise exception 'Un número de serie está repetido en la venta' using errcode = 'P0001', hint = 'duplicate_in_sale',
      detail = (select s from unnest(v_serials) s group by s having count(*) > 1 limit 1);
  end if;

  foreach v_serial in array v_serials loop
    -- "for update" bloquea el equipo: dos ventas simultáneas no pueden usar el mismo serial.
    select i.id, i.status, i.store_id, i.product_id, p.btu
    into v_item
    from public.inventory_items i
    join public.products p on p.id = i.product_id
    where i.serial = v_serial
    for update of i;

    if not found then
      raise exception 'Número de serie no encontrado' using errcode = 'P0001', hint = 'serial_not_found', detail = v_serial;
    elsif v_item.status = 'vendido' then
      raise exception 'Número de serie ya utilizado' using errcode = 'P0001', hint = 'serial_used', detail = v_serial;
    elsif v_item.status = 'bloqueado' then
      raise exception 'Número de serie bloqueado' using errcode = 'P0001', hint = 'serial_blocked', detail = v_serial;
    elsif v_item.store_id <> p_store_id then
      raise exception 'El número de serie es de otra tienda' using errcode = 'P0001', hint = 'serial_other_store', detail = v_serial;
    end if;

    v_items := v_items || jsonb_build_object('item_id', v_item.id, 'serial', v_serial,
      'product_id', v_item.product_id, 'btu', v_item.btu);
    v_total_btu := v_total_btu + v_item.btu;
  end loop;

  -- Fotos: deben estar ya subidas por este usuario, en su carpeta, y no usadas en otra venta.
  if jsonb_typeof(coalesce(p_photos, '[]'::jsonb)) <> 'array' then
    raise exception 'Fotografías no válidas' using errcode = 'P0001', hint = 'invalid_photo';
  end if;
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) > v_max_photos then
    raise exception 'Demasiadas fotografías' using errcode = 'P0001', hint = 'too_many_photos';
  end if;
  for v_photo in select * from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) loop
    v_path := v_photo ->> 'path';
    if v_path is null
       or (v_photo ->> 'kind') not in ('etiqueta', 'comprobante')
       or split_part(v_path, '/', 1) <> v_uid::text
       or v_path = any (v_paths)
       or not exists (
         select 1 from storage.objects o
         where o.bucket_id = 'sale-photos' and o.name = v_path and o.owner_id = v_uid::text
       )
       or exists (select 1 from public.sale_photos sp where sp.storage_path = v_path) then
      raise exception 'Fotografía no válida' using errcode = 'P0001', hint = 'invalid_photo';
    end if;
    v_paths := array_append(v_paths, v_path);
    v_kinds := array_append(v_kinds, v_photo ->> 'kind');
  end loop;

  -- Selección para auditoría (en el servidor)
  if v_require_photos and not ('etiqueta' = any (v_kinds) and 'comprobante' = any (v_kinds)) then
    v_reasons := array_append(v_reasons, 'sin_fotos');
  end if;
  if cardinality(v_serials) >= v_audit_units then
    v_reasons := array_append(v_reasons, 'volumen');
  end if;
  if private.secure_random() < v_random_pct then
    v_reasons := array_append(v_reasons, 'aleatoria');
  end if;

  insert into public.sales (user_id, store_id, sale_date, invoice_number, customer_name, customer_phone,
    units, total_btu, status, audit_reasons)
  values (v_uid, p_store_id, p_sale_date, nullif(trim(p_invoice_number), ''), nullif(trim(p_customer_name), ''),
    nullif(trim(p_customer_phone), ''), cardinality(v_serials), v_total_btu,
    case when cardinality(v_reasons) > 0 then 'en_auditoria' else 'pendiente' end::public.sale_status, v_reasons)
  returning * into v_sale;

  insert into public.sale_items (sale_id, inventory_item_id, serial, product_id, btu)
  select v_sale.id, (e ->> 'item_id')::uuid, e ->> 'serial', (e ->> 'product_id')::uuid, (e ->> 'btu')::int
  from jsonb_array_elements(v_items) e;

  update public.inventory_items set status = 'vendido'
  where id in (select (e ->> 'item_id')::uuid from jsonb_array_elements(v_items) e);

  insert into public.sale_photos (sale_id, kind, storage_path, uploaded_by)
  select v_sale.id, k, p, v_uid from unnest(v_kinds, v_paths) as t(k, p);

  foreach v_reason in array v_reasons loop
    insert into public.audit_queue (sale_id, reason) values (v_sale.id, v_reason);
  end loop;

  perform private.log_action('sale.created', 'sales', v_sale.id::text,
    jsonb_build_object('units', v_sale.units, 'status', v_sale.status, 'audit_reasons', v_reasons));

  return v_sale;
end;
$$;

-- ---------------------------------------------------------------------
-- Revisión de Mainter
-- p_action: 'confirmar' | 'rechazar' | 'auditar'
-- Rechazar y auditar requieren motivo (mínimo 5 caracteres).
-- Al rechazar, los equipos quedan BLOQUEADOS (no disponibles) con una nota:
-- Mainter decide caso por caso si los desbloquea (la reutilización de seriales
-- es una regla abierta).
-- Errores (hint): not_admin, not_found, own_sale, invalid_action,
--   reason_required, invalid_transition.
-- ---------------------------------------------------------------------
create or replace function public.admin_review_sale(p_sale_id uuid, p_action text, p_reason text default null)
returns public.sales
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_sale public.sales;
  v_reason text := nullif(trim(p_reason), '');
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede revisar ventas' using errcode = '42501', hint = 'not_admin';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venta no encontrada' using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_sale.user_id = v_uid then
    raise exception 'No puedes revisar tu propia venta' using errcode = '42501', hint = 'own_sale';
  end if;
  if p_action not in ('confirmar', 'rechazar', 'auditar') then
    raise exception 'Acción no válida' using errcode = 'P0001', hint = 'invalid_action';
  end if;
  if p_action in ('rechazar', 'auditar') and length(coalesce(v_reason, '')) < 5 then
    raise exception 'Escribe el motivo' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if length(coalesce(v_reason, '')) > 300 then
    raise exception 'Motivo demasiado largo' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if v_sale.status not in ('pendiente', 'en_auditoria')
     or (p_action = 'auditar' and v_sale.status <> 'pendiente') then
    raise exception 'La venta ya no admite este cambio' using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  if p_action = 'auditar' then
    insert into public.audit_queue (sale_id, reason, notes, created_by)
    values (v_sale.id, 'manual', v_reason, v_uid)
    on conflict (sale_id, reason) do nothing;
    update public.sales
    set status = 'en_auditoria', audit_reasons = array_append(audit_reasons, 'manual')
    where id = v_sale.id returning * into v_sale;
  elsif p_action = 'confirmar' then
    update public.sales
    set status = 'confirmado', status_reason = v_reason, reviewed_by = v_uid, reviewed_at = now()
    where id = v_sale.id returning * into v_sale;
    update public.audit_queue
    set status = 'cerrada', resolution = 'confirmada', resolved_by = v_uid, resolved_at = now()
    where sale_id = v_sale.id and status = 'abierta';
  else
    update public.sales
    set status = 'rechazado', status_reason = v_reason, reviewed_by = v_uid, reviewed_at = now()
    where id = v_sale.id returning * into v_sale;
    update public.sale_items set voided = true where sale_id = v_sale.id;
    update public.inventory_items
    set status = 'bloqueado', notes = left('Venta rechazada: ' || v_reason, 300)
    where id in (select inventory_item_id from public.sale_items where sale_id = v_sale.id);
    update public.audit_queue
    set status = 'cerrada', resolution = 'rechazada', resolved_by = v_uid, resolved_at = now()
    where sale_id = v_sale.id and status = 'abierta';
  end if;

  perform private.log_action(
    case p_action when 'confirmar' then 'sale.confirmed' when 'rechazar' then 'sale.rejected' else 'sale.audit_requested' end,
    'sales', v_sale.id::text, jsonb_build_object('reason', v_reason, 'status', v_sale.status));

  return v_sale;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------
revoke all on public.sales, public.sale_items, public.sale_photos, public.audit_queue from anon;
revoke insert, update, delete, truncate on public.sales, public.sale_items, public.sale_photos, public.audit_queue
  from authenticated;

revoke all on function private.secure_random(), private.setting(text) from public, anon, authenticated;
revoke all on function public.submit_sale(uuid, date, text[], text, text, text, jsonb) from public, anon;
grant execute on function public.submit_sale(uuid, date, text[], text, text, text, jsonb) to authenticated;
revoke all on function public.admin_review_sale(uuid, text, text) from public, anon;
grant execute on function public.admin_review_sale(uuid, text, text) to authenticated;

alter table public.sales       enable row level security;
alter table public.sale_items  enable row level security;
alter table public.sale_photos enable row level security;
alter table public.audit_queue enable row level security;

-- Cada usuario ve sus ventas; Mainter ve todas. Nadie escribe directo: solo las funciones.
create policy sales_select on public.sales for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id and s.user_id = (select auth.uid()))
         or (select private.is_admin()));
create policy sale_photos_select on public.sale_photos for select to authenticated
  using (uploaded_by = (select auth.uid()) or (select private.is_admin()));
create policy audit_queue_admin_select on public.audit_queue for select to authenticated
  using ((select private.is_admin()));
