-- Simula lo mínimo de Supabase (roles anon/authenticated, auth.uid, extensions)
-- para probar las migraciones en un PostgreSQL local. NO se aplica al proyecto real.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema extensions; create schema auth;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key, email text, phone text);
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
-- Supabase da privilegios por defecto a anon/authenticated en public
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
