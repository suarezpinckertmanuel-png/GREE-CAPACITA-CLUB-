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
select public.admin_update_setting('audit.random_pct', '0.25', 'Prueba de parámetros');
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
select pg_temp.ok((select count(*)=0 from public.role_permissions where permission_code='rewards.view' and role_code='tecnico_instalador'), 'admin quita un permiso');
begin; select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ok((select count(*)=1 from public.store_users), 'A ve su vínculo con la tienda');
select pg_temp.fails($$insert into public.role_permissions values ('vendedor_tienda','sales.register')$$, 'A se agrega permisos');
delete from public.store_users;
commit;
select pg_temp.ok((select count(*)=1 from public.store_users), 'A no pudo borrar vínculos');

-- =====================================================================
-- Fase 5: completar perfil con register_profile()
-- =====================================================================
-- Cuenta R: CI 4455667-1A, celular 59176543210 (como la crea la función register)
insert into auth.users (id, email, phone) values (
  'f0000000-0000-0000-0000-000000000005',
  left(encode(extensions.digest('gree-capacita:ci:4455667-1A', 'sha256'), 'hex'), 32) || '@usuarios.gree-capacita.app',
  '59176543210');
insert into public.stores (code, name, city, is_active) values ('S9','Tienda Cerrada','Oruro', false);
select id as s9 from public.stores where code='S9' \gset

select pg_temp.ok(private.normalize_ci(' 4.455.667 - 1a lp') = '4455667-1A', 'normalización de CI igual a la app');
select pg_temp.ok(private.normalize_ci('1234567 SC') = '1234567' and private.normalize_ci('12345671B') is null, 'normalización: extensión ignorada, complemento sin guion rechazado');

begin; set local role anon;
select pg_temp.fails($$select public.register_profile('X','4455667-1A','La Paz','tecnico_instalador')$$, 'sin sesión no puede crear perfil');
commit;

begin; select pg_temp.as_user('f0000000-0000-0000-0000-000000000005');
select pg_temp.fails($$select public.register_profile('Pedro Pérez','9999999','La Paz','tecnico_instalador')$$, 'CI distinto al de la cuenta rechazado');
select pg_temp.fails($$select public.register_profile('Pedro Pérez','4455667-1A','La Paz','admin_mainter')$$, 'no puede elegir ser administrador');
select pg_temp.fails($$select public.register_profile('Pedro Pérez','4455667-1A','La Paz','no_existe')$$, 'tipo de usuario inexistente rechazado');
select pg_temp.fails(format($$select public.register_profile('Pedro Pérez','4455667-1A','La Paz','tecnico_instalador', %L)$$, :'s9'), 'tienda inactiva rechazada');
select pg_temp.fails($$select public.register_profile('P','4455667-1A','La Paz','tecnico_instalador')$$, 'nombre muy corto rechazado');
select public.register_profile(' Pedro Pérez ', '4.455.667-1a LP', 'Oruro', 'tecnico_instalador', (select id from public.stores where code='S1'));
select pg_temp.ok((select status='pendiente' and phone='+59176543210' and ci='4455667-1A' and full_name='Pedro Pérez' and member_code is null from public.profiles where id='f0000000-0000-0000-0000-000000000005'), 'perfil creado: pendiente, celular de la cuenta, CI normalizado');
select pg_temp.ok((select count(*)=1 from public.store_users where user_id='f0000000-0000-0000-0000-000000000005'), 'vinculado a la tienda elegida');
select pg_temp.fails($$select public.register_profile('Pedro Pérez','4455667-1A','La Paz','tecnico_instalador')$$, 'no puede crear el perfil dos veces');
commit;
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='profile.registered' and actor_id='f0000000-0000-0000-0000-000000000005'), 'auditoría registra el alta del perfil');

-- Admin aprueba / rechaza / suspende con motivo
begin; select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000003');
update public.profiles set status='aprobado', status_reason=null where id='f0000000-0000-0000-0000-000000000005';
commit;
select pg_temp.ok((select member_code is not null from public.profiles where id='f0000000-0000-0000-0000-000000000005'), 'Mainter aprueba y se asigna código');
begin; select pg_temp.as_user('eeeeeeee-0000-0000-0000-000000000003');
update public.profiles set status='suspendido', status_reason='Revisión de ventas' where id='f0000000-0000-0000-0000-000000000005';
commit;
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='profile.status_changed' and entity_id='f0000000-0000-0000-0000-000000000005' and details->>'reason'='Revisión de ventas'), 'suspensión queda auditada con motivo');
begin; select pg_temp.as_user('f0000000-0000-0000-0000-000000000005');
select pg_temp.ok((select status='suspendido' and status_reason='Revisión de ventas' from public.profiles), 'el usuario ve su estado y el motivo');
commit;

-- Primer administrador (lo hace el sistema con SQL directo, sin usuario)
insert into auth.users (id) values ('a0000000-0000-0000-0000-00000000000a');
insert into public.profiles (id,full_name,ci,city,phone,role_code) values ('a0000000-0000-0000-0000-00000000000a','Futuro Admin','8888888','La Paz','+59178888888','tecnico_instalador');
update public.profiles set role_code='admin_mainter', status='aprobado' where id='a0000000-0000-0000-0000-00000000000a';
begin; select pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
select pg_temp.ok(private.is_admin(), 'promoción del primer administrador por SQL del sistema');
commit;

-- =====================================================================
-- Fase 6: inventario y números de serie
-- =====================================================================
begin; select pg_temp.as_user(:M);
insert into public.products (code,name,btu) values (' gwc12 ','Split GREE 12000',12000);
insert into public.products (code,name,btu,is_active) values ('OLD9','Modelo antiguo',9000,false);
select pg_temp.ok((select code='GWC12' from public.products where name='Split GREE 12000'), 'Mainter crea producto (código normalizado)');
select pg_temp.fails($$insert into public.products (code,name,btu) values ('BAD','Mal',10)$$, 'producto con BTU inválido rechazado');
select pg_temp.fails($$select public.admin_import_inventory('[]'::jsonb)$$, 'importación vacía rechazada');
select pg_temp.fails($$select public.admin_import_inventory('{"a":1}'::jsonb)$$, 'importación con formato inválido rechazada');
select set_config('t.res', public.admin_import_inventory('[
 {"serial":" ab 1234 ","product_code":"gwc12","store_code":"s1"},
 {"serial":"AB-5678","product_code":"GWC12","store_code":"S3"},
 {"serial":"AB1234","product_code":"GWC12","store_code":"S1"},
 {"serial":"x","product_code":"GWC12","store_code":"S1"},
 {"serial":"CD0001","product_code":"NOPE","store_code":"S1"},
 {"serial":"CD0002","product_code":"OLD9","store_code":"S1"},
 {"serial":"CD0003","product_code":"GWC12","store_code":"S2"},
 {"serial":"","product_code":"GWC12","store_code":"S1"},
 {"serial":"CD0004","product_code":"GWC12","store_code":"S1"}
]'::jsonb, 'prueba.csv')::text, true);
select pg_temp.ok((current_setting('t.res')::jsonb->>'rows_ok')::int = 3 and jsonb_array_length(current_setting('t.res')::jsonb->'errors') = 6, 'importación: 3 filas válidas guardadas, 6 errores informados');
select pg_temp.ok((select count(*)=3 from public.inventory_items) and exists(select 1 from public.inventory_items where serial='AB1234'), 'seriales normalizados y guardados');
select pg_temp.ok((current_setting('t.res')::jsonb->'errors'->0->>'row')::int = 3, 'error indica número de fila (serial repetido en el archivo)');
select set_config('t.res2', public.admin_import_inventory('[{"serial":"ab1234","product_code":"GWC12","store_code":"S1"}]'::jsonb)::text, true);
select pg_temp.ok((current_setting('t.res2')::jsonb->>'rows_ok')::int = 0, 'serial ya existente no se duplica');
update public.inventory_items set status='bloqueado', notes='Equipo dañado' where serial='CD0004';
select pg_temp.ok((select status='bloqueado' from public.inventory_items where serial='CD0004'), 'Mainter bloquea un equipo');
select pg_temp.fails($$update public.inventory_items set status='vendido' where serial='AB1234'$$, 'Mainter no puede marcar vendido a mano');
select pg_temp.fails($$update public.inventory_items set serial='ZZ9999' where serial='AB1234'$$, 'no se puede cambiar el serial');
select pg_temp.fails($$update public.inventory_items set store_id=(select id from public.stores where code='S3') where serial='AB1234'$$, 'no se puede mover el equipo de tienda por la API');
select pg_temp.fails($$delete from public.inventory_items where serial='AB1234'$$, 'no se pueden borrar equipos');
select pg_temp.fails($$insert into public.inventory_items (serial,product_id,store_id) select 'XX0001', id, (select id from public.stores where code='S1') from public.products limit 1$$, 'alta directa sin pasar por la validación bloqueada');
commit;
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='inventory.import' and details->>'ok'='3'), 'importación auditada');
select pg_temp.ok((select count(*)>=1 from public.audit_logs where action='inventory_items.update'), 'bloqueo de equipo auditado');
select pg_temp.ok((select rows_ok=3 and rows_error=6 from public.inventory_imports where file_name='prueba.csv'), 'historial de importación guardado');

-- Técnico aprobado con permiso sales.register (perfil f...05 re-aprobado)
update public.profiles set status='aprobado', status_reason=null where id='f0000000-0000-0000-0000-000000000005';
begin; select pg_temp.as_user('f0000000-0000-0000-0000-000000000005');
select pg_temp.ok((select count(*)=0 from public.inventory_items), 'técnico no ve el inventario');
select pg_temp.ok((select count(*)=0 from public.inventory_imports), 'técnico no ve importaciones');
select pg_temp.ok((select count(*)>=1 from public.products), 'técnico ve el catálogo de productos');
select pg_temp.fails($$select public.admin_import_inventory('[{"serial":"HACK0001","product_code":"GWC12","store_code":"S1"}]'::jsonb)$$, 'técnico no puede importar');
select pg_temp.fails($$insert into public.products (code,name,btu) values ('HACK','Hack',12000)$$, 'técnico no crea productos');
update public.inventory_items set status='bloqueado';
select pg_temp.ok((select (r).result='ok' and (r).product_btu=12000 from (select public.check_serial(' ab1234 ', (select id from public.stores where code='S1')) r) x), 'check_serial: ok con BTU');
select pg_temp.ok((select (r).result='not_found' from (select public.check_serial('NO0000', null) r) x), 'check_serial: no existe');
select pg_temp.ok((select (r).result='other_store' and (r).product_name is null from (select public.check_serial('AB-5678', (select id from public.stores where code='S1')) r) x), 'check_serial: otra tienda, sin datos');
select pg_temp.ok((select (r).result='blocked' from (select public.check_serial('CD0004', (select id from public.stores where code='S1')) r) x), 'check_serial: bloqueado');
commit;
update public.inventory_items set status='vendido' where serial='AB-5678';
select pg_temp.ok((select status='vendido' from public.inventory_items where serial='AB-5678'), 'el sistema (sin usuario) puede marcar vendido');
begin; select pg_temp.as_user('f0000000-0000-0000-0000-000000000005');
select pg_temp.ok((select (r).result='used' from (select public.check_serial('AB-5678', (select id from public.stores where code='S3')) r) x), 'check_serial: ya usado');
commit;
begin; select pg_temp.as_user(:B);
select pg_temp.fails($$select * from public.check_serial('AB1234', null)$$, 'usuario no aprobado no puede validar seriales');
commit;
begin; set local role anon;
select pg_temp.fails($$select * from public.check_serial('AB1234', null)$$, 'sin sesión no puede validar seriales');
select pg_temp.fails($$select * from public.products$$, 'sin sesión no ve productos');
commit;

-- =====================================================================
-- Fase 7: registro de ventas
-- =====================================================================
-- Técnico f...05 (aprobado, permiso sales.register) vende en S1. Inventario de prueba en S1.
update public.system_settings set value = '0' where key = 'audit.random_pct';
insert into public.inventory_items (serial, product_id, store_id)
select 'V' || lpad(g::text, 6, '0'), (select id from public.products where code = 'GWC12'), (select id from public.stores where code = 'S1')
from generate_series(1, 20) g;
select id as s1 from public.stores where code = 'S1' \gset
select id as s3 from public.stores where code = 'S3' \gset
\set T '''f0000000-0000-0000-0000-000000000005'''

begin; select pg_temp.as_user(:T);
-- Subir fotos a su carpeta (permitido) y a la de otro (bloqueado)
insert into storage.objects (bucket_id, name, owner_id) values
  ('sale-photos', 'f0000000-0000-0000-0000-000000000005/a.jpg', 'f0000000-0000-0000-0000-000000000005'),
  ('sale-photos', 'f0000000-0000-0000-0000-000000000005/b.jpg', 'f0000000-0000-0000-0000-000000000005');
select pg_temp.ok(true, 'técnico sube fotos a su carpeta privada');
select pg_temp.fails($$insert into storage.objects (bucket_id, name, owner_id) values ('sale-photos', 'aaaaaaaa-0000-0000-0000-000000000001/x.jpg', 'f0000000-0000-0000-0000-000000000005')$$, 'no puede subir a la carpeta de otro');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['NO000000'])$$, :'s1'), 'serial inexistente rechazado');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000001'])$$, :'s3'), 'serial de otra tienda rechazado');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['CD0004'])$$, :'s1'), 'serial bloqueado rechazado');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['AB-5678'])$$, :'s3'), 'serial ya vendido rechazado');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000001','v 000001'])$$, :'s1'), 'serial repetido dentro de la venta');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date + 1, array['V000001'])$$, :'s1'), 'fecha futura rechazada');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, '{}')$$, :'s1'), 'venta sin equipos rechazada');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000001'])$$, (select id from public.stores where code='S2')), 'tienda inactiva rechazada');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000001'], p_photos => '[{"path":"aaaaaaaa-0000-0000-0000-000000000001/x.jpg","kind":"etiqueta"}]')$$, :'s1'), 'foto de otro usuario rechazada');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000001'], p_photos => '[{"path":"f0000000-0000-0000-0000-000000000005/nada.jpg","kind":"etiqueta"}]')$$, :'s1'), 'foto no subida rechazada');
-- Venta correcta con 2 equipos y las 2 fotos
select set_config('t.sale1', (public.submit_sale(:'s1', current_date, array[' v000001 ', 'V000002'], 'F-100', 'Cliente Uno', '70000000',
  '[{"path":"f0000000-0000-0000-0000-000000000005/a.jpg","kind":"etiqueta"},{"path":"f0000000-0000-0000-0000-000000000005/b.jpg","kind":"comprobante"}]')).id::text, false);
select pg_temp.ok((select status='pendiente' and units=2 and total_btu=24000 from public.sales where id=current_setting('t.sale1')::uuid), 'venta registrada: pendiente, 2 equipos, BTU sumados en servidor');
select pg_temp.ok((select count(*)=2 from public.sale_photos where sale_id=current_setting('t.sale1')::uuid), 'fotos vinculadas a la venta');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000001'])$$, :'s1'), 'venta duplicada (serial ya usado) rechazada');
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000003'], p_photos => '[{"path":"f0000000-0000-0000-0000-000000000005/a.jpg","kind":"etiqueta"}]')$$, :'s1'), 'foto reutilizada en otra venta rechazada');
-- Sin fotos -> auditoría
select set_config('t.sale2', (public.submit_sale(:'s1', current_date, array['V000003'])).id::text, false);
select pg_temp.ok((select status='en_auditoria' and audit_reasons=array['sin_fotos'] from public.sales where id=current_setting('t.sale2')::uuid), 'venta sin fotos entra a auditoría');
-- 10 equipos -> auditoría por volumen (sin fotos también)
select set_config('t.sale3', (public.submit_sale(:'s1', current_date, array['V000004','V000005','V000006','V000007','V000008','V000009','V000010','V000011','V000012','V000013'])).id::text, false);
select pg_temp.ok((select status='en_auditoria' and 'volumen' = any(audit_reasons) from public.sales where id=current_setting('t.sale3')::uuid), 'venta con 10 equipos entra a auditoría');
select pg_temp.ok((select count(*)=3 from public.sales), 'técnico ve solo sus ventas');
select pg_temp.ok((select count(*)=0 from public.audit_queue), 'técnico no ve la cola de auditoría');
select pg_temp.fails($$update public.sales set status='confirmado'$$, 'técnico no puede confirmar su venta');
select pg_temp.fails($$insert into public.sales (user_id,store_id,sale_date,units,total_btu) values ('f0000000-0000-0000-0000-000000000005', (select id from public.stores where code='S1'), current_date, 1, 1000)$$, 'técnico no puede crear ventas sin validar');
select pg_temp.fails(format($$select public.admin_review_sale(%L, 'confirmar')$$, current_setting('t.sale1')), 'técnico no puede usar la revisión de Mainter');
commit;
select pg_temp.ok((select count(*)=13 from public.inventory_items where serial like 'V0%' and status='vendido'), 'equipos vendidos quedan marcados como usados');
select pg_temp.ok((select count(*)=3 from public.audit_queue where status='abierta'), 'cola de auditoría con motivos');

-- Otros usuarios
begin; select pg_temp.as_user(:B);
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000014'])$$, :'s1'), 'usuario no aprobado no registra ventas');
select pg_temp.ok((select count(*)=0 from public.sales) and (select count(*)=0 from public.sale_photos), 'otro usuario no ve ventas ni fotos ajenas');
select pg_temp.ok((select count(*)=0 from storage.objects), 'otro usuario no ve archivos ajenos');
commit;
begin; set local role anon;
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000014'])$$, :'s1'), 'sin sesión no registra ventas');
commit;
-- Rol sin permiso (vendedor de tienda V)
begin; select pg_temp.as_user(:V);
select pg_temp.fails(format($$select public.submit_sale(%L, current_date, array['V000014'])$$, :'s1'), 'vendedor de tienda no registra ventas');
commit;

-- Mainter revisa
begin; select pg_temp.as_user(:M);
select pg_temp.ok((select count(*)>=3 from public.sales) and (select count(*)=2 from storage.objects), 'Mainter ve ventas y fotos');
select pg_temp.fails(format($$select public.admin_review_sale(%L, 'rechazar', 'no')$$, current_setting('t.sale2')), 'rechazo exige motivo');
select public.admin_review_sale(current_setting('t.sale1')::uuid, 'auditar', 'Revisar factura');
select pg_temp.ok((select status='en_auditoria' from public.sales where id=current_setting('t.sale1')::uuid), 'Mainter envía venta a auditoría manual');
select public.admin_review_sale(current_setting('t.sale1')::uuid, 'confirmar');
select pg_temp.ok((select status='confirmado' and reviewed_by='eeeeeeee-0000-0000-0000-000000000003' from public.sales where id=current_setting('t.sale1')::uuid), 'venta confirmada con revisor');
select pg_temp.fails(format($$select public.admin_review_sale(%L, 'rechazar', 'Cambio de idea')$$, current_setting('t.sale1')), 'venta confirmada no se puede rechazar (regla abierta)');
select public.admin_review_sale(current_setting('t.sale2')::uuid, 'rechazar', 'Foto ilegible');
select pg_temp.ok((select status='rechazado' and status_reason='Foto ilegible' from public.sales where id=current_setting('t.sale2')::uuid), 'venta rechazada con motivo');
commit;
select pg_temp.ok((select status='bloqueado' and notes like 'Venta rechazada%' from public.inventory_items where serial='V000003'), 'equipo de venta rechazada queda bloqueado (no se reutiliza solo)');
select pg_temp.ok((select count(*)=0 from public.audit_queue where sale_id in (current_setting('t.sale1')::uuid, current_setting('t.sale2')::uuid) and status='abierta'), 'auditorías cerradas al resolver');
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='sale.confirmed') and (select count(*)=1 from public.audit_logs where action='sale.rejected'), 'confirmación y rechazo auditados');
-- Mainter desbloquea el equipo y se puede volver a vender (decisión humana)
begin; select pg_temp.as_user(:M);
update public.inventory_items set status='disponible', notes=null where serial='V000003';
commit;
begin; select pg_temp.as_user(:T);
select pg_temp.ok((public.submit_sale(:'s1', current_date, array['V000003'])).units = 1, 'equipo desbloqueado por Mainter puede registrarse de nuevo');
commit;
-- Mainter no puede confirmar su propia venta
insert into public.role_permissions (role_code, permission_code) values ('admin_mainter','sales.register');
begin; select pg_temp.as_user(:M);
select set_config('t.own', (public.submit_sale(:'s1', current_date, array['V000014'])).id::text, false);
select pg_temp.fails(format($$select public.admin_review_sale(%L, 'confirmar')$$, current_setting('t.own')), 'Mainter no confirma su propia venta');
commit;
delete from public.role_permissions where role_code='admin_mainter' and permission_code='sales.register';
-- Auditoría aleatoria: con 100% todas entran
update public.system_settings set value = '1' where key = 'audit.random_pct';
begin; select pg_temp.as_user(:T);
insert into storage.objects (bucket_id, name, owner_id) values
  ('sale-photos', 'f0000000-0000-0000-0000-000000000005/c.jpg', 'f0000000-0000-0000-0000-000000000005'),
  ('sale-photos', 'f0000000-0000-0000-0000-000000000005/d.jpg', 'f0000000-0000-0000-0000-000000000005');
select pg_temp.ok((public.submit_sale(:'s1', current_date, array['V000015'], p_photos => '[{"path":"f0000000-0000-0000-0000-000000000005/c.jpg","kind":"etiqueta"},{"path":"f0000000-0000-0000-0000-000000000005/d.jpg","kind":"comprobante"}]')).audit_reasons = array['aleatoria'], 'selección aleatoria en el servidor (configurable)');
commit;
update public.system_settings set value = '0.20' where key = 'audit.random_pct';
select pg_temp.ok((select count(*) filter (where private.secure_random() < 0.2) between 1400 and 2600 from generate_series(1, 10000)), 'generador aleatorio seguro ~20%');

-- =====================================================================
-- Fase 8: puntos y sellos
-- =====================================================================
update public.system_settings set value = '0' where key = 'audit.random_pct';
insert into public.products (code, name, btu) values ('GWC18', 'Split GREE 18000', 18000);
insert into public.inventory_items (serial, product_id, store_id)
select 'P' || lpad(g::text, 6, '0'), (select id from public.products where code = case when g <= 5 then 'GWC18' else 'GWC12' end), (select id from public.stores where code = 'S1')
from generate_series(1, 60) g;
create or replace function pg_temp.sell(serials text[]) returns uuid language sql as $$
  select (public.submit_sale((select id from public.stores where code='S1'), current_date, serials)).id $$;
create or replace function pg_temp.pts(uid uuid) returns numeric language sql as $$ select coalesce((select points from public.user_balances where user_id = uid), 0) $$;
create or replace function pg_temp.stp(uid uuid) returns int language sql as $$ select coalesce((select stamps from public.user_balances where user_id = uid), 0) $$;
-- Ya hay una venta confirmada (Fase 7: 2 equipos de 12.000 BTU) -> 2 puntos, 2 sellos
select pg_temp.ok(pg_temp.pts(:T) = 2 and pg_temp.stp(:T) = 2, 'venta confirmada antes acreditó puntos al confirmarse (24.000 BTU = 2 puntos, 2 sellos)');
select pg_temp.ok((select count(*)=0 from public.points_ledger where reference_id in (select id from public.sales where status <> 'confirmado')), 'ventas pendientes/rechazadas no generan puntos');

begin; select pg_temp.as_user(:T);
select set_config('t.s18', pg_temp.sell(array['P000001'])::text, false);
select pg_temp.ok(pg_temp.pts('f0000000-0000-0000-0000-000000000005') = 2, 'venta pendiente no suma puntos');
commit;
begin; select pg_temp.as_user(:M);
select public.admin_review_sale(current_setting('t.s18')::uuid, 'confirmar');
commit;
select pg_temp.ok(pg_temp.pts(:T) = 3.5 and pg_temp.stp(:T) = 3, '18.000 BTU = 1,5 puntos (decimales) y 1 sello');
select pg_temp.ok((select balance_after = 3.5 and type='sale' and ref_key = 'sale:' || current_setting('t.s18') from public.points_ledger where reference_id = current_setting('t.s18')::uuid), 'ledger guarda saldo resultante y referencia');
-- Idempotencia: volver a acreditar no duplica
select private.award_sale(current_setting('t.s18')::uuid);
select pg_temp.ok(pg_temp.pts(:T) = 3.5 and (select count(*)=1 from public.points_ledger where reference_id = current_setting('t.s18')::uuid), 'acreditación no se duplica');

-- Multiplicador por nivel
begin; select pg_temp.as_user(:M);
select public.admin_set_level(:T, 'verificado', 'Cumplió requisitos');
commit;
begin; select pg_temp.as_user(:T);
select set_config('t.sv', pg_temp.sell(array['P000006'])::text, false);
select pg_temp.fails($$update public.profiles set level = 'embajador' where id = 'f0000000-0000-0000-0000-000000000005'$$, 'usuario no puede subirse de nivel');
commit;
begin; select pg_temp.as_user(:M);
select public.admin_review_sale(current_setting('t.sv')::uuid, 'confirmar');
select pg_temp.fails($$update public.profiles set level = 'embajador' where id = 'f0000000-0000-0000-0000-000000000005'$$, 'ni Mainter cambia el nivel sin la función con motivo');
select pg_temp.fails($$select public.admin_set_level('f0000000-0000-0000-0000-000000000005', 'embajador', 'no')$$, 'cambio de nivel exige motivo');
commit;
select pg_temp.ok(pg_temp.pts(:T) = 4.75, 'Verificado: 12.000 BTU × 1,25 = 1,25 puntos');
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='profile.level_changed'), 'cambio de nivel auditado');
begin; select pg_temp.as_user(:M);
select public.admin_set_level(:T, 'embajador', 'Prueba de multiplicador');
commit;
begin; select pg_temp.as_user(:T); select set_config('t.se', pg_temp.sell(array['P000002'])::text, false); commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.se')::uuid, 'confirmar'); commit;
select pg_temp.ok(pg_temp.pts(:T) = 7, 'Embajador: 18.000 BTU × 1,5 = 2,25 puntos');
begin; select pg_temp.as_user(:M); select public.admin_set_level(:T, 'registrado', 'Volver a nivel base para pruebas'); commit;

-- Volumen: 5 equipos (3×18.000 + 2×12.000 = 78.000 BTU = 6,5 pts) +10% = 0,65
select pg_temp.ok(pg_temp.pts(:T) = 7, 'saldo antes del volumen');
begin; select pg_temp.as_user(:T); select set_config('t.sv5', pg_temp.sell(array['P000003','P000004','P000005','P000007','P000008'])::text, false); commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.sv5')::uuid, 'confirmar'); commit;
select pg_temp.ok((select amount = 0.65 from public.points_ledger where ref_key = 'sale_volume:' || current_setting('t.sv5')), 'bono por volumen +10% (5 equipos)');
select pg_temp.ok(pg_temp.pts(:T) = 14.15 and pg_temp.stp(:T) = 10, 'saldo tras venta por volumen: 7 + 6,5 + 0,65; 5 sellos más');
-- 4 equipos: sin bono
begin; select pg_temp.as_user(:T); select set_config('t.s4', pg_temp.sell(array['P000009','P000010','P000011','P000012'])::text, false); commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.s4')::uuid, 'confirmar'); commit;
select pg_temp.ok((select count(*)=0 from public.points_ledger where ref_key = 'sale_volume:' || current_setting('t.s4')), '4 equipos no tienen bono por volumen');
-- 15 equipos: máximo 10 sellos; 5 excedentes = 5 puntos; bono 10% de 15 pts = 1,5
begin; select pg_temp.as_user(:T);
select set_config('t.s15', pg_temp.sell(array(select 'P' || lpad(g::text, 6, '0') from generate_series(13, 27) g))::text, false);
commit;
select set_config('t.b15', pg_temp.stp(:T)::text, false);
select set_config('t.p15', pg_temp.pts(:T)::text, false);
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.s15')::uuid, 'confirmar'); commit;
select pg_temp.ok(pg_temp.stp(:T) - current_setting('t.b15')::int = 10, 'máximo 10 sellos por factura (15 equipos)');
select pg_temp.ok((select amount = 5 from public.points_ledger where ref_key = 'sale_excess:' || current_setting('t.s15')), 'equipos excedentes: 5 puntos por cada 5');
select pg_temp.ok(pg_temp.pts(:T) - current_setting('t.p15')::numeric = 21.5, 'total 15 equipos: 15 + 1,5 + 5 = 21,5 puntos');
-- 12 equipos: 2 excedentes, menos de un bloque = 0
begin; select pg_temp.as_user(:T); select set_config('t.s12', pg_temp.sell(array(select 'P' || lpad(g::text, 6, '0') from generate_series(28, 39) g))::text, false); commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.s12')::uuid, 'confirmar'); commit;
select pg_temp.ok((select count(*)=0 from public.points_ledger where ref_key = 'sale_excess:' || current_setting('t.s12')), '2 equipos excedentes no completan un bloque');
-- Base del bono configurable
update public.system_settings set value = '"base_points"' where key = 'volume.bonus_basis';
begin; select pg_temp.as_user(:M); select public.admin_set_level(:T, 'embajador', 'Prueba de base del bono'); commit;
select pg_temp.ok((private.sale_rewards(current_setting('t.sv5')::uuid) ->> 'volume_bonus')::numeric = 0.65, 'bono sobre puntos base (sin multiplicador) configurable');
update public.system_settings set value = '"sale_points"' where key = 'volume.bonus_basis';
select pg_temp.ok((private.sale_rewards(current_setting('t.sv5')::uuid) ->> 'volume_bonus')::numeric = 0.975, 'bono sobre puntos de venta (con multiplicador)');
begin; select pg_temp.as_user(:M); select public.admin_set_level(:T, 'registrado', 'Volver a nivel base para pruebas'); commit;
-- Venta rechazada no suma
begin; select pg_temp.as_user(:T); select set_config('t.sr', pg_temp.sell(array['P000040'])::text, false); commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.sr')::uuid, 'rechazar', 'Prueba de rechazo'); commit;
select pg_temp.ok((select count(*)=0 from public.points_ledger where reference_id = current_setting('t.sr')::uuid), 'venta rechazada no suma puntos ni sellos');

-- Hitos de sellos
select pg_temp.ok((select count(*)=4 from public.milestone_achievements where user_id = :T), 'hitos de 5, 10, 15 y 20 sellos alcanzados');
select pg_temp.ok((select ledger_ok from (select bool_and(balance_after = s) as ledger_ok from (select balance_after, sum(amount) over (order by seq) s from public.points_ledger where user_id = :T) x) y), 'saldo del ledger coincide movimiento a movimiento');
select pg_temp.ok((select sum(amount) = pg_temp.pts(:T) from public.points_ledger where user_id = :T) and (select sum(amount) = pg_temp.stp(:T) from public.stamp_ledger where user_id = :T), 'saldo = suma del historial');

-- Ajustes manuales
begin; select pg_temp.as_user(:M);
select public.admin_adjust_points(:T, 2.5, 'Bono por capacitación');
select pg_temp.fails($$select public.admin_adjust_points('f0000000-0000-0000-0000-000000000005', -100000, 'Quitar todo')$$, 'ajuste no puede dejar saldo negativo');
select pg_temp.fails($$select public.admin_adjust_points('f0000000-0000-0000-0000-000000000005', 1, 'no')$$, 'ajuste exige motivo');
select pg_temp.fails($$select public.admin_adjust_points('eeeeeeee-0000-0000-0000-000000000003', 10, 'Para mí')$$, 'Mainter no ajusta sus propios puntos');
commit;
select pg_temp.ok((select count(*)=1 from public.points_ledger where type='manual_adjustment' and amount=2.5 and created_by=:M), 'ajuste manual en el ledger con autor');
select pg_temp.ok((select count(*)=1 from public.audit_logs where action='points.manual_adjustment'), 'ajuste manual auditado');

-- Aislamiento y protección
begin; select pg_temp.as_user(:T);
select pg_temp.ok((select count(*)>0 from public.points_ledger) and (select bool_and(user_id = 'f0000000-0000-0000-0000-000000000005') from public.points_ledger), 'usuario ve solo su historial de puntos');
select pg_temp.fails($$insert into public.points_ledger (user_id, amount, balance_after, type, description) values ('f0000000-0000-0000-0000-000000000005', 1000, 1000, 'correction', 'hack')$$, 'usuario no puede escribirse puntos');
select pg_temp.fails($$update public.user_balances set points = 99999$$, 'usuario no puede cambiar su saldo');
select pg_temp.fails($$select public.admin_adjust_points('f0000000-0000-0000-0000-000000000005', 10, 'Me los regalo')$$, 'usuario no usa ajustes de Mainter');
select pg_temp.fails($$select private.add_points('f0000000-0000-0000-0000-000000000005', 10, 'correction', null, null, null, 'hack')$$, 'usuario no llama funciones internas de puntos');
select pg_temp.fails($$insert into public.milestones (stamps_required, reward_name) values (1, 'Premio falso')$$, 'usuario no crea hitos');
select pg_temp.ok((select count(*)=4 from public.milestones), 'usuario ve los hitos');
commit;
begin; select pg_temp.as_user(:B);
select pg_temp.ok((select count(*)=0 from public.points_ledger) and (select count(*)=0 from public.user_balances) and (select count(*)=0 from public.stamp_ledger), 'otro usuario no ve puntos ni sellos ajenos');
commit;
begin; set local role anon;
select pg_temp.fails($$select * from public.points_ledger$$, 'sin sesión no ve puntos');
commit;
begin; select pg_temp.as_user(:M);
insert into public.milestones (stamps_required, reward_name) values (25, 'Kit de herramientas');
update public.milestones set reward_name = 'Vaso térmico' where stamps_required = 5;
select public.admin_deliver_milestone((select id from public.milestone_achievements where user_id = 'f0000000-0000-0000-0000-000000000005' and milestone_id = (select id from public.milestones where stamps_required = 5)));
commit;
select pg_temp.ok((select delivered_at is not null from public.milestone_achievements a join public.milestones m on m.id = a.milestone_id where a.user_id = :T and m.stamps_required = 5), 'Mainter administra hitos y marca premio entregado');
update public.system_settings set value = '0.20' where key = 'audit.random_pct';

-- Fase 9: números en formato boliviano en las descripciones del historial
select pg_temp.ok(private.fmt_num(84000) = '84.000' and private.fmt_num(1.50) = '1,5' and private.fmt_num(10.00) = '10' and private.fmt_num(-1234567.25) = '-1.234.567,25' and private.fmt_num(0) = '0', 'formato de números boliviano');
select pg_temp.ok((select count(*) > 0 from public.points_ledger where type = 'sale' and description like '%.000 BTU × %') and not exists (select 1 from public.points_ledger where type = 'sale' and description ~ '\d{5} BTU'), 'historial de puntos usa "12.000 BTU"');

-- =====================================================================
-- Fase 10: premios y canjes
-- =====================================================================
-- (una prueba anterior le quitó rewards.view al técnico: se restituye)
insert into public.role_permissions (role_code, permission_code) values ('tecnico_instalador', 'rewards.view') on conflict do nothing;
begin; select pg_temp.as_user(:T);
select pg_temp.fails($$insert into public.reward_catalog (name, points_cost) values ('Premio falso', 1)$$, 'usuario no crea premios');
commit;
begin; select pg_temp.as_user(:M);
with r as (insert into public.reward_catalog (name, category, points_cost, stock) values ('Gorra GREE', 'Ropa', 1.5, 2) returning id) select set_config('t.r1', id::text, false) from r;
with r as (insert into public.reward_catalog (name, points_cost) values ('Aire acondicionado', 99999) returning id) select set_config('t.r2', id::text, false) from r;
with r as (insert into public.reward_catalog (name, points_cost, is_active) values ('Premio inactivo', 1, false) returning id) select set_config('t.r3', id::text, false) from r;
with r as (insert into public.reward_catalog (name, points_cost, min_level) values ('Solo Verificado', 1, 'verificado') returning id) select set_config('t.r4', id::text, false) from r;
with r as (insert into public.reward_catalog (name, points_cost, available_from) values ('Próximamente', 1, now() + interval '1 day') returning id) select set_config('t.r5', id::text, false) from r;
with r as (insert into public.reward_catalog (name, points_cost, max_per_user) values ('Uno por persona', 0.5, 1) returning id) select set_config('t.r6', id::text, false) from r;
commit;
select pg_temp.ok((select count(*) = 6 from public.audit_logs where entity = 'reward_catalog'), 'creación de premios queda auditada');
select set_config('t.p0', pg_temp.pts(:T)::text, false);

begin; select pg_temp.as_user(:T);
select pg_temp.ok((select count(*) = 5 from public.reward_catalog) and not exists (select 1 from public.reward_catalog where not is_active), 'usuario ve solo premios activos');
update public.reward_catalog set points_cost = 0.01;
commit;
select pg_temp.ok((select points_cost = 1.5 from public.reward_catalog where id = current_setting('t.r1')::uuid), 'usuario no puede cambiar los puntos de un premio');

begin; select pg_temp.as_user(:T);
select pg_temp.fails($$select public.request_redemption(current_setting('t.r2')::uuid, 1)$$, 'canje sin suficientes puntos rechazado');
commit;
select pg_temp.ok(pg_temp.pts(:T) = current_setting('t.p0')::numeric and not exists (select 1 from public.redemptions), 'canje fallido no descuenta puntos ni deja registro');

begin; select pg_temp.as_user(:T);
select set_config('t.c1', (public.request_redemption(current_setting('t.r1')::uuid, 2, 'Talla L')).id::text, false);
commit;
select pg_temp.ok(pg_temp.pts(:T) = current_setting('t.p0')::numeric - 3, 'canje correcto descuenta puntos (2 × 1,5)');
select pg_temp.ok((select amount = -3 and type = 'redemption' and balance_after = current_setting('t.p0')::numeric - 3 from public.points_ledger where ref_key = 'redemption:' || current_setting('t.c1')), 'canje registrado en el ledger con saldo resultante');
select pg_temp.ok((select stock = 0 from public.reward_catalog where id = current_setting('t.r1')::uuid), 'stock descontado');
select pg_temp.ok((select status = 'solicitado' and points_total = 3 and reward_name = 'Gorra GREE' from public.redemptions where id = current_setting('t.c1')::uuid)
  and (select count(*) = 1 from public.redemption_events where redemption_id = current_setting('t.c1')::uuid), 'canje con estado solicitado e historial');

begin; select pg_temp.as_user(:T);
select pg_temp.fails($$select public.request_redemption(current_setting('t.r1')::uuid, 1)$$, 'sin stock: canje rechazado');
select pg_temp.fails($$select public.request_redemption(current_setting('t.r3')::uuid, 1)$$, 'premio inactivo: canje rechazado');
select pg_temp.fails($$select public.request_redemption(current_setting('t.r4')::uuid, 1)$$, 'premio de nivel mayor: canje rechazado');
select pg_temp.fails($$select public.request_redemption(current_setting('t.r5')::uuid, 1)$$, 'premio todavía no disponible: canje rechazado');
select pg_temp.fails($$select public.request_redemption(current_setting('t.r6')::uuid, 0)$$, 'cantidad 0 rechazada');
select pg_temp.fails($$select public.request_redemption(current_setting('t.r6')::uuid, 6)$$, 'cantidad sobre el máximo rechazada');
select set_config('t.c2', (public.request_redemption(current_setting('t.r6')::uuid, 1)).id::text, false);
select pg_temp.fails($$select public.request_redemption(current_setting('t.r6')::uuid, 1)$$, 'máximo por usuario respetado');
select pg_temp.fails($$update public.redemptions set status = 'entregado'$$, 'usuario no cambia el estado de su canje');
select pg_temp.fails($$insert into public.redemptions (user_id, reward_id, reward_name, quantity, points_unit, points_total) values ('f0000000-0000-0000-0000-000000000005', current_setting('t.r2')::uuid, 'x', 1, 1, 1)$$, 'usuario no crea canjes sin descontar puntos');
select pg_temp.fails($$select public.admin_update_redemption(current_setting('t.c1')::uuid, 'entregar')$$, 'usuario no usa funciones de Mainter');
commit;

begin; select pg_temp.as_user(:B);
select pg_temp.ok((select count(*) = 0 from public.redemptions) and (select count(*) = 0 from public.redemption_events), 'otro usuario no ve canjes ajenos');
select pg_temp.fails($$select public.cancel_redemption(current_setting('t.c2')::uuid)$$, 'otro usuario no cancela canjes ajenos');
commit;
begin; select pg_temp.as_user(:V);
select pg_temp.ok((select count(*) = 0 from public.reward_catalog), 'tipo de usuario sin permiso no ve el catálogo');
select pg_temp.fails($$select public.request_redemption(current_setting('t.r6')::uuid, 1)$$, 'tipo de usuario sin permiso no canjea');
commit;
begin; select pg_temp.as_user(:M);
select pg_temp.fails($$select public.request_redemption(current_setting('t.r6')::uuid, 1)$$, 'Mainter (sin permiso de canje) no canjea');
commit;
begin; set local role anon;
select pg_temp.fails($$select * from public.reward_catalog$$, 'sin sesión no ve el catálogo');
commit;

-- Cancelación por el usuario
begin; select pg_temp.as_user(:T);
select public.cancel_redemption(current_setting('t.c2')::uuid);
select pg_temp.fails($$select public.cancel_redemption(current_setting('t.c2')::uuid)$$, 'canje cancelado no se cancela dos veces');
commit;
select pg_temp.ok((select status = 'cancelado' from public.redemptions where id = current_setting('t.c2')::uuid) and pg_temp.pts(:T) = current_setting('t.p0')::numeric - 3, 'cancelar devuelve los puntos');
select pg_temp.ok((select count(*) = 1 from public.points_ledger where ref_key = 'redemption_refund:' || current_setting('t.c2') and amount = 0.5), 'devolución queda en el ledger');

-- Gestión por Mainter
begin; select pg_temp.as_user(:M);
select pg_temp.fails($$select public.admin_update_redemption(current_setting('t.c1')::uuid, 'preparar')$$, 'no se puede preparar sin aprobar');
select pg_temp.fails($$select public.admin_update_redemption(current_setting('t.c1')::uuid, 'rechazar', 'no')$$, 'rechazo exige motivo');
select public.admin_update_redemption(current_setting('t.c1')::uuid, 'aprobar');
select public.admin_update_redemption(current_setting('t.c1')::uuid, 'preparar', 'Listo en oficina La Paz');
select public.admin_update_redemption(current_setting('t.c1')::uuid, 'entregar');
select pg_temp.fails($$select public.admin_update_redemption(current_setting('t.c1')::uuid, 'rechazar', 'Ya entregado')$$, 'canje entregado no se rechaza');
commit;
select pg_temp.ok((select status = 'entregado' and delivered_at is not null from public.redemptions where id = current_setting('t.c1')::uuid)
  and (select array_agg(status::text order by seq) = array['solicitado','aprobado','preparado','entregado'] from public.redemption_events where redemption_id = current_setting('t.c1')::uuid), 'flujo solicitado → aprobado → preparado → entregado con historial');
select pg_temp.ok((select count(*) = 3 from public.audit_logs where action in ('redemption.aprobado','redemption.preparado','redemption.entregado')), 'gestión de canjes auditada con autor');

-- Rechazo devuelve puntos y stock
update public.reward_catalog set stock = 1 where id = current_setting('t.r1')::uuid;
begin; select pg_temp.as_user(:T);
select set_config('t.c3', (public.request_redemption(current_setting('t.r1')::uuid, 1)).id::text, false);
commit;
begin; select pg_temp.as_user(:M);
select public.admin_update_redemption(current_setting('t.c3')::uuid, 'rechazar', 'Sin talla disponible');
commit;
select pg_temp.ok(pg_temp.pts(:T) = current_setting('t.p0')::numeric - 3 and (select stock = 1 from public.reward_catalog where id = current_setting('t.r1')::uuid), 'rechazo devuelve puntos y stock');
begin; select pg_temp.as_user(:T);
select pg_temp.fails($$select public.cancel_redemption(current_setting('t.c1')::uuid)$$, 'canje ya aprobado no se puede cancelar');
commit;
begin; select pg_temp.as_user(:T);
select pg_temp.fails($$insert into storage.objects (bucket_id, name, owner_id) values ('reward-images', 'gorra.jpg', 'f0000000-0000-0000-0000-000000000005')$$, 'usuario no sube imágenes de premios');
commit;
begin; select pg_temp.as_user(:M);
insert into storage.objects (bucket_id, name, owner_id) values ('reward-images', 'gorra.jpg', 'eeeeeeee-0000-0000-0000-000000000003');
commit;
select pg_temp.ok((select count(*) = 1 from storage.objects where bucket_id = 'reward-images'), 'Mainter sube imágenes de premios');

-- =====================================================================
-- Fase 11: ranking semanal
-- =====================================================================
\set X '''f1000000-0000-0000-0000-000000000006'''
insert into auth.users values (:X);
insert into public.profiles (id,full_name,ci,city,phone,role_code,status) values (:X,'maría elena quispe','6000001','Santa Cruz','+59176000001','tecnico_instalador','aprobado');
insert into public.store_users (store_id, user_id) select id, :X from public.stores where code='S1';
begin; select pg_temp.as_user(:X);
select set_config('t.x1', (public.submit_sale((select id from public.stores where code='S1'), current_date, array['P000050','P000051','P000052'])).id::text, false);
commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.x1')::uuid, 'confirmar'); commit;
select set_config('t.wk', private.week_of(now())::text, false);
select set_config('t.tunits', (select count(*)::text from public.sale_items i join public.sales s on s.id = i.sale_id where s.user_id = :T and s.status = 'confirmado' and not i.voided), false);

begin; select pg_temp.as_user(:T);
select pg_temp.ok((select count(*) = 2 from public.ranking_week()) and (select bool_and(not is_closed) from public.ranking_week()), 'ranking de la semana en curso (en vivo) con 2 participantes');
select pg_temp.ok((select units = current_setting('t.tunits')::int and is_me and member_code is not null from public.ranking_week() where is_me), 'usuario ve su fila con sus equipos confirmados');
select pg_temp.ok((select display_name = 'María E.' and member_code is null and city = 'Santa Cruz' from public.ranking_week() where not is_me), 'otros aparecen con nombre abreviado, sin código');
select pg_temp.ok((select count(*) = 0 from public.weekly_periods), 'usuario no lee tablas internas del ranking');
select pg_temp.fails($$insert into public.weekly_rankings values (current_date, 'f0000000-0000-0000-0000-000000000005', 1, 999, true)$$, 'usuario no se escribe en el ranking');
select pg_temp.fails($$select private.close_due_weeks()$$, 'usuario no cierra semanas');
select pg_temp.fails($$select public.admin_close_due_weeks()$$, 'usuario no usa el cierre de Mainter');
commit;
begin; select pg_temp.as_user(:V);
select pg_temp.fails($$select * from public.ranking_week()$$, 'tipo de usuario sin permiso no ve rankings');
commit;
begin; set local role anon;
select pg_temp.fails($$select * from public.ranking_week()$$, 'sin sesión no ve rankings');
commit;

-- Mover ventas a semanas pasadas: hace 2 semanas gana T (empate no), la pasada empatan
update public.sales set reviewed_at = now() - interval '14 days' where user_id = :T and status = 'confirmado';
update public.sales set reviewed_at = now() - interval '7 days' where id = current_setting('t.x1')::uuid;
begin; select pg_temp.as_user(:M);
select pg_temp.ok((select count(*) = 0 from public.ranking_week()), 'semana en curso vacía tras mover ventas');
select pg_temp.ok(public.admin_close_due_weeks() = 2, 'Mainter cierra las 2 semanas terminadas');
select pg_temp.ok(public.admin_close_due_weeks() = 0, 'cerrar de nuevo no duplica');
commit;
select pg_temp.ok((select count(*) = 2 from public.weekly_periods) and (select count(*) = 2 from public.weekly_rankings where is_winner), 'historial: una semana por período y su ganador');
select pg_temp.ok((select user_id = :T and units = current_setting('t.tunits')::int from public.weekly_rankings where week_start = current_setting('t.wk')::date - 14 and is_winner), 'ganador de hace 2 semanas: más equipos confirmados');
select pg_temp.ok((select user_id = :X and units = 3 from public.weekly_rankings where week_start = current_setting('t.wk')::date - 7 and is_winner), 'ganador de la semana pasada');
select pg_temp.ok((select count(*) = 2 from public.audit_logs where action = 'ranking.weeks_closed' and actor_id = :M), 'cierre auditado con autor');
-- Una venta confirmada tarde no cambia una semana cerrada
update public.sales set reviewed_at = now() - interval '7 days' where user_id = :T and status = 'confirmado';
select pg_temp.ok((select user_id = :X from public.weekly_rankings where week_start = current_setting('t.wk')::date - 7 and is_winner) and (select count(*) = 1 from public.weekly_rankings where week_start = current_setting('t.wk')::date - 7), 'semana cerrada no se sobrescribe');
begin; select pg_temp.as_user(:T);
select pg_temp.ok((select count(*) = 2 from public.weekly_winners()), 'usuario ve el historial de ganadores');
select pg_temp.ok((select is_closed and units = 3 and display_name = 'María E.' from public.ranking_week((current_setting('t.wk')::date - 7)) where is_winner), 'semana cerrada se lee del historial');
select pg_temp.ok((select count(*) = 1 from public.weekly_rankings), 'usuario ve solo sus filas en la tabla del ranking');
commit;
-- Empate: ambos ganan (regla temporal "shared")
\set Y '''f2000000-0000-0000-0000-000000000007'''
insert into auth.users values (:Y);
insert into public.profiles (id,full_name,ci,city,phone,role_code,status) values (:Y,'Pedro Rojas','6000002','Tarija','+59176000002','tecnico_instalador','aprobado');
insert into public.store_users (store_id, user_id) select id, :Y from public.stores where code='S1';
begin; select pg_temp.as_user(:Y);
select set_config('t.y1', (public.submit_sale((select id from public.stores where code='S1'), current_date, array['P000053','P000054','P000055'])).id::text, false);
commit;
begin; select pg_temp.as_user(:M); select public.admin_review_sale(current_setting('t.y1')::uuid, 'confirmar'); commit;
update public.sales set reviewed_at = now() - interval '21 days' where id in (current_setting('t.y1')::uuid, current_setting('t.x1')::uuid);
select pg_temp.ok(private.close_week(current_setting('t.wk')::date - 21), 'semana anterior se cierra');
select pg_temp.ok((select count(*) = 2 from public.weekly_rankings where week_start = current_setting('t.wk')::date - 21 and is_winner and rank_position = 1 and units = 3), 'empate en el primer lugar: ambos ganan la semana');
select pg_temp.fails($$select private.close_week(private.week_of(now()))$$, 'la semana en curso no se puede cerrar');
select pg_temp.ok(private.short_name('  juan   ') = 'Juan' and private.short_name('ana maría') = 'Ana M.', 'nombre abreviado');

-- =====================================================================
-- Fase 12: Retail
-- =====================================================================
\set R '''f3000000-0000-0000-0000-000000000008'''
\set R2 '''f4000000-0000-0000-0000-000000000009'''
insert into auth.users values (:R), (:R2);
insert into public.profiles (id,full_name,ci,city,phone,role_code,status) values
  (:R,'Rosa Retail','7000001','La Paz','+59177000001','socio_retail','aprobado'),
  (:R2,'Raúl Retail','7000002','La Paz','+59177000002','socio_retail','aprobado');
insert into public.store_users (store_id, user_id) select id, :R from public.stores where code='S1';
insert into public.store_users (store_id, user_id) select id, :R2 from public.stores where code='S1';
insert into public.stores (code,name,city) values ('R12','Tienda Doce','Sucre');
select set_config('t.s1', (select id::text from public.stores where code='S1'), false);
select set_config('t.s3', (select id::text from public.stores where code='R12'), false);
select pg_temp.ok((select count(*) = 7 from public.role_permissions where role_code = 'socio_retail'), 'socio retail recibe permisos de check-in, demos y puntos');

begin; select pg_temp.as_user(:R);
insert into storage.objects (bucket_id, name, owner_id) values
  ('retail-photos', 'f3000000-0000-0000-0000-000000000008/c1.jpg', 'f3000000-0000-0000-0000-000000000008'),
  ('retail-photos', 'f3000000-0000-0000-0000-000000000008/c2.jpg', 'f3000000-0000-0000-0000-000000000008');
select pg_temp.fails($$insert into storage.objects (bucket_id, name, owner_id) values ('retail-photos', 'f0000000-0000-0000-0000-000000000005/x.jpg', 'f3000000-0000-0000-0000-000000000008')$$, 'no sube fotos a carpeta ajena');
select pg_temp.fails($$select public.submit_checkin(current_setting('t.s1')::uuid)$$, 'check-in sin foto rechazado');
select pg_temp.fails($$select public.submit_checkin(current_setting('t.s1')::uuid, 'f0000000-0000-0000-0000-000000000005/a.jpg')$$, 'check-in con foto ajena rechazado');
select pg_temp.fails($$select public.submit_checkin(current_setting('t.s3')::uuid, 'f3000000-0000-0000-0000-000000000008/c1.jpg')$$, 'check-in en tienda no vinculada rechazado');
select set_config('t.c1', (public.submit_checkin(current_setting('t.s1')::uuid, 'f3000000-0000-0000-0000-000000000008/c1.jpg', 'Exhibición nueva')).id::text, false);
select pg_temp.fails($$select public.submit_checkin(current_setting('t.s1')::uuid, 'f3000000-0000-0000-0000-000000000008/c2.jpg')$$, 'doble check-in en la misma semana rechazado');
select pg_temp.fails($$update public.retail_checkins set status = 'confirmado'$$, 'usuario no confirma su propio check-in');
commit;
begin; select pg_temp.as_user(:R2);
insert into storage.objects (bucket_id, name, owner_id) values ('retail-photos', 'f4000000-0000-0000-0000-000000000009/r.jpg', 'f4000000-0000-0000-0000-000000000009');
select pg_temp.fails($$select public.submit_checkin(current_setting('t.s1')::uuid, 'f4000000-0000-0000-0000-000000000009/r.jpg')$$, 'otro socio de la misma tienda no repite check-in semanal');
select pg_temp.ok((select count(*) = 0 from public.retail_checkins), 'otro usuario no ve check-ins ajenos');
commit;
select pg_temp.ok(pg_temp.pts(:R) = 0, 'check-in pendiente no da puntos');

begin; select pg_temp.as_user(:T);
select pg_temp.fails($$select public.submit_checkin('00000000-0000-0000-0000-000000000000', null)$$, 'técnico (sin permiso retail) no hace check-in');
select pg_temp.fails($$select * from public.retail_store_summary()$$, 'técnico no ve resumen Retail');
commit;

begin; select pg_temp.as_user(:M);
select pg_temp.fails($$select public.admin_review_retail('checkin', current_setting('t.c1')::uuid, 'rechazar', 'no')$$, 'rechazo exige motivo');
select public.admin_review_retail('checkin', current_setting('t.c1')::uuid, 'confirmar');
select pg_temp.fails($$select public.admin_review_retail('checkin', current_setting('t.c1')::uuid, 'confirmar')$$, 'check-in no se confirma dos veces');
commit;
select pg_temp.ok(pg_temp.pts(:R) = 2 and (select count(*) = 1 from public.points_ledger where user_id = :R and type = 'retail_checkin' and amount = 2), 'check-in confirmado: +2 puntos en el ledger');

-- Demos
begin; select pg_temp.as_user(:R);
select pg_temp.fails($$select public.submit_demo(current_setting('t.s1')::uuid, current_date + 1)$$, 'demo con fecha futura rechazada');
select pg_temp.fails($$select public.submit_demo(current_setting('t.s1')::uuid, current_date - 30)$$, 'demo muy antigua rechazada');
select set_config('t.d1', (public.submit_demo(current_setting('t.s1')::uuid, current_date, 'Cliente Uno')).id::text, false);
select public.submit_demo(current_setting('t.s1')::uuid, current_date, 'Cliente Dos');
select set_config('t.d3', (public.submit_demo(current_setting('t.s1')::uuid, current_date, 'Cliente Tres')).id::text, false);
select pg_temp.fails($$select public.submit_demo(current_setting('t.s1')::uuid, current_date, 'Cliente Cuatro')$$, 'límite de 3 demos por semana');
select pg_temp.ok((select demos_this_week = 3 and checkin_status = 'confirmado' from public.retail_store_summary() where store_id = current_setting('t.s1')::uuid), 'resumen Retail: demos de la semana y check-in');
commit;
begin; select pg_temp.as_user(:M);
select public.admin_review_retail('demo', current_setting('t.d3')::uuid, 'rechazar', 'No hay evidencia de la demo');
select public.admin_review_retail('demo', current_setting('t.d1')::uuid, 'confirmar');
commit;
select pg_temp.ok(pg_temp.pts(:R) = 5, 'demo confirmada: +3 puntos');
begin; select pg_temp.as_user(:R);
select pg_temp.ok((public.submit_demo(current_setting('t.s1')::uuid, current_date, 'Cliente Cuatro')).id is not null, 'demo rechazada libera un lugar en la semana');
commit;

-- Demo que termina en venta confirmada (+2)
select set_config('t.confsale', (select id::text from public.sales where status = 'confirmado' and store_id = current_setting('t.s1')::uuid order by created_at limit 1), false);
select set_config('t.pendsale', coalesce((select id::text from public.sales where status <> 'confirmado' limit 1), '00000000-0000-0000-0000-000000000000'), false);
begin; select pg_temp.as_user(:M);
select pg_temp.fails($$select public.admin_link_demo_sale(current_setting('t.d3')::uuid, current_setting('t.confsale')::uuid)$$, 'demo rechazada no recibe bono de venta');
select pg_temp.fails($$select public.admin_link_demo_sale(current_setting('t.d1')::uuid, current_setting('t.pendsale')::uuid)$$, 'venta no confirmada no da bono');
select public.admin_link_demo_sale(current_setting('t.d1')::uuid, current_setting('t.confsale')::uuid);
select pg_temp.fails($$select public.admin_link_demo_sale(current_setting('t.d1')::uuid, current_setting('t.confsale')::uuid)$$, 'bono de venta no se repite');
commit;
select pg_temp.ok(pg_temp.pts(:R) = 7, 'demo con venta confirmada: +2 adicionales');

begin; select pg_temp.as_user(:R);
select pg_temp.fails($$select public.admin_review_retail('demo', current_setting('t.d1')::uuid, 'confirmar')$$, 'socio no usa revisión de Mainter');
select pg_temp.fails($$select public.admin_link_demo_sale(current_setting('t.d1')::uuid, current_setting('t.confsale')::uuid)$$, 'socio no vincula ventas');
select pg_temp.ok((select level is not null and units_window >= 10 from public.retail_store_summary() where store_id = current_setting('t.s1')::uuid), 'nivel Retail calculado por unidades en 90 días');
select pg_temp.ok((select count(*) >= 1 from public.retail_ranking()) and (select bool_or(is_mine) from public.retail_ranking()), 'ranking Retail de tiendas con la propia marcada');
commit;
select pg_temp.ok(private.retail_level(9) is null and private.retail_level(10) = 'bronze' and private.retail_level(30) = 'silver' and private.retail_level(60) = 'gold', 'niveles Bronze 10, Silver 30, Gold 60');
begin; set local role anon;
select pg_temp.fails($$select * from public.retail_ranking()$$, 'sin sesión no ve ranking Retail');
commit;

-- =====================================================================
-- Fase 13: panel administrativo
-- =====================================================================
-- Estadísticas: solo Mainter, cifras iguales a las tablas
begin; select pg_temp.as_user(:A);
select pg_temp.fails($$select public.admin_stats()$$, 'participante no ve estadísticas');
select pg_temp.fails($$select public.admin_update_setting('audit.random_pct', '0.5', 'Intento de cambio')$$, 'participante no cambia parámetros');
select pg_temp.fails($$update public.system_settings set value = '0.5' where key = 'audit.random_pct'$$, 'participante no edita parámetros directo');
select pg_temp.fails($$select public.admin_update_user('aaaaaaaa-0000-0000-0000-000000000001', 'admin_mainter', '{}')$$, 'participante no cambia tipos de usuario');
commit;
begin; set local role anon;
select pg_temp.fails($$select public.admin_stats()$$, 'sin sesión no ve estadísticas');
commit;
begin; select pg_temp.as_user(:M);
select set_config('t.st', public.admin_stats()::text, false);
select set_config('t.stp', public.admin_stats(current_date - 3650, current_date + 1)::text, false);
commit;
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{users,total}')::int = (select count(*) from public.profiles p join public.roles r on r.code = p.role_code and not r.is_admin), 'estadísticas: usuarios registrados (sin Mainter)');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{users,aprobado}')::int = (select count(*) from public.profiles p join public.roles r on r.code = p.role_code and not r.is_admin where p.status = 'aprobado'), 'estadísticas: usuarios aprobados');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{sales,units_confirmed}')::int = (select coalesce(sum(units), 0) from public.sales where status = 'confirmado') and (current_setting('t.st')::jsonb #>> '{sales,units_confirmed}')::int > 0, 'estadísticas: equipos confirmados');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{points,granted}')::numeric = (select sum(amount) from public.points_ledger where amount > 0 and type <> 'redemption'), 'estadísticas: puntos entregados');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{points,redeemed}')::numeric = (select coalesce(sum(points_total), 0) from public.redemptions where status not in ('rechazado', 'cancelado')), 'estadísticas: puntos canjeados');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{points,balance_now}')::numeric = (select sum(points) from public.user_balances), 'estadísticas: saldo total de puntos');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{stamps,granted}')::int = (select sum(amount) from public.stamp_ledger where amount > 0), 'estadísticas: sellos entregados');
select pg_temp.ok((current_setting('t.st')::jsonb #>> '{pending,users}')::int = (select count(*) from public.profiles where status = 'pendiente'), 'estadísticas: trabajo pendiente');
select pg_temp.ok((current_setting('t.st')::jsonb ->> 'active_users')::int >= 1 and current_setting('t.st')::jsonb ->> 'active_basis' = 'last_30_days', 'estadísticas: usuarios activos (30 días)');
select pg_temp.ok((current_setting('t.stp')::jsonb #>> '{sales,units_confirmed}') = (current_setting('t.st')::jsonb #>> '{sales,units_confirmed}'), 'estadísticas por período');
begin; select pg_temp.as_user(:M);
select pg_temp.ok((public.admin_stats(current_date + 10, current_date + 20) #>> '{sales,registered}')::int = 0, 'período futuro: sin ventas');
select pg_temp.fails($$select public.admin_stats(current_date, current_date - 1)$$, 'período invertido rechazado');
commit;
select pg_temp.ok(private.in_period('2026-03-02 03:59:59+00', '2026-03-02', '2026-03-02') = false and private.in_period('2026-03-02 04:00:00+00', '2026-03-02', '2026-03-02') and private.in_period('2026-03-03 03:59:59+00', '2026-03-02', '2026-03-02') and not private.in_period('2026-03-03 04:00:00+00', '2026-03-02', '2026-03-02'), 'período usa días de Bolivia');

-- Parámetros
begin; select pg_temp.as_user(:M);
select pg_temp.fails($$select public.admin_update_setting('audit.random_pct', '0.30', 'no')$$, 'cambio de parámetro exige motivo');
select pg_temp.fails($$select public.admin_update_setting('audit.random_pct', '"treinta"', 'Prueba de tipo')$$, 'parámetro no acepta otro tipo de valor');
select pg_temp.fails($$select public.admin_update_setting('no.existe', '1', 'Prueba inexistente')$$, 'parámetro inexistente');
select pg_temp.fails($$update public.system_settings set value = '0.9' where key = 'audit.random_pct'$$, 'Mainter no edita parámetros sin la función');
select public.admin_update_setting('audit.random_pct', '0.30', 'Más control este mes');
select public.admin_update_setting('points.rounding', '"2_decimales"', 'Prueba de parámetro pendiente');
commit;
select pg_temp.ok((select value = '0.30'::jsonb and updated_by = :M from public.system_settings where key = 'audit.random_pct'), 'Mainter cambia un parámetro');
select pg_temp.ok((select value = '"2_decimales"'::jsonb from public.system_settings where key = 'points.rounding'), 'parámetro pendiente acepta valor nuevo');
select pg_temp.ok((select count(*) = 1 from public.audit_logs where action = 'setting.changed' and entity_id = 'audit.random_pct' and details ->> 'reason' = 'Más control este mes' and actor_id = :M), 'cambio de parámetro queda registrado con motivo');
update public.system_settings set value = '0' where key = 'audit.random_pct';
update public.system_settings set value = 'null' where key = 'points.rounding';

-- Usuarios: tipo y tiendas
insert into public.stores (code, name, city) values ('T13', 'Tienda Trece', 'Oruro');
begin; select pg_temp.as_user(:M);
select public.admin_update_user(:A, 'vendedor_tienda', array[(select id from public.stores where code = 'S1'), (select id from public.stores where code = 'T13')], (select id from public.stores where code = 'T13'));
commit;
select pg_temp.ok((select role_code = 'vendedor_tienda' and primary_store_id = (select id from public.stores where code = 'T13') from public.profiles where id = :A), 'Mainter cambia tipo y tienda principal');
select pg_temp.ok((select count(*) = 2 from public.store_users where user_id = :A and is_active), 'Mainter vincula tiendas');
select pg_temp.ok((select count(*) >= 1 from public.audit_logs where action = 'profile.role_changed' and entity_id = :A::text), 'cambio de tipo queda registrado');
begin; select pg_temp.as_user(:M);
select public.admin_update_user(:A, 'tecnico_instalador', array[(select id from public.stores where code = 'S1')]);
commit;
select pg_temp.ok((select count(*) = 1 from public.store_users where user_id = :A and is_active) and (select count(*) = 1 from public.store_users where user_id = :A and not is_active), 'desvincular tienda la desactiva sin borrar');
select pg_temp.ok((select role_code = 'tecnico_instalador' and primary_store_id = (select id from public.stores where code = 'S1') from public.profiles where id = :A), 'con una sola tienda queda como principal');
begin; select pg_temp.as_user(:M);
select pg_temp.fails($$select public.admin_update_user('aaaaaaaa-0000-0000-0000-000000000001', 'tecnico_instalador', array[(select id from public.stores where code = 'S1')], (select id from public.stores where code = 'T13'))$$, 'tienda principal debe estar vinculada');
select pg_temp.fails($$select public.admin_update_user('aaaaaaaa-0000-0000-0000-000000000001', 'no_existe', '{}')$$, 'tipo de usuario inválido');
select pg_temp.fails($$select public.admin_update_user('eeeeeeee-0000-0000-0000-000000000003', 'tecnico_instalador', '{}')$$, 'Mainter no cambia su propio tipo');
commit;

-- =====================================================================
-- Fase 14: confirmación automática y procesos programados
-- =====================================================================
\set Z '''f5000000-0000-0000-0000-000000000010'''
\set Z2 '''f6000000-0000-0000-0000-000000000011'''
insert into auth.users values (:Z), (:Z2);
insert into public.profiles (id, full_name, ci, city, phone, role_code, status) values
  (:Z, 'Tecnico Zeta', '7000010', 'La Paz', '+59170000010', 'tecnico_instalador', 'aprobado'),
  (:Z2, 'Tecnico Suspendido', '7000011', 'La Paz', '+59170000011', 'tecnico_instalador', 'aprobado');
insert into public.inventory_items (serial, product_id, store_id, status)
select 'Z' || lpad(g::text, 5, '0'), (select id from public.products where code = 'GWC12'), (select id from public.stores where code = 'S1'), 'vendido'
from generate_series(1, 6) g;
-- Ventas de prueba (cargadas por el sistema): a) lista, b) reciente, c) en auditoría, d) sin comprobante, e) usuario suspendido, f) equipo bloqueado
create or replace function pg_temp.mk_sale(p_user uuid, p_serial text, p_status public.sale_status, p_days int, p_photos text[]) returns uuid language plpgsql as $$
declare v uuid; v_item uuid := (select id from public.inventory_items where serial = p_serial); k text;
begin
  insert into public.sales (user_id, store_id, sale_date, units, total_btu, status, created_at)
  values (p_user, (select id from public.stores where code = 'S1'), (now() - make_interval(days => p_days))::date, 1, 12000, p_status, now() - make_interval(days => p_days))
  returning id into v;
  insert into public.sale_items (sale_id, inventory_item_id, serial, product_id, btu)
  values (v, v_item, p_serial, (select product_id from public.inventory_items where id = v_item), 12000);
  foreach k in array p_photos loop
    insert into public.sale_photos (sale_id, kind, storage_path, uploaded_by) values (v, k, p_user || '/' || v || '-' || k || '.jpg', p_user);
  end loop;
  return v;
end $$;
select set_config('t.za', pg_temp.mk_sale(:Z, 'Z00001', 'pendiente', 31, array['etiqueta','comprobante'])::text, false);
select set_config('t.zb', pg_temp.mk_sale(:Z, 'Z00002', 'pendiente', 10, array['etiqueta','comprobante'])::text, false);
select set_config('t.zc', pg_temp.mk_sale(:Z, 'Z00003', 'en_auditoria', 40, array['etiqueta','comprobante'])::text, false);
insert into public.audit_queue (sale_id, reason) values (current_setting('t.zc')::uuid, 'aleatoria');
select set_config('t.zd', pg_temp.mk_sale(:Z, 'Z00004', 'pendiente', 40, array['etiqueta'])::text, false);
select set_config('t.ze', pg_temp.mk_sale(:Z2, 'Z00005', 'pendiente', 40, array['etiqueta','comprobante'])::text, false);
select set_config('t.zf', pg_temp.mk_sale(:Z, 'Z00006', 'pendiente', 40, array['etiqueta','comprobante'])::text, false);
update public.profiles set status = 'suspendido', status_reason = 'Prueba' where id = :Z2;
update public.inventory_items set status = 'bloqueado' where serial = 'Z00006';

select pg_temp.ok(private.auto_confirm_blockers(current_setting('t.za')::uuid) = '{}', 'venta en regla: sin impedimentos');
select pg_temp.ok('sin_fotos' = any(private.auto_confirm_blockers(current_setting('t.zd')::uuid)), 'impedimento: falta comprobante');
select pg_temp.ok('usuario_no_aprobado' = any(private.auto_confirm_blockers(current_setting('t.ze')::uuid)), 'impedimento: usuario suspendido');
select pg_temp.ok('equipos_no_validos' = any(private.auto_confirm_blockers(current_setting('t.zf')::uuid)), 'impedimento: equipo bloqueado');
select pg_temp.ok('auditoria_abierta' = any(private.auto_confirm_blockers(current_setting('t.zc')::uuid)), 'impedimento: auditoría abierta');

-- Desactivado: no confirma nada y queda registrado
update public.system_settings set value = 'false' where key = 'sales.auto_confirm_enabled';
select pg_temp.ok(private.auto_confirm_due_sales() = 0, 'desactivada: no confirma');
select pg_temp.ok((select details ->> 'skipped' = 'desactivado' from public.automation_runs order by id desc limit 1), 'ejecución desactivada queda registrada');
update public.system_settings set value = 'true' where key = 'sales.auto_confirm_enabled';

-- Proceso programado (sin usuario, como pg_cron)
select pg_temp.ok(private.auto_confirm_due_sales() = 1, 'proceso diario confirma solo la venta en regla');
select pg_temp.ok((select status = 'confirmado' and reviewed_by is null and reviewed_at is not null and status_reason like 'Confirmación automática%' from public.sales where id = current_setting('t.za')::uuid), 'venta confirmada automáticamente');
select pg_temp.ok(pg_temp.pts(:Z) > 0 and pg_temp.stp(:Z) = 1, 'confirmación automática otorga puntos y sellos');
select pg_temp.ok((select status from public.sales where id = current_setting('t.zb')::uuid) = 'pendiente', 'venta reciente sigue pendiente');
select pg_temp.ok((select status from public.sales where id = current_setting('t.zc')::uuid) = 'en_auditoria', 'venta en auditoría no se confirma sola');
select pg_temp.ok((select count(*) = 3 from public.sales where id in (current_setting('t.zd')::uuid, current_setting('t.ze')::uuid, current_setting('t.zf')::uuid) and status = 'pendiente'), 'ventas con impedimentos siguen pendientes');
select pg_temp.ok((select affected = 1 and failed = 0 and (details ->> 'skipped_with_blockers')::int = 3 and trigger = 'programado' and run_by is null from public.automation_runs order by id desc limit 1), 'historial del proceso con resultado');
select pg_temp.ok((select count(*) = 1 from public.audit_logs where action = 'sale.auto_confirmed' and entity_id = current_setting('t.za') and actor_id is null), 'auditoría registra confirmación automática');
select pg_temp.ok(private.auto_confirm_due_sales() = 0 and pg_temp.stp(:Z) = 1, 'repetir el proceso no duplica');
-- Días configurables
update public.system_settings set value = '5' where key = 'sales.auto_confirm_days';
select private.auto_confirm_due_sales() as n5 \gset
select pg_temp.ok(:n5 = 1 and (select status from public.sales where id = current_setting('t.zb')::uuid) = 'confirmado', 'días configurables');
update public.system_settings set value = '30' where key = 'sales.auto_confirm_days';
-- Cierre semanal registrado
select private.cron_close_weeks();
select pg_temp.ok((select count(*) = 1 from public.automation_runs where job = 'close_weekly_ranking' and finished_at is not null), 'cierre semanal queda en el historial');

-- Panel Mainter
begin; select pg_temp.as_user(:M);
select pg_temp.ok((select count(*) >= 3 from public.admin_auto_confirm_preview()), 'Mainter ve próximas confirmaciones');
select pg_temp.ok((select 'sin_fotos' = any(blockers) and due_at > created_at from public.admin_auto_confirm_preview() where sale_id = current_setting('t.zd')::uuid), 'vista previa muestra fecha e impedimentos');
select pg_temp.ok(public.admin_run_auto_confirm() = 0, 'Mainter ejecuta el proceso a mano');
select pg_temp.ok((select trigger = 'manual' and run_by = :M from public.automation_runs where job = 'auto_confirm_sales' order by id desc limit 1), 'ejecución manual registra quién');
select pg_temp.ok((select count(*) >= 4 from public.automation_runs), 'Mainter ve el historial de procesos');
select pg_temp.fails($$insert into public.automation_runs (job, trigger) values ('auto_confirm_sales', 'manual')$$, 'nadie escribe el historial directo');
commit;
begin; select pg_temp.as_user(:Z);
select pg_temp.fails($$select public.admin_run_auto_confirm()$$, 'participante no ejecuta procesos');
select pg_temp.fails($$select * from public.admin_auto_confirm_preview()$$, 'participante no ve la vista previa');
select pg_temp.fails($$select private.auto_confirm_due_sales()$$, 'participante no llama la función interna');
select pg_temp.ok((select count(*) = 0 from public.automation_runs), 'participante no ve el historial de procesos');
commit;
begin; set local role anon;
select pg_temp.fails($$select public.admin_run_auto_confirm()$$, 'sin sesión no ejecuta procesos');
commit;

-- =====================================================================
-- Fase 15: controles generales de seguridad
-- =====================================================================
select pg_temp.ok((select count(*) = 0 from pg_tables where schemaname = 'public' and not rowsecurity), 'todas las tablas públicas tienen RLS');
select pg_temp.ok((select count(*) = 0 from information_schema.role_table_grants g
  where g.table_schema = 'public' and g.grantee = 'anon'), 'sin sesión no tiene permisos sobre ninguna tabla');
select pg_temp.ok((select count(*) = 0 from information_schema.role_table_grants g
  where g.table_schema = 'public' and g.grantee = 'authenticated' and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
    and g.table_name in ('audit_logs', 'points_ledger', 'stamp_ledger', 'user_balances', 'sales', 'sale_items', 'redemptions',
                         'weekly_rankings', 'weekly_periods', 'automation_runs', 'milestone_achievements',
                         'retail_checkins', 'retail_demos', 'audit_queue')),
  'puntos, sellos, ventas, canjes y auditoría solo cambian por funciones del servidor');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.system_settings', 'UPDATE'), 'parámetros solo cambian con la función');
begin; select pg_temp.as_user(:M);
select pg_temp.fails($$insert into public.system_settings (key, value, description) values ('x.y', '1', 'x')$$, 'ni Mainter crea parámetros directo');
with d as (delete from public.system_settings where key = 'audit.random_pct' returning 1) select pg_temp.ok(count(*) = 0, 'ni Mainter borra parámetros') from d;
commit;
select pg_temp.ok((select count(*) = 0 from information_schema.role_table_grants g
  where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated') and g.privilege_type = 'TRUNCATE'), 'nadie de la app puede vaciar tablas');
select pg_temp.ok((select count(*) = 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  'toda función con privilegios fija search_path');
select pg_temp.ok((select count(*) = 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname <> 'ping' and has_function_privilege('anon', p.oid, 'EXECUTE')), 'sin sesión no ejecuta ninguna función (salvo ping)');
begin; set local role anon;
select pg_temp.ok(public.ping() is not null, 'ping responde sin sesión');
commit;
select pg_temp.ok((select count(*) = 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'EXECUTE')), 'sin sesión no ejecuta funciones internas');
select pg_temp.ok((select count(*) = 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and p.proname not in ('is_admin', 'is_approved', 'has_permission', 'linked_to_store', 'valid_retail_photo')),
  'usuarios solo ejecutan las funciones internas que usan las reglas RLS');
select pg_temp.ok((select count(*) = 0 from storage.buckets where public and id <> 'reward-images'), 'fotos de ventas y Retail en almacenamiento privado');
select pg_temp.ok((select count(*) = 0 from information_schema.columns
  where table_schema = 'public' and data_type in ('real', 'double precision')), 'ningún dato usa FLOAT (puntos en NUMERIC)');

-- Límite de registros
select pg_temp.ok(public.register_throttle(repeat('a', 64)), 'registro permitido bajo el límite');
update public.system_settings set value = '3' where key = 'security.register_max_per_ip_hour';
select public.register_throttle(repeat('a', 64)); select public.register_throttle(repeat('a', 64));
select pg_temp.ok(not public.register_throttle(repeat('a', 64)), 'cuarto registro por hora desde la misma conexión bloqueado');
select pg_temp.ok(public.register_throttle(repeat('b', 64)), 'otra conexión sí puede registrarse');
update public.system_settings set value = '4' where key = 'security.register_max_global_hour';
select pg_temp.ok(not public.register_throttle(repeat('c', 64)), 'freno global de registros por hora');
select pg_temp.fails($$select public.register_throttle('corto')$$, 'huella inválida rechazada');
update public.system_settings set value = '200' where key = 'security.register_max_global_hour';
insert into private.register_counters (ip_hash, hour_start, attempts) values (repeat('d', 64), date_trunc('hour', now()) - interval '1 hour', 99);
select pg_temp.ok(public.register_throttle(repeat('d', 64)), 'el límite se renueva cada hora');
select pg_temp.ok(not has_function_privilege('anon', 'public.register_throttle(text)', 'EXECUTE') and not has_function_privilege('authenticated', 'public.register_throttle(text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.register_throttle(text)', 'EXECUTE'), 'solo el servidor usa el límite de registros');
begin; select pg_temp.as_user(:A);
select pg_temp.fails($$select public.register_throttle(repeat('f', 64))$$, 'participante no llama al límite de registros');
select pg_temp.fails($$select * from private.register_counters$$, 'participante no ve intentos de registro');
commit;
