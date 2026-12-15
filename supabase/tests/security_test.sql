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
