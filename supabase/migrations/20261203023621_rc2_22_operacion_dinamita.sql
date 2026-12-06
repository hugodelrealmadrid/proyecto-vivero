do $$ begin if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_21_asignar_entrega' then raise exception 'RC2 cambió o está ocupado'; end if; end $$;
create table private.devolucion_despacho (
 venta_id bigint primary key references public.venta(id),
 actor_id uuid not null references public.perfil(id),
 motivo text not null check (btrim(motivo)<>''),
 fecha timestamptz not null default now()
);
create table private.detalle_devolucion_despacho (
 venta_id bigint not null references private.devolucion_despacho(venta_id),
 salida_id bigint primary key references public.movimiento_stock(id),
 entrada_id bigint unique not null references public.movimiento_stock(id)
);
alter table private.devolucion_despacho enable row level security;
alter table private.detalle_devolucion_despacho enable row level security;
revoke all on private.devolucion_despacho,private.detalle_devolucion_despacho from public,anon,authenticated;

create function public.confirmar_devolucion(p_pedido bigint,p_motivo text) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare ped public.pedido%rowtype; ent public.entrega%rowtype; ven bigint; previo text; mov record; retorno bigint;
begin
 select * into ped from public.pedido where id=p_pedido for update;
 if not found or auth.uid() is null or private.gestiona(ped.sucursal_id) is not true then raise exception 'Devolución no autorizada' using errcode='42501'; end if;
 if nullif(btrim(p_motivo),'') is null then raise exception 'Indica el motivo de la devolución' using errcode='22023'; end if;
 select venta_id into ven from public.venta_pedido where pedido_id=p_pedido;
 select motivo into previo from private.devolucion_despacho where venta_id=ven;
 if found then
  if previo is distinct from btrim(p_motivo) then raise exception 'La devolución ya fue registrada' using errcode='22023'; end if;
  return ven;
 end if;
 select * into ent from public.entrega where pedido_id=p_pedido for update;
 if not found or ent.estado<>'EN_CAMINO' or ped.estado<>'APROBADO' or ven is null then raise exception 'Solo se puede devolver un despacho en camino' using errcode='22023'; end if;
 perform e.id from public.existencia e where exists(select 1 from public.movimiento_stock m join public.detalle_venta d on d.id=m.detalle_venta_id
  where d.venta_id=ven and m.tipo='SALIDA' and m.existencia_id=e.id) order by e.id for update;
 if not found then raise exception 'El despacho carece de movimientos de salida' using errcode='22023'; end if;
 insert into private.devolucion_despacho(venta_id,actor_id,motivo) values(ven,auth.uid(),btrim(p_motivo));
 for mov in select m.id,m.cantidad,m.existencia_id from public.movimiento_stock m join public.detalle_venta d on d.id=m.detalle_venta_id
   where d.venta_id=ven and m.tipo='SALIDA' order by m.existencia_id,m.id loop
  insert into public.movimiento_stock(tipo,cantidad,actor_id,existencia_id,referencia)
  values('AJUSTE',-mov.cantidad,auth.uid(),mov.existencia_id,format('Devolución del despacho de venta %s',ven)) returning id into retorno;
  insert into private.detalle_devolucion_despacho values(ven,mov.id,retorno);
 end loop;
 update public.venta set estado='ANULADA' where id=ven;
 update public.entrega set estado='CANCELADA' where id=ent.id;
 update public.pedido set estado='CANCELADO',motivo_cancelacion=btrim(p_motivo) where id=p_pedido;
 return ven;
end $$;

create function public.dinamita_pedidos() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb) from (
  select p.id,p.estado,p.sucursal_id,s.nombre sucursal,p.fecha,t.total,e.id entrega_id,e.estado entrega_estado, vp.venta_id,v.estado venta_estado
  from public.pedido p join public.sucursal s on s.id=p.sucursal_id
  left join public.v_total_pedido t on t.pedido_id=p.id left join public.entrega e on e.pedido_id=p.id
  left join public.venta_pedido vp on vp.pedido_id=p.id left join public.venta v on v.id=vp.venta_id
  where auth.uid() is not null and (private.gestiona(p.sucursal_id) or (private.rol('CLIENTE') and p.cliente_id=private.cliente()))
 ) x
$$;

create function public.dinamita_recursos(p_sucursal bigint) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null or private.gestiona(p_sucursal) is not true then raise exception 'Recursos fuera de tu sucursal' using errcode='42501'; end if;
 return jsonb_build_object(
 'vehiculos',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'nombre',v.placa) order by v.placa) from public.vehiculo v where v.sucursal_id=p_sucursal and v.estado='ACTIVO'),'[]'::jsonb),
 'conductores',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'nombre',x.nombre) order by x.nombre) from (
  select distinct e.id,btrim(pe.nombres||' '||coalesce(pe.apellidos,'')) nombre
  from public.empleado e join public.persona pe on pe.id=e.persona_id
  join public.asignacion_personal a on a.empleado_id=e.id join public.perfil f on f.persona_id=e.persona_id
  join public.perfil_rol pr on pr.perfil_id=f.id join public.rol r on r.id=pr.rol_id
  where r.nombre='CONDUCTOR' and f.estado='ACTIVO' and e.estado='ACTIVO' and a.sucursal_id=p_sucursal
   and a.desde<=now() and (a.hasta is null or a.hasta>now())
 ) x),'[]'::jsonb));
end $$;
revoke execute on function public.confirmar_devolucion(bigint,text),public.dinamita_pedidos(),public.dinamita_recursos(bigint) from public,anon,authenticated;
grant execute on function public.confirmar_devolucion(bigint,text),public.dinamita_pedidos(),public.dinamita_recursos(bigint) to authenticated;
create table private.solicitud_pedido_demo(
 actor_id uuid not null references public.perfil(id), clave uuid not null, sucursal_id bigint not null references public.sucursal(id),
 items jsonb not null, pedido_id bigint unique not null references public.pedido(id), primary key(actor_id,clave)
);
alter table private.solicitud_pedido_demo enable row level security;
revoke all on private.solicitud_pedido_demo from public,anon,authenticated;
create function public.dinamita_crear_pedido(p_sucursal bigint,p_items jsonb,p_clave uuid) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); previo private.solicitud_pedido_demo%rowtype; pedido bigint;
begin
 if actor is null or private.rol('CLIENTE') is not true then raise exception 'Solo un cliente puede registrar un pedido' using errcode='42501'; end if;
 if p_clave is null then raise exception 'Falta la clave del pedido' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('pedido:'||actor::text||':'||p_clave::text,0));
 select * into previo from private.solicitud_pedido_demo where actor_id=actor and clave=p_clave;
 if found then
  if (previo.sucursal_id,previo.items) is distinct from (p_sucursal,p_items) then raise exception 'La clave corresponde a otro pedido' using errcode='22023'; end if;
  return previo.pedido_id;
 end if;
 pedido:=public.crear_pedido(p_sucursal,p_items);
 insert into private.solicitud_pedido_demo values(actor,p_clave,p_sucursal,p_items,pedido);
 return pedido;
end $$;
revoke execute on function public.dinamita_crear_pedido(bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.dinamita_crear_pedido(bigint,jsonb,uuid) to authenticated;
