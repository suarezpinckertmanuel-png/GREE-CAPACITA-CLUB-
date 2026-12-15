-- =====================================================================
-- GREE Capacita · Fase 5: completar el perfil de forma segura
--
-- El usuario NO escribe directamente en la tabla de perfiles: usa la función
-- register_profile(), que comprueba en el servidor que:
--   - el CI escrito sea el mismo con el que creó su cuenta,
--   - el celular sea el de su cuenta (no se puede inventar),
--   - el tipo de usuario exista, esté activo y no sea administrador,
--   - la tienda (si eligió una) exista y esté activa.
-- El perfil siempre nace "pendiente" (lo garantiza también el trigger de la Fase 3).
-- Solo se crean objetos nuevos: no se borra ni modifica nada existente.
-- =====================================================================

-- Normaliza el CI igual que la app (src/features/auth/ci.ts):
-- número de 5 a 10 dígitos + complemento opcional con guion; se ignora la extensión.
create or replace function private.normalize_ci(input text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := regexp_replace(upper(coalesce(input, '')), '[[:space:].]', '', 'g');
  m text[];
begin
  s := regexp_replace(s, '(LP|CB|SC|OR|PT|CH|TJ|BE|BN|PD|PA)$', '');
  m := regexp_match(s, '^([0-9]{5,10})(-([0-9A-Z]{1,3}))?$');
  if m is null then
    return null;
  end if;
  return case when m[3] is null then m[1] else m[1] || '-' || m[3] end;
end;
$$;

-- Huella del CI usada como usuario de ingreso (igual que la función register).
create or replace function private.ci_login_hash(ci text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(encode(extensions.digest('gree-capacita:ci:' || ci, 'sha256'), 'hex'), 32);
$$;

create or replace function public.register_profile(
  p_full_name text,
  p_ci text,
  p_city text,
  p_role_code text,
  p_store_id uuid default null
)
returns public.profiles
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ci text;
  v_email text;
  v_phone text;
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '42501', hint = 'not_authenticated';
  end if;

  if exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'El perfil ya existe' using errcode = 'P0001', hint = 'profile_exists';
  end if;

  if length(trim(coalesce(p_full_name, ''))) not between 3 and 160
     or length(trim(coalesce(p_city, ''))) not between 1 and 80 then
    raise exception 'Datos incompletos' using errcode = 'P0001', hint = 'invalid_data';
  end if;

  v_ci := private.normalize_ci(p_ci);
  if v_ci is null then
    raise exception 'CI no válido' using errcode = 'P0001', hint = 'invalid_ci';
  end if;

  select u.email, u.phone into v_email, v_phone from auth.users u where u.id = v_uid;
  if split_part(coalesce(v_email, ''), '@', 1) is distinct from private.ci_login_hash(v_ci) then
    raise exception 'El CI no coincide con el de la cuenta' using errcode = 'P0001', hint = 'ci_mismatch';
  end if;
  if coalesce(v_phone, '') !~ '^[0-9]{8,15}$' then
    raise exception 'La cuenta no tiene celular' using errcode = 'P0001', hint = 'phone_missing';
  end if;

  if not exists (
    select 1 from public.roles r where r.code = p_role_code and r.is_active and not r.is_admin
  ) then
    raise exception 'Tipo de usuario no válido' using errcode = 'P0001', hint = 'invalid_role';
  end if;

  if p_store_id is not null and not exists (
    select 1 from public.stores s where s.id = p_store_id and s.is_active
  ) then
    raise exception 'Tienda no válida' using errcode = 'P0001', hint = 'invalid_store';
  end if;

  begin
    insert into public.profiles (id, full_name, ci, city, phone, role_code, primary_store_id)
    values (v_uid, trim(p_full_name), v_ci, trim(p_city), '+' || v_phone, p_role_code, p_store_id)
    returning * into v_profile;
  exception when unique_violation then
    raise exception 'CI o celular ya registrado en otro perfil' using errcode = 'P0001', hint = 'already_used';
  end;

  if p_store_id is not null then
    insert into public.store_users (store_id, user_id) values (p_store_id, v_uid);
  end if;

  perform private.log_action('profile.registered', 'profiles', v_uid::text,
    jsonb_build_object('role', p_role_code, 'store_id', p_store_id));

  return v_profile;
end;
$$;

revoke all on function public.register_profile(text, text, text, text, uuid) from public, anon;
grant execute on function public.register_profile(text, text, text, text, uuid) to authenticated;
revoke all on function private.normalize_ci(text) from public, anon, authenticated;
revoke all on function private.ci_login_hash(text) from public, anon, authenticated;
