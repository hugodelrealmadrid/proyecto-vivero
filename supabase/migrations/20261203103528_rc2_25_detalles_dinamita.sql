do $$ begin if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or
(select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_24_casos_uso_dinamita'
then raise exception 'RC2 cambió o está ocupado'; end if; end $$;
create or replace function public.dinamita_historial_ventas() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
select coalesce(jsonb_agg(to_jsonb(x) order by fecha desc,id desc),'[]'::jsonb) from (
 select v.id,v.fecha,v.estado,s.id sucursal_id,s.nombre sucursal, vp.pedido_id,
 case when vd.venta_id is not null then 'Mostrador' else 'Pedido' end origen,
 coalesce(t.total,0) total, coalesce(btrim(concat_ws(' ',pe.nombres,pe.apellidos)), '') cliente,
 coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'producto',pr.nombre,'cantidad',d.cantidad,'precio',d.precio_unitario,'salidas',
  coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'lote',ex.codigo,'cantidad',-m.cantidad) order by m.id)
  from public.movimiento_stock m join public.existencia ex on ex.id=m.existencia_id where m.detalle_venta_id=d.id and m.tipo='SALIDA'),'[]'::jsonb)) order by d.id)
  from public.detalle_venta d join public.producto pr on pr.id=d.producto_id where d.venta_id=v.id),'[]'::jsonb) detalle
 from public.venta v left join public.venta_directa vd on vd.venta_id=v.id
 left join public.venta_pedido vp on vp.venta_id=v.id left join public.pedido p on p.id=vp.pedido_id
 join public.sucursal s on s.id=coalesce(vd.sucursal_id,p.sucursal_id)
 left join public.cliente c on c.id=coalesce(vd.cliente_id,p.cliente_id) left join public.persona pe on pe.id=c.persona_id
 left join public.v_total_venta t on t.venta_id=v.id
 where auth.uid() is not null and (private.gestiona(s.id) or (private.rol('CLIENTE') and c.id=private.cliente()))
) x
$$;


create or replace function public.dinamita_pedidos() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb) from (
 select p.id,p.estado,p.sucursal_id,s.nombre sucursal,p.fecha,t.total,e.id entrega_id,e.estado entrega_estado,
 vp.venta_id,v.estado venta_estado,
 coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'producto',pr.nombre,'cantidad',d.cantidad,'precio',d.precio_unitario,
 'reservas',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'lote',ex.codigo,'estado',r.estado,'cantidad',r.cantidad) order by r.id)
 from public.reserva_stock r join public.existencia ex on ex.id=r.existencia_id where r.detalle_pedido_id=d.id),'[]'::jsonb)
 ) order by d.id) from public.detalle_pedido d join public.producto pr on pr.id=d.producto_id where d.pedido_id=p.id),'[]'::jsonb) detalle
 from public.pedido p join public.sucursal s on s.id=p.sucursal_id
 left join public.v_total_pedido t on t.pedido_id=p.id left join public.entrega e on e.pedido_id=p.id
 left join public.venta_pedido vp on vp.pedido_id=p.id left join public.venta v on v.id=vp.venta_id
 where auth.uid() is not null and (private.gestiona(p.sucursal_id) or (private.rol('CLIENTE') and p.cliente_id=private.cliente()))
 ) x
$$;
