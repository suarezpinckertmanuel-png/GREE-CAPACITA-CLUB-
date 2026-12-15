-- =====================================================================
-- GREE Capacita · Fase 3 · Migración 3: índices para las claves foráneas
-- (recomendación de rendimiento de Supabase).
-- =====================================================================

create index audit_logs_actor_idx on public.audit_logs (actor_id);
create index profiles_approved_by_idx on public.profiles (approved_by);
create index profiles_primary_store_idx on public.profiles (primary_store_id);
create index role_permissions_permission_idx on public.role_permissions (permission_code);
create index system_settings_updated_by_idx on public.system_settings (updated_by);
