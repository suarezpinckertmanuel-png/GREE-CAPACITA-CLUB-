-- Señal de vida para que Supabase (plan gratis) no pause el proyecto por inactividad.
-- La llama cada hora netlify/functions/mantener-activa.mts con la clave pública.
-- Es la única función que se puede usar sin sesión: solo devuelve la hora, no toca tablas.
create or replace function public.ping()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$ select now() $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon;
