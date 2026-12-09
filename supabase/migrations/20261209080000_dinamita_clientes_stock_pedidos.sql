-- Dinamita: identificadores únicos de clientes y disponibilidad visible antes del pedido.
do $$ begin
  if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) then
    raise exception 'La base está ocupada con otra migración';
  end if;
  if to_regprocedure('public.dinamita_guardar_cliente(bigint,text,text,text,text,text)') is null or
     to_regprocedure('public.dinamita_crear_pedido(bigint,jsonb,uuid)') is null then
    raise exception 'Falta aplicar la integración Dinamita previa';
  end if;
end $$;

create or replace function public.dinamita_guardar_cliente(
  p_cliente bigint, p_nombres text, p_apellidos text, p_ci_nit text, p_telefono text, p_correo text
) returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare
  persona_actual bigint;
  resultado bigint;
  documento text := nullif(regexp_replace(lower(coalesce(p_ci_nit,'')), '[^[:alnum:]]', '', 'g'), '');
  correo_actual text := nullif(lower(btrim(p_correo)), '');
begin
  if not private.dinamita_operador() then raise exception 'Gestión de clientes no autorizada' using errcode='42501'; end if;
  if nullif(btrim(p_nombres),'') is null or
    (correo_actual is not null and correo_actual !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
  then raise exception 'Indica un nombre y un correo válido si corresponde' using errcode='22023'; end if;
  if p_cliente is null and documento is null and correo_actual is null then
    raise exception 'Indica CI/NIT o correo para identificar al cliente' using errcode='22023';
  end if;
  -- Serializa las altas y ediciones para que dos solicitudes simultáneas no creen el mismo cliente.
  perform pg_advisory_xact_lock(hashtext('dinamita-clientes-unicos'));
  if exists (
    select 1 from public.cliente c join public.persona p on p.id=c.persona_id
    where c.id is distinct from p_cliente and (
      (documento is not null and regexp_replace(lower(coalesce(c.ci_nit,'')), '[^[:alnum:]]', '', 'g') = documento)
      or (correo_actual is not null and lower(btrim(p.correo)) = correo_actual)
    )
  ) then raise exception 'Ya existe un cliente con ese CI/NIT o correo' using errcode='23505'; end if;
  if p_cliente is null then
    insert into public.persona(nombres,apellidos,telefono,correo)
      values(btrim(p_nombres),nullif(btrim(p_apellidos),''),nullif(btrim(p_telefono),''),correo_actual)
      returning id into persona_actual;
    insert into public.cliente(persona_id,ci_nit)
      values(persona_actual,nullif(btrim(p_ci_nit),'')) returning id into resultado;
  else
    select persona_id into persona_actual from public.cliente where id=p_cliente for update;
    if not found then raise exception 'Cliente inexistente' using errcode='22023'; end if;
    update public.persona set nombres=btrim(p_nombres),apellidos=nullif(btrim(p_apellidos),''),
      telefono=nullif(btrim(p_telefono),''),correo=correo_actual where id=persona_actual;
    update public.cliente set ci_nit=nullif(btrim(p_ci_nit),'') where id=p_cliente;
    resultado:=p_cliente;
  end if;
  return resultado;
end $$;

create or replace function public.dinamita_stock_cliente() returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.sucursal_id,x.producto_id),'[]'::jsonb)
  from (
    select s.sucursal_id, s.producto_id,
      greatest(0, floor(least(coalesce(v.disponible,0),coalesce(lotes.disponible,0)) - coalesce((
        select sum(d.cantidad) from public.detalle_pedido d
        join public.pedido pe on pe.id=d.pedido_id
        where pe.sucursal_id=s.sucursal_id and d.producto_id=s.producto_id
          and pe.estado='PENDIENTE'
      ),0)))::integer disponible
    from public.stock s join public.v_stock v on v.id=s.id
    join public.producto p on p.id=s.producto_id
    join public.sucursal su on su.id=s.sucursal_id
    left join lateral (
      select sum(greatest(0,private.saldo(e.id) - coalesce((
        select sum(r.cantidad-r.utilizada) from public.reserva_stock r
        where r.existencia_id=e.id and r.estado='ACTIVA'
          and (r.vencimiento is null or r.vencimiento>now())
      ),0))) disponible
      from public.existencia e join public.planta_lote l on l.existencia_id=e.id
      where e.stock_id=s.id and l.estado='SALUDABLE'
    ) lotes on true
    where auth.uid() is not null and private.rol('CLIENTE') and p.tipo='PLANTA'
      and p.estado='ACTIVO' and su.estado='ACTIVA'
  ) x
$$;

create or replace function public.dinamita_crear_pedido(p_sucursal bigint,p_items jsonb,p_clave uuid)
returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=auth.uid(); previo private.solicitud_pedido_demo%rowtype;
  pedido bigint; item record; disponible numeric;
begin
  if actor is null or private.rol('CLIENTE') is not true then
    raise exception 'Solo un cliente puede registrar un pedido' using errcode='42501'; end if;
  if p_clave is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Indica las plantas y cantidades del pedido' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('pedido:'||actor::text||':'||p_clave::text,0));
  select * into previo from private.solicitud_pedido_demo where actor_id=actor and clave=p_clave;
  if found then
    if (previo.sucursal_id,previo.items) is distinct from (p_sucursal,p_items) then
      raise exception 'La clave corresponde a otro pedido' using errcode='22023'; end if;
    return previo.pedido_id;
  end if;
  for item in select i.producto_id, sum(i.cantidad) cantidad
    from jsonb_to_recordset(p_items) i(producto_id bigint,cantidad numeric)
    group by i.producto_id order by i.producto_id loop
    if item.producto_id is null or item.cantidad is null or item.cantidad < 1 or item.cantidad <> trunc(item.cantidad) then
      raise exception 'Cantidad de plantas inválida' using errcode='22023'; end if;
    -- El mismo bloqueo para todos los pedidos de una planta evita sobreventa entre clientes.
    perform pg_advisory_xact_lock(hashtextextended('pedido-stock:'||p_sucursal::text||':'||item.producto_id::text,0));
    select sc.disponible into disponible
      from jsonb_to_recordset(public.dinamita_stock_cliente()) sc(sucursal_id bigint,producto_id bigint,disponible numeric)
      where sc.sucursal_id=p_sucursal and sc.producto_id=item.producto_id;
    if disponible is null or item.cantidad > disponible then
      raise exception 'Stock insuficiente: quedan % unidades disponibles',coalesce(disponible,0) using errcode='22023'; end if;
  end loop;
  pedido:=public.crear_pedido(p_sucursal,p_items);
  insert into private.solicitud_pedido_demo values(actor,p_clave,p_sucursal,p_items,pedido);
  return pedido;
end $$;

revoke execute on function public.dinamita_stock_cliente() from public,anon,authenticated;
grant execute on function public.dinamita_stock_cliente() to authenticated;
