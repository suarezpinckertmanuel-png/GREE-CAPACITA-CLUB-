-- PENDIENTE (no aplicada): separar las políticas de escritura de Mainter por acción.
-- Solo mejora el rendimiento (aviso "multiple_permissive_policies"); el comportamiento
-- de seguridad es el mismo. Contiene DROP POLICY, que requiere una confirmación en
-- Supabase. Para aplicarla: moverla a migrations/ con una versión nueva.

do $$
declare
  t text;
begin
  foreach t in array array['roles', 'permissions', 'role_permissions', 'store_users'] loop
    execute format('drop policy %I on public.%I', t || '_admin_write', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select private.is_admin()))',
      t || '_admin_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))',
      t || '_admin_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select private.is_admin()))',
      t || '_admin_delete', t);
  end loop;
end
$$;
