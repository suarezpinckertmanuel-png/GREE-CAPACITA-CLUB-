-- Pruebas de seguridad de la Fase 3 (RLS, permisos, aprobación, auditoría).
-- Ejecutar con: scripts/test-db.sh   (cada línea PASS es una prueba superada)
\set ON_ERROR_STOP 1
-- ids
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set M '''eeeeeeee-0000-0000-0000-000000000003'''
\set V '''cccccccc-0000-0000-0000-000000000004'''

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.ok(cond boolean, name text) returns void language plpgsql as $$
begin if cond then raise notice 'PASS %', name; else raise exception 'FAIL %', name; end if; end $$;
create or replace function pg_temp.fails(sql text, name text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then raise notice 'PASS % (bloqueado: %)', name, sqlerrm; return; end;
  raise exception 'FAIL % (no fue bloqueado)', name;
end $$;

insert into auth.users values (:A),(:B),(:M),(:V);
insert into public.stores (code,name,city) values ('S1','Tienda Uno','La Paz');
insert into public.stores (code,name,city,is_active) values ('S2','Tienda Inactiva','Cochabamba',false);
-- Admin inicial cargado por el sistema (sin usuario): queda aprobado con código.
insert into public.profiles (id,full_name,ci,city,phone,role_code,status) values (:M,'Admin Mainter','1000001','La Paz','+59170000003','admin_mainter','aprobado');
select pg_temp.ok((select member_code ~ '^GC-[2-9A-HJKMNP-Z]{4}$' from public.profiles where id=:M), 'admin inicial recibe código GC-XXXX');

-- 1-3 Registro del técnico A
begin;
select pg_temp.as_user(:A);
insert into public.profiles (id,full_name,ci,city,phone,role_code,status,member_code) values (:A,'Tecnico A','2000001','La Paz','+59170000001','tecnico_instalador','aprobado','GC-HACK');
select pg_temp.ok((select status='pendiente' and member_code is null from public.profiles where id=:A), 'auto-aprobación ignorada: queda pendiente y sin código');
select pg_temp.fails($$insert into public.profiles (id,full_name,ci,city,phone,role_code) values ('bbbbbbbb-0000-0000-0000-000000000002','Otro','2000002','La Paz','+59170000002','tecnico_instalador')$$, 'crear perfil de otra persona');
commit;
begin;
select pg_temp.as_user(:B);
select pg_temp.fails($$insert into public.profiles (id,full_name,ci,city,phone,role_code) values ('bbbbbbbb-0000-0000-0000-000000000002','Tecnico B','2000002','La Paz','+59170000002','admin_mainter')$$, 'registrarse como administrador');
insert into public.profiles (id,full_name,ci,city,phone,role_code) values (:B,'Tecnico B','2000002','La Paz','+59170000002','tecnico_instalador');
commit;
insert into auth.users values ('dddddddd-0000-0000-0000-000000000009');
select pg_temp.fails($$insert into public.profiles (id,full_name,ci,city,phone,role_code) values ('dddddddd-0000-0000-0000-000000000009','Dup','2000001','La Paz','+59170000009','tecnico_instalador')$$, 'registro duplicado (mismo CI)');
select pg_temp.fails($$insert into public.profiles (id,full_name,ci,city,phone,role_code) values ('dddddddd-0000-0000-0000-000000000009','Dup','2999999','La Paz','+59170000001','tecnico_instalador')$$, 'registro duplicado (mismo teléfono)');

-- 4-8 Aislamiento del usuario A
begin;
select pg_temp.as_user(:A);
select pg_temp.ok((select count(*)=1 from public.profiles), 'A solo ve su propio perfil');
select pg_temp.ok((select count(*)=0 from public.profiles where id=:B), 'A no ve el perfil de B');
select pg_temp.fails($$update public.profiles set status='aprobado' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 'A se aprueba a sí mismo');
select pg_temp.fails($$update public.profiles set role_code='admin_mainter' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 'A se cambia a administrador');
update public.profiles set full_name='Tecnico A Editado' where id=:A;
update public.profiles set full_name='Hackeado' where id=:B;
select pg_temp.ok((select count(*)=0 from public.system_settings), 'A no ve parámetros');
select pg_temp.ok((select count(*)=0 from public.audit_logs), 'A no ve auditoría');
select pg_temp.ok((select count(*)=1 from public.stores), 'A ve solo tiendas activas');
select pg_temp.fails($$insert into public.stores (code,name,city) values ('X','X','X')$$, 'A crea una tienda');
select pg_temp.fails($$insert into public.audit_logs (action,entity) values ('x','x')$$, 'A escribe en auditoría');
delete from public.profiles where id=:A;
select pg_temp.fails($$select private.generate_member_code()$$, 'A llama función interna de códigos');
select pg_temp.ok(not private.is_admin(), 'A no es admin');
select pg_temp.ok(not private.has_permission('sales.register'), 'A pendiente no puede registrar ventas');
commit;
select pg_temp.ok((select full_name='Tecnico A Editado' from public.profiles where id=:A), 'A editó su nombre');
select pg_temp.ok((select full_name='Tecnico B' from public.profiles where id=:B), 'A no pudo editar a B');
select pg_temp.ok((select count(*)=1 from public.profiles where id=:A), 'A no pudo borrar su perfil');

-- 9 Sin sesión (anon)
begin;
set local role anon;
select pg_temp.fails($$select * from public.profiles$$, 'anon lee perfiles');
select pg_temp.fails($$select * from public.stores$$, 'anon lee tiendas');
commit;

-- 10-13 Admin
begin;
select pg_temp.as_user(:M);
select pg_temp.ok((select count(*)=3 from public.profiles), 'admin ve todos los perfiles');
update public.profiles set status='aprobado' where id=:A;
update public.profiles set status='rechazado', status_reason='CI no válido' where id=:B;
update public.system_settings set value='0.25' where key='audit.random_pct';
insert into public.stores (code,name,city) values ('S3','Tienda Tres','Santa Cruz');
select pg_temp.ok((select count(*)>=4 from public.audit_logs), 'admin ve la auditoría');
commit;
select pg_temp.ok((select member_code ~ '^GC-[2-9A-HJKMNP-Z]{4}$' and approved_by=:M and approved_at is not null from public.profiles where id=:A), 'aprobación asigna código y registra quién aprobó');
select pg_temp.ok((select member_code is null from public.profiles where id=:B), 'rechazado no recibe código');
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='profile.status_changed' and entity_id=:A and actor_id=:M), 'auditoría registra aprobación con autor');
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='system_settings.update' and actor_id=:M), 'auditoría registra cambio de parámetro');

begin;
select pg_temp.as_user(:A);
select pg_temp.ok(private.has_permission('sales.register'), 'técnico aprobado puede registrar ventas');
commit;
-- vendedor de tienda aprobado no puede registrar ventas
insert into public.profiles (id,full_name,ci,city,phone,role_code,status) values (:V,'Vendedor','3000001','La Paz','+59170000004','vendedor_tienda','aprobado');
begin; select pg_temp.as_user(:V);
select pg_temp.ok(not private.has_permission('sales.register'), 'vendedor de tienda no puede registrar ventas');
commit;
-- suspensión quita permisos
update public.profiles set status='suspendido' where id=:A;
begin; select pg_temp.as_user(:A);
select pg_temp.ok(not private.has_permission('sales.register'), 'técnico suspendido pierde permisos');
commit;
-- admin suspendido pierde el panel
update public.profiles set status='suspendido' where id=:M;
begin; select pg_temp.as_user(:M);
select pg_temp.ok(not private.is_admin() and (select count(*)=1 from public.profiles), 'admin suspendido pierde acceso administrativo');
commit;
-- re-aprobación conserva el mismo código
do $$ declare c text; begin
  select member_code into c from public.profiles where id='aaaaaaaa-0000-0000-0000-000000000001';
  update public.profiles set status='aprobado' where id='aaaaaaaa-0000-0000-0000-000000000001';
  perform pg_temp.ok((select member_code=c from public.profiles where id='aaaaaaaa-0000-0000-0000-000000000001'), 're-aprobación conserva el código');
end $$;
-- unicidad de códigos en volumen
insert into auth.users select gen_random_uuid() from generate_series(1,3000);
insert into public.profiles (id,full_name,ci,city,phone,role_code,status)
select u.id,'Usuario '||n,'9'||lpad(n::text,6,'0'),'La Paz','+591'||(60000000+n),'tecnico_instalador','aprobado'
from (select id, row_number() over () n from auth.users where id not in (select id from public.profiles)) u;
select pg_temp.ok((select count(distinct member_code)=count(member_code) and count(member_code)>3000 from public.profiles), '3.000 códigos generados sin duplicados');

-- Fase 3 · migración 3: escritura de Mainter separada por acción
-- (el admin quedó suspendido más arriba; se reactiva)
update public.profiles set status='aprobado' where id='eeeeeeee-0000-0000-0000-000000000003';
begin; select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000003');
insert into public.store_users (store_id, user_id) select id, 'aaaaaaaa-0000-0000-0000-000000000001' from public.stores where code='S1';
delete from public.role_permissions where role_code='tecnico_instalador' and permission_code='rewards.view';
commit;
select pg_temp.ok((select count(*)=1 from public.store_users), 'admin vincula usuario a tienda');
select pg_temp.ok((select count(*)=0 from public.role_permissions where permission_code='rewards.view'), 'admin quita un permiso');
begin; select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ok((select count(*)=1 from public.store_users), 'A ve su vínculo con la tienda');
select pg_temp.fails($$insert into public.role_permissions values ('vendedor_tienda','sales.register')$$, 'A se agrega permisos');
delete from public.store_users;
commit;
select pg_temp.ok((select count(*)=1 from public.store_users), 'A no pudo borrar vínculos');
