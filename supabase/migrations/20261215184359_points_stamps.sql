-- =====================================================================
-- GREE Capacita · Fase 8: puntos y sellos
--
-- - profiles.level: nivel del usuario (registrado / verificado / embajador).
-- - points_ledger y stamp_ledger: historial de movimientos (nunca se edita).
-- - user_balances: saldo actual (se actualiza junto con cada movimiento).
-- - milestones y milestone_achievements: hitos de sellos y quién los alcanzó.
-- - Al CONFIRMAR una venta (por Mainter o por un proceso futuro) se acreditan
--   puntos y sellos automáticamente en el servidor, una sola vez por venta.
-- Solo agrega objetos nuevos (una columna nueva en profiles). No borra nada.
--
-- Reglas abiertas (configurables, NO definitivas):
-- - points.rounding: sin redondeo de negocio; se guardan 4 decimales.
-- - volume.bonus_basis: TEMPORAL "sale_points" = el +10% se calcula sobre los
--   puntos de la venta (ya multiplicados por el nivel).
-- - Requisitos de Verificado y Embajador: por ahora Mainter cambia el nivel a mano.
-- =====================================================================

create type public.user_level as enum ('registrado', 'verificado', 'embajador');

alter table public.profiles add column level public.user_level not null default 'registrado';
comment on column public.profiles.level is 'Nivel del programa. Solo se cambia con admin_set_level().';

-- Puntos: NUMERIC (sin errores de precisión). 1 punto = USD 1 de catálogo (no es efectivo).
create table public.points_ledger (
  id             uuid primary key default gen_random_uuid(),
  seq            bigint generated always as identity unique,
  user_id        uuid not null references public.profiles (id),
  amount         numeric(14, 4) not null check (amount <> 0),
  balance_after  numeric(14, 4) not null check (balance_after >= 0),
  type           text not null check (type in ('sale', 'volume_bonus', 'retail_checkin', 'demo', 'redemption',
                                                'manual_adjustment', 'expiration', 'correction')),
  reference_type text,
  reference_id   uuid,
  ref_key        text unique,
  description    text not null check (length(description) between 3 and 300),
  details        jsonb not null default '{}'::jsonb,
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);
comment on table public.points_ledger is 'Historial de puntos. Cada fila es un movimiento; nunca se edita ni se borra.';
comment on column public.points_ledger.ref_key is 'Clave única del origen: evita acreditar dos veces lo mismo.';
create index points_ledger_user_idx on public.points_ledger (user_id, seq desc);
create index points_ledger_reference_idx on public.points_ledger (reference_type, reference_id);
create index points_ledger_created_by_idx on public.points_ledger (created_by);

create table public.stamp_ledger (
  id             uuid primary key default gen_random_uuid(),
  seq            bigint generated always as identity unique,
  user_id        uuid not null references public.profiles (id),
  amount         integer not null check (amount <> 0),
  balance_after  integer not null check (balance_after >= 0),
  type           text not null check (type in ('sale', 'manual_adjustment', 'correction')),
  reference_type text,
  reference_id   uuid,
  ref_key        text unique,
  description    text not null check (length(description) between 3 and 300),
  created_by     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);
comment on table public.stamp_ledger is 'Historial de sellos. Cada fila es un movimiento; nunca se edita ni se borra.';
create index stamp_ledger_user_idx on public.stamp_ledger (user_id, seq desc);
create index stamp_ledger_reference_idx on public.stamp_ledger (reference_type, reference_id);
create index stamp_ledger_created_by_idx on public.stamp_ledger (created_by);

create table public.user_balances (
  user_id     uuid primary key references public.profiles (id),
  points      numeric(14, 4) not null default 0 check (points >= 0),
  stamps      integer not null default 0 check (stamps >= 0),
  updated_at  timestamptz not null default now()
);
comment on table public.user_balances is 'Saldo actual (resumen del ledger, se actualiza en la misma operación).';

create table public.milestones (
  id                 uuid primary key default gen_random_uuid(),
  stamps_required    integer not null unique check (stamps_required > 0),
  reward_name        text not null check (length(trim(reward_name)) between 2 and 120),
  reward_description text check (length(reward_description) <= 300),
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.milestones is 'Hitos de sellos y su premio. Se administran desde el panel de Mainter.';

create table public.milestone_achievements (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id),
  milestone_id  uuid not null references public.milestones (id),
  stamps_at     integer not null,
  achieved_at   timestamptz not null default now(),
  delivered_at  timestamptz,
  delivered_by  uuid references auth.users (id),
  unique (user_id, milestone_id)
);
create index milestone_achievements_milestone_idx on public.milestone_achievements (milestone_id);
create index milestone_achievements_delivered_by_idx on public.milestone_achievements (delivered_by);

create trigger milestones_touch before update on public.milestones
  for each row execute function private.touch_updated_at();
create trigger milestones_audit after insert or update on public.milestones
  for each row execute function private.audit_admin_table();

insert into public.milestones (stamps_required, reward_name, reward_description) values
  (5,  'Vaso / Tupper', null),
  (10, 'Licuadora portátil o churrasco', null),
  (15, 'Herramienta menor o charla', null),
  (20, 'Botines + postulación a Verificado', null);

update public.system_settings
set value = '"sale_points"',
    description = 'TEMPORAL (pendiente de confirmar por Mainter): el +10% se calcula sobre los puntos de la venta (ya multiplicados por el nivel). Otro valor posible: "base_points" (sin multiplicador).'
where key = 'volume.bonus_basis' and value is not distinct from 'null'::jsonb;

-- ---------------------------------------------------------------------
-- Nivel: nadie lo cambia por la API (ni Mainter): solo admin_set_level().
-- ---------------------------------------------------------------------
create or replace function private.guard_profile_level()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.level is distinct from old.level and current_user in ('authenticated', 'anon') then
    raise exception 'El nivel solo se cambia desde el panel de Mainter' using errcode = '42501', hint = 'level_locked';
  end if;
  return new;
end;
$$;
create trigger profiles_guard_level before update on public.profiles
  for each row execute function private.guard_profile_level();

-- ---------------------------------------------------------------------
-- Movimientos (únicos puntos de escritura de los ledgers)
-- ---------------------------------------------------------------------
create or replace function private.add_points(
  p_user uuid, p_amount numeric, p_type text, p_ref_key text, p_reference_type text, p_reference_id uuid,
  p_description text, p_details jsonb default '{}'::jsonb
)
returns numeric
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_balance numeric(14, 4);
  v_amount numeric(14, 4) := round(p_amount, 4);
begin
  if v_amount = 0 then
    return null;
  end if;
  if p_ref_key is not null and exists (select 1 from public.points_ledger where ref_key = p_ref_key) then
    return null; -- ya acreditado
  end if;
  insert into public.user_balances (user_id) values (p_user) on conflict (user_id) do nothing;
  select points into v_balance from public.user_balances where user_id = p_user for update;
  if v_balance + v_amount < 0 then
    raise exception 'Saldo de puntos insuficiente' using errcode = 'P0001', hint = 'insufficient_points';
  end if;
  insert into public.points_ledger (user_id, amount, balance_after, type, reference_type, reference_id, ref_key,
    description, details, created_by)
  values (p_user, v_amount, v_balance + v_amount, p_type, p_reference_type, p_reference_id, p_ref_key,
    p_description, coalesce(p_details, '{}'::jsonb), (select auth.uid()));
  update public.user_balances set points = v_balance + v_amount, updated_at = now() where user_id = p_user;
  return v_balance + v_amount;
end;
$$;

create or replace function private.add_stamps(
  p_user uuid, p_amount integer, p_type text, p_ref_key text, p_reference_type text, p_reference_id uuid,
  p_description text
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_balance integer;
begin
  if p_amount = 0 then
    return null;
  end if;
  if p_ref_key is not null and exists (select 1 from public.stamp_ledger where ref_key = p_ref_key) then
    return null;
  end if;
  insert into public.user_balances (user_id) values (p_user) on conflict (user_id) do nothing;
  select stamps into v_balance from public.user_balances where user_id = p_user for update;
  if v_balance + p_amount < 0 then
    raise exception 'Saldo de sellos insuficiente' using errcode = 'P0001', hint = 'insufficient_stamps';
  end if;
  insert into public.stamp_ledger (user_id, amount, balance_after, type, reference_type, reference_id, ref_key,
    description, created_by)
  values (p_user, p_amount, v_balance + p_amount, p_type, p_reference_type, p_reference_id, p_ref_key,
    p_description, (select auth.uid()));
  update public.user_balances set stamps = v_balance + p_amount, updated_at = now() where user_id = p_user;

  -- Hitos alcanzados (se registran una sola vez por usuario y hito)
  insert into public.milestone_achievements (user_id, milestone_id, stamps_at)
  select p_user, m.id, v_balance + p_amount
  from public.milestones m
  where m.is_active and m.stamps_required <= v_balance + p_amount
  on conflict (user_id, milestone_id) do nothing;

  return v_balance + p_amount;
end;
$$;

-- ---------------------------------------------------------------------
-- Cálculo de una venta confirmada
--   puntos de venta  = Σ BTU / divisor × multiplicador del nivel
--   sellos           = equipos × sellos por equipo, con máximo por factura
--   bono volumen     = si equipos ≥ mínimo: % × base (según volume.bonus_basis)
--   bono excedentes  = equipos sobre el máximo de sellos: N puntos por cada bloque
-- ---------------------------------------------------------------------
create or replace function private.sale_rewards(p_sale_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sale public.sales;
  v_level public.user_level;
  v_divisor numeric := coalesce((private.setting('points.btu_divisor') #>> '{}')::numeric, 12000);
  v_multipliers jsonb := coalesce(private.setting('levels.multipliers'), '{"registrado":1,"verificado":1.25,"embajador":1.5}');
  v_multiplier numeric;
  v_stamps_per_unit int := coalesce((private.setting('stamps.per_confirmed_unit') #>> '{}')::int, 1);
  v_min_units int := coalesce((private.setting('volume.min_units_per_invoice') #>> '{}')::int, 5);
  v_bonus_pct numeric := coalesce((private.setting('volume.bonus_pct') #>> '{}')::numeric, 0.10);
  v_basis text := coalesce(private.setting('volume.bonus_basis') #>> '{}', 'sale_points');
  v_max_stamps int := coalesce((private.setting('volume.max_stamps_per_invoice') #>> '{}')::int, 10);
  v_excess jsonb := coalesce(private.setting('volume.excess_points_per_block'), '{"units":5,"points":5}');
  v_btu bigint;
  v_units int;
  v_base numeric;
  v_points numeric;
  v_stamps int;
  v_volume numeric := 0;
  v_excess_units int;
  v_excess_points numeric := 0;
begin
  select * into v_sale from public.sales where id = p_sale_id;
  select level into v_level from public.profiles where id = v_sale.user_id;
  v_multiplier := coalesce((v_multipliers ->> v_level::text)::numeric, 1);

  select coalesce(sum(btu), 0), count(*) into v_btu, v_units
  from public.sale_items where sale_id = p_sale_id and not voided;

  v_base := v_btu / v_divisor;
  v_points := v_base * v_multiplier;
  v_stamps := least(v_units * v_stamps_per_unit, v_max_stamps);

  if v_units >= v_min_units then
    v_volume := v_bonus_pct * case when v_basis = 'base_points' then v_base else v_points end;
  end if;

  v_excess_units := greatest(v_units - v_max_stamps, 0);
  if v_excess_units > 0 and coalesce((v_excess ->> 'units')::int, 0) > 0 then
    v_excess_points := floor(v_excess_units::numeric / (v_excess ->> 'units')::int) * (v_excess ->> 'points')::numeric;
  end if;

  return jsonb_build_object(
    'units', v_units, 'btu', v_btu, 'level', v_level, 'multiplier', v_multiplier, 'divisor', v_divisor,
    'base_points', round(v_base, 4), 'sale_points', round(v_points, 4),
    'volume_bonus', round(v_volume, 4), 'volume_basis', v_basis, 'volume_pct', v_bonus_pct,
    'excess_units', v_excess_units, 'excess_points', round(v_excess_points, 4),
    'stamps', v_stamps, 'max_stamps', v_max_stamps
  );
end;
$$;

create or replace function private.award_sale(p_sale_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_sale public.sales;
  r jsonb;
begin
  select * into v_sale from public.sales where id = p_sale_id;
  if v_sale.status <> 'confirmado' then
    return;
  end if;
  r := private.sale_rewards(p_sale_id);

  perform private.add_points(v_sale.user_id, (r ->> 'sale_points')::numeric, 'sale', 'sale:' || p_sale_id,
    'sale', p_sale_id,
    format('Venta confirmada: %s equipo(s), %s BTU × %s', r ->> 'units', r ->> 'btu', r ->> 'multiplier'), r);
  perform private.add_points(v_sale.user_id, (r ->> 'volume_bonus')::numeric, 'volume_bonus',
    'sale_volume:' || p_sale_id, 'sale', p_sale_id,
    format('Bonificación por volumen (+%s%%)', round((r ->> 'volume_pct')::numeric * 100, 2)), r);
  perform private.add_points(v_sale.user_id, (r ->> 'excess_points')::numeric, 'volume_bonus',
    'sale_excess:' || p_sale_id, 'sale', p_sale_id,
    format('Equipos excedentes: %s equipo(s) sobre el máximo de sellos', r ->> 'excess_units'), r);
  perform private.add_stamps(v_sale.user_id, (r ->> 'stamps')::int, 'sale', 'sale:' || p_sale_id,
    'sale', p_sale_id, format('Venta confirmada: %s equipo(s)', r ->> 'units'));
end;
$$;

-- Se dispara cuando una venta pasa a "confirmado" (cualquier camino: revisión de
-- Mainter o confirmación automática futura). Es idempotente por ref_key.
create or replace function private.on_sale_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'confirmado' and old.status is distinct from 'confirmado' then
    perform private.award_sale(new.id);
  end if;
  return null;
end;
$$;
create trigger sales_award_on_confirm after update of status on public.sales
  for each row execute function private.on_sale_confirmed();

-- ---------------------------------------------------------------------
-- Funciones para Mainter
-- ---------------------------------------------------------------------
-- Ajuste manual de puntos (positivo o negativo) con motivo. No sobre sí mismo.
create or replace function public.admin_adjust_points(p_user_id uuid, p_amount numeric, p_reason text)
returns numeric
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(p_reason), '');
  v_balance numeric;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede ajustar puntos' using errcode = '42501', hint = 'not_admin';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'No puedes ajustar tus propios puntos' using errcode = '42501', hint = 'own_account';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Usuario no encontrado' using errcode = 'P0001', hint = 'not_found';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 or round(p_amount, 4) <> p_amount then
    raise exception 'Cantidad no válida' using errcode = 'P0001', hint = 'invalid_amount';
  end if;
  if length(coalesce(v_reason, '')) < 5 or length(v_reason) > 300 then
    raise exception 'Escribe el motivo' using errcode = 'P0001', hint = 'reason_required';
  end if;
  v_balance := private.add_points(p_user_id, p_amount, 'manual_adjustment', null, null, null,
    'Ajuste manual: ' || v_reason);
  perform private.log_action('points.manual_adjustment', 'profiles', p_user_id::text,
    jsonb_build_object('amount', p_amount, 'reason', v_reason, 'balance_after', v_balance));
  return v_balance;
end;
$$;

-- Cambio de nivel con motivo (los requisitos automáticos están pendientes).
create or replace function public.admin_set_level(p_user_id uuid, p_level public.user_level, p_reason text)
returns public.profiles
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(p_reason), '');
  v_old public.user_level;
  v_profile public.profiles;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede cambiar niveles' using errcode = '42501', hint = 'not_admin';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'No puedes cambiar tu propio nivel' using errcode = '42501', hint = 'own_account';
  end if;
  if length(coalesce(v_reason, '')) < 5 or length(v_reason) > 300 then
    raise exception 'Escribe el motivo' using errcode = 'P0001', hint = 'reason_required';
  end if;
  select level into v_old from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Usuario no encontrado' using errcode = 'P0001', hint = 'not_found';
  end if;
  update public.profiles set level = p_level where id = p_user_id returning * into v_profile;
  perform private.log_action('profile.level_changed', 'profiles', p_user_id::text,
    jsonb_build_object('from', v_old, 'to', p_level, 'reason', v_reason));
  return v_profile;
end;
$$;

-- Marcar como entregado el premio de un hito.
create or replace function public.admin_deliver_milestone(p_achievement_id uuid)
returns public.milestone_achievements
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.milestone_achievements;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede entregar premios' using errcode = '42501', hint = 'not_admin';
  end if;
  update public.milestone_achievements
  set delivered_at = now(), delivered_by = (select auth.uid())
  where id = p_achievement_id and delivered_at is null
  returning * into v_row;
  if not found then
    raise exception 'Hito no encontrado o ya entregado' using errcode = 'P0001', hint = 'not_found';
  end if;
  perform private.log_action('milestone.delivered', 'milestone_achievements', p_achievement_id::text,
    jsonb_build_object('user_id', v_row.user_id, 'milestone_id', v_row.milestone_id));
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------
revoke all on public.points_ledger, public.stamp_ledger, public.user_balances, public.milestones,
  public.milestone_achievements from anon;
revoke insert, update, delete, truncate on public.points_ledger, public.stamp_ledger, public.user_balances,
  public.milestone_achievements from authenticated;
revoke delete, truncate on public.milestones from authenticated;

revoke all on function private.add_points(uuid, numeric, text, text, text, uuid, text, jsonb),
  private.add_stamps(uuid, integer, text, text, text, uuid, text), private.sale_rewards(uuid),
  private.award_sale(uuid), private.on_sale_confirmed(), private.guard_profile_level()
  from public, anon, authenticated;
revoke all on function public.admin_adjust_points(uuid, numeric, text), public.admin_set_level(uuid, public.user_level, text),
  public.admin_deliver_milestone(uuid) from public, anon;
grant execute on function public.admin_adjust_points(uuid, numeric, text), public.admin_set_level(uuid, public.user_level, text),
  public.admin_deliver_milestone(uuid) to authenticated;

alter table public.points_ledger          enable row level security;
alter table public.stamp_ledger           enable row level security;
alter table public.user_balances          enable row level security;
alter table public.milestones             enable row level security;
alter table public.milestone_achievements enable row level security;

create policy points_ledger_select on public.points_ledger for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy stamp_ledger_select on public.stamp_ledger for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy user_balances_select on public.user_balances for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy milestone_achievements_select on public.milestone_achievements for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy milestones_select on public.milestones for select to authenticated using (true);
create policy milestones_admin_insert on public.milestones for insert to authenticated
  with check ((select private.is_admin()));
create policy milestones_admin_update on public.milestones for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Ventas que ya estaban confirmadas antes de esta fase: se acreditan ahora (idempotente).
select private.award_sale(id) from public.sales where status = 'confirmado';
