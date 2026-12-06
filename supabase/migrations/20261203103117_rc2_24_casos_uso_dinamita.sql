do $$ begin
if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or
(select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_23_cancelar_antes_despacho'
then raise exception 'RC2 cambió o está ocupado'; end if;
end $$;

create function private.dinamita_operador() returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select auth.uid() is not null and (private.admin() or
 (private.rol('SUPERVISOR') and exists(select 1 from public.sucursal s where private.sucursal(s.id))))
$$;

create function public.dinamita_clientes() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not private.dinamita_operador() then raise exception 'Consulta de clientes no autorizada' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by nombres,apellidos,id),'[]'::jsonb) from (
 select c.id,c.ci_nit,p.nombres,p.apellidos,p.telefono,p.correo from public.cliente c join public.persona p on p.id=c.persona_id
 ) x);
end $$;

create function public.dinamita_guardar_cliente(p_cliente bigint,p_nombres text,p_apellidos text,p_ci_nit text,p_telefono text,p_correo text)
returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare persona_actual bigint; resultado bigint;
begin
 if not private.dinamita_operador() then raise exception 'Gestión de clientes no autorizada' using errcode='42501'; end if;
 if nullif(btrim(p_nombres),'') is null or (nullif(btrim(p_correo),'') is not null and btrim(p_correo) !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') then
 raise exception 'Indica un nombre y un correo válido si corresponde' using errcode='22023'; end if;
 if p_cliente is null then
  insert into public.persona(nombres,apellidos,telefono,correo)
  values(btrim(p_nombres),nullif(btrim(p_apellidos),''),nullif(btrim(p_telefono),''),nullif(lower(btrim(p_correo)),'')) returning id into persona_actual;
  insert into public.cliente(persona_id,ci_nit) values(persona_actual,nullif(btrim(p_ci_nit),'')) returning id into resultado;
 else
  select persona_id into persona_actual from public.cliente where id=p_cliente for update;
  if not found then raise exception 'Cliente inexistente' using errcode='22023'; end if;
  update public.persona set nombres=btrim(p_nombres),apellidos=nullif(btrim(p_apellidos),''),
   telefono=nullif(btrim(p_telefono),''),correo=nullif(lower(btrim(p_correo)),'') where id=persona_actual;
  update public.cliente set ci_nit=nullif(btrim(p_ci_nit),'') where id=p_cliente;
  resultado:=p_cliente;
 end if;
 return resultado;
end $$;

create table private.dinamita_clave_venta (
 actor uuid not null references public.perfil(id), clave uuid not null, carga jsonb not null,
 venta_id bigint not null unique references public.venta(id), primary key(actor,clave)
);
alter table private.dinamita_clave_venta enable row level security;
revoke all on private.dinamita_clave_venta from public,anon,authenticated;

create function public.dinamita_existencias_venta(p_sucursal bigint) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null or private.gestiona(p_sucursal) is not true then raise exception 'Sucursal no autorizada' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by nombre,codigo),'[]'::jsonb) from (
 select e.id,p.nombre,e.codigo,p.precio,private.saldo(e.id) disponible
 from public.existencia e join public.stock s on s.id=e.stock_id join public.producto p on p.id=s.producto_id
 join public.planta_lote l on l.existencia_id=e.id
 where s.sucursal_id=p_sucursal and p.estado='ACTIVO' and l.estado='SALUDABLE' and private.saldo(e.id)>0
 ) x);
end $$;

create function public.dinamita_venta_directa(p_sucursal bigint,p_cliente bigint,p_items jsonb,p_clave uuid) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare actor_actual uuid:=auth.uid(); anterior private.dinamita_clave_venta%rowtype;
 carga_actual jsonb:=jsonb_build_array(p_sucursal,p_cliente,p_items); venta_actual bigint; linea bigint; item record;
begin
 if actor_actual is null or private.gestiona(p_sucursal) is not true then raise exception 'Venta no autorizada' using errcode='42501'; end if;
 if p_clave is null or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Indica las líneas de la venta' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'La venta requiere entre 1 y 100 líneas' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('venta-directa:'||actor_actual::text||':'||p_clave::text,0));
 select * into anterior from private.dinamita_clave_venta where actor=actor_actual and clave=p_clave;
 if found then
  if anterior.carga is distinct from carga_actual then raise exception 'La clave corresponde a otra venta' using errcode='22023'; end if;
  return anterior.venta_id;
 end if;
 if not exists(select 1 from public.sucursal where id=p_sucursal and estado='ACTIVA') or
 (p_cliente is not null and not exists(select 1 from public.cliente where id=p_cliente))
 then raise exception 'Sucursal inactiva o cliente inexistente' using errcode='22023'; end if;
 perform e.id from public.existencia e join jsonb_to_recordset(p_items) i(existencia_id bigint) on i.existencia_id=e.id order by e.id for update of e;
 if exists(
 select 1 from jsonb_to_recordset(p_items) i(existencia_id bigint,cantidad numeric)
 left join public.existencia e on e.id=i.existencia_id left join public.stock s on s.id=e.stock_id
 left join public.producto p on p.id=s.producto_id left join public.planta_lote l on l.existencia_id=e.id
 where s.sucursal_id is distinct from p_sucursal or p.estado is distinct from 'ACTIVO'
 or l.estado is distinct from 'SALUDABLE' or i.cantidad is null or i.cantidad<=0
 or i.cantidad::text in ('NaN','Infinity','-Infinity') or i.cantidad<>trunc(i.cantidad))
 then raise exception 'Existencia o cantidad inválida' using errcode='22023'; end if;
 insert into public.venta(actor_id,estado) values(actor_actual,'REGISTRADA') returning id into venta_actual;
 insert into public.venta_directa(venta_id,cliente_id,sucursal_id) values(venta_actual,p_cliente,p_sucursal);
 for item in select e.id,sum(i.cantidad) cantidad,p.id producto_id,p.precio
 from jsonb_to_recordset(p_items) i(existencia_id bigint,cantidad numeric) join public.existencia e on e.id=i.existencia_id
 join public.stock s on s.id=e.stock_id join public.producto p on p.id=s.producto_id group by e.id,p.id,p.precio order by e.id loop
  insert into public.detalle_venta(venta_id,producto_id,cantidad,precio_unitario)
  values(venta_actual,item.producto_id,item.cantidad,item.precio) returning id into linea;
  insert into public.movimiento_stock(tipo,cantidad,actor_id,existencia_id,detalle_venta_id)
  values('SALIDA',-item.cantidad,actor_actual,item.id,linea);
 end loop;
 insert into private.dinamita_clave_venta values(actor_actual,p_clave,carga_actual,venta_actual);
 return venta_actual;
end $$;

create function public.dinamita_historial_ventas() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
select coalesce(jsonb_agg(to_jsonb(x) order by fecha desc,id desc),'[]'::jsonb) from (
 select v.id,v.fecha,v.estado,s.id sucursal_id,s.nombre sucursal, vp.pedido_id,
 case when vd.venta_id is not null then 'Mostrador' else 'Pedido' end origen,
 coalesce(t.total,0) total, coalesce(btrim(concat_ws(' ',pe.nombres,pe.apellidos)), '') cliente,
 coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'producto',pr.nombre,'cantidad',d.cantidad,'precio',d.precio_unitario) order by d.id)
  from public.detalle_venta d join public.producto pr on pr.id=d.producto_id where d.venta_id=v.id),'[]'::jsonb) detalle
 from public.venta v left join public.venta_directa vd on vd.venta_id=v.id
 left join public.venta_pedido vp on vp.venta_id=v.id left join public.pedido p on p.id=vp.pedido_id
 join public.sucursal s on s.id=coalesce(vd.sucursal_id,p.sucursal_id)
 left join public.cliente c on c.id=coalesce(vd.cliente_id,p.cliente_id) left join public.persona pe on pe.id=c.persona_id
 left join public.v_total_venta t on t.venta_id=v.id
 where auth.uid() is not null and (private.gestiona(s.id) or (private.rol('CLIENTE') and c.id=private.cliente()))
) x
$$;

create function public.dinamita_reporte_entregas() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
select coalesce(jsonb_agg(to_jsonb(x) order by fecha desc,id desc),'[]'::jsonb) from (
 select e.id,e.pedido_id,p.sucursal_id,s.nombre sucursal,e.estado,e.fecha_programada fecha,e.fecha_recepcion,
 v.placa,btrim(concat_ws(' ',pe.nombres,pe.apellidos)) conductor,
 (select count(*) from public.incidencia i where i.entrega_id=e.id) incidencias
 from public.entrega e join public.pedido p on p.id=e.pedido_id join public.sucursal s on s.id=p.sucursal_id
 left join public.vehiculo v on v.id=e.vehiculo_id left join public.empleado em on em.id=e.conductor_id
 left join public.persona pe on pe.id=em.persona_id
 where auth.uid() is not null and private.gestiona(p.sucursal_id)
) x
$$;

create function public.dinamita_incidencias() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
select coalesce(jsonb_agg(to_jsonb(x) order by fecha desc,id desc),'[]'::jsonb) from (
 select i.id,i.entrega_id,e.pedido_id,i.motivo,i.fecha,i.actor_id,btrim(concat_ws(' ',pe.nombres,pe.apellidos)) responsable
 from public.incidencia i join public.entrega e on e.id=i.entrega_id join public.pedido p on p.id=e.pedido_id
 left join public.perfil f on f.id=i.actor_id left join public.persona pe on pe.id=f.persona_id
 where auth.uid() is not null and (private.gestiona(p.sucursal_id) or (private.rol('CONDUCTOR') and e.conductor_id=private.empleado()))
) x
$$;

create function public.dinamita_registrar_incidencia(p_entrega bigint,p_motivo text) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare e public.entrega%rowtype; resultado bigint;
begin
 select * into e from public.entrega where id=p_entrega for update;
 if not found or auth.uid() is null or private.rol('CONDUCTOR') is not true
 or e.conductor_id is distinct from private.empleado() or e.conductor_id is null then
 raise exception 'Entrega fuera de tu asignación' using errcode='42501'; end if;
 if e.estado not in ('ASIGNADA','EN_CAMINO') or nullif(btrim(p_motivo),'') is null or length(p_motivo)>500 then
 raise exception 'Indica un motivo de hasta 500 caracteres para una entrega activa' using errcode='22023'; end if;
 insert into public.incidencia(entrega_id,motivo,actor_id) values(p_entrega,btrim(p_motivo),auth.uid()) returning id into resultado;
 return resultado;
end $$;
revoke execute on function private.dinamita_operador() from public,anon,authenticated;

revoke execute on function public.dinamita_clientes(),public.dinamita_guardar_cliente(bigint,text,text,text,text,text),public.dinamita_existencias_venta(bigint),public.dinamita_venta_directa(bigint,bigint,jsonb,uuid),public.dinamita_historial_ventas(),public.dinamita_reporte_entregas(),public.dinamita_incidencias(),public.dinamita_registrar_incidencia(bigint,text) from public,anon,authenticated;
grant execute on function public.dinamita_clientes(),public.dinamita_guardar_cliente(bigint,text,text,text,text,text),public.dinamita_existencias_venta(bigint),public.dinamita_venta_directa(bigint,bigint,jsonb,uuid),public.dinamita_historial_ventas(),public.dinamita_reporte_entregas(),public.dinamita_incidencias(),public.dinamita_registrar_incidencia(bigint,text) to authenticated;
create or replace function public.despachar_pedido(p_pedido bigint) returns bigint
language plpgsql security definer set search_path=pg_catalog as $$
declare pedido public.pedido%rowtype; entrega_actual public.entrega%rowtype; venta bigint; linea bigint; item record; reserva record;
begin
 select * into pedido from public.pedido where id=p_pedido for update;
 if not found or auth.uid() is null or not (
   private.gestiona(pedido.sucursal_id) is true or (private.rol('CONDUCTOR') and exists(
    select 1 from public.entrega e where e.pedido_id=p_pedido and e.conductor_id=private.empleado()
   )) is true
 ) then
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
