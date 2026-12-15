-- Fase 15: seguridad.
--
-- Límite de registros: la función del servidor "register" (pública, crea cuentas)
-- consulta register_throttle() antes de crear cada cuenta. Así nadie puede crear
-- miles de cuentas falsas desde una misma conexión.
-- - Se guarda solo una huella (SHA-256 con sal) de la IP, nunca la IP.
-- - Límites configurables en Parámetros (security.*).
-- - Solo el servidor (service_role) puede llamarla.
--
-- No borra ni modifica datos existentes.

insert into public.system_settings (key, value, description) values
  ('security.register_max_per_ip_hour', '10', 'Máximo de cuentas nuevas por hora desde una misma conexión (IP).'),
  ('security.register_max_global_hour', '200', 'Máximo de cuentas nuevas por hora en total (freno ante ataques).')
on conflict (key) do nothing;

-- Un contador por conexión y por hora (no se guarda cada intento).
create table private.register_counters (
  ip_hash    text not null check (length(ip_hash) between 16 and 128),
  hour_start timestamptz not null,
  attempts   integer not null default 0,
  primary key (ip_hash, hour_start)
);
create index register_counters_hour_idx on private.register_counters (hour_start);
revoke all on private.register_counters from public, anon, authenticated;

-- Devuelve true si se permite un registro más (y lo cuenta); false si se superó el límite.
create or replace function public.register_throttle(p_ip_hash text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_per_ip int := coalesce((private.setting('security.register_max_per_ip_hour') #>> '{}')::int, 10);
  v_global int := coalesce((private.setting('security.register_max_global_hour') #>> '{}')::int, 200);
  v_hour timestamptz := date_trunc('hour', now());
begin
  if p_ip_hash is null or length(p_ip_hash) not between 16 and 128 then
    raise exception 'Huella inválida' using errcode = '22023', hint = 'invalid_request';
  end if;
  if coalesce((select c.attempts from private.register_counters c
               where c.ip_hash = p_ip_hash and c.hour_start = v_hour), 0) >= v_per_ip
     or coalesce((select sum(c.attempts) from private.register_counters c
                  where c.hour_start = v_hour), 0) >= v_global then
    return false;
  end if;
  insert into private.register_counters (ip_hash, hour_start, attempts) values (p_ip_hash, v_hour, 1)
  on conflict (ip_hash, hour_start) do update set attempts = private.register_counters.attempts + 1;
  return true;
end;
$$;

revoke all on function public.register_throttle(text) from public, anon, authenticated;
grant execute on function public.register_throttle(text) to service_role;

-- ---------------------------------------------------------------------
-- Permisos de más (defensa en profundidad)
-- ---------------------------------------------------------------------
-- TRUNCATE (vaciar tabla) no pasa por las reglas RLS. La API no lo ofrece, pero
-- se quita igual a los usuarios de la app.
revoke truncate on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate on tables from anon, authenticated;
