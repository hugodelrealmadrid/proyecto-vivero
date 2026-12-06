do $$ begin if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_19_conductor_recepcion' then raise exception 'RC2 cambió o está ocupado'; end if; end $$;
create function public.resumen_administracion(p_dias integer) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare desde date;
begin
 if auth.uid() is null or private.admin() is not true then raise exception 'Resumen reservado para administración' using errcode='42501'; end if;
 if p_dias is null or p_dias not in (7,30,90) then raise exception 'Período inválido' using errcode='22023'; end if;
 desde:=(now() at time zone 'America/La_Paz')::date-p_dias+1;
 return (
 with ventas as (
  select (v.fecha at time zone 'America/La_Paz')::date dia,sum(t.total) value from public.venta v
  join public.v_total_venta t on t.venta_id=v.id where v.estado='REGISTRADA' and v.fecha>=desde::timestamp at time zone 'America/La_Paz' group by 1
 ), compras as (
  select (c.fecha at time zone 'America/La_Paz')::date dia,sum(t.total) value from public.compra c
  join public.v_total_compra t on t.compra_id=c.id where c.estado='REGISTRADA' and c.fecha>=desde::timestamp at time zone 'America/La_Paz' group by 1
 ), plantas as (
  select l.especie label,sum(s.cantidad) value from public.v_stock s join public.planta l on l.producto_id=s.producto_id group by 1
 ), estados as (
  select estado::text label,count(*) value from public.tarea group by estado
 )
 select jsonb_build_object(
  'summary',jsonb_build_object('sales',coalesce((select sum(value) from ventas),0),
   'pendingOrders',(select count(*) from public.pedido where estado='PENDIENTE'),
   'plants',coalesce((select sum(value) from plantas),0)),
  'accounts',(select count(*) from public.perfil),
  'sales',coalesce((select jsonb_agg(jsonb_build_object('label',to_char(dia,'DD/MM'),'value',value) order by dia) from ventas),'[]'::jsonb),
  'purchases',coalesce((select jsonb_agg(jsonb_build_object('label',to_char(dia,'DD/MM'),'value',value) order by dia) from compras),'[]'::jsonb),
  'stock',coalesce((select jsonb_agg(to_jsonb(plantas) order by label) from plantas),'[]'::jsonb),
  'tasks',coalesce((select jsonb_agg(to_jsonb(estados) order by label) from estados),'[]'::jsonb)
 ));
end $$;
revoke execute on function public.resumen_administracion(integer) from public,anon,authenticated;
grant execute on function public.resumen_administracion(integer) to authenticated;
