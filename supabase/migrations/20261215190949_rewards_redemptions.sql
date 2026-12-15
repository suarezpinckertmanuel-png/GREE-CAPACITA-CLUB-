-- =====================================================================
-- GREE Capacita · Fase 10: catálogo de premios y canjes
--
-- - reward_catalog: premios que administra Mainter (nombre, descripción,
--   imagen, puntos, stock, estado, categoría y reglas de disponibilidad).
-- - redemptions: cada canje es un registro real con estado.
-- - redemption_events: historial de cada cambio de estado (nunca se edita).
-- - Al SOLICITAR un canje los puntos se descuentan en el servidor y quedan en
--   el ledger (tipo "redemption"). Si Mainter lo rechaza o el usuario lo
--   cancela, los puntos y el stock se devuelven (también en el ledger).
-- Solo agrega objetos nuevos. No borra nada.
--
-- Reglas abiertas (configurables, NO definitivas):
-- - El catálogo inicial definitivo lo define Mainter: no se carga ningún premio.
-- - redemptions.user_can_cancel: TEMPORAL true = el usuario puede cancelar
--   mientras el canje está "solicitado".
-- =====================================================================

create type public.redemption_status as enum
  ('solicitado', 'aprobado', 'preparado', 'entregado', 'rechazado', 'cancelado');

create table public.reward_catalog (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) between 2 and 120),
  description      text check (length(description) <= 600),
  category         text check (length(trim(category)) between 2 and 60),
  image_path       text check (length(image_path) <= 300),
  points_cost      numeric(14, 4) not null check (points_cost > 0),
  stock            integer check (stock >= 0),
  is_active        boolean not null default true,
  available_from   timestamptz,
  available_until  timestamptz,
  max_per_user     integer check (max_per_user > 0),
  min_level        public.user_level,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (available_until is null or available_from is null or available_until > available_from)
);
comment on table public.reward_catalog is 'Catálogo de premios canjeables con puntos. Lo administra Mainter.';
comment on column public.reward_catalog.stock is 'Unidades disponibles. null = sin límite de stock.';
comment on column public.reward_catalog.max_per_user is 'Máximo de unidades por usuario (canjes no rechazados ni cancelados). null = sin límite.';
comment on column public.reward_catalog.min_level is 'Nivel mínimo para canjear. null = cualquier nivel.';
create index reward_catalog_active_idx on public.reward_catalog (is_active, sort_order);

create table public.redemptions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id),
  reward_id       uuid not null references public.reward_catalog (id),
  reward_name     text not null,
  quantity        integer not null check (quantity between 1 and 100),
  points_unit     numeric(14, 4) not null check (points_unit > 0),
  points_total    numeric(14, 4) not null check (points_total > 0),
  status          public.redemption_status not null default 'solicitado',
  user_note       text check (length(user_note) <= 300),
  status_reason   text check (length(status_reason) <= 300),
  updated_by      uuid references auth.users (id),
  delivered_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.redemptions is 'Canjes de premios. Los puntos se descuentan al solicitar y se devuelven si se rechaza o cancela.';
create index redemptions_user_idx on public.redemptions (user_id, created_at desc);
create index redemptions_reward_idx on public.redemptions (reward_id);
create index redemptions_status_idx on public.redemptions (status, created_at);
create index redemptions_updated_by_idx on public.redemptions (updated_by);

create table public.redemption_events (
  id             uuid primary key default gen_random_uuid(),
  seq            bigint generated always as identity unique,
  redemption_id  uuid not null references public.redemptions (id),
  status         public.redemption_status not null,
  note           text check (length(note) <= 300),
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);
comment on table public.redemption_events is 'Historial de estados de cada canje. Nunca se edita ni se borra.';
create index redemption_events_redemption_idx on public.redemption_events (redemption_id, seq);
create index redemption_events_created_by_idx on public.redemption_events (created_by);

create trigger reward_catalog_touch before update on public.reward_catalog
  for each row execute function private.touch_updated_at();
create trigger reward_catalog_audit after insert or update on public.reward_catalog
  for each row execute function private.audit_admin_table();
create trigger redemptions_touch before update on public.redemptions
  for each row execute function private.touch_updated_at();

insert into public.system_settings (key, value, description) values
  ('redemptions.user_can_cancel', 'true',
   'TEMPORAL (pendiente de confirmar por Mainter): el usuario puede cancelar su canje mientras está "solicitado"; se le devuelven los puntos.'),
  ('redemptions.max_quantity', '5', 'Máximo de unidades de un premio en un mismo canje.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Imágenes de premios: bucket público (no son datos sensibles).
-- Solo Mainter sube o reemplaza. JPG/PNG/WebP, máximo 2 MB.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reward-images', 'reward-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy reward_images_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'reward-images' and (select private.is_admin()));
create policy reward_images_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'reward-images' and (select private.is_admin()))
  with check (bucket_id = 'reward-images' and (select private.is_admin()));

-- ---------------------------------------------------------------------
-- Funciones internas
-- ---------------------------------------------------------------------
create or replace function private.redemption_event(p_id uuid, p_status public.redemption_status, p_note text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.redemption_events (redemption_id, status, note, created_by)
  values (p_id, p_status, p_note, (select auth.uid()));
$$;

-- Devuelve puntos y stock de un canje rechazado o cancelado (una sola vez).
create or replace function private.refund_redemption(p_r public.redemptions, p_why text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.add_points(p_r.user_id, p_r.points_total, 'redemption', 'redemption_refund:' || p_r.id,
    'redemption', p_r.id, left(format('Devolución por canje %s: %s', p_why, p_r.reward_name), 300));
  update public.reward_catalog set stock = stock + p_r.quantity
  where id = p_r.reward_id and stock is not null;
end;
$$;

-- ---------------------------------------------------------------------
-- Solicitar un canje (usuario aprobado con permiso redemptions.request)
-- Errores (hint): no_permission, not_found, inactive, not_yet_available,
--   expired, level_required, invalid_quantity, out_of_stock, user_limit,
--   insufficient_points.
-- ---------------------------------------------------------------------
create or replace function public.request_redemption(p_reward_id uuid, p_quantity integer default 1, p_note text default null)
returns public.redemptions
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reward public.reward_catalog;
  v_level public.user_level;
  v_max_qty int := coalesce((private.setting('redemptions.max_quantity') #>> '{}')::int, 5);
  v_taken int;
  v_r public.redemptions;
  v_note text := nullif(trim(p_note), '');
begin
  if not private.has_permission('redemptions.request') then
    raise exception 'Tu tipo de usuario no puede solicitar canjes' using errcode = '42501', hint = 'no_permission';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_max_qty then
    raise exception 'Cantidad no válida' using errcode = 'P0001', hint = 'invalid_quantity';
  end if;
  if length(coalesce(v_note, '')) > 300 then
    raise exception 'Nota demasiado larga' using errcode = 'P0001', hint = 'invalid_quantity';
  end if;

  -- Bloquea el premio: dos canjes a la vez no pueden usar el mismo stock.
  select * into v_reward from public.reward_catalog where id = p_reward_id for update;
  if not found then
    raise exception 'Premio no encontrado' using errcode = 'P0001', hint = 'not_found';
  end if;
  if not v_reward.is_active then
    raise exception 'Este premio no está disponible' using errcode = 'P0001', hint = 'inactive';
  end if;
  if v_reward.available_from is not null and now() < v_reward.available_from then
    raise exception 'Este premio todavía no está disponible' using errcode = 'P0001', hint = 'not_yet_available';
  end if;
  if v_reward.available_until is not null and now() > v_reward.available_until then
    raise exception 'Este premio ya no está disponible' using errcode = 'P0001', hint = 'expired';
  end if;
  if v_reward.min_level is not null then
    select level into v_level from public.profiles where id = v_uid;
    if v_level < v_reward.min_level then
      raise exception 'Necesitas un nivel mayor para este premio' using errcode = 'P0001', hint = 'level_required';
    end if;
  end if;
  if v_reward.stock is not null and v_reward.stock < p_quantity then
    raise exception 'No hay stock suficiente' using errcode = 'P0001', hint = 'out_of_stock';
  end if;
  if v_reward.max_per_user is not null then
    select coalesce(sum(quantity), 0) into v_taken from public.redemptions
    where user_id = v_uid and reward_id = v_reward.id and status not in ('rechazado', 'cancelado');
    if v_taken + p_quantity > v_reward.max_per_user then
      raise exception 'Alcanzaste el máximo permitido de este premio' using errcode = 'P0001', hint = 'user_limit';
    end if;
  end if;

  insert into public.redemptions (user_id, reward_id, reward_name, quantity, points_unit, points_total, user_note)
  values (v_uid, v_reward.id, v_reward.name, p_quantity, v_reward.points_cost, v_reward.points_cost * p_quantity, v_note)
  returning * into v_r;

  -- Falla con insufficient_points si no alcanza (y se deshace todo).
  perform private.add_points(v_uid, -v_r.points_total, 'redemption', 'redemption:' || v_r.id, 'redemption', v_r.id,
    left(format('Canje: %s × %s', p_quantity, v_reward.name), 300));

  if v_reward.stock is not null then
    update public.reward_catalog set stock = stock - p_quantity where id = v_reward.id;
  end if;
  perform private.redemption_event(v_r.id, 'solicitado', v_note);
  perform private.log_action('redemption.requested', 'redemptions', v_r.id::text,
    jsonb_build_object('reward_id', v_reward.id, 'quantity', p_quantity, 'points', v_r.points_total));
  return v_r;
end;
$$;

-- ---------------------------------------------------------------------
-- Cancelar un canje propio (solo "solicitado" y si la regla lo permite).
-- Errores (hint): not_found, cancel_disabled, invalid_transition.
-- ---------------------------------------------------------------------
create or replace function public.cancel_redemption(p_redemption_id uuid)
returns public.redemptions
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_r public.redemptions;
begin
  select * into v_r from public.redemptions where id = p_redemption_id and user_id = v_uid for update;
  if not found then
    raise exception 'Canje no encontrado' using errcode = 'P0001', hint = 'not_found';
  end if;
  if coalesce((private.setting('redemptions.user_can_cancel') #>> '{}')::boolean, false) is not true then
    raise exception 'Los canjes no se pueden cancelar' using errcode = 'P0001', hint = 'cancel_disabled';
  end if;
  if v_r.status <> 'solicitado' then
    raise exception 'Este canje ya no se puede cancelar' using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  update public.redemptions set status = 'cancelado', updated_by = v_uid where id = v_r.id returning * into v_r;
  perform private.refund_redemption(v_r, 'cancelado');
  perform private.redemption_event(v_r.id, 'cancelado', null);
  perform private.log_action('redemption.cancelled', 'redemptions', v_r.id::text, '{}'::jsonb);
  return v_r;
end;
$$;

-- ---------------------------------------------------------------------
-- Mainter gestiona un canje: aprobar, preparar, entregar o rechazar.
--   solicitado → aprobado | rechazado
--   aprobado   → preparado | entregado | rechazado
--   preparado  → entregado | rechazado
-- Errores (hint): not_admin, not_found, own_redemption, invalid_action,
--   reason_required, invalid_transition.
-- ---------------------------------------------------------------------
create or replace function public.admin_update_redemption(p_redemption_id uuid, p_action text, p_note text default null)
returns public.redemptions
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_r public.redemptions;
  v_note text := nullif(trim(p_note), '');
  v_to public.redemption_status;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede gestionar canjes' using errcode = '42501', hint = 'not_admin';
  end if;
  select * into v_r from public.redemptions where id = p_redemption_id for update;
  if not found then
    raise exception 'Canje no encontrado' using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_r.user_id = v_uid then
    raise exception 'No puedes gestionar tu propio canje' using errcode = '42501', hint = 'own_redemption';
  end if;
  v_to := case p_action when 'aprobar' then 'aprobado' when 'preparar' then 'preparado'
            when 'entregar' then 'entregado' when 'rechazar' then 'rechazado' end;
  if v_to is null then
    raise exception 'Acción no válida' using errcode = 'P0001', hint = 'invalid_action';
  end if;
  if v_to = 'rechazado' and length(coalesce(v_note, '')) < 5 then
    raise exception 'Escribe el motivo' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if length(coalesce(v_note, '')) > 300 then
    raise exception 'Nota demasiado larga' using errcode = 'P0001', hint = 'reason_required';
  end if;
  if not (
       (v_r.status = 'solicitado' and v_to in ('aprobado', 'rechazado'))
    or (v_r.status = 'aprobado' and v_to in ('preparado', 'entregado', 'rechazado'))
    or (v_r.status = 'preparado' and v_to in ('entregado', 'rechazado'))
  ) then
    raise exception 'El canje ya no admite este cambio' using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  update public.redemptions
  set status = v_to,
      status_reason = coalesce(v_note, status_reason),
      updated_by = v_uid,
      delivered_at = case when v_to = 'entregado' then now() else delivered_at end
  where id = v_r.id returning * into v_r;
  if v_to = 'rechazado' then
    perform private.refund_redemption(v_r, 'rechazado');
  end if;
  perform private.redemption_event(v_r.id, v_to, v_note);
  perform private.log_action('redemption.' || v_to::text, 'redemptions', v_r.id::text,
    jsonb_build_object('note', v_note, 'user_id', v_r.user_id));
  return v_r;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------
revoke all on public.reward_catalog, public.redemptions, public.redemption_events from anon;
revoke insert, update, delete, truncate on public.redemptions, public.redemption_events from authenticated;
revoke delete, truncate on public.reward_catalog from authenticated;

revoke all on function private.redemption_event(uuid, public.redemption_status, text),
  private.refund_redemption(public.redemptions, text) from public, anon, authenticated;
revoke all on function public.request_redemption(uuid, integer, text), public.cancel_redemption(uuid),
  public.admin_update_redemption(uuid, text, text) from public, anon;
grant execute on function public.request_redemption(uuid, integer, text), public.cancel_redemption(uuid),
  public.admin_update_redemption(uuid, text, text) to authenticated;

alter table public.reward_catalog    enable row level security;
alter table public.redemptions       enable row level security;
alter table public.redemption_events enable row level security;

create policy reward_catalog_select on public.reward_catalog for select to authenticated
  using ((select private.is_admin()) or (is_active and (select private.has_permission('rewards.view'))));
create policy reward_catalog_admin_insert on public.reward_catalog for insert to authenticated
  with check ((select private.is_admin()));
create policy reward_catalog_admin_update on public.reward_catalog for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy redemptions_select on public.redemptions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy redemption_events_select on public.redemption_events for select to authenticated
  using ((select private.is_admin())
         or exists (select 1 from public.redemptions r where r.id = redemption_id and r.user_id = (select auth.uid())));
