-- =====================================================================
-- GREE Capacita · Fase 3 · Migración 1/2: estructura base
--
-- Crea las tablas de identidad, roles, permisos, tiendas, parámetros y
-- registro de auditoría. Las tablas de cada funcionalidad (inventario,
-- ventas, puntos, sellos, premios, Retail…) se crean en su propia fase.
-- =====================================================================

-- pgcrypto (gen_random_bytes) vive en el esquema "extensions" en Supabase.
create extension if not exists pgcrypto with schema extensions;

-- Esquema privado: funciones internas que NO se exponen por la API.
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.approval_status as enum ('pendiente', 'aprobado', 'suspendido', 'rechazado');

-- ---------------------------------------------------------------------
-- Roles (tipos de usuario) y permisos
-- ---------------------------------------------------------------------
create table public.roles (
  code        text primary key check (code ~ '^[a-z_]+$'),
  name        text not null,
  description text,
  is_admin    boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
comment on table public.roles is 'Tipos de usuario del programa. is_admin = acceso al panel de Mainter.';

create table public.permissions (
  code        text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  description text not null
);
comment on table public.permissions is 'Acciones que se pueden autorizar por rol (ej. sales.register).';

create table public.role_permissions (
  role_code       text not null references public.roles (code) on update cascade on delete cascade,
  permission_code text not null references public.permissions (code) on update cascade on delete cascade,
  primary key (role_code, permission_code)
);

-- ---------------------------------------------------------------------
-- Tiendas
-- ---------------------------------------------------------------------
create table public.stores (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (length(trim(code)) between 1 and 40),
  name       text not null check (length(trim(name)) between 1 and 160),
  city       text not null check (length(trim(city)) between 1 and 80),
  address    text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Perfiles (1 por usuario de Supabase Auth)
-- ---------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  full_name        text not null check (length(trim(full_name)) between 3 and 160),
  ci               text not null check (length(trim(ci)) between 4 and 20),
  city             text not null check (length(trim(city)) between 1 and 80),
  phone            text not null check (phone ~ '^\+[0-9]{8,15}$'),
  role_code        text not null references public.roles (code) on update cascade,
  primary_store_id uuid references public.stores (id),
  status           public.approval_status not null default 'pendiente',
  status_reason    text,
  member_code      text unique check (member_code ~ '^GC-[A-Z0-9]{4,8}$'),
  approved_at      timestamptz,
  approved_by      uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on column public.profiles.member_code is 'Código único GC-XXXX, se asigna automáticamente al aprobar.';
create unique index profiles_ci_unique on public.profiles (upper(trim(ci)));
create unique index profiles_phone_unique on public.profiles (phone);
create index profiles_status_idx on public.profiles (status);
create index profiles_role_idx on public.profiles (role_code);

-- Relación usuarios ↔ tiendas (un usuario puede trabajar con varias tiendas).
create table public.store_users (
  store_id   uuid not null references public.stores (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (store_id, user_id)
);
create index store_users_user_idx on public.store_users (user_id);

-- ---------------------------------------------------------------------
-- Parámetros del programa (configurables desde el panel, sin tocar código)
-- ---------------------------------------------------------------------
create table public.system_settings (
  key         text primary key check (key ~ '^[a-z_]+(\.[a-z_0-9]+)+$'),
  value       jsonb,
  description text not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id)
);

-- ---------------------------------------------------------------------
-- Registro de auditoría administrativa (solo se agrega, nunca se edita)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid references auth.users (id) on delete set null,
  action     text not null,
  entity     text not null,
  entity_id  text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------------
-- Datos iniciales: roles definidos en el programa
-- ---------------------------------------------------------------------
insert into public.roles (code, name, description, is_admin) values
  ('tecnico_instalador', 'Técnico instalador', 'Registra ventas/instalaciones de equipos GREE.', false),
  ('comprador_sala',     'Comprador en sala', 'Permisos exactos pendientes de definición por Mainter.', false),
  ('socio_volumen',      'Socio volumen', 'Permisos exactos pendientes de definición por Mainter.', false),
  ('socio_retail',       'Socio retail', 'Tienda asociada: check-ins, demos y niveles Retail.', false),
  ('vendedor_tienda',    'Vendedor de tienda', 'No puede registrar instalaciones.', false),
  ('admin_mainter',      'Administrador Mainter', 'Administra el programa.', true);

insert into public.permissions (code, description) values
  ('sales.register',      'Registrar ventas / equipos'),
  ('photos.upload',       'Subir fotografías de ventas'),
  ('points.view',         'Consultar puntos propios'),
  ('stamps.view',         'Consultar sellos propios'),
  ('history.view',        'Consultar historial propio'),
  ('rankings.view',       'Consultar rankings'),
  ('rewards.view',        'Consultar catálogo de premios'),
  ('redemptions.request', 'Solicitar canjes'),
  ('retail.checkin',      'Registrar check-in de exhibición'),
  ('retail.demo',         'Registrar demos');

-- Solo se cargan los permisos que el programa define explícitamente.
-- comprador_sala, socio_volumen, socio_retail y vendedor_tienda quedan
-- SIN permisos hasta que Mainter los defina (regla abierta).
insert into public.role_permissions (role_code, permission_code)
select 'tecnico_instalador', code from public.permissions
where code in ('sales.register', 'photos.upload', 'points.view', 'stamps.view', 'history.view',
               'rankings.view', 'rewards.view', 'redemptions.request');

-- ---------------------------------------------------------------------
-- Datos iniciales: parámetros. null = pendiente de definición por Mainter.
-- ---------------------------------------------------------------------
insert into public.system_settings (key, value, description) values
  ('points.btu_divisor',              '12000', 'Puntos = BTU / divisor × multiplicador del nivel.'),
  ('points.catalog_usd_per_point',    '1', 'Referencia: 1 punto = USD 1 de valor de catálogo (no es efectivo).'),
  ('points.rounding',                 'null', 'PENDIENTE: regla de redondeo de puntos.'),
  ('levels.multipliers',              '{"registrado": 1, "verificado": 1.25, "embajador": 1.5}', 'Multiplicador de puntos por nivel.'),
  ('levels.verificado_requirements',  'null', 'PENDIENTE: requisitos para subir a Verificado.'),
  ('levels.embajador_requirements',   'null', 'PENDIENTE: requisitos para subir a Embajador.'),
  ('stamps.per_confirmed_unit',       '1', 'Sellos por cada equipo confirmado.'),
  ('volume.min_units_per_invoice',    '5', 'Equipos por factura a partir de los cuales aplica la bonificación por volumen.'),
  ('volume.bonus_pct',                '0.10', 'Bonificación por volumen (+10%).'),
  ('volume.bonus_basis',              'null', 'PENDIENTE: sobre qué se aplica el +10% (puntos base u otra métrica).'),
  ('volume.max_stamps_per_invoice',   '10', 'Máximo de sellos por factura.'),
  ('volume.excess_points_per_block',  '{"units": 5, "points": 5}', 'Equipos excedentes: 5 puntos por cada 5 equipos.'),
  ('audit.random_pct',                '0.20', 'Porcentaje de ventas seleccionadas al azar para auditoría (en el servidor).'),
  ('audit.min_units_forced',          '10', 'Ventas con esta cantidad de equipos o más entran a auditoría.'),
  ('audit.require_photos',            'true', 'Ventas sin fotografías entran a auditoría.'),
  ('sales.auto_confirm_days',         '30', 'Días para confirmación automática si se cumplen las condiciones.'),
  ('retail.levels',                   '{"bronze": 10, "silver": 30, "gold": 60}', 'Niveles Retail por unidades compradas.'),
  ('retail.levels_window_days',       '90', 'Ventana de días para calcular niveles Retail.'),
  ('retail.checkin_points',           '2', 'Puntos por check-in de exhibición.'),
  ('retail.checkin_max_per_store_week','1', 'Máximo de check-ins por tienda por semana.'),
  ('retail.demo_points',              '3', 'Puntos por demo.'),
  ('retail.demo_sale_bonus_points',   '2', 'Puntos extra si la demo termina en venta confirmada.'),
  ('retail.demo_max_per_week',        '3', 'Máximo de demos por semana.'),
  ('retail.ranking_formula',          'null', 'PENDIENTE: fórmula del ranking Retail (porcentaje de stock confirmado).'),
  ('rankings.week_start',             '"monday"', 'Semana del ganador semanal: lunes a domingo.');
