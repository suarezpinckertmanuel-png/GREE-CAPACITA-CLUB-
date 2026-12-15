-- Fase 9: las descripciones del historial de puntos usaban formato de números en
-- inglés ("84000 BTU", "+10.00%"). Ahora usan el formato boliviano
-- ("84.000 BTU", "+10%", "1,5"). No borra nada: solo reemplaza funciones.
-- Los movimientos ya registrados conservan su texto original.

create or replace function private.fmt_num(p numeric)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric := trim_scale(p);
  v_int text;
  v_frac text;
begin
  if v is null then
    return '';
  end if;
  v_int := regexp_replace(trunc(abs(v))::text, '(\d)(?=(\d{3})+$)', '\1.', 'g');
  v_frac := split_part(abs(v)::text, '.', 2);
  return case when v < 0 then '-' else '' end
    || v_int
    || case when v_frac <> '' then ',' || v_frac else '' end;
end;
$$;

revoke all on function private.fmt_num(numeric) from public;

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
    format('Venta confirmada: %s equipo(s), %s BTU × %s', r ->> 'units',
      private.fmt_num((r ->> 'btu')::numeric), private.fmt_num((r ->> 'multiplier')::numeric)), r);
  perform private.add_points(v_sale.user_id, (r ->> 'volume_bonus')::numeric, 'volume_bonus',
    'sale_volume:' || p_sale_id, 'sale', p_sale_id,
    format('Bonificación por volumen (+%s%%)', private.fmt_num(round((r ->> 'volume_pct')::numeric * 100, 2))), r);
  perform private.add_points(v_sale.user_id, (r ->> 'excess_points')::numeric, 'volume_bonus',
    'sale_excess:' || p_sale_id, 'sale', p_sale_id,
    format('Equipos excedentes: %s equipo(s) sobre el máximo de sellos', r ->> 'excess_units'), r);
  perform private.add_stamps(v_sale.user_id, (r ->> 'stamps')::int, 'sale', 'sale:' || p_sale_id,
    'sale', p_sale_id, format('Venta confirmada: %s equipo(s)', r ->> 'units'));
end;
$$;
