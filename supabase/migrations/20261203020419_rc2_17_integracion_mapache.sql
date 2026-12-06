do $$ begin
if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_16_lotes_por_tipo' then raise exception 'RC2 cambió o está ocupado'; end if;
end $$;
-- =====================================================================================
--  Grupo Mapache · Gestión de sucursales (UC1-UC5) y Material y proveedores (UC6-UC12)
--  Base: vivero-db (Supabase). Esquema del equipo, migraciones rc2_01 a rc2_16.
--
--  ESTE ARCHIVO ES ADITIVO: solo crea funciones nuevas con prefijo mapache_.
--  No crea, altera ni borra tablas, vistas, políticas, triggers ni funciones de otros grupos.
--  Se puede ejecutar varias veces (create or replace).
--
--  Cómo cargarlo: Supabase > SQL Editor > pegar este archivo > Run (con la cuenta dueña del proyecto).
--
--  Seguridad:
--   * Lecturas (mapache_listar_*, mapache_stock, ...) son SECURITY INVOKER: respetan el RLS
--     que ya tiene la base, así que cada usuario ve solo lo que sus políticas le permiten.
--   * Escrituras son SECURITY DEFINER con search_path vacío, validan el rol con las funciones
--     private.* del equipo y se ejecutan en una sola transacción (todo o nada).
--   * Solo el rol "authenticated" puede ejecutarlas (no anon).
--
--  Reutiliza lo que ya existe en la base:
--   * public.registrar_compra  (UC8), public.atender_alerta (UC11),
--   * private.rc2_generar_alertas_stock + tarea pg_cron diaria (UC11),
--   * vista public.v_stock (UC9), índices únicos de nombre de sucursal y de proveedor.
-- =====================================================================================

-- ------------------------------------------------------------------ utilidades internas
create or replace function public.mapache_bitacora(p_accion text, p_entidad text, p_id text, p_cambios jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.bitacora (actor_id, accion, entidad, entidad_id, cambios)
  values ((select id from public.perfil where id = auth.uid()), p_accion, p_entidad, p_id, coalesce(p_cambios, '{}'::jsonb));
$$;

create or replace function public.mapache_exigir_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.admin() then
    raise exception 'Solo el Administrador puede realizar esta operación.' using errcode = '42501';
  end if;
end $$;

-- Quién soy (para la interfaz): nombre y roles del usuario con sesión.
create or replace function public.mapache_yo()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', f.id,
    'nombre', btrim(p.nombres || ' ' || coalesce(p.apellidos, '')),
    'correo', p.correo,
    'roles', coalesce((select jsonb_agg(lower(r.nombre)) from public.perfil_rol pr join public.rol r on r.id = pr.rol_id
                        where pr.perfil_id = f.id), '[]'::jsonb))
  from public.perfil f join public.persona p on p.id = f.persona_id
  where f.id = auth.uid();
$$;

-- =====================================================================================
--  MÓDULO 1 · GESTIÓN DE SUCURSALES
-- =====================================================================================

create or replace function public.mapache_validar_sucursal(p_nombre text, p_direccion text, p_telefono text, p_id bigint)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if btrim(coalesce(p_nombre, '')) = '' then raise exception 'El nombre es obligatorio.' using errcode = '22023'; end if;
  if length(btrim(p_nombre)) > 100 then raise exception 'El nombre no puede superar 100 caracteres.' using errcode = '22023'; end if;
  if btrim(coalesce(p_direccion, '')) = '' then raise exception 'La dirección es obligatoria.' using errcode = '22023'; end if;
  if length(btrim(p_direccion)) > 200 then raise exception 'La dirección no puede superar 200 caracteres.' using errcode = '22023'; end if;
  if btrim(coalesce(p_telefono, '')) = '' then raise exception 'El teléfono es obligatorio.' using errcode = '22023'; end if;
  if btrim(p_telefono) !~ '^[0-9+()\-\s]{6,20}$' then
    raise exception 'El teléfono solo admite números, +, -, paréntesis y espacios (6 a 20 caracteres).' using errcode = '22023';
  end if;
  if exists (select 1 from public.sucursal
             where lower(btrim(nombre)) = lower(regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'))
               and (p_id is null or id <> p_id)) then
    raise exception 'Ya existe una sucursal con ese nombre. Corrige el nombre.' using errcode = '23505';
  end if;
end $$;

-- UC5: listado con estado, personal vigente y datos clave (lectura con RLS).
create or replace function public.mapache_listar_sucursales()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.codigo), '[]'::jsonb)
  from (
    select s.id, s.codigo, s.nombre, s.direccion, s.telefono, s.estado::text as estado,
           s.fecha_registro, s.fecha_baja,
           (select count(*) from public.asignacion_personal a
             where a.sucursal_id = s.id and a.desde <= now() and (a.hasta is null or a.hasta > now())) as personal
      from public.sucursal s
  ) x;
$$;

-- UC1: registrar sucursal (código SUC-001 automático, estado ACTIVA, bitácora).
create or replace function public.mapache_registrar_sucursal(p_nombre text, p_direccion text, p_telefono text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_codigo text; v_fila public.sucursal;
begin
  perform public.mapache_exigir_admin();
  lock table public.sucursal in share row exclusive mode;   -- código y nombre sin carreras
  perform public.mapache_validar_sucursal(p_nombre, p_direccion, p_telefono, null);
  select 'SUC-' || lpad((coalesce(max(substring(codigo from '^SUC-(\d+)$')::int), 0) + 1)::text, 3, '0')
    into v_codigo from public.sucursal;
  insert into public.sucursal (codigo, nombre, direccion, telefono, estado)
  values (v_codigo, regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'),
          regexp_replace(btrim(p_direccion), '\s+', ' ', 'g'), btrim(p_telefono), 'ACTIVA')
  returning * into v_fila;
  perform public.mapache_bitacora('INSERT', 'sucursal', v_fila.id::text, jsonb_build_object('despues', to_jsonb(v_fila)));
  return to_jsonb(v_fila);
end $$;

-- UC2: editar datos de una sucursal activa.
create or replace function public.mapache_editar_sucursal(p_id bigint, p_nombre text, p_direccion text, p_telefono text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_antes public.sucursal; v_fila public.sucursal;
begin
  perform public.mapache_exigir_admin();
  select * into v_antes from public.sucursal where id = p_id for update;
  if not found then raise exception 'La sucursal no existe.' using errcode = '22023'; end if;
  if v_antes.estado <> 'ACTIVA' then raise exception 'Solo se pueden editar sucursales activas.' using errcode = '22023'; end if;
  perform public.mapache_validar_sucursal(p_nombre, p_direccion, p_telefono, p_id);
  update public.sucursal
     set nombre = regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'),
         direccion = regexp_replace(btrim(p_direccion), '\s+', ' ', 'g'),
         telefono = btrim(p_telefono)
   where id = p_id returning * into v_fila;
  perform public.mapache_bitacora('UPDATE', 'sucursal', p_id::text,
          jsonb_build_object('antes', to_jsonb(v_antes), 'despues', to_jsonb(v_fila)));
  return to_jsonb(v_fila);
end $$;

-- UC3: dar de baja. Exige confirmar el personal (1a) y el stock de materiales (1b).
-- El personal deja de estar asignado (se cierra su asignación, queda el historial).
-- El stock disponible de materiales sale con un AJUSTE "Baja por cierre de sucursal".
create or replace function public.mapache_baja_sucursal(p_id bigint, p_confirma_personal boolean, p_confirma_stock boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_antes public.sucursal; v_fila public.sucursal; v_personal int; v_stock int; r record;
begin
  perform public.mapache_exigir_admin();
  select * into v_antes from public.sucursal where id = p_id for update;
  if not found then raise exception 'La sucursal no existe.' using errcode = '22023'; end if;
  if v_antes.estado <> 'ACTIVA' then raise exception 'La sucursal ya está inactiva.' using errcode = '22023'; end if;

  select count(*) into v_personal from public.asignacion_personal
   where sucursal_id = p_id and hasta is null;
  select count(*) into v_stock
    from public.existencia e join public.stock s on s.id = e.stock_id
    join public.producto p on p.id = s.producto_id
   where s.sucursal_id = p_id and p.tipo = 'MATERIAL' and private.saldo(e.id) > 0;

  if v_personal > 0 and not coalesce(p_confirma_personal, false) then
    raise exception 'La sucursal tiene personal asignado: reasígnalo (Asignar personal) o confirma dejarlo sin sucursal.' using errcode = '22023';
  end if;
  if v_stock > 0 and not coalesce(p_confirma_stock, false) then
    raise exception 'La sucursal tiene stock de materiales: confirma que se da de baja como pérdida.' using errcode = '22023';
  end if;

  update public.asignacion_personal set hasta = now() where sucursal_id = p_id and hasta is null and desde < now();

  for r in select e.id, private.saldo(e.id) as saldo
             from public.existencia e join public.stock s on s.id = e.stock_id
             join public.producto p on p.id = s.producto_id
            where s.sucursal_id = p_id and p.tipo = 'MATERIAL'
            order by e.id loop
    if r.saldo > 0 then
      insert into public.movimiento_stock (tipo, cantidad, actor_id, referencia, existencia_id)
      values ('AJUSTE', -r.saldo, auth.uid(), 'Baja por cierre de sucursal', r.id);
    end if;
  end loop;

  update public.sucursal set estado = 'INACTIVA', fecha_baja = now() where id = p_id returning * into v_fila;
  perform public.mapache_bitacora('BAJA', 'sucursal', p_id::text,
          jsonb_build_object('antes', to_jsonb(v_antes), 'despues', to_jsonb(v_fila),
                             'personal_liberado', v_personal, 'materiales_dados_de_baja', v_stock));
  return to_jsonb(v_fila);
end $$;

-- UC4 paso 2: personal activo con su rol y su asignación vigente (lectura con RLS).
create or replace function public.mapache_listar_personal()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre), '[]'::jsonb)
  from (
    select e.id, btrim(p.nombres || ' ' || coalesce(p.apellidos, '')) as nombre, e.documento, p.telefono,
           (select lower(min(r.nombre)) from public.perfil f
              join public.perfil_rol pr on pr.perfil_id = f.id join public.rol r on r.id = pr.rol_id
             where f.persona_id = e.persona_id and r.nombre in ('SUPERVISOR', 'JARDINERO', 'DISENADOR', 'CONDUCTOR')) as rol,
           a.sucursal_id, s.nombre as sucursal, a.puesto_id, pu.nombre as puesto, a.desde
      from public.empleado e
      join public.persona p on p.id = e.persona_id
      left join public.asignacion_personal a on a.empleado_id = e.id and a.hasta is null
      left join public.sucursal s on s.id = a.sucursal_id
      left join public.puesto pu on pu.id = a.puesto_id
     where e.estado = 'ACTIVO'
  ) x;
$$;

create or replace function public.mapache_listar_puestos()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]'::jsonb)
    from public.puesto where estado = 'ACTIVO';
$$;

-- UC4: asignar personal. Reasignar exige confirmación (3a). Los permisos salen del rol del
-- perfil + la asignación vigente (private.sucursal / private.gestiona), sin configurarlos a mano.
create or replace function public.mapache_asignar_personal(p_sucursal bigint, p_empleado bigint, p_puesto bigint, p_reasignar boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_s public.sucursal; v_actual record; v_nueva public.asignacion_personal;
begin
  perform public.mapache_exigir_admin();
  select * into v_s from public.sucursal where id = p_sucursal;
  if not found then raise exception 'La sucursal no existe.' using errcode = '22023'; end if;
  if v_s.estado <> 'ACTIVA' then raise exception 'No se puede asignar personal a una sucursal inactiva.' using errcode = '22023'; end if;
  if not exists (select 1 from public.empleado where id = p_empleado and estado = 'ACTIVO') then
    raise exception 'El empleado no existe o no está activo.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.puesto where id = p_puesto and estado = 'ACTIVO') then
    raise exception 'Selecciona un puesto activo.' using errcode = '22023';
  end if;
  perform 1 from public.empleado where id = p_empleado for update;   -- serializa asignaciones del empleado
  select a.id, a.sucursal_id, s.nombre into v_actual
    from public.asignacion_personal a join public.sucursal s on s.id = a.sucursal_id
   where a.empleado_id = p_empleado and a.hasta is null;
  if found then
    if v_actual.sucursal_id = p_sucursal then
      raise exception 'El empleado ya está asignado a esta sucursal.' using errcode = '22023';
    end if;
    if not coalesce(p_reasignar, false) then
      raise exception 'El empleado ya está asignado a %. ¿Reasignarlo?', v_actual.nombre using errcode = 'P0001';
    end if;
    update public.asignacion_personal set hasta = now() where id = v_actual.id;
  end if;
  insert into public.asignacion_personal (empleado_id, sucursal_id, puesto_id, desde)
  values (p_empleado, p_sucursal, p_puesto, now()) returning * into v_nueva;
  return to_jsonb(v_nueva);
end $$;

-- =====================================================================================
--  MÓDULO 2 · GESTIÓN DE MATERIAL Y PROVEEDORES
-- =====================================================================================

create or replace function public.mapache_puede_gestionar_catalogo()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (private.admin() or private.rol('SUPERVISOR'));
$$;

-- Catálogo de materiales (producto de tipo MATERIAL).
create or replace function public.mapache_listar_materiales()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre), '[]'::jsonb)
  from (
    select p.id, p.nombre, m.tipo, p.unidad, p.descripcion, p.costo_referencial as costo, p.estado::text as estado
      from public.producto p join public.material m on m.producto_id = p.id
     where p.tipo = 'MATERIAL'
  ) x;
$$;

create or replace function public.mapache_registrar_material(p_nombre text, p_tipo text, p_unidad text, p_descripcion text, p_costo numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not public.mapache_puede_gestionar_catalogo() then
    raise exception 'Solo el Administrador o un Supervisor puede registrar materiales.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_nombre, '')) = '' then raise exception 'El nombre es obligatorio.' using errcode = '22023'; end if;
  if btrim(coalesce(p_tipo, '')) = '' then raise exception 'El tipo de material es obligatorio.' using errcode = '22023'; end if;
  if btrim(coalesce(p_unidad, '')) = '' then raise exception 'La unidad es obligatoria.' using errcode = '22023'; end if;
  if p_costo is null or p_costo < 0 or p_costo::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'El costo referencial debe ser un número mayor o igual a 0.' using errcode = '22023';
  end if;
  if exists (select 1 from public.producto where tipo = 'MATERIAL' and lower(btrim(nombre)) = lower(regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'))) then
    raise exception 'Ya existe un material con ese nombre.' using errcode = '23505';
  end if;
  insert into public.producto (nombre, descripcion, unidad, precio, estado, tipo, costo_referencial)
  values (regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'), coalesce(btrim(p_descripcion), ''), btrim(p_unidad), 0, 'ACTIVO', 'MATERIAL', p_costo)
  returning id into v_id;
  insert into public.material (producto_id, tipo) values (v_id, btrim(p_tipo));
  return jsonb_build_object('id', v_id);
end $$;

-- Proveedores con los materiales que proveen (lectura con RLS).
create or replace function public.mapache_listar_proveedores()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.nombre), '[]'::jsonb)
  from (
    select v.id, v.nombre, v.contacto, v.estado::text as estado, v.fecha_registro, v.fecha_baja, v.registrado_por,
           (select btrim(pe.nombres || ' ' || coalesce(pe.apellidos, '')) from public.perfil f
              join public.persona pe on pe.id = f.persona_id where f.id = v.registrado_por) as registrado_por_nombre,
           coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'tipo', m.tipo) order by p.nombre)
                       from public.proveedor_producto pp join public.producto p on p.id = pp.producto_id
                       left join public.material m on m.producto_id = p.id
                      where pp.proveedor_id = v.id), '[]'::jsonb) as materiales
      from public.proveedor v
  ) x;
$$;

create or replace function public.mapache_validar_proveedor(p_nombre text, p_contacto text, p_materiales bigint[], p_id bigint)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if btrim(coalesce(p_nombre, '')) = '' then raise exception 'El nombre o empresa es obligatorio.' using errcode = '22023'; end if;
  if btrim(coalesce(p_contacto, '')) = '' then raise exception 'El contacto es obligatorio.' using errcode = '22023'; end if;
  if coalesce(cardinality(p_materiales), 0) = 0 then raise exception 'Selecciona al menos un material que provee.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_materiales) m(id)
              left join public.producto p on p.id = m.id and p.tipo = 'MATERIAL' and p.estado = 'ACTIVO'
             where p.id is null) then
    raise exception 'Algún material seleccionado no existe o no está activo.' using errcode = '22023';
  end if;
  if exists (select 1 from public.proveedor
              where lower(btrim(nombre)) = lower(regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'))
                and lower(btrim(contacto)) = lower(btrim(p_contacto))
                and (p_id is null or id <> p_id)) then
    raise exception 'Ya existe un proveedor con ese nombre y contacto.' using errcode = '23505';
  end if;
end $$;

-- UC6: registrar proveedor en el catálogo compartido por todas las sucursales.
create or replace function public.mapache_registrar_proveedor(p_nombre text, p_contacto text, p_materiales bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_fila public.proveedor;
begin
  if not public.mapache_puede_gestionar_catalogo() then
    raise exception 'Solo el Administrador o un Supervisor puede registrar proveedores.' using errcode = '42501';
  end if;
  lock table public.proveedor in share row exclusive mode;   -- evita duplicados simultáneos
  perform public.mapache_validar_proveedor(p_nombre, p_contacto, p_materiales, null);
  insert into public.proveedor (nombre, contacto, estado, registrado_por)
  values (regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'), btrim(p_contacto), 'ACTIVO', auth.uid())
  returning * into v_fila;
  insert into public.proveedor_producto (proveedor_id, producto_id)
  select distinct v_fila.id, m from unnest(p_materiales) m;
  perform public.mapache_bitacora('INSERT', 'proveedor', v_fila.id::text,
          jsonb_build_object('despues', to_jsonb(v_fila), 'materiales', to_jsonb(p_materiales)));
  return to_jsonb(v_fila);
end $$;

-- UC7: editar proveedor. Solo el Administrador o quien lo registró.
create or replace function public.mapache_editar_proveedor(p_id bigint, p_nombre text, p_contacto text, p_materiales bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_antes public.proveedor; v_fila public.proveedor;
begin
  select * into v_antes from public.proveedor where id = p_id for update;
  if not found then raise exception 'El proveedor no existe.' using errcode = '22023'; end if;
  if v_antes.estado <> 'ACTIVO' then raise exception 'Solo se pueden editar proveedores activos.' using errcode = '22023'; end if;
  if auth.uid() is null or not (private.admin() or v_antes.registrado_por = auth.uid()) then
    raise exception 'Solo el Administrador o quien registró al proveedor puede editarlo.' using errcode = '42501';
  end if;
  perform public.mapache_validar_proveedor(p_nombre, p_contacto, p_materiales, p_id);
  update public.proveedor set nombre = regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'), contacto = btrim(p_contacto)
   where id = p_id returning * into v_fila;
  delete from public.proveedor_producto where proveedor_id = p_id and producto_id <> all (p_materiales);
  insert into public.proveedor_producto (proveedor_id, producto_id)
  select distinct p_id, m from unnest(p_materiales) m
   where not exists (select 1 from public.proveedor_producto x where x.proveedor_id = p_id and x.producto_id = m);
  perform public.mapache_bitacora('UPDATE', 'proveedor', p_id::text,
          jsonb_build_object('antes', to_jsonb(v_antes), 'despues', to_jsonb(v_fila), 'materiales', to_jsonb(p_materiales)));
  return to_jsonb(v_fila);
end $$;

-- UC10: dar de baja proveedor (solo Administrador). Conserva su historial de compras.
create or replace function public.mapache_baja_proveedor(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_antes public.proveedor; v_fila public.proveedor;
begin
  perform public.mapache_exigir_admin();
  select * into v_antes from public.proveedor where id = p_id for update;
  if not found then raise exception 'El proveedor no existe.' using errcode = '22023'; end if;
  if v_antes.estado <> 'ACTIVO' then raise exception 'El proveedor ya está inactivo.' using errcode = '22023'; end if;
  if exists (select 1 from public.compra where proveedor_id = p_id and estado = 'PENDIENTE') then
    raise exception 'El proveedor tiene una compra pendiente de recepción: ciérrala o cancélala antes de darlo de baja.' using errcode = '22023';
  end if;
  update public.proveedor set estado = 'INACTIVO', fecha_baja = now() where id = p_id returning * into v_fila;
  perform public.mapache_bitacora('BAJA', 'proveedor', p_id::text, jsonb_build_object('antes', to_jsonb(v_antes), 'despues', to_jsonb(v_fila)));
  return to_jsonb(v_fila);
end $$;

-- Asegura que el material tenga stock y existencia en la sucursal (uso interno).
create or replace function public.mapache_asegurar_existencia(p_sucursal bigint, p_material bigint, p_umbral numeric)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_stock bigint; v_existencia bigint;
begin
  if not exists (select 1 from public.producto where id = p_material and tipo = 'MATERIAL' and estado = 'ACTIVO') then
    raise exception 'El material no existe o no está activo.' using errcode = '22023';
  end if;
  insert into public.stock (producto_id, sucursal_id, umbral_minimo)
  values (p_material, p_sucursal, p_umbral)
  on conflict (producto_id, sucursal_id) do nothing;
  select id into v_stock from public.stock where producto_id = p_material and sucursal_id = p_sucursal;
  select id into v_existencia from public.existencia where stock_id = v_stock order by id limit 1;
  if v_existencia is null then
    insert into public.existencia (stock_id, codigo) values (v_stock, 'GENERAL') returning id into v_existencia;
  end if;
  return v_existencia;
end $$;

-- UC9: stock de materiales por sucursal (lectura con RLS sobre stock).
create or replace function public.mapache_stock(p_sucursal bigint default null)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.sucursal, x.material), '[]'::jsonb)
  from (
    select st.id as stock_id, st.sucursal_id, su.nombre as sucursal, su.estado::text as sucursal_estado,
           st.producto_id as material_id, pr.nombre as material, m.tipo, pr.unidad,
           v.cantidad, v.reservada, v.disponible, st.umbral_minimo as umbral,
           (v.disponible < st.umbral_minimo) as bajo
      from public.stock st
      join public.v_stock v on v.id = st.id
      join public.sucursal su on su.id = st.sucursal_id
      join public.producto pr on pr.id = st.producto_id and pr.tipo = 'MATERIAL'
      left join public.material m on m.producto_id = pr.id
     where p_sucursal is null or st.sucursal_id = p_sucursal
  ) x;
$$;

-- UC12: definir o modificar el umbral mínimo por material y sucursal. No toca alertas ya generadas.
create or replace function public.mapache_configurar_umbral(p_sucursal bigint, p_material bigint, p_umbral numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_antes numeric; v_stock public.stock;
begin
  if auth.uid() is null or not private.gestiona(p_sucursal) then
    raise exception 'Solo el Administrador o el Supervisor de la sucursal puede definir umbrales.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sucursal where id = p_sucursal and estado = 'ACTIVA') then
    raise exception 'La sucursal no existe o está inactiva.' using errcode = '22023';
  end if;
  if p_umbral is null or p_umbral <= 0 or p_umbral::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'El umbral debe ser un número positivo.' using errcode = '22023';
  end if;
  select umbral_minimo into v_antes from public.stock where producto_id = p_material and sucursal_id = p_sucursal;
  perform public.mapache_asegurar_existencia(p_sucursal, p_material, p_umbral);
  update public.stock set umbral_minimo = p_umbral where producto_id = p_material and sucursal_id = p_sucursal
  returning * into v_stock;
  perform public.mapache_bitacora('UMBRAL', 'stock', v_stock.id::text,
          jsonb_build_object('antes', v_antes, 'despues', p_umbral, 'sucursal_id', p_sucursal, 'material_id', p_material));
  return to_jsonb(v_stock);
end $$;

-- UC8: registrar compra de materiales. Prepara las existencias y delega en public.registrar_compra
-- (del equipo), que valida proveedor activo, sucursal activa y permisos, guarda la compra, su detalle
-- y las ENTRADAS de stock en la misma transacción (todo o nada). Items: [{material_id, cantidad, precio_unitario}].
create or replace function public.mapache_registrar_compra(p_sucursal bigint, p_proveedor bigint, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_items jsonb := '[]'::jsonb; it record; v_existencia bigint; v_compra bigint;
begin
  if auth.uid() is null or not private.gestiona(p_sucursal) then
    raise exception 'Solo el Administrador o el Supervisor de la sucursal puede registrar compras.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sucursal where id = p_sucursal and estado = 'ACTIVA') then
    raise exception 'La sucursal no existe o está inactiva.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.proveedor where id = p_proveedor and estado = 'ACTIVO') then
    raise exception 'El proveedor no existe o está inactivo. Regístralo primero (Registrar proveedor).' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos un material a la compra.' using errcode = '22023';
  end if;
  for it in select * from jsonb_to_recordset(p_items) i(material_id bigint, cantidad numeric, precio_unitario numeric, observacion text) loop
    if it.cantidad is null or it.cantidad <= 0 then raise exception 'La cantidad debe ser mayor que 0.' using errcode = '22023'; end if;
    if it.precio_unitario is null or it.precio_unitario < 0 then raise exception 'El precio debe ser mayor o igual a 0.' using errcode = '22023'; end if;
    -- material nuevo en la sucursal: se crea su stock con umbral 1 (ajustable con UC12)
    v_existencia := public.mapache_asegurar_existencia(p_sucursal, it.material_id, 1);
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'existencia_id', v_existencia, 'cantidad', it.cantidad, 'precio_unitario', it.precio_unitario,
      'observacion', coalesce(it.observacion, '')));
  end loop;
  v_compra := public.registrar_compra(p_sucursal, p_proveedor, v_items, null);
  return jsonb_build_object('id', v_compra, 'comprobante', 'CMP-' || lpad(v_compra::text, 6, '0'));
end $$;

-- UC8: compras con su detalle y total (comprobante). Lectura con RLS.
create or replace function public.mapache_listar_compras()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha desc), '[]'::jsonb)
  from (
    select c.id, 'CMP-' || lpad(c.id::text, 6, '0') as comprobante, c.fecha, c.estado::text as estado,
           c.proveedor_id, pv.nombre as proveedor,
           coalesce(cd.sucursal_id, o.sucursal_id) as sucursal_id, su.nombre as sucursal,
           (select btrim(pe.nombres || ' ' || coalesce(pe.apellidos, '')) from public.perfil f
              join public.persona pe on pe.id = f.persona_id where f.id = c.actor_id) as usuario,
           coalesce((select sum(d.cantidad * d.precio_unitario) from public.detalle_compra d where d.compra_id = c.id), 0) as total,
           coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'material_id', d.producto_id, 'material', p.nombre,
                                                         'unidad', p.unidad, 'cantidad', d.cantidad,
                                                         'precio_unitario', d.precio_unitario,
                                                         'subtotal', d.cantidad * d.precio_unitario) order by d.id)
                       from public.detalle_compra d join public.producto p on p.id = d.producto_id
                      where d.compra_id = c.id), '[]'::jsonb) as items
      from public.compra c
      left join public.proveedor pv on pv.id = c.proveedor_id
      left join public.compra_directa cd on cd.compra_id = c.id
      left join public.compra_orden co on co.compra_id = c.id
      left join public.orden_compra o on o.id = co.orden_id
      left join public.sucursal su on su.id = coalesce(cd.sucursal_id, o.sucursal_id)
  ) x;
$$;

-- Movimientos de stock de materiales (trazabilidad de UC3, UC8). Lectura con RLS.
create or replace function public.mapache_listar_movimientos()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha desc, x.id desc), '[]'::jsonb)
  from (
    select m.id, m.fecha, m.tipo, m.cantidad, m.referencia, st.sucursal_id, su.nombre as sucursal,
           st.producto_id as material_id, p.nombre as material, p.unidad,
           case when m.detalle_compra_id is not null then 'Compra'
                when m.detalle_venta_id is not null then 'Venta'
                when m.reserva_id is not null then 'Reserva'
                when exists (select 1 from public.detalle_traslado_stock t where t.salida_id = m.id or t.entrada_id = m.id) then 'Traslado'
                else 'Ajuste' end as origen,
           (select btrim(pe.nombres || ' ' || coalesce(pe.apellidos, '')) from public.perfil f
              join public.persona pe on pe.id = f.persona_id where f.id = m.actor_id) as usuario
      from public.movimiento_stock m
      join public.existencia e on e.id = m.existencia_id
      join public.stock st on st.id = e.stock_id
      join public.sucursal su on su.id = st.sucursal_id
      join public.producto p on p.id = st.producto_id and p.tipo = 'MATERIAL'
  ) x;
$$;

-- UC11: alertas de bajo stock (las genera la tarea diaria vivero-rc2-alertas-stock). Lectura con RLS.
create or replace function public.mapache_listar_alertas()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.atendida, x.fecha desc), '[]'::jsonb)
  from (
    select a.id, a.fecha, a.mensaje, a.atendida, a.fecha_atencion,
           st.id as stock_id, st.sucursal_id, su.nombre as sucursal, st.producto_id as material_id, p.nombre as material,
           p.unidad, v.disponible, st.umbral_minimo as umbral,
           (select btrim(pe.nombres || ' ' || coalesce(pe.apellidos, '')) from public.perfil f
              join public.persona pe on pe.id = f.persona_id where f.id = a.atendida_por) as atendida_por
      from public.alerta a
      join public.stock st on st.id = a.stock_id
      join public.v_stock v on v.id = st.id
      join public.sucursal su on su.id = st.sucursal_id
      join public.producto p on p.id = st.producto_id and p.tipo = 'MATERIAL'
  ) x;
$$;

-- UC11: verificación manual (además de la diaria automática). Solo Administrador.
create or replace function public.mapache_verificar_stock()
returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform public.mapache_exigir_admin();
  return private.rc2_generar_alertas_stock();
end $$;

-- ------------------------------------------------------------------ permisos de ejecución
do $$
declare f text;
begin
  foreach f in array array[
    'mapache_bitacora(text,text,text,jsonb)', 'mapache_exigir_admin()', 'mapache_validar_sucursal(text,text,text,bigint)',
    'mapache_puede_gestionar_catalogo()', 'mapache_validar_proveedor(text,text,bigint[],bigint)',
    'mapache_asegurar_existencia(bigint,bigint,numeric)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);   -- solo uso interno
  end loop;
  foreach f in array array[
    'mapache_yo()', 'mapache_listar_sucursales()', 'mapache_registrar_sucursal(text,text,text)',
    'mapache_editar_sucursal(bigint,text,text,text)', 'mapache_baja_sucursal(bigint,boolean,boolean)',
    'mapache_listar_personal()', 'mapache_listar_puestos()', 'mapache_asignar_personal(bigint,bigint,bigint,boolean)',
    'mapache_listar_materiales()', 'mapache_registrar_material(text,text,text,text,numeric)',
    'mapache_listar_proveedores()', 'mapache_registrar_proveedor(text,text,bigint[])',
    'mapache_editar_proveedor(bigint,text,text,bigint[])', 'mapache_baja_proveedor(bigint)',
    'mapache_stock(bigint)', 'mapache_configurar_umbral(bigint,bigint,numeric)',
    'mapache_registrar_compra(bigint,bigint,jsonb)', 'mapache_listar_compras()', 'mapache_listar_movimientos()',
    'mapache_listar_alertas()', 'mapache_verificar_stock()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
