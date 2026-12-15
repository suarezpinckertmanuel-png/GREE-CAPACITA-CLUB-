-- =====================================================================
-- GREE Capacita · Fase 3 · Migración 2/2: seguridad
--
-- Funciones de permisos, reglas automáticas (triggers) y políticas RLS.
-- Principio: nadie ve ni modifica nada salvo lo que una política permita.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Funciones de ayuda (esquema privado, no expuestas por la API)
-- Todas con search_path vacío para evitar suplantación de objetos.
-- ---------------------------------------------------------------------

-- ¿El usuario actual es administrador Mainter APROBADO?
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.code = p.role_code
    where p.id = (select auth.uid())
      and p.status = 'aprobado'
      and r.is_admin
      and r.is_active
  );
$$;

-- ¿El usuario actual está aprobado?
create or replace function private.is_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'aprobado'
  );
$$;

-- ¿El usuario actual (aprobado) tiene un permiso concreto?
create or replace function private.has_permission(permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.roles r on r.code = p.role_code and r.is_active
    join public.role_permissions rp on rp.role_code = p.role_code
    where p.id = (select auth.uid())
      and p.status = 'aprobado'
      and rp.permission_code = permission
  );
$$;

-- Genera un código GC-XXXX aleatorio (servidor, criptográficamente seguro)
-- que no exista todavía. Alfabeto sin caracteres confundibles (0/O, 1/I/L).
create or replace function private.generate_member_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  len int := 4;
  candidate text;
  bytes bytea;
  attempt int := 0;
begin
  loop
    attempt := attempt + 1;
    -- Si el espacio de 4 caracteres se satura, se amplía el largo.
    if attempt > 20 then
      len := least(len + 1, 8);
      attempt := 0;
    end if;
    bytes := extensions.gen_random_bytes(len);
    candidate := 'GC-';
    for i in 0 .. len - 1 loop
      candidate := candidate || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where member_code = candidate);
  end loop;
  return candidate;
end;
$$;

-- Registra una acción en audit_logs (solo la usan otras funciones del servidor).
create or replace function private.log_action(
  action text, entity text, entity_id text, details jsonb default '{}'::jsonb
)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values ((select auth.uid()), action, entity, entity_id, coalesce(details, '{}'::jsonb));
$$;

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------

-- updated_at automático
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger stores_touch before update on public.stores
  for each row execute function private.touch_updated_at();
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger settings_touch before update on public.system_settings
  for each row execute function private.touch_updated_at();

-- Perfiles: protege los campos que solo Mainter puede cambiar y asigna
-- el código GC-XXXX al aprobar.
create or replace function private.guard_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_admin boolean := private.is_admin();
  -- Procesos internos del servidor (sin usuario: SQL directo / service_role).
  is_system boolean := (select auth.uid()) is null;
begin
  if tg_op = 'INSERT' then
    if not (acting_admin or is_system) then
      -- Un usuario solo crea SU perfil, siempre pendiente y sin código.
      if new.id is distinct from (select auth.uid()) then
        raise exception 'Solo puede crear su propio perfil' using errcode = '42501';
      end if;
      if (select r.is_admin from public.roles r where r.code = new.role_code) then
        raise exception 'No puede registrarse como administrador' using errcode = '42501';
      end if;
      new.status := 'pendiente';
      new.status_reason := null;
      new.member_code := null;
      new.approved_at := null;
      new.approved_by := null;
    end if;
  else -- UPDATE
    if new.id is distinct from old.id then
      raise exception 'No se puede cambiar el identificador del perfil' using errcode = '42501';
    end if;
    if not (acting_admin or is_system) then
      if new.status is distinct from old.status
         or new.status_reason is distinct from old.status_reason
         or new.role_code is distinct from old.role_code
         or new.member_code is distinct from old.member_code
         or new.approved_at is distinct from old.approved_at
         or new.approved_by is distinct from old.approved_by
         or new.ci is distinct from old.ci
         or new.phone is distinct from old.phone
         or new.primary_store_id is distinct from old.primary_store_id then
        raise exception 'Solo Mainter puede modificar estos datos del perfil' using errcode = '42501';
      end if;
    end if;
  end if;

  -- Al aprobar por primera vez: código único y fecha de aprobación.
  if new.status = 'aprobado' and (tg_op = 'INSERT' or old.status is distinct from 'aprobado') then
    if new.member_code is null then
      new.member_code := private.generate_member_code();
    end if;
    new.approved_at := coalesce(new.approved_at, now());
    new.approved_by := coalesce(new.approved_by, (select auth.uid()));
  end if;

  return new;
end;
$$;

create trigger profiles_guard before insert or update on public.profiles
  for each row execute function private.guard_profile();

-- Auditoría automática de cambios sensibles en perfiles.
create or replace function private.audit_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    perform private.log_action('profile.status_changed', 'profiles', new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.status_reason));
  end if;
  if new.role_code is distinct from old.role_code then
    perform private.log_action('profile.role_changed', 'profiles', new.id::text,
      jsonb_build_object('from', old.role_code, 'to', new.role_code));
  end if;
  return null;
end;
$$;

create trigger profiles_audit after update on public.profiles
  for each row execute function private.audit_profile_change();

-- Auditoría genérica de tablas administrativas (roles, permisos, tiendas, parámetros).
create or replace function private.audit_admin_table()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.log_action(
    lower(tg_table_name) || '.' || lower(tg_op),
    tg_table_name,
    coalesce(
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'code',
      (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'key'
    ),
    jsonb_build_object(
      'old', case when tg_op = 'INSERT' then null else to_jsonb(old) end,
      'new', case when tg_op = 'DELETE' then null else to_jsonb(new) end
    )
  );
  return null;
end;
$$;

create trigger roles_audit after insert or update or delete on public.roles
  for each row execute function private.audit_admin_table();
create trigger role_permissions_audit after insert or update or delete on public.role_permissions
  for each row execute function private.audit_admin_table();
create trigger stores_audit after insert or update or delete on public.stores
  for each row execute function private.audit_admin_table();
create trigger store_users_audit after insert or update or delete on public.store_users
  for each row execute function private.audit_admin_table();
create trigger settings_audit after insert or update or delete on public.system_settings
  for each row execute function private.audit_admin_table();

-- ---------------------------------------------------------------------
-- Permisos de acceso: anon (sin sesión) no accede a nada.
-- ---------------------------------------------------------------------
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_admin(), private.is_approved(), private.has_permission(text)
  to authenticated;

revoke all on public.roles, public.permissions, public.role_permissions, public.stores,
  public.profiles, public.store_users, public.system_settings, public.audit_logs from anon;

-- audit_logs: solo lectura por API; se escribe únicamente desde funciones del servidor.
revoke insert, update, delete, truncate on public.audit_logs from authenticated;

-- ---------------------------------------------------------------------
-- RLS: activado en TODAS las tablas
-- ---------------------------------------------------------------------
alter table public.roles            enable row level security;
alter table public.permissions      enable row level security;
alter table public.role_permissions enable row level security;
alter table public.stores           enable row level security;
alter table public.profiles         enable row level security;
alter table public.store_users      enable row level security;
alter table public.system_settings  enable row level security;
alter table public.audit_logs       enable row level security;

-- Catálogos de roles y permisos: lectura para usuarios con sesión; escritura solo Mainter.
create policy roles_select on public.roles for select to authenticated using (true);
create policy roles_admin_write on public.roles for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy permissions_select on public.permissions for select to authenticated using (true);
create policy permissions_admin_write on public.permissions for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy role_permissions_select on public.role_permissions for select to authenticated using (true);
create policy role_permissions_admin_write on public.role_permissions for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Tiendas: los usuarios con sesión ven las activas (para registrarse); Mainter ve y edita todas.
create policy stores_select on public.stores for select to authenticated
  using (is_active or (select private.is_admin()));
create policy stores_admin_insert on public.stores for insert to authenticated
  with check ((select private.is_admin()));
create policy stores_admin_update on public.stores for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
-- Sin política de borrado: las tiendas se desactivan, no se borran.

-- Perfiles: cada uno ve el suyo; Mainter ve todos.
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));
-- Sin política de borrado: los usuarios se suspenden o rechazan, no se borran.

-- Usuarios ↔ tiendas: cada uno ve sus vínculos; solo Mainter los gestiona.
create policy store_users_select on public.store_users for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy store_users_admin_write on public.store_users for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Parámetros: solo Mainter.
create policy settings_admin_select on public.system_settings for select to authenticated
  using ((select private.is_admin()));
create policy settings_admin_update on public.system_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Auditoría: solo Mainter puede leerla. Nadie puede modificarla por la API.
create policy audit_logs_admin_select on public.audit_logs for select to authenticated
  using ((select private.is_admin()));
