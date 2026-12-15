-- =====================================================================
-- GREE Capacita · Fase 11: ranking semanal y ganadores
--
-- - Semana: lunes a domingo, hora de Bolivia (America/La_Paz).
-- - Ganador: quien tenga más equipos CONFIRMADOS en la semana.
-- - Al terminar cada semana se guarda una foto (snapshot) del ranking en
--   weekly_periods / weekly_rankings. Las semanas cerradas nunca se
--   sobrescriben: el historial queda tal cual.
-- - El cierre lo hace un proceso programado (pg_cron, lunes 00:05 de Bolivia)
--   y Mainter también puede ejecutarlo desde el panel.
-- - Los participantes ven el ranking por funciones que muestran solo nombre
--   abreviado y ciudad (nunca CI ni teléfono de otros).
-- Solo agrega objetos nuevos. No borra nada.
--
-- Reglas abiertas (configurables, NO definitivas):
-- - rankings.week_basis: TEMPORAL "confirmed_at" = cada equipo cuenta en la
--   semana en que Mainter CONFIRMÓ la venta (así una semana cerrada no cambia).
--   Alternativa: "sale_date" (semana de la fecha de venta).
-- - rankings.tie_rule: TEMPORAL "shared" = si hay empate, todos los empatados
--   son ganadores de la semana.
-- - Ranking Retail (fórmula de % de stock confirmado): pendiente, Fase 12.
-- =====================================================================

create table public.weekly_periods (
  week_start    date primary key check (extract(isodow from week_start) = 1),
  week_end      date not null,
  basis         text not null,
  participants  integer not null default 0,
  total_units   integer not null default 0,
  closed_at     timestamptz not null default now(),
  closed_by     uuid references auth.users (id)
);
comment on table public.weekly_periods is 'Semanas cerradas del ranking (lunes a domingo). Nunca se sobrescriben.';
create index weekly_periods_closed_by_idx on public.weekly_periods (closed_by);

create table public.weekly_rankings (
  week_start  date not null references public.weekly_periods (week_start),
  user_id     uuid not null references public.profiles (id),
  rank_position    integer not null check (rank_position > 0),
  units       integer not null check (units > 0),
  is_winner   boolean not null default false,
  primary key (week_start, user_id)
);
comment on table public.weekly_rankings is 'Ranking final de cada semana cerrada (equipos confirmados por usuario).';
create index weekly_rankings_user_idx on public.weekly_rankings (user_id, week_start desc);
create index weekly_rankings_winner_idx on public.weekly_rankings (week_start) where is_winner;

insert into public.system_settings (key, value, description) values
  ('rankings.week_basis', '"confirmed_at"',
   'TEMPORAL (pendiente de confirmar por Mainter): "confirmed_at" = el equipo cuenta en la semana en que se confirmó la venta; "sale_date" = en la semana de la fecha de venta.'),
  ('rankings.tie_rule', '"shared"',
   'TEMPORAL (pendiente de confirmar por Mainter): "shared" = si hay empate en el primer lugar, todos los empatados ganan la semana.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Funciones internas
-- ---------------------------------------------------------------------

-- Lunes de la semana (hora de Bolivia) de un momento dado.
create or replace function private.week_of(p_ts timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', (p_ts at time zone 'America/La_Paz'))::date;
$$;

-- Equipos confirmados por usuario en una semana (cálculo en vivo).
create or replace function private.week_units(p_week date)
returns table (user_id uuid, units integer, rank_position integer)
language sql
stable
security definer
set search_path = ''
as $$
  with basis as (
    select coalesce(private.setting('rankings.week_basis') #>> '{}', 'confirmed_at') as b
  ), per_user as (
    select s.user_id, count(i.id)::int as units
    from public.sales s
    join public.sale_items i on i.sale_id = s.id and not i.voided
    cross join basis
    where s.status = 'confirmado'
      and case when basis.b = 'sale_date'
               then date_trunc('week', s.sale_date)::date
               else private.week_of(coalesce(s.reviewed_at, s.updated_at)) end = p_week
    group by s.user_id
  )
  select user_id, units, (rank() over (order by units desc))::int as rank_position
  from per_user
  where units > 0;
$$;

-- Cierra una semana ya terminada (una sola vez). Devuelve true si la cerró ahora.
create or replace function private.close_week(p_week date)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tie text := coalesce(private.setting('rankings.tie_rule') #>> '{}', 'shared');
begin
  if extract(isodow from p_week) <> 1 then
    raise exception 'La semana debe empezar en lunes' using errcode = 'P0001', hint = 'invalid_week';
  end if;
  if p_week >= private.week_of(now()) then
    raise exception 'La semana todavía no terminó' using errcode = 'P0001', hint = 'week_not_finished';
  end if;
  if exists (select 1 from public.weekly_periods where week_start = p_week) then
    return false;
  end if;

  insert into public.weekly_periods (week_start, week_end, basis, closed_by)
  values (p_week, p_week + 6, coalesce(private.setting('rankings.week_basis') #>> '{}', 'confirmed_at'), (select auth.uid()));

  insert into public.weekly_rankings (week_start, user_id, rank_position, units, is_winner)
  select p_week, w.user_id, w.rank_position, w.units,
         w.rank_position = 1 and (v_tie = 'shared' or (select count(*) from private.week_units(p_week) x where x.rank_position = 1) = 1)
  from private.week_units(p_week) w;

  update public.weekly_periods p
  set participants = (select count(*) from public.weekly_rankings r where r.week_start = p_week),
      total_units = (select coalesce(sum(units), 0) from public.weekly_rankings r where r.week_start = p_week)
  where p.week_start = p_week;
  return true;
end;
$$;

-- Cierra todas las semanas terminadas que falten, desde la primera venta confirmada.
create or replace function private.close_due_weeks()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_first date;
  v_week date;
  v_current date := private.week_of(now());
  v_closed int := 0;
begin
  select least(min(private.week_of(coalesce(reviewed_at, updated_at))), min(date_trunc('week', sale_date)::date))
  into v_first from public.sales where status = 'confirmado';
  if v_first is null then
    return 0;
  end if;
  v_week := greatest(v_first, coalesce((select max(week_start) + 7 from public.weekly_periods), v_first));
  while v_week < v_current loop
    if private.close_week(v_week) then
      v_closed := v_closed + 1;
    end if;
    v_week := v_week + 7;
  end loop;
  return v_closed;
end;
$$;

-- Nombre para mostrar a otros participantes: "Carlos M."
create or replace function private.short_name(p_full_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select initcap(split_part(trim(p_full_name), ' ', 1))
    || case when split_part(trim(p_full_name), ' ', 2) <> ''
            then ' ' || upper(left(split_part(trim(p_full_name), ' ', 2), 1)) || '.' else '' end;
$$;

-- ---------------------------------------------------------------------
-- Consultas para la app
-- Errores (hint): no_permission.
-- ---------------------------------------------------------------------

-- Ranking de una semana (por defecto la actual). Semana cerrada = snapshot;
-- semana en curso = cálculo en vivo. Devuelve el top 50 y siempre la fila propia.
-- Mainter ve nombre completo y código; los demás, nombre abreviado.
create or replace function public.ranking_week(p_week date default null)
returns table (
  week_start date, is_closed boolean, rank_position integer, display_name text, city text,
  member_code text, units integer, is_winner boolean, is_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := private.is_admin();
  v_week date := coalesce(p_week, private.week_of(now()));
  v_closed boolean;
begin
  if not (v_admin or private.has_permission('rankings.view')) then
    raise exception 'Tu tipo de usuario no puede ver rankings' using errcode = '42501', hint = 'no_permission';
  end if;
  v_week := date_trunc('week', v_week)::date;
  v_closed := exists (select 1 from public.weekly_periods wp where wp.week_start = v_week);

  return query
  with rows as (
    select r.user_id, r.rank_position, r.units, r.is_winner
    from public.weekly_rankings r where v_closed and r.week_start = v_week
    union all
    select w.user_id, w.rank_position, w.units, false
    from private.week_units(v_week) w where not v_closed
  )
  select v_week, v_closed, x.rank_position,
         case when v_admin or x.user_id = v_uid then p.full_name else private.short_name(p.full_name) end,
         p.city,
         case when v_admin or x.user_id = v_uid then p.member_code end,
         x.units, x.is_winner, x.user_id = v_uid
  from rows x
  join public.profiles p on p.id = x.user_id
  where x.rank_position <= 50 or x.user_id = v_uid
  order by x.rank_position, p.full_name;
end;
$$;

-- Ganadores de las últimas semanas cerradas (con empate, varias filas por semana).
create or replace function public.weekly_winners(p_limit integer default 12)
returns table (week_start date, week_end date, display_name text, city text, units integer, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := private.is_admin();
begin
  if not (v_admin or private.has_permission('rankings.view')) then
    raise exception 'Tu tipo de usuario no puede ver rankings' using errcode = '42501', hint = 'no_permission';
  end if;
  return query
  select wp.week_start, wp.week_end,
         case when v_admin or r.user_id = v_uid then p.full_name else private.short_name(p.full_name) end,
         p.city, r.units, r.user_id = v_uid
  from (select * from public.weekly_periods order by week_start desc limit least(greatest(coalesce(p_limit, 12), 1), 104)) wp
  left join public.weekly_rankings r on r.week_start = wp.week_start and r.is_winner
  left join public.profiles p on p.id = r.user_id
  order by wp.week_start desc, p.full_name;
end;
$$;

-- Mainter: cerrar ahora las semanas terminadas que falten.
create or replace function public.admin_close_due_weeks()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  if not private.is_admin() then
    raise exception 'Solo Mainter puede cerrar semanas' using errcode = '42501', hint = 'not_admin';
  end if;
  v_n := private.close_due_weeks();
  perform private.log_action('ranking.weeks_closed', 'weekly_periods', null, jsonb_build_object('closed', v_n));
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------
revoke all on public.weekly_periods, public.weekly_rankings from anon;
revoke insert, update, delete, truncate on public.weekly_periods, public.weekly_rankings from authenticated;

revoke all on function private.week_of(timestamptz), private.week_units(date), private.close_week(date),
  private.close_due_weeks(), private.short_name(text) from public, anon, authenticated;
revoke all on function public.ranking_week(date), public.weekly_winners(integer), public.admin_close_due_weeks()
  from public, anon;
grant execute on function public.ranking_week(date), public.weekly_winners(integer), public.admin_close_due_weeks()
  to authenticated;

alter table public.weekly_periods  enable row level security;
alter table public.weekly_rankings enable row level security;
create policy weekly_periods_admin_select on public.weekly_periods for select to authenticated
  using ((select private.is_admin()));
create policy weekly_rankings_select on public.weekly_rankings for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- ---------------------------------------------------------------------
-- Cierre automático: lunes 04:05 UTC = lunes 00:05 en Bolivia.
-- (Si pg_cron no está disponible, Mainter puede cerrar desde el panel.)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if not exists (select 1 from cron.job where jobname = 'gree-close-weekly-ranking') then
      perform cron.schedule('gree-close-weekly-ranking', '5 4 * * 1', 'select private.close_due_weeks()');
    end if;
  end if;
end;
$$;
