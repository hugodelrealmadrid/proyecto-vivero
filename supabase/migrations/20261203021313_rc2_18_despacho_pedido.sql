do $$ begin
if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_17_integracion_mapache' then raise exception 'RC2 cambió o está ocupado'; end if;
end $$;
create function public.despachar_pedido(p_pedido bigint) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare pedido public.pedido%rowtype; entrega_actual public.entrega%rowtype; venta bigint; linea bigint; item record; reserva record;
begin
 select * into pedido from public.pedido where id=p_pedido for update;
 if not found or auth.uid() is null or private.gestiona(pedido.sucursal_id) is not true then
   raise exception 'Despacho no autorizado' using errcode='42501'; end if;
 select venta_id into venta from public.venta_pedido where pedido_id=p_pedido;
 if found then return venta; end if;
 select * into entrega_actual from public.entrega where pedido_id=p_pedido for update;
 if not found or entrega_actual.estado<>'ASIGNADA' or pedido.estado<>'APROBADO' then
   raise exception 'Se requiere un pedido aprobado y una entrega asignada' using errcode='22023'; end if;
 perform e.id from public.existencia e where exists(
  select 1 from public.reserva_stock r join public.detalle_pedido d on d.id=r.detalle_pedido_id
  where d.pedido_id=p_pedido and r.existencia_id=e.id and r.estado='ACTIVA'
 ) order by e.id for update;
 if not exists(select 1 from public.detalle_pedido where pedido_id=p_pedido)
  or exists(select 1 from public.detalle_pedido d where d.pedido_id=p_pedido
   and d.cantidad is distinct from (select sum(r.cantidad-r.utilizada) from public.reserva_stock r
   where r.detalle_pedido_id=d.id and r.estado='ACTIVA' and (r.vencimiento is null or r.vencimiento>now()))) then
   raise exception 'No hay una reserva vigente completa para el pedido' using errcode='22023'; end if;
 insert into public.venta(actor_id,estado) values(auth.uid(),'REGISTRADA') returning id into venta;
 insert into public.venta_pedido(venta_id,pedido_id) values(venta,p_pedido);
 for item in select * from public.detalle_pedido where pedido_id=p_pedido order by id loop
  insert into public.detalle_venta(venta_id,producto_id,cantidad,precio_unitario)
  values(venta,item.producto_id,item.cantidad,item.precio_unitario) returning id into linea;
  for reserva in select * from public.reserva_stock where detalle_pedido_id=item.id and estado='ACTIVA'
    and cantidad>utilizada and (vencimiento is null or vencimiento>now()) order by existencia_id,id for update loop
    update public.reserva_stock set utilizada=cantidad,estado='CONSUMIDA' where id=reserva.id;
    insert into public.movimiento_stock(tipo,cantidad,actor_id,existencia_id,detalle_venta_id,reserva_id)
    values('SALIDA',-(reserva.cantidad-reserva.utilizada),auth.uid(),reserva.existencia_id,linea,null);
  end loop;
 end loop;
 update public.entrega set estado='EN_CAMINO' where id=entrega_actual.id;
 return venta;
end $$;
revoke execute on function public.despachar_pedido(bigint) from public,anon,authenticated;
grant execute on function public.despachar_pedido(bigint) to authenticated;
