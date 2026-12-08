-- =====================================================================================
--  BORRADOR rc2_28 · Grupo Friends · UC6.2 y UC6.6 (parte de José)
-- =====================================================================================
--  Para que Franz lo revise y lo aplique (después de rc2_26_friends y rc2_27_friends_consumo_e_imagenes). No está en
--  supabase/migrations a propósito: no debe aplicarse solo.
--
--  Columnas, restricciones y triggers leídos de vivero-db (solo lectura, 06/12/2026).
--  Probado en una base local de réplica (PGlite), no en vivero-db.
--
--  OJO, FRANZ: toca dos objetos compartidos con otros módulos (sección 1):
--    · reserva_stock gana la columna asignacion_paquete_id y su regla pasa a exigir
--      exactamente uno entre detalle_pedido_id, tarea_id y asignacion_paquete_id.
--    · private.reserva_guard() se reemplaza: igual que hoy más la sucursal del paquete.
--
--  Cómo se guarda cada dato de la pantalla:
--    cliente           → proyecto_directo / proyecto_solicitud del proyecto asignado
--                        (si no se elige proyecto, se crea uno directo para el cliente)
--    fecha del evento  → asignacion_paquete.fecha
--    ubicación         → asignacion_paquete.condiciones
--    cotización        → cotizacion + detalle_cotizacion (BORRADOR = pendiente de envío)
--    evidencia         → registro_modificacion.cambios
-- =====================================================================================

do $$ begin
if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or
(select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_26_friends'
then raise exception 'RC2 cambió o está ocupado'; end if;
end $$;

-- -------------------------------------------------------------------------------------
--  1. Reservas de materiales para un paquete asignado (objetos compartidos)
-- -------------------------------------------------------------------------------------
alter table public.reserva_stock add column asignacion_paquete_id bigint references public.asignacion_paquete(id);
create index reserva_stock_asignacion_paquete_id_idx on public.reserva_stock (asignacion_paquete_id);
alter table public.reserva_stock drop constraint reserva_stock_check;
alter table public.reserva_stock add constraint reserva_stock_check
  check (num_nonnulls(detalle_pedido_id, tarea_id, asignacion_paquete_id) = 1);

create or replace function private.reserva_guard() returns trigger
language plpgsql security definer set search_path to 'pg_catalog' as $$
declare s bigint; p bigint; k text; anterior numeric := 0; nuevo numeric := 0;
begin
  if tg_op = 'DELETE' then raise exception 'Liberar, no borrar'; end if;
  if tg_op = 'UPDATE' then
    if new.existencia_id <> old.existencia_id or new.cantidad <> old.cantidad
       or new.detalle_pedido_id is distinct from old.detalle_pedido_id or new.tarea_id is distinct from old.tarea_id
       or new.asignacion_paquete_id is distinct from old.asignacion_paquete_id
       or old.estado <> 'ACTIVA' or new.utilizada < old.utilizada then
      raise exception 'Reserva inmutable';
    end if;
    if old.estado = 'ACTIVA' then anterior := old.cantidad - old.utilizada; end if;
  end if;
  perform 1 from public.existencia where id = new.existencia_id for update;
  select st.sucursal_id, st.producto_id, pr.tipo into s, p, k
    from public.existencia e join public.stock st on st.id = e.stock_id join public.producto pr on pr.id = st.producto_id
   where e.id = new.existencia_id;
  if k = 'PLANTA' and (new.cantidad <> trunc(new.cantidad) or new.utilizada <> trunc(new.utilizada)) then
    raise exception 'Cantidad fraccionaria';
  end if;
  if new.detalle_pedido_id is not null and not exists (select 1 from public.detalle_pedido d join public.pedido q on q.id = d.pedido_id
        where d.id = new.detalle_pedido_id and d.producto_id = p and q.sucursal_id = s) then
    raise exception 'Reserva incompatible';
  end if;
  if new.tarea_id is not null and not exists (select 1 from public.tarea t where t.id = new.tarea_id and t.sucursal_id = s) then
    raise exception 'Sucursal incompatible';
  end if;
  if new.asignacion_paquete_id is not null and not exists (select 1 from public.asignacion_paquete a
        join public.proyecto y on y.id = a.proyecto_id where a.id = new.asignacion_paquete_id and y.sucursal_id = s) then
    raise exception 'Sucursal incompatible';
  end if;
  if new.estado = 'ACTIVA' then nuevo := new.cantidad - new.utilizada; end if;
  if nuevo - anterior > private.saldo(new.existencia_id) then raise exception 'Stock insuficiente'; end if;
  return new;
end $$;

-- -------------------------------------------------------------------------------------
--  2. Apoyo interno
-- -------------------------------------------------------------------------------------
create function private.friends_exigir_paquetes() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.' using errcode = '42501';
  end if;
end $$;

create function private.friends_cliente_de(p_proyecto bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select cliente_id from public.proyecto_directo where proyecto_id = p_proyecto),
    (select s.cliente_id from public.proyecto_solicitud ps join public.solicitud_decoracion s on s.id = ps.solicitud_id
      where ps.proyecto_id = p_proyecto));
$$;

create function private.friends_nombre_cliente(p_cliente bigint) returns text
language sql stable security definer set search_path = '' as $$
  select btrim(p.nombres || ' ' || coalesce(p.apellidos, '')) from public.cliente c
    join public.persona p on p.id = c.persona_id where c.id = p_cliente;
$$;

-- Materiales que pide el paquete y cuánto hay libre en la sucursal.
create function private.friends_plan(p_sucursal bigint, p_elementos jsonb)
returns table (material_id bigint, material text, unidad text, cantidad numeric, disponible numeric, falta numeric)
language sql stable security definer set search_path = '' as $$
  with pedido as (
    select e.ref_id as id, sum(e.cantidad) as cantidad
      from jsonb_to_recordset(p_elementos) as e(tipo text, ref_id bigint, cantidad numeric)
     where e.tipo = 'MATERIAL' and e.cantidad > 0 group by e.ref_id)
  select d.id, p.nombre::text, p.unidad::text, d.cantidad, greatest(coalesce(v.disponible, 0), 0),
         greatest(d.cantidad - greatest(coalesce(v.disponible, 0), 0), 0)
    from pedido d join public.producto p on p.id = d.id
    left join public.stock s on s.producto_id = d.id and s.sucursal_id = p_sucursal
    left join public.v_stock v on v.id = s.id
   order by p.nombre;
$$;

-- HU-6.2b / 6.6a: reserva los materiales del paquete asignado. Todo o nada.
create function private.friends_reservar_paquete(p_asignacion bigint, p_sucursal bigint, p_paquete bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare v_mat record; v_ex record; v_falta numeric; v_toma numeric;
begin
  for v_mat in
    select d.producto_id as id, pr.nombre, sum(d.cantidad) as cantidad
      from public.detalle_paquete d join public.producto pr on pr.id = d.producto_id
     where d.paquete_id = p_paquete and pr.tipo = 'MATERIAL' group by d.producto_id, pr.nombre order by d.producto_id
  loop
    v_falta := v_mat.cantidad;
    for v_ex in
      select e.id from public.existencia e join public.stock s on s.id = e.stock_id
       where s.producto_id = v_mat.id and s.sucursal_id = p_sucursal order by e.id for update of e
    loop
      exit when v_falta <= 0;
      v_toma := least(v_falta, private.saldo(v_ex.id));
      continue when v_toma <= 0;
      insert into public.reserva_stock (existencia_id, asignacion_paquete_id, cantidad, estado)
      values (v_ex.id, p_asignacion, v_toma, 'ACTIVA');
      v_falta := v_falta - v_toma;
    end loop;
    if v_falta > 0 then
      raise exception 'Stock insuficiente: % (faltan %). No se guardó nada.', v_mat.nombre, v_falta using errcode = '22023';
    end if;
  end loop;
end $$;

-- Envía la cotización a la cuenta del cliente. Sin cuenta queda pendiente (BORRADOR).
create function private.friends_enviar_cotizacion(p_cotizacion bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_perfil uuid; v_numero text;
begin
  select f.id, c.numero into v_perfil, v_numero
    from public.cotizacion c
    join public.asignacion_paquete a on a.id = c.asignacion_id
    join public.cliente cl on cl.id = private.friends_cliente_de(a.proyecto_id)
    left join public.perfil f on f.persona_id = cl.persona_id
   where c.id = p_cotizacion limit 1;
  if v_perfil is null then return false; end if;
  insert into public.notificacion (perfil_id, mensaje, medio)
  values (v_perfil, format('Tienes la cotización %s de tu paquete de decoración.', v_numero), 'SISTEMA');
  update public.cotizacion set estado = 'ENVIADA' where id = p_cotizacion;
  return true;
end $$;

-- Vincula el paquete con el cliente: proyecto, asignación, reservas y cotización.
create function private.friends_vincular(
  p_paquete bigint, p_cliente bigint, p_proyecto bigint, p_sucursal bigint, p_ubicacion text, p_fecha date)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_proyecto bigint := p_proyecto; v_asignacion bigint; v_cotizacion bigint; v_paq public.paquete;
begin
  select * into v_paq from public.paquete where id = p_paquete;
  if v_proyecto is null then
    insert into public.proyecto (sucursal_id, nombre, ubicacion, estado)
    values (p_sucursal, v_paq.nombre, btrim(p_ubicacion), 'PENDIENTE') returning id into v_proyecto;
    insert into public.proyecto_directo (proyecto_id, cliente_id) values (v_proyecto, p_cliente);
  end if;
  insert into public.asignacion_paquete (paquete_id, proyecto_id, fecha, condiciones, estado)
  values (p_paquete, v_proyecto, (p_fecha + time '12:00') at time zone 'America/La_Paz', btrim(p_ubicacion), 'PENDIENTE')
  returning id into v_asignacion;
  perform private.friends_reservar_paquete(v_asignacion, p_sucursal, p_paquete);
  insert into public.cotizacion (asignacion_id, numero, version, estado)
  values (v_asignacion, format('COT-%s-v1', lpad(p_paquete::text, 4, '0')), 1, 'BORRADOR') returning id into v_cotizacion;
  insert into public.detalle_cotizacion (cotizacion_id, descripcion, cantidad, precio_unitario)
  values (v_cotizacion, v_paq.nombre, 1, v_paq.precio);
  return private.friends_enviar_cotizacion(v_cotizacion);
end $$;

-- Comprobaciones comunes de cliente, sucursal, proyecto, fecha y ubicación.
create function private.friends_validar_vinculo(
  p_cliente bigint, p_proyecto bigint, p_sucursal bigint, p_ubicacion text, p_fecha date)
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_sucursal bigint;
begin
  if not exists (select 1 from public.cliente where id = p_cliente) then
    raise exception 'El cliente seleccionado no existe.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.sucursal where id = p_sucursal and estado = 'ACTIVA') then
    raise exception 'La sucursal seleccionada no existe.' using errcode = '22023';
  end if;
  if nullif(btrim(p_ubicacion), '') is null then raise exception 'La ubicación es obligatoria.' using errcode = '22023'; end if;
  if p_fecha is null or p_fecha < (now() at time zone 'America/La_Paz')::date then
    raise exception 'La fecha del evento no puede ser anterior a hoy.' using errcode = '22023';
  end if;
  if p_proyecto is not null then
    select sucursal_id into v_sucursal from public.proyecto where id = p_proyecto;
    if not found then raise exception 'El proyecto seleccionado no existe.' using errcode = '22023'; end if;
    if private.friends_cliente_de(p_proyecto) is distinct from p_cliente then
      raise exception 'Ese proyecto pertenece a otro cliente.' using errcode = '22023';
    end if;
    if v_sucursal <> p_sucursal then
      raise exception 'El proyecto es de otra sucursal: elige la sucursal del proyecto.' using errcode = '22023';
    end if;
  end if;
end $$;

-- -------------------------------------------------------------------------------------
--  3. Consultas para las pantallas
-- -------------------------------------------------------------------------------------
create function public.friends_datos_paquetes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.friends_exigir_paquetes();
  return jsonb_build_object(
    'sucursales', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]'::jsonb)
                     from public.sucursal where estado = 'ACTIVA'),
    'clientes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', private.friends_nombre_cliente(c.id))
                          order by private.friends_nombre_cliente(c.id)), '[]'::jsonb) from public.cliente c),
    'proyectos', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'nombre', y.nombre, 'sucursal_id', y.sucursal_id,
                          'cliente_id', private.friends_cliente_de(y.id)) order by y.nombre), '[]'::jsonb)
                    from public.proyecto y where y.estado in ('PENDIENTE', 'EN_PROGRESO')));
end $$;

-- Datos de cada paquete asignado (complementa friends_paquetes sin modificarla).
create function public.friends_asignaciones() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.friends_exigir_paquetes();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'paquete_id', a.paquete_id, 'asignacion_id', a.id, 'proyecto_id', a.proyecto_id, 'sucursal_id', y.sucursal_id,
      'sucursal', s.nombre, 'cliente_id', private.friends_cliente_de(y.id),
      'cliente', private.friends_nombre_cliente(private.friends_cliente_de(y.id)),
      'fecha_entrega', to_char(a.fecha at time zone 'America/La_Paz', 'YYYY-MM-DD'), 'ubicacion', a.condiciones,
      'cotizaciones', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'version', c.version, 'numero', c.numero,
                          'estado', c.estado::text, 'fecha', c.fecha,
                          'precio', (select sum(d.cantidad * d.precio_unitario) from public.detalle_cotizacion d where d.cotizacion_id = c.id))
                          order by c.version), '[]'::jsonb) from public.cotizacion c where c.asignacion_id = a.id),
      'reservas', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'material_id', st.producto_id, 'material', pr.nombre,
                          'unidad', pr.unidad, 'cantidad', r.cantidad, 'estado', r.estado::text) order by r.id), '[]'::jsonb)
                     from public.reserva_stock r join public.existencia e on e.id = r.existencia_id
                     join public.stock st on st.id = e.stock_id join public.producto pr on pr.id = st.producto_id
                    where r.asignacion_paquete_id = a.id)) order by a.id), '[]'::jsonb)
    from public.asignacion_paquete a
    join public.proyecto y on y.id = a.proyecto_id
    join public.sucursal s on s.id = y.sucursal_id
   where a.estado <> 'CANCELADA');
end $$;

create function public.friends_disponibilidad(p_sucursal bigint, p_elementos jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.friends_exigir_paquetes();
  return (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from private.friends_plan(p_sucursal, p_elementos) x);
end $$;

-- -------------------------------------------------------------------------------------
--  4. UC6.2 Crear paquete personalizado (HU-6.2a, 6.2b)
-- -------------------------------------------------------------------------------------
create function public.friends_crear_personalizado(
  p_nombre text, p_tipo_evento text, p_estilo text, p_descripcion text, p_cliente bigint, p_sucursal bigint,
  p_ubicacion text, p_fecha date, p_precio numeric, p_elementos jsonb, p_clave uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_id bigint; v_previo bigint; v_enviada boolean; v_texto text;
begin
  perform private.friends_exigir_paquetes();
  if p_clave is not null then
    perform pg_advisory_xact_lock(hashtextextended('friends-paquete:' || v_actor::text || ':' || p_clave::text, 0));
    select registro_id into v_previo from private.friends_clave where actor = v_actor and clave = p_clave;
    if found then return jsonb_build_object('paquete_id', v_previo, 'repetido', true); end if;
  end if;
  if nullif(btrim(p_nombre), '') is null then raise exception 'El nombre del paquete es obligatorio.' using errcode = '22023'; end if;
  if p_precio is null or p_precio <= 0 then raise exception 'El precio debe ser un número mayor que 0.' using errcode = '22023'; end if;
  perform private.friends_validar_vinculo(p_cliente, null, p_sucursal, p_ubicacion, p_fecha);
  v_texto := coalesce(nullif(btrim(p_descripcion), ''), 'Paquete personalizado');
  perform pg_advisory_xact_lock(hashtext('friends-codigo-paquete'));
  insert into public.paquete (codigo, nombre, tipo_evento, estilo, descripcion, especificaciones, precio, estado)
  values ('PERS-' || lpad((coalesce((select max(id) from public.paquete), 0) + 1)::text, 4, '0'), btrim(p_nombre),
          coalesce(nullif(btrim(p_tipo_evento), ''), 'Personalizado'), coalesce(nullif(btrim(p_estilo), ''), 'A medida'),
          v_texto, v_texto, round(p_precio, 2), 'ACTIVO')
  returning id into v_id;
  perform private.friends_guardar_elementos(v_id, p_elementos);
  v_enviada := private.friends_vincular(v_id, p_cliente, null, p_sucursal, p_ubicacion, p_fecha);
  if p_clave is not null then
    insert into private.friends_clave (actor, clave, entidad, registro_id) values (v_actor, p_clave, 'paquete', v_id);
  end if;
  return jsonb_build_object('paquete_id', v_id, 'notificado', v_enviada, 'repetido', false);
end $$;

-- -------------------------------------------------------------------------------------
--  5. UC6.6 Asignar paquete y aprobar la cotización (HU-6.6a, 6.6b)
-- -------------------------------------------------------------------------------------
create function public.friends_asignar_paquete(
  p_paquete bigint, p_cliente bigint, p_proyecto bigint, p_sucursal bigint, p_ubicacion text, p_fecha date, p_clave uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_origen public.paquete; v_asig record; v_id bigint; v_previo bigint;
        v_proyecto bigint; v_cambia boolean; v_enviada boolean;
begin
  perform private.friends_exigir_paquetes();
  if p_clave is not null then
    perform pg_advisory_xact_lock(hashtextextended('friends-paquete:' || v_actor::text || ':' || p_clave::text, 0));
    select registro_id into v_previo from private.friends_clave where actor = v_actor and clave = p_clave;
    if found then return jsonb_build_object('paquete_id', v_previo, 'reutilizado', true, 'actualizado', false); end if;
  end if;
  select * into v_origen from public.paquete where id = p_paquete and estado = 'ACTIVO' for update;
  if not found then raise exception 'El paquete no se encuentra disponible.' using errcode = '22023'; end if;
  perform private.friends_validar_vinculo(p_cliente, p_proyecto, p_sucursal, p_ubicacion, p_fecha);

  -- Vínculo que ya existe: el del propio paquete, o la copia de este cliente para esa fecha.
  select a.*, y.sucursal_id, private.friends_cliente_de(y.id) as cliente_id into v_asig
    from public.asignacion_paquete a join public.proyecto y on y.id = a.proyecto_id
   where a.estado <> 'CANCELADA'
     and (a.paquete_id = p_paquete
          or (private.friends_cliente_de(y.id) = p_cliente
              and (a.fecha at time zone 'America/La_Paz')::date = p_fecha
              and exists (select 1 from public.registro_modificacion m where m.paquete_id = a.paquete_id
                           and m.cambios ->> 'accion' = 'ASIGNAR' and (m.cambios ->> 'origen_id')::bigint = p_paquete)))
   order by a.id desc limit 1;

  if found then
    if v_asig.cliente_id <> p_cliente then
      raise exception 'El paquete ya está asignado a otro cliente. Elige un paquete del catálogo.' using errcode = '22023';
    end if;
    v_proyecto := coalesce(p_proyecto, v_asig.proyecto_id);
    if (select sucursal_id from public.proyecto where id = v_proyecto) <> v_asig.sucursal_id then
      raise exception 'Las reservas están en otra sucursal: no se puede cambiar de proyecto a otra sucursal.' using errcode = '22023';
    end if;
    v_cambia := v_proyecto <> v_asig.proyecto_id or v_asig.condiciones <> btrim(p_ubicacion)
                or (v_asig.fecha at time zone 'America/La_Paz')::date <> p_fecha;
    if v_cambia then
      update public.asignacion_paquete set proyecto_id = v_proyecto, condiciones = btrim(p_ubicacion),
             fecha = (p_fecha + time '12:00') at time zone 'America/La_Paz' where id = v_asig.id;
      insert into public.registro_modificacion (paquete_id, actor_id, fecha, motivo, cambios)
      values (v_asig.paquete_id, v_actor, now(), 'Actualización del vínculo', jsonb_build_object('accion', 'ACTUALIZAR_VINCULO',
              'despues', jsonb_build_object('fecha_entrega', p_fecha, 'ubicacion', btrim(p_ubicacion), 'proyecto_id', v_proyecto)));
    end if;
    return jsonb_build_object('paquete_id', v_asig.paquete_id, 'reutilizado', true, 'actualizado', v_cambia);
  end if;

  -- El paquete del catálogo no se consume: se crea el del cliente.
  perform pg_advisory_xact_lock(hashtext('friends-codigo-paquete'));
  insert into public.paquete (codigo, nombre, tipo_evento, estilo, descripcion, especificaciones, precio, estado)
  values ('ASIG-' || lpad((coalesce((select max(id) from public.paquete), 0) + 1)::text, 4, '0'), v_origen.nombre,
          v_origen.tipo_evento, v_origen.estilo, v_origen.descripcion, v_origen.especificaciones, v_origen.precio, 'ACTIVO')
  returning id into v_id;
  insert into public.detalle_paquete (paquete_id, producto_id, servicio_id, cantidad, precio_unitario)
  select v_id, producto_id, servicio_id, cantidad, precio_unitario from public.detalle_paquete where paquete_id = p_paquete order by id;
  v_enviada := private.friends_vincular(v_id, p_cliente, p_proyecto, p_sucursal, p_ubicacion, p_fecha);
  insert into public.registro_modificacion (paquete_id, actor_id, fecha, motivo, cambios)
  values (v_id, v_actor, now(), 'Asignación a cliente', jsonb_build_object('accion', 'ASIGNAR', 'origen_id', p_paquete,
          'despues', jsonb_build_object('cliente', private.friends_nombre_cliente(p_cliente), 'fecha_entrega', p_fecha,
                                        'ubicacion', btrim(p_ubicacion))));
  if p_clave is not null then
    insert into private.friends_clave (actor, clave, entidad, registro_id) values (v_actor, p_clave, 'paquete', v_id);
  end if;
  return jsonb_build_object('paquete_id', v_id, 'reutilizado', false, 'notificado', v_enviada);
end $$;

create function public.friends_reenviar_cotizacion(p_paquete bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cot record;
begin
  perform private.friends_exigir_paquetes();
  select c.id, c.numero, c.estado into v_cot from public.cotizacion c
    join public.asignacion_paquete a on a.id = c.asignacion_id
   where a.paquete_id = p_paquete and a.estado <> 'CANCELADA' order by c.version desc limit 1 for update of c;
  if not found or v_cot.estado <> 'BORRADOR' then
    raise exception 'No hay cotizaciones pendientes de reenvío para este paquete.' using errcode = '22023';
  end if;
  return jsonb_build_object('codigo', v_cot.numero, 'reenviada', private.friends_enviar_cotizacion(v_cot.id));
end $$;

create function public.friends_aprobar_cotizacion(p_paquete bigint, p_version integer, p_cotizacion bigint, p_evidencia text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cot record;
begin
  perform private.friends_exigir_paquetes();
  perform 1 from public.paquete where id = p_paquete and estado = 'ACTIVO' for update;
  if not found then raise exception 'El paquete no se encuentra disponible.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_evidencia, ''))) not between 5 and 300 then
    raise exception 'Registra la evidencia de la aprobación (entre 5 y 300 caracteres).' using errcode = '22023';
  end if;
  select c.id, c.numero, c.estado, a.id as asignacion_id, a.estado as asignacion_estado into v_cot from public.cotizacion c
    join public.asignacion_paquete a on a.id = c.asignacion_id
   where a.paquete_id = p_paquete and a.estado <> 'CANCELADA' order by c.version desc limit 1;
  if not found then raise exception 'No hay una cotización vigente para aprobar.' using errcode = '22023'; end if;
  if v_cot.asignacion_estado <> 'PENDIENTE' or v_cot.estado not in ('ENVIADA', 'BORRADOR') then
    raise exception 'Solo se registra la aprobación de un paquete Cotizado.' using errcode = '22023';
  end if;
  if p_cotizacion is not null and p_cotizacion <> v_cot.id then
    raise exception 'Esa cotización ya no está vigente.' using errcode = '22023';
  end if;
  if p_version is not null and p_version <> 1 + (select count(*) from public.registro_modificacion where paquete_id = p_paquete) then
    raise exception 'Otro usuario modificó este paquete mientras lo revisabas. Vuelve a abrirlo.' using errcode = '40001';
  end if;
  update public.cotizacion set estado = 'ACEPTADA' where id = v_cot.id;
  update public.asignacion_paquete set estado = 'CONFIRMADA' where id = v_cot.asignacion_id;
  insert into public.registro_modificacion (paquete_id, actor_id, fecha, motivo, cambios)
  values (p_paquete, auth.uid(), now(), 'Aprobación del cliente', jsonb_build_object('accion', 'APROBAR_COTIZACION',
          'cotizacion', v_cot.numero, 'evidencia', btrim(p_evidencia)));
  return jsonb_build_object('codigo', v_cot.numero, 'cotizacion_id', v_cot.id);
end $$;

-- -------------------------------------------------------------------------------------
--  Permisos
-- -------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'private.friends_exigir_paquetes()', 'private.friends_cliente_de(bigint)', 'private.friends_nombre_cliente(bigint)',
    'private.friends_plan(bigint,jsonb)', 'private.friends_reservar_paquete(bigint,bigint,bigint)',
    'private.friends_enviar_cotizacion(bigint)', 'private.friends_vincular(bigint,bigint,bigint,bigint,text,date)',
    'private.friends_validar_vinculo(bigint,bigint,bigint,text,date)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'friends_datos_paquetes()', 'friends_asignaciones()', 'friends_disponibilidad(bigint,jsonb)',
    'friends_crear_personalizado(text,text,text,text,bigint,bigint,text,date,numeric,jsonb,uuid)',
    'friends_asignar_paquete(bigint,bigint,bigint,bigint,text,date,uuid)', 'friends_reenviar_cotizacion(bigint)',
    'friends_aprobar_cotizacion(bigint,integer,bigint,text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
