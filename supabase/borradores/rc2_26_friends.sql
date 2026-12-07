-- =====================================================================================
--  BORRADOR rc2_26 · Grupo Friends (Módulo 4 Tareas y Módulo 6 Paquetes de decoración)
-- =====================================================================================
--  Estado: BORRADOR para que Franz lo revise y lo aplique. No está en supabase/migrations
--  a propósito: no debe aplicarse solo.
--
--  Se escribió leyendo la base real (columnas y valores de enum comprobados con consultas
--  de solo lectura el 06/12/2026) y siguiendo el estilo de rc2_17 y rc2_24. Lo que no se
--  pudo ver desde fuera está marcado con «SUPUESTO» para revisarlo antes de aplicar:
--    · private.admin(), private.rol(text), private.gestiona(bigint), private.empleado(),
--      private.cliente() y public.v_stock se usan como en rc2_17…rc2_25.
--    · v_stock.disponible ya descuenta las reservas ACTIVAS (como lo usa mapache_stock).
--    · reserva_stock.utilizada tiene valor por defecto 0 y su check acepta tarea_id sin
--      detalle_pedido_id.
--    · tarea.fecha_programada acepta una fecha (date) y asignacion_tarea.desde un timestamptz.
--    · notificacion.fecha y notificacion.leida tienen valor por defecto.
--    · Los triggers de bitácora ya registran los INSERT/UPDATE/DELETE de estas tablas.
--
--  Cómo se traducen los estados de la aplicación a los de la base:
--    Tareas   Pendiente de asignación = PENDIENTE sin asignación vigente
--             Pendiente               = PENDIENTE con trabajador
--             En Trabajo              = EN_PROGRESO
--             Completado              = COMPLETADA
--             Cancelada               = CANCELADA
--    Paquetes Disponible              = paquete ACTIVO sin asignación vigente
--             Cotizado / Aceptado     = asignación vigente con su última cotización ENVIADA / ACEPTADA
--             En ejecución            = proyecto de la asignación EN_PROGRESO
--             Eliminado (UC6.5)       = paquete INACTIVO (baja lógica: se conserva el historial)
--  Versión para el control de cambios simultáneos (la base no tiene columna version):
--    tarea   → cantidad de filas en historial_tarea
--    paquete → 1 + cantidad de filas en registro_modificacion
--
--  Fuera de este borrador (siguen con datos de prueba): UC6.2 paquete personalizado,
--  UC6.6 asignar paquete / cotizaciones / aprobación (José), imágenes de paquetes (falta
--  el bucket de Storage) y el consumo de inventario al completar una tarea (debe
--  acordarse con Mapache porque genera movimiento_stock).
-- =====================================================================================

do $$ begin
if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or
(select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_25_detalles_dinamita'
then raise exception 'RC2 cambió o está ocupado'; end if;
end $$;

-- -------------------------------------------------------------------------------------
--  Apoyo interno
-- -------------------------------------------------------------------------------------

-- Reintentos: una misma clave de formulario no vuelve a crear el registro.
create table private.friends_clave (
  actor uuid not null references public.perfil(id),
  clave uuid not null,
  entidad text not null,
  registro_id bigint not null,
  primary key (actor, clave)
);
alter table private.friends_clave enable row level security;
revoke all on private.friends_clave from public, anon, authenticated;

-- ¿Quién gestiona paquetes? El Diseñador (Encargado de Paquetes) y el Administrador, igual que
-- en la pantalla. Hoy no hay cuentas de Diseñador: falta crear una para probar UC6.1, 6.4 y 6.5.
create function private.friends_gestiona_paquetes() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (private.admin() or private.rol('DISENADOR'));
$$;

-- Quién soy para las pantallas de Friends: rol principal, sucursal vigente y empleado.
create function public.friends_yo() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', f.id,
    'nombre', btrim(p.nombres || ' ' || coalesce(p.apellidos, '')),
    'rol', case when private.admin() then 'administrador'
                when private.rol('SUPERVISOR') then 'supervisor'
                when private.rol('DISENADOR') then 'disenador'
                when private.rol('JARDINERO') then 'jardinero'
                when private.rol('CLIENTE') then 'cliente'
                else 'sin-rol' end,
    'trabajador_id', private.empleado(),
    'sucursal_id', (select a.sucursal_id from public.asignacion_personal a
                     where a.empleado_id = private.empleado() and a.hasta is null order by a.id desc limit 1))
  from public.perfil f join public.persona p on p.id = f.persona_id
  where f.id = auth.uid();
$$;

-- Trabajador asignado hoy a la tarea (null si no tiene).
create function private.friends_trabajador_de(p_tarea bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select empleado_id from public.asignacion_tarea where tarea_id = p_tarea and hasta is null order by id desc limit 1;
$$;

-- ¿El usuario puede ver la tarea? Supervisor/Administrador de la sucursal o el trabajador asignado.
create function private.friends_ve_tarea(p_tarea bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.tarea t where t.id = p_tarea
       and (private.gestiona(t.sucursal_id) or private.friends_trabajador_de(t.id) = private.empleado()));
$$;

-- Avisa al empleado por la tabla notificacion (si tiene cuenta en Vivero).
create function private.friends_avisar_empleado(p_empleado bigint, p_mensaje text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_perfil uuid;
begin
  select f.id into v_perfil from public.empleado e join public.perfil f on f.persona_id = e.persona_id
   where e.id = p_empleado limit 1;
  if v_perfil is null then return false; end if;
  insert into public.notificacion (perfil_id, mensaje, medio) values (v_perfil, p_mensaje, 'SISTEMA');
  return true;
end $$;

-- Reserva una cantidad de material para la tarea repartiéndola entre las existencias con saldo.
create function private.friends_reservar_material(p_tarea bigint, p_sucursal bigint, p_material bigint, p_cantidad numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare v_falta numeric := p_cantidad; v_ex record; v_toma numeric; v_nombre text; v_disponible numeric;
begin
  select p.nombre, coalesce(v.disponible, 0) into v_nombre, v_disponible
    from public.producto p
    left join public.stock s on s.producto_id = p.id and s.sucursal_id = p_sucursal
    left join public.v_stock v on v.id = s.id
   where p.id = p_material and p.tipo = 'MATERIAL';
  if v_nombre is null then raise exception 'Algún material seleccionado no existe.' using errcode = '22023'; end if;
  if v_disponible < p_cantidad then
    raise exception 'Inventario insuficiente. %: faltan %. Modifica los materiales, aplaza la tarea o cancela el registro.',
      v_nombre, p_cantidad - v_disponible using errcode = '22023';
  end if;
  for v_ex in
    select e.id, private.saldo(e.id) as saldo from public.existencia e join public.stock s on s.id = e.stock_id
     where s.producto_id = p_material and s.sucursal_id = p_sucursal and private.saldo(e.id) > 0
     order by e.id for update of e
  loop
    exit when v_falta <= 0;
    v_toma := least(v_falta, v_ex.saldo);
    insert into public.reserva_stock (existencia_id, tarea_id, cantidad, estado) values (v_ex.id, p_tarea, v_toma, 'ACTIVA');
    v_falta := v_falta - v_toma;
  end loop;
  if v_falta > 0 then
    raise exception 'Inventario insuficiente. %: faltan %.', v_nombre, v_falta using errcode = '22023';
  end if;
end $$;

-- Fila completa de una tarea, como la usan las pantallas.
create function private.friends_fila_tarea(p_tarea bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'sucursal_id', t.sucursal_id, 'sucursal', s.nombre, 'proyecto_id', t.proyecto_id,
    'tipo', t.tipo, 'descripcion', t.descripcion, 'ubicacion', t.ubicacion,
    'fecha_programada', to_char(t.fecha_programada, 'YYYY-MM-DD'), 'prioridad', t.prioridad, 'estado', t.estado::text,
    'trabajador_id', a.empleado_id, 'trabajador', btrim(pe.nombres || ' ' || coalesce(pe.apellidos, '')),
    'creada_por', btrim(pc.nombres || ' ' || coalesce(pc.apellidos, '')),
    'version', (select count(*) from public.historial_tarea h where h.tarea_id = t.id),
    'materiales', coalesce((
      select jsonb_agg(jsonb_build_object('material_id', st.producto_id, 'material', pr.nombre, 'unidad', pr.unidad,
               'cantidad', x.cantidad, 'utilizada', x.utilizada, 'liberada', x.liberada) order by pr.nombre)
        from (select ex.stock_id, sum(r.cantidad) cantidad, sum(r.utilizada) utilizada,
                     sum(case when r.estado = 'LIBERADA' then r.cantidad - r.utilizada else 0 end) liberada
                from public.reserva_stock r join public.existencia ex on ex.id = r.existencia_id
               where r.tarea_id = t.id group by ex.stock_id) x
        join public.stock st on st.id = x.stock_id join public.producto pr on pr.id = st.producto_id), '[]'::jsonb))
  from public.tarea t
  join public.sucursal s on s.id = t.sucursal_id
  left join public.asignacion_tarea a on a.tarea_id = t.id and a.hasta is null
  left join public.empleado e on e.id = a.empleado_id
  left join public.persona pe on pe.id = e.persona_id
  left join public.perfil fc on fc.id = t.creador_id
  left join public.persona pc on pc.id = fc.persona_id
  where t.id = p_tarea;
$$;

-- Registra el cambio de estado en historial_tarea (la versión sube en 1).
create function private.friends_historial(p_tarea bigint, p_anterior text, p_nuevo text, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_anterior public.historial_tarea.estado_anterior%type := p_anterior;
        v_nuevo public.historial_tarea.estado_nuevo%type := p_nuevo;
begin
  insert into public.historial_tarea (tarea_id, actor_id, fecha, motivo, estado_anterior, estado_nuevo)
  values (p_tarea, auth.uid(), now(), p_motivo, v_anterior, v_nuevo);
end $$;

-- Bloquea la tarea y comprueba la versión que leyó la pantalla.
create function private.friends_bloquear_tarea(p_tarea bigint, p_version integer) returns public.tarea
language plpgsql security definer set search_path = '' as $$
declare v_tarea public.tarea;
begin
  select * into v_tarea from public.tarea where id = p_tarea for update;
  if not found then raise exception 'La tarea ya no existe (pudo ser eliminada por otro usuario).' using errcode = '22023'; end if;
  if p_version is not null and p_version <> (select count(*) from public.historial_tarea where tarea_id = p_tarea) then
    raise exception 'Otra persona modificó la tarea mientras la editabas. No se guardó nada. Vuelve a abrirla.' using errcode = '40001';
  end if;
  return v_tarea;
end $$;

-- -------------------------------------------------------------------------------------
--  Módulo 4 · Tareas
-- -------------------------------------------------------------------------------------

-- UC4.5 Visualizar Trabajador: personal activo de la sucursal con su carga de trabajo.
-- La disponibilidad (máximo de tareas por día) la decide la aplicación con reglas.js.
create function public.friends_trabajadores(p_sucursal bigint, p_fecha date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.gestiona(p_sucursal) is not true then
    raise exception 'Solo el Supervisor de la sucursal (o el Administrador) puede ver a sus trabajadores.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre), '[]'::jsonb) from (
    select e.id, btrim(p.nombres || ' ' || coalesce(p.apellidos, '')) as nombre, pu.nombre as puesto,
           (select lower(min(r.nombre)) from public.perfil f join public.perfil_rol pr on pr.perfil_id = f.id
              join public.rol r on r.id = pr.rol_id where f.persona_id = e.persona_id) as rol,
           e.especialidad, a.sucursal_id, s.nombre as sucursal,
           (select count(*) from public.asignacion_tarea at join public.tarea t on t.id = at.tarea_id
             where at.empleado_id = e.id and at.hasta is null and t.estado::text in ('PENDIENTE', 'EN_PROGRESO')) as carga,
           (select count(*) from public.asignacion_tarea at join public.tarea t on t.id = at.tarea_id
             where at.empleado_id = e.id and at.hasta is null and t.estado::text in ('PENDIENTE', 'EN_PROGRESO')
               and p_fecha is not null and t.fecha_programada::date = p_fecha) as tareas_del_dia
      from public.empleado e
      join public.persona p on p.id = e.persona_id
      join public.asignacion_personal a on a.empleado_id = e.id and a.hasta is null and a.sucursal_id = p_sucursal
      join public.sucursal s on s.id = a.sucursal_id
      left join public.puesto pu on pu.id = a.puesto_id
     where e.estado = 'ACTIVO'
       -- El Conductor y el Supervisor no reciben tareas de jardinería.
       and not exists (select 1 from public.perfil f join public.perfil_rol pr on pr.perfil_id = f.id
                        join public.rol r on r.id = pr.rol_id
                       where f.persona_id = e.persona_id and r.nombre in ('CONDUCTOR', 'SUPERVISOR'))
  ) x);
end $$;

-- UC4.1 paso 2: sucursales que el usuario gestiona y materiales con su disponible.
create function public.friends_catalogo_tarea(p_sucursal bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_sucursal bigint;
begin
  if auth.uid() is null then raise exception 'Inicia sesión con tu cuenta del vivero.' using errcode = '42501'; end if;
  v_sucursal := coalesce(p_sucursal, (select min(id) from public.sucursal s where s.estado = 'ACTIVA' and private.gestiona(s.id)));
  if v_sucursal is null or private.gestiona(v_sucursal) is not true then
    raise exception 'Solo el Supervisor de la sucursal o el Administrador pueden registrar tareas.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sucursal_id', v_sucursal,
    'sucursales', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre) order by s.nombre), '[]'::jsonb)
                     from public.sucursal s where s.estado = 'ACTIVA' and private.gestiona(s.id)),
    'materiales', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'unidad', p.unidad,
                     'disponible', coalesce(v.disponible, 0)) order by p.nombre), '[]'::jsonb)
                     from public.producto p
                     left join public.stock s on s.producto_id = p.id and s.sucursal_id = v_sucursal
                     left join public.v_stock v on v.id = s.id
                    where p.tipo = 'MATERIAL' and p.estado = 'ACTIVO'));
end $$;

-- UC4.1 pasos 4 a 9 en una sola transacción: tarea + asignación + reservas + historial + aviso.
-- p_materiales: [{ "material_id": 11, "cantidad": 2 }]
create function public.friends_registrar_tarea(
  p_sucursal bigint, p_tipo text, p_descripcion text, p_ubicacion text, p_fecha date, p_prioridad text,
  p_empleado bigint, p_materiales jsonb, p_clave uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_id bigint; v_linea record; v_aviso boolean := false; v_previo bigint;
begin
  if v_actor is null or private.gestiona(p_sucursal) is not true then
    raise exception 'Solo el Supervisor de la sucursal (o el Administrador) puede registrar tareas.' using errcode = '42501';
  end if;
  if p_clave is not null then
    perform pg_advisory_xact_lock(hashtextextended('friends-tarea:' || v_actor::text || ':' || p_clave::text, 0));
    select registro_id into v_previo from private.friends_clave where actor = v_actor and clave = p_clave;
    if found then return private.friends_fila_tarea(v_previo) || jsonb_build_object('repetida', true); end if;
  end if;
  if nullif(btrim(p_tipo), '') is null or nullif(btrim(p_descripcion), '') is null or nullif(btrim(p_ubicacion), '') is null
     or p_fecha is null or p_prioridad not in ('ALTA', 'MEDIA', 'BAJA') then
    raise exception 'Completa el tipo, la descripción, la ubicación, la fecha y la prioridad.' using errcode = '22023';
  end if;
  if p_fecha < current_date then raise exception 'La fecha programada no puede ser anterior a hoy.' using errcode = '22023'; end if;
  if p_empleado is not null and not exists (
      select 1 from public.empleado e join public.asignacion_personal a on a.empleado_id = e.id and a.hasta is null
       where e.id = p_empleado and e.estado = 'ACTIVO' and a.sucursal_id = p_sucursal) then
    raise exception 'El trabajador ya no se encuentra activo en esta sucursal.' using errcode = '22023';
  end if;

  insert into public.tarea (sucursal_id, creador_id, tipo, descripcion, ubicacion, fecha_programada, prioridad, estado)
  values (p_sucursal, v_actor, btrim(p_tipo), btrim(p_descripcion), btrim(p_ubicacion), p_fecha, p_prioridad, 'PENDIENTE')
  returning id into v_id;

  if p_empleado is not null then
    insert into public.asignacion_tarea (tarea_id, empleado_id, desde) values (v_id, p_empleado, now());
  end if;

  for v_linea in select * from jsonb_to_recordset(coalesce(p_materiales, '[]'::jsonb)) as m(material_id bigint, cantidad numeric) loop
    if v_linea.cantidad is null or v_linea.cantidad <= 0 then
      raise exception 'La cantidad de cada material debe ser mayor que 0.' using errcode = '22023';
    end if;
    perform private.friends_reservar_material(v_id, p_sucursal, v_linea.material_id, v_linea.cantidad);
  end loop;

  perform private.friends_historial(v_id, null, 'PENDIENTE', 'Registro de la tarea');
  if p_empleado is not null then
    v_aviso := private.friends_avisar_empleado(p_empleado,
      format('Nueva tarea TAR-%s: %s el %s en %s.', lpad(v_id::text, 5, '0'), btrim(p_tipo), to_char(p_fecha, 'DD/MM/YYYY'), btrim(p_ubicacion)));
  end if;
  if p_clave is not null then
    insert into private.friends_clave (actor, clave, entidad, registro_id) values (v_actor, p_clave, 'tarea', v_id);
  end if;
  return private.friends_fila_tarea(v_id) || jsonb_build_object('notificado', v_aviso);
end $$;

-- UC4.2 Consultar estado: tareas que el usuario puede ver.
create function public.friends_tareas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.friends_fila_tarea(t.id) order by t.fecha_programada, t.id desc), '[]'::jsonb)
    from public.tarea t where private.friends_ve_tarea(t.id);
$$;

-- UC4.2 pasos 4 y 5: datos de la tarea y su historial de estados.
create function public.friends_detalle_tarea(p_tarea bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.tarea where id = p_tarea) then
    raise exception 'La tarea seleccionada ya no está disponible (pudo ser eliminada por otro usuario).' using errcode = '22023';
  end if;
  if private.friends_ve_tarea(p_tarea) is not true then
    raise exception 'No tienes acceso a esta tarea.' using errcode = '42501';
  end if;
  return private.friends_fila_tarea(p_tarea) || jsonb_build_object('historial', (
    select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'estado_anterior', h.estado_anterior::text,
             'estado_nuevo', h.estado_nuevo::text, 'motivo', h.motivo, 'fecha', h.fecha,
             'usuario', btrim(p.nombres || ' ' || coalesce(p.apellidos, ''))) order by h.fecha, h.id), '[]'::jsonb)
      from public.historial_tarea h left join public.perfil f on f.id = h.actor_id left join public.persona p on p.id = f.persona_id
     where h.tarea_id = p_tarea));
end $$;

-- UC4.3 (HU-4.3a) Modificar / reasignar tarea. p_empleado null = sin cambio de trabajador.
create function public.friends_modificar_tarea(
  p_tarea bigint, p_version integer, p_tipo text, p_descripcion text, p_ubicacion text, p_fecha date,
  p_prioridad text, p_empleado bigint, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tarea public.tarea; v_actual bigint; v_detalle text;
begin
  v_tarea := private.friends_bloquear_tarea(p_tarea, p_version);
  if private.gestiona(v_tarea.sucursal_id) is not true then
    raise exception 'Solo el Supervisor de la sucursal de la tarea (o el Administrador) puede modificarla.' using errcode = '42501';
  end if;
  if v_tarea.estado::text not in ('PENDIENTE', 'EN_PROGRESO') then
    raise exception 'La tarea está % y no puede modificarse.', v_tarea.estado using errcode = '22023';
  end if;
  if nullif(btrim(p_descripcion), '') is null or nullif(btrim(p_ubicacion), '') is null or p_fecha is null
     or p_prioridad not in ('ALTA', 'MEDIA', 'BAJA') then
    raise exception 'Completa la descripción, la ubicación, la fecha y la prioridad.' using errcode = '22023';
  end if;
  v_actual := private.friends_trabajador_de(p_tarea);
  if p_empleado is not null and p_empleado is distinct from v_actual then
    if v_tarea.estado::text = 'EN_PROGRESO' then
      raise exception 'La tarea ya está En Trabajo: no se puede cambiar de trabajador.' using errcode = '22023';
    end if;
    if v_actual is not null and nullif(btrim(p_motivo), '') is null then
      raise exception 'Indica el motivo de la reasignación.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.empleado e join public.asignacion_personal a on a.empleado_id = e.id and a.hasta is null
                    where e.id = p_empleado and e.estado = 'ACTIVO' and a.sucursal_id = v_tarea.sucursal_id) then
      raise exception 'El trabajador pertenece a otra sucursal o ya no está activo.' using errcode = '22023';
    end if;
    update public.asignacion_tarea set hasta = now() where tarea_id = p_tarea and hasta is null;
    insert into public.asignacion_tarea (tarea_id, empleado_id, desde) values (p_tarea, p_empleado, now());
    if v_actual is not null then
      perform private.friends_avisar_empleado(v_actual, format('La tarea TAR-%s fue reasignada: ya no está a tu cargo.', lpad(p_tarea::text, 5, '0')));
    end if;
    perform private.friends_avisar_empleado(p_empleado, format('Se te asignó la tarea TAR-%s el %s en %s.',
      lpad(p_tarea::text, 5, '0'), to_char(p_fecha, 'DD/MM/YYYY'), btrim(p_ubicacion)));
  end if;
  update public.tarea set tipo = btrim(p_tipo), descripcion = btrim(p_descripcion), ubicacion = btrim(p_ubicacion),
         fecha_programada = p_fecha, prioridad = p_prioridad where id = p_tarea;
  v_detalle := case when p_empleado is distinct from v_actual and p_empleado is not null and v_actual is not null
                    then 'Reasignación' else 'Modificación' end
               || coalesce('. Motivo: ' || nullif(btrim(p_motivo), ''), '');
  perform private.friends_historial(p_tarea, v_tarea.estado::text, v_tarea.estado::text, v_detalle);
  return private.friends_fila_tarea(p_tarea);
end $$;

-- UC4.3 (HU-4.3b) e UC4.4 (cancelar): cambios de estado autorizados.
--   INICIAR   PENDIENTE (con trabajador) → EN_PROGRESO   trabajador asignado o Supervisor
--   COMPLETAR EN_PROGRESO → COMPLETADA                   trabajador asignado o Supervisor
--   REABRIR   COMPLETADA → PENDIENTE                     Supervisor, con motivo
--   CANCELAR  PENDIENTE / EN_PROGRESO → CANCELADA        Supervisor, con motivo; libera las reservas
create function public.friends_cambiar_estado_tarea(p_tarea bigint, p_version integer, p_accion text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tarea public.tarea; v_supervisor boolean; v_dueno boolean; v_nuevo text; v_desde text[]; v_trabajador bigint;
begin
  v_tarea := private.friends_bloquear_tarea(p_tarea, p_version);
  v_trabajador := private.friends_trabajador_de(p_tarea);
  v_supervisor := coalesce(private.gestiona(v_tarea.sucursal_id), false);
  v_dueno := v_trabajador is not null and v_trabajador = private.empleado();
  case p_accion
    when 'INICIAR' then v_desde := array['PENDIENTE']; v_nuevo := 'EN_PROGRESO';
    when 'COMPLETAR' then v_desde := array['EN_PROGRESO']; v_nuevo := 'COMPLETADA';
    when 'REABRIR' then v_desde := array['COMPLETADA']; v_nuevo := 'PENDIENTE';
    when 'CANCELAR' then v_desde := array['PENDIENTE', 'EN_PROGRESO']; v_nuevo := 'CANCELADA';
    else raise exception 'Acción de estado desconocida.' using errcode = '22023';
  end case;
  if p_accion in ('REABRIR', 'CANCELAR') and not v_supervisor then
    raise exception 'Solo el Supervisor de la sucursal (o el Administrador) puede % la tarea.', lower(p_accion) using errcode = '42501';
  end if;
  if not (v_supervisor or v_dueno) then
    raise exception 'Solo el trabajador asignado (o el Supervisor de la sucursal) puede cambiar el estado de la tarea.' using errcode = '42501';
  end if;
  if not (v_tarea.estado::text = any (v_desde)) then
    raise exception 'Transición no permitida desde el estado %.', v_tarea.estado using errcode = '22023';
  end if;
  if p_accion = 'INICIAR' and v_trabajador is null then
    raise exception 'Asigna un trabajador antes de iniciar la tarea.' using errcode = '22023';
  end if;
  if p_accion in ('REABRIR', 'CANCELAR') and nullif(btrim(p_motivo), '') is null then
    raise exception 'Indica el motivo.' using errcode = '22023';
  end if;

  if v_nuevo = 'EN_PROGRESO' then update public.tarea set estado = 'EN_PROGRESO' where id = p_tarea;
  elsif v_nuevo = 'COMPLETADA' then update public.tarea set estado = 'COMPLETADA' where id = p_tarea;
  elsif v_nuevo = 'PENDIENTE' then update public.tarea set estado = 'PENDIENTE' where id = p_tarea;
  else
    update public.tarea set estado = 'CANCELADA' where id = p_tarea;
    -- Lo reservado que no se usó vuelve al inventario.
    update public.reserva_stock set estado = case when utilizada > 0 then 'CONSUMIDA' else 'LIBERADA' end
     where tarea_id = p_tarea and estado = 'ACTIVA';
  end if;
  -- PENDIENTE (Franz/Mapache): al COMPLETAR, descontar lo usado con movimiento_stock y liberar el sobrante.
  perform private.friends_historial(p_tarea, v_tarea.estado::text, v_nuevo, coalesce(nullif(btrim(p_motivo), ''), initcap(lower(p_accion))));
  if v_trabajador is not null and not v_dueno then
    perform private.friends_avisar_empleado(v_trabajador, format('La tarea TAR-%s cambió a %s.', lpad(p_tarea::text, 5, '0'), v_nuevo));
  end if;
  return private.friends_fila_tarea(p_tarea);
end $$;

-- UC4.4 Eliminar tarea: solo si nunca se inició (historial sin EN_PROGRESO/COMPLETADA y nada usado).
create function public.friends_eliminar_tarea(p_tarea bigint, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_tarea public.tarea; v_trabajador bigint;
begin
  v_tarea := private.friends_bloquear_tarea(p_tarea, p_version);
  if private.gestiona(v_tarea.sucursal_id) is not true then
    raise exception 'Solo el Supervisor de la sucursal o el Administrador pueden eliminar la tarea.' using errcode = '42501';
  end if;
  if v_tarea.estado::text <> 'PENDIENTE'
     or exists (select 1 from public.historial_tarea where tarea_id = p_tarea
                 and (estado_anterior::text in ('EN_PROGRESO', 'COMPLETADA') or estado_nuevo::text in ('EN_PROGRESO', 'COMPLETADA')))
     or exists (select 1 from public.reserva_stock where tarea_id = p_tarea and utilizada > 0) then
    raise exception 'La tarea ya se inició y no se puede eliminar.' using errcode = '22023';
  end if;
  v_trabajador := private.friends_trabajador_de(p_tarea);
  delete from public.reserva_stock where tarea_id = p_tarea;
  delete from public.asignacion_tarea where tarea_id = p_tarea;
  delete from public.historial_tarea where tarea_id = p_tarea;
  delete from public.tarea where id = p_tarea;
  if v_trabajador is not null then
    perform private.friends_avisar_empleado(v_trabajador, format('La tarea TAR-%s fue eliminada.', lpad(p_tarea::text, 5, '0')));
  end if;
  return jsonb_build_object('id', p_tarea);
end $$;

-- UC4.4: bitácora de tareas canceladas o eliminadas (se lee de public.bitacora, que llenan los triggers).
create function public.friends_bitacora_retiros() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'tarea_id', b.entidad_id, 'accion', b.accion, 'fecha', b.fecha,
           'descripcion', coalesce(b.cambios -> 'antes' ->> 'descripcion', b.cambios -> 'despues' ->> 'descripcion'),
           'usuario', btrim(p.nombres || ' ' || coalesce(p.apellidos, ''))) order by b.id desc), '[]'::jsonb)
    from public.bitacora b left join public.perfil f on f.id = b.actor_id left join public.persona p on p.id = f.persona_id
   where b.entidad = 'tarea'
     and (b.accion = 'DELETE' or (b.accion = 'UPDATE' and b.cambios -> 'despues' ->> 'estado' = 'CANCELADA'))
     and private.gestiona(coalesce((b.cambios -> 'antes' ->> 'sucursal_id')::bigint, (b.cambios -> 'despues' ->> 'sucursal_id')::bigint));
$$;

-- -------------------------------------------------------------------------------------
--  Módulo 6 · Paquetes de decoración
-- -------------------------------------------------------------------------------------

-- Elementos que se pueden poner en un paquete, con su costo referencial.
create function public.friends_elementos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'plantas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'unidad', p.unidad,
                  'costo', coalesce(pl.costo_referencial, p.costo_referencial)) order by p.nombre), '[]'::jsonb)
                  from public.producto p join public.planta pl on pl.producto_id = p.id where p.estado = 'ACTIVO'),
    'materiales', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'unidad', p.unidad,
                  'costo', p.costo_referencial) order by p.nombre), '[]'::jsonb)
                  from public.producto p where p.tipo = 'MATERIAL' and p.estado = 'ACTIVO'),
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'unidad', 'servicio',
                  'costo', s.costo_referencial) order by s.nombre), '[]'::jsonb) from public.servicio s));
end $$;

-- Fila completa de un paquete: elementos, costo, estado derivado y versión.
create function private.friends_fila_paquete(p_paquete bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', q.id, 'codigo', q.codigo, 'nombre', q.nombre, 'tipo_evento', q.tipo_evento, 'estilo', q.estilo,
    'descripcion', q.descripcion, 'especificaciones', q.especificaciones, 'precio', q.precio, 'estado_base', q.estado::text,
    'version', 1 + (select count(*) from public.registro_modificacion m where m.paquete_id = q.id),
    'asignacion', (select jsonb_build_object('id', a.id, 'estado', a.estado::text, 'proyecto_id', a.proyecto_id,
                     'proyecto', pr.nombre, 'proyecto_estado', pr.estado::text, 'sucursal_id', pr.sucursal_id,
                     'cotizacion_estado', (select c.estado::text from public.cotizacion c where c.asignacion_id = a.id
                                            order by c.version desc limit 1))
                     from public.asignacion_paquete a left join public.proyecto pr on pr.id = a.proyecto_id
                    where a.paquete_id = q.id and a.estado::text <> 'CANCELADA' order by a.id desc limit 1),
    'elementos', coalesce((select jsonb_agg(jsonb_build_object(
                    'tipo', case when d.servicio_id is not null then 'SERVICIO' when pd.tipo = 'MATERIAL' then 'MATERIAL' else 'PLANTA' end,
                    'ref_id', coalesce(d.producto_id, d.servicio_id), 'nombre', coalesce(pd.nombre, sv.nombre),
                    'cantidad', d.cantidad, 'costo', coalesce(pd.costo_referencial, sv.costo_referencial)) order by d.id)
                   from public.detalle_paquete d left join public.producto pd on pd.id = d.producto_id
                   left join public.servicio sv on sv.id = d.servicio_id where d.paquete_id = q.id), '[]'::jsonb),
    'imagenes', coalesce((select jsonb_agg(jsonb_build_object('bucket', i.bucket, 'ruta', i.object_path) order by i.orden)
                   from public.imagen_paquete i where i.paquete_id = q.id), '[]'::jsonb))
  from public.paquete q where q.id = p_paquete;
$$;

-- Reemplaza los elementos de un paquete. p_elementos: [{ "tipo": "PLANTA|MATERIAL|SERVICIO", "ref_id": 10, "cantidad": 3 }]
create function private.friends_guardar_elementos(p_paquete bigint, p_elementos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_el record; v_costo numeric;
begin
  if jsonb_typeof(p_elementos) is distinct from 'array' or jsonb_array_length(p_elementos) = 0 then
    raise exception 'El paquete debe tener al menos un elemento.' using errcode = '22023';
  end if;
  delete from public.detalle_paquete where paquete_id = p_paquete;
  for v_el in select * from jsonb_to_recordset(p_elementos) as e(tipo text, ref_id bigint, cantidad numeric) loop
    if v_el.cantidad is null or v_el.cantidad <= 0 then
      raise exception 'La cantidad de cada elemento debe ser mayor que 0.' using errcode = '22023';
    end if;
    if v_el.tipo = 'SERVICIO' then
      select costo_referencial into v_costo from public.servicio where id = v_el.ref_id;
      if not found then raise exception 'Algún elemento ya no existe en el inventario.' using errcode = '22023'; end if;
      insert into public.detalle_paquete (paquete_id, servicio_id, cantidad, precio_unitario) values (p_paquete, v_el.ref_id, v_el.cantidad, v_costo);
    else
      select costo_referencial into v_costo from public.producto
       where id = v_el.ref_id and estado = 'ACTIVO' and tipo = case when v_el.tipo = 'MATERIAL' then 'MATERIAL' else 'PLANTA' end;
      if not found then raise exception 'Algún elemento ya no existe en el inventario.' using errcode = '22023'; end if;
      insert into public.detalle_paquete (paquete_id, producto_id, cantidad, precio_unitario) values (p_paquete, v_el.ref_id, v_el.cantidad, v_costo);
    end if;
  end loop;
end $$;

-- Lista de gestión (Diseñador / Administrador): paquetes activos.
create function public.friends_paquetes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(private.friends_fila_paquete(q.id) order by q.id), '[]'::jsonb)
            from public.paquete q where q.estado = 'ACTIVO');
end $$;

create function public.friends_detalle_paquete(p_paquete bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.paquete where id = p_paquete and estado = 'ACTIVO') then
    raise exception 'El paquete no se encuentra disponible.' using errcode = '22023';
  end if;
  return private.friends_fila_paquete(p_paquete) || jsonb_build_object('auditoria', (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'fecha', m.fecha, 'motivo', m.motivo, 'cambios', m.cambios,
             'usuario', btrim(p.nombres || ' ' || coalesce(p.apellidos, ''))) order by m.id desc), '[]'::jsonb)
      from public.registro_modificacion m left join public.perfil f on f.id = m.actor_id left join public.persona p on p.id = f.persona_id
     where m.paquete_id = p_paquete));
end $$;

-- UC6.1 Crear paquete: queda ACTIVO y sin asignar (Disponible en el catálogo). No reserva inventario.
create function public.friends_crear_paquete(
  p_nombre text, p_tipo_evento text, p_estilo text, p_descripcion text, p_precio numeric, p_elementos jsonb, p_clave uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_id bigint; v_previo bigint;
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden crear paquetes.' using errcode = '42501';
  end if;
  if p_clave is not null then
    perform pg_advisory_xact_lock(hashtextextended('friends-paquete:' || v_actor::text || ':' || p_clave::text, 0));
    select registro_id into v_previo from private.friends_clave where actor = v_actor and clave = p_clave;
    if found then return private.friends_fila_paquete(v_previo) || jsonb_build_object('repetido', true); end if;
  end if;
  if nullif(btrim(p_nombre), '') is null or nullif(btrim(p_tipo_evento), '') is null or nullif(btrim(p_estilo), '') is null
     or nullif(btrim(p_descripcion), '') is null then
    raise exception 'Completa el nombre, el tipo de evento, el estilo y la descripción.' using errcode = '22023';
  end if;
  if p_precio is null or p_precio <= 0 then raise exception 'El precio debe ser un número mayor que 0.' using errcode = '22023'; end if;
  if exists (select 1 from public.paquete where estado = 'ACTIVO' and lower(btrim(nombre)) = lower(btrim(p_nombre))) then
    raise exception 'Ya existe un paquete con el nombre «%».', btrim(p_nombre) using errcode = '23505';
  end if;
  perform pg_advisory_xact_lock(hashtext('friends-codigo-paquete'));
  insert into public.paquete (codigo, nombre, tipo_evento, estilo, descripcion, especificaciones, precio, estado)
  values ('PAQ-' || lpad((coalesce((select max(id) from public.paquete), 0) + 1)::text, 4, '0'),
          btrim(p_nombre), btrim(p_tipo_evento), btrim(p_estilo), btrim(p_descripcion), btrim(p_descripcion), round(p_precio, 2), 'ACTIVO')
  returning id into v_id;
  perform private.friends_guardar_elementos(v_id, p_elementos);
  if p_clave is not null then
    insert into private.friends_clave (actor, clave, entidad, registro_id) values (v_actor, p_clave, 'paquete', v_id);
  end if;
  return private.friends_fila_paquete(v_id);
end $$;

-- UC6.4 Modificar paquete: actualiza datos y elementos y deja el cambio en registro_modificacion.
-- (Ajustar reservas y emitir la nueva cotización de un paquete asignado queda para UC6.6.)
create function public.friends_modificar_paquete(
  p_paquete bigint, p_version integer, p_nombre text, p_especificaciones text, p_precio numeric, p_elementos jsonb, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_antes jsonb;
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden modificar paquetes.' using errcode = '42501';
  end if;
  perform 1 from public.paquete where id = p_paquete and estado = 'ACTIVO' for update;
  if not found then raise exception 'El paquete no se encuentra disponible.' using errcode = '22023'; end if;
  if p_version is not null and p_version <> 1 + (select count(*) from public.registro_modificacion where paquete_id = p_paquete) then
    raise exception 'Otro usuario modificó este paquete mientras lo editabas. Vuelve a abrirlo para ver los datos actuales.' using errcode = '40001';
  end if;
  if nullif(btrim(p_nombre), '') is null then raise exception 'El nombre del paquete es obligatorio.' using errcode = '22023'; end if;
  if p_precio is null or p_precio <= 0 then raise exception 'El precio debe ser un número mayor que 0.' using errcode = '22023'; end if;
  if (private.friends_fila_paquete(p_paquete) -> 'asignacion' ->> 'proyecto_estado') = 'EN_PROGRESO'
     and nullif(btrim(p_motivo), '') is null then
    raise exception 'El paquete está en ejecución: indica el motivo o la solicitud del Cliente.' using errcode = '22023';
  end if;
  v_antes := private.friends_fila_paquete(p_paquete);
  update public.paquete set nombre = btrim(p_nombre), especificaciones = btrim(coalesce(p_especificaciones, '')),
         precio = round(p_precio, 2) where id = p_paquete;
  perform private.friends_guardar_elementos(p_paquete, p_elementos);
  insert into public.registro_modificacion (paquete_id, actor_id, fecha, motivo, cambios)
  values (p_paquete, auth.uid(), now(), coalesce(nullif(btrim(p_motivo), ''), 'Actualización del catálogo'),
          jsonb_build_object('antes', v_antes - 'version' - 'imagenes', 'despues', private.friends_fila_paquete(p_paquete) - 'version' - 'imagenes'));
  return private.friends_fila_paquete(p_paquete);
end $$;

-- UC6.5 Eliminar paquete: baja lógica (INACTIVO) solo si no tiene asignación vigente.
create function public.friends_eliminar_paquete(p_paquete bigint, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_nombre text;
begin
  if private.friends_gestiona_paquetes() is not true then
    raise exception 'Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden eliminar paquetes.' using errcode = '42501';
  end if;
  select nombre into v_nombre from public.paquete where id = p_paquete and estado = 'ACTIVO' for update;
  if not found then raise exception 'El paquete no se encuentra disponible (pudo ser eliminado por otro usuario).' using errcode = '22023'; end if;
  if p_version is not null and p_version <> 1 + (select count(*) from public.registro_modificacion where paquete_id = p_paquete) then
    raise exception 'Otro usuario modificó este paquete. Vuelve a abrirlo antes de eliminarlo.' using errcode = '40001';
  end if;
  if exists (select 1 from public.asignacion_paquete where paquete_id = p_paquete and estado::text <> 'CANCELADA') then
    raise exception 'El paquete está asociado a un proyecto o cliente y no puede eliminarse.' using errcode = '22023';
  end if;
  update public.paquete set estado = 'INACTIVO' where id = p_paquete;
  insert into public.registro_modificacion (paquete_id, actor_id, fecha, motivo, cambios)
  values (p_paquete, auth.uid(), now(), 'Eliminado del catálogo', jsonb_build_object('estado', jsonb_build_array('ACTIVO', 'INACTIVO')));
  return jsonb_build_object('id', p_paquete, 'nombre', v_nombre);
end $$;

-- UC6.3 Catálogo para el Cliente: paquetes disponibles, solo con el precio de venta (nunca el costo).
create function public.friends_catalogo_paquetes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'codigo', q.codigo, 'nombre', q.nombre, 'descripcion', q.descripcion,
           'tipo_evento', q.tipo_evento, 'estilo', q.estilo, 'precio', q.precio,
           'imagenes', coalesce((select jsonb_agg(jsonb_build_object('bucket', i.bucket, 'ruta', i.object_path) order by i.orden)
                                   from public.imagen_paquete i where i.paquete_id = q.id), '[]'::jsonb),
           'elementos', coalesce((select jsonb_agg(jsonb_build_object('tipo', case when d.servicio_id is not null then 'SERVICIO' else pd.tipo::text end,
                                   'nombre', coalesce(pd.nombre, sv.nombre), 'cantidad', d.cantidad) order by d.id)
                                   from public.detalle_paquete d left join public.producto pd on pd.id = d.producto_id
                                   left join public.servicio sv on sv.id = d.servicio_id where d.paquete_id = q.id), '[]'::jsonb))
         order by q.nombre), '[]'::jsonb)
    from public.paquete q
   where auth.uid() is not null and q.estado = 'ACTIVO'
     and not exists (select 1 from public.asignacion_paquete a where a.paquete_id = q.id and a.estado::text <> 'CANCELADA');
$$;

-- Notificaciones del usuario con sesión.
create function public.friends_mis_notificaciones() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'mensaje', n.mensaje, 'fecha', n.fecha, 'medio', n.medio, 'leida', n.leida)
         order by n.id desc), '[]'::jsonb)
    from public.notificacion n where n.perfil_id = auth.uid();
$$;

-- -------------------------------------------------------------------------------------
--  Permisos: las funciones internas no se exponen; las públicas solo con sesión.
-- -------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'private.friends_gestiona_paquetes()', 'private.friends_trabajador_de(bigint)', 'private.friends_ve_tarea(bigint)',
    'private.friends_avisar_empleado(bigint,text)', 'private.friends_reservar_material(bigint,bigint,bigint,numeric)',
    'private.friends_fila_tarea(bigint)', 'private.friends_historial(bigint,text,text,text)',
    'private.friends_bloquear_tarea(bigint,integer)', 'private.friends_fila_paquete(bigint)',
    'private.friends_guardar_elementos(bigint,jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'friends_yo()', 'friends_trabajadores(bigint,date)', 'friends_catalogo_tarea(bigint)',
    'friends_registrar_tarea(bigint,text,text,text,date,text,bigint,jsonb,uuid)', 'friends_tareas()',
    'friends_detalle_tarea(bigint)', 'friends_modificar_tarea(bigint,integer,text,text,text,date,text,bigint,text)',
    'friends_cambiar_estado_tarea(bigint,integer,text,text)', 'friends_eliminar_tarea(bigint,integer)',
    'friends_bitacora_retiros()', 'friends_elementos()', 'friends_paquetes()', 'friends_detalle_paquete(bigint)',
    'friends_crear_paquete(text,text,text,text,numeric,jsonb,uuid)',
    'friends_modificar_paquete(bigint,integer,text,text,numeric,jsonb,text)', 'friends_eliminar_paquete(bigint,integer)',
    'friends_catalogo_paquetes()', 'friends_mis_notificaciones()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
