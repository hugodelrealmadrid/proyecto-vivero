-- =====================================================================
--  Gestión de sucursales (Grupo Mapache) - UC1 a UC4  ·  Supabase / PostgreSQL
--
--  Cómo cargarlo: Supabase > SQL Editor > pegar este archivo > Run.
--  Es idempotente: se puede volver a ejecutar (recrea las funciones y no duplica datos de prueba).
--
--  Las tablas empleado, material, stock_material y movimiento_material son el MÍNIMO que
--  necesitan UC1-UC4. Pertenecen a los módulos de Personal (Code³) y Material/Proveedores
--  (Mapache, UC6-UC12): al integrar con la base común del grupo, se mantienen sus nombres de
--  columna y solo se elimina lo que ya exista allí.
-- =====================================================================

create table if not exists sucursal (
  id         bigint generated always as identity primary key,
  codigo     text not null unique,                       -- SUC-001, SUC-002...
  nombre     text not null,
  direccion  text not null,
  telefono   text not null,
  estado     text not null default 'Activa' check (estado in ('Activa','Inactiva')),
  creada_por text not null,
  creada_en  timestamptz not null default now(),
  baja_por   text,
  baja_en    timestamptz
);
create unique index if not exists ux_sucursal_nombre on sucursal (lower(nombre));   -- nombre único (también en BD)

create table if not exists empleado (
  id           bigint generated always as identity primary key,
  nombre       text not null,
  rol          text not null check (rol in ('supervisor','jardinero','disenador','conductor')),
  documento    text not null unique,
  telefono     text,
  sucursal_id  bigint references sucursal(id),            -- null = sin sucursal (la asigna UC4)
  disponible   boolean not null default false,            -- marcado para reasignación
  permisos     text[] not null default '{}',
  fecha_ingreso date not null default current_date,
  fecha_baja   timestamptz,
  motivo_baja  text
);

create table if not exists material (
  id     bigint generated always as identity primary key,
  nombre text not null unique,
  unidad text not null default 'unidad'
);

create table if not exists stock_material (
  id            bigint generated always as identity primary key,
  material_id   bigint not null references material(id),
  sucursal_id   bigint not null references sucursal(id),
  cantidad      numeric(10,2) not null default 0 check (cantidad >= 0),
  umbral_minimo numeric(10,2) check (umbral_minimo is null or umbral_minimo >= 0),
  unique (material_id, sucursal_id)
);

create table if not exists movimiento_material (
  id                bigint generated always as identity primary key,
  stock_material_id bigint not null references stock_material(id),
  tipo              text not null check (tipo in ('Compra','Consumo','Ajuste','Baja por cierre de sucursal')),
  cantidad          numeric(10,2) not null,               -- positiva entra, negativa sale
  usuario           text,
  fecha             timestamptz not null default now()
);

create table if not exists bitacora (
  id          bigint generated always as identity primary key,
  entidad     text not null,
  registro_id bigint not null,
  accion      text not null,
  detalle     text,
  usuario     text,
  fecha       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
--  Reglas como funciones: cada operación es atómica (todo o nada).
--  Los mensajes de error se muestran tal cual en la interfaz.
-- ---------------------------------------------------------------------

create or replace function fn_validar_sucursal(p_nombre text, p_direccion text, p_telefono text, p_id bigint)
returns void language plpgsql as $$
begin
  if btrim(coalesce(p_nombre,'')) = '' then raise exception 'El nombre es obligatorio.'; end if;
  if btrim(coalesce(p_direccion,'')) = '' then raise exception 'La dirección es obligatoria.'; end if;
  if btrim(coalesce(p_telefono,'')) = '' then raise exception 'El teléfono es obligatorio.'; end if;
  if btrim(p_telefono) !~ '^[0-9+()\-\s]{6,20}$' then
    raise exception 'El teléfono solo admite números, +, -, paréntesis y espacios (6 a 20 caracteres).';
  end if;
  if exists (select 1 from sucursal where lower(nombre) = lower(regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'))
             and (p_id is null or id <> p_id)) then
    raise exception 'Ya existe una sucursal con ese nombre. Corrige el nombre.';
  end if;
end $$;

-- UC1: registrar sucursal (código automático SUC-001..., estado Activa, auditoría)
create or replace function fn_registrar_sucursal(p_nombre text, p_direccion text, p_telefono text, p_actor text)
returns sucursal language plpgsql as $$
declare v_codigo text; v_fila sucursal;
begin
  lock table sucursal in share row exclusive mode;
  perform fn_validar_sucursal(p_nombre, p_direccion, p_telefono, null);
  select 'SUC-' || lpad((coalesce(max(substring(codigo from 5)::int), 0) + 1)::text, 3, '0')
    into v_codigo from sucursal;
  insert into sucursal (codigo, nombre, direccion, telefono, creada_por)
  values (v_codigo, regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'),
          regexp_replace(btrim(p_direccion), '\s+', ' ', 'g'), btrim(p_telefono), p_actor)
  returning * into v_fila;
  insert into bitacora (entidad, registro_id, accion, detalle, usuario)
  values ('sucursal', v_fila.id, 'Crear', 'Sucursal ' || v_fila.codigo || ' registrada', p_actor);
  return v_fila;
end $$;

-- UC2: editar datos de una sucursal activa
create or replace function fn_editar_sucursal(p_id bigint, p_nombre text, p_direccion text, p_telefono text, p_actor text)
returns sucursal language plpgsql as $$
declare v_fila sucursal;
begin
  select * into v_fila from sucursal where id = p_id for update;
  if not found then raise exception 'La sucursal no existe.'; end if;
  if v_fila.estado <> 'Activa' then raise exception 'Solo se pueden editar sucursales activas.'; end if;
  perform fn_validar_sucursal(p_nombre, p_direccion, p_telefono, p_id);
  update sucursal set nombre = regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'),
                      direccion = regexp_replace(btrim(p_direccion), '\s+', ' ', 'g'),
                      telefono = btrim(p_telefono)
   where id = p_id returning * into v_fila;
  insert into bitacora (entidad, registro_id, accion, detalle, usuario)
  values ('sucursal', p_id, 'Modificar', 'Datos de ' || v_fila.codigo || ' actualizados', p_actor);
  return v_fila;
end $$;

-- UC3: dar de baja. Exige confirmar explícitamente el personal y el stock pendientes (1a, 1b).
create or replace function fn_baja_sucursal(p_id bigint, p_confirma_personal boolean, p_confirma_stock boolean, p_actor text)
returns sucursal language plpgsql as $$
declare v_fila sucursal; v_personal int; v_stock int;
begin
  select * into v_fila from sucursal where id = p_id for update;
  if not found then raise exception 'La sucursal no existe.'; end if;
  if v_fila.estado <> 'Activa' then raise exception 'La sucursal ya está inactiva.'; end if;
  select count(*) into v_personal from empleado where sucursal_id = p_id;
  select count(*) into v_stock from stock_material where sucursal_id = p_id and cantidad > 0;
  if v_personal > 0 and not coalesce(p_confirma_personal, false) then
    raise exception 'La sucursal tiene personal asignado: reasígnalo (Asignar personal) o confirma dejarlo sin sucursal.';
  end if;
  if v_stock > 0 and not coalesce(p_confirma_stock, false) then
    raise exception 'La sucursal tiene stock de materiales: confirma que se da de baja como pérdida.';
  end if;
  update empleado set sucursal_id = null, disponible = false where sucursal_id = p_id;
  insert into movimiento_material (stock_material_id, tipo, cantidad, usuario)
    select id, 'Baja por cierre de sucursal', -cantidad, p_actor
      from stock_material where sucursal_id = p_id and cantidad > 0;
  update stock_material set cantidad = 0 where sucursal_id = p_id;
  update sucursal set estado = 'Inactiva', baja_por = p_actor, baja_en = now()
   where id = p_id returning * into v_fila;
  insert into bitacora (entidad, registro_id, accion, detalle, usuario)
  values ('sucursal', p_id, 'Baja', v_fila.codigo || ' dada de baja; ' || v_personal || ' empleados sin sucursal; '
          || v_stock || ' stocks en cero', p_actor);
  return v_fila;
end $$;

-- UC4: asignar personal (permisos automáticos según el rol; reasignar solo con confirmación)
create or replace function fn_asignar_personal(p_sucursal bigint, p_empleado bigint, p_reasignar boolean, p_actor text)
returns empleado language plpgsql as $$
declare v_s sucursal; v_e empleado; v_actual text; v_permisos text[];
begin
  select * into v_s from sucursal where id = p_sucursal;
  if not found then raise exception 'La sucursal no existe.'; end if;
  if v_s.estado <> 'Activa' then raise exception 'No se puede asignar personal a una sucursal inactiva.'; end if;
  select * into v_e from empleado where id = p_empleado for update;
  if not found then raise exception 'El empleado no existe.'; end if;
  if v_e.sucursal_id = p_sucursal then raise exception 'El empleado ya está asignado a esta sucursal.'; end if;
  if v_e.sucursal_id is not null and not coalesce(p_reasignar, false) then
    select nombre into v_actual from sucursal where id = v_e.sucursal_id;
    raise exception 'El empleado ya está asignado a %. ¿Reasignarlo?', v_actual;
  end if;
  v_permisos := case v_e.rol
    when 'supervisor' then array['ver_sucursal','gestionar_tareas','registrar_ventas','ver_stock']
    when 'jardinero'  then array['ver_tareas_asignadas','registrar_actividad_cuidado']
    when 'disenador'  then array['ver_paquetes','gestionar_paquetes']
    when 'conductor'  then array['ver_entregas_asignadas','actualizar_estado_entrega']
  end;
  update empleado set sucursal_id = p_sucursal, disponible = false, permisos = v_permisos
   where id = p_empleado returning * into v_e;
  insert into bitacora (entidad, registro_id, accion, detalle, usuario)
  values ('empleado', p_empleado, 'Asignar', v_e.nombre || ' asignado a ' || v_s.codigo, p_actor);
  return v_e;
end $$;

-- ---------------------------------------------------------------------
--  Seguridad (importante)
--  El login del proyecto es el servidor Node de la rama machape, no Supabase Auth.
--  Por eso, para DESARROLLO se permite el rol anon. Antes de publicar: migrar el login a
--  Supabase Auth y reemplazar estas políticas por "to authenticated" + rol de administrador.
-- ---------------------------------------------------------------------
alter table sucursal            enable row level security;
alter table empleado            enable row level security;
alter table material            enable row level security;
alter table stock_material      enable row level security;
alter table movimiento_material enable row level security;
alter table bitacora            enable row level security;

do $$
declare t text;
begin
  foreach t in array array['sucursal','empleado','material','stock_material','movimiento_material','bitacora'] loop
    execute format('drop policy if exists dev_all on %I', t);
    execute format('create policy dev_all on %I for all to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
--  Datos de prueba (solo si las tablas están vacías)
-- ---------------------------------------------------------------------
insert into sucursal (codigo, nombre, direccion, telefono, creada_por)
select * from (values
  ('SUC-001', 'Sucursal Central',     'Av. América #1234, Cochabamba',         '4401010', 'Administrador'),
  ('SUC-002', 'Sucursal Quillacollo', 'Av. Blanco Galindo Km 12, Quillacollo', '4262020', 'Administrador')
) v(codigo, nombre, direccion, telefono, creada_por)
where not exists (select 1 from sucursal);

insert into empleado (nombre, rol, documento, telefono, sucursal_id, disponible)
select * from (values
  ('Lucía Fernández Vega', 'supervisor', '1000002', '70000002', 1::bigint, false),
  ('Pedro Quispe Choque',  'jardinero',  '1000003', '70000003', 1::bigint, false),
  ('Andrea Salazar Ríos',  'disenador',  '1000005', '70000005', 1::bigint, false),
  ('Miguel Torrez López',  'conductor',  '1000006', '70000006', 1::bigint, false),
  ('Jorge Vargas Cruz',    'supervisor', '1000007', '70000007', 2::bigint, false),
  ('Elena Rocha Mendoza',  'jardinero',  '1000008', '70000008', 2::bigint, true),
  ('Diego Arce Villca',    'jardinero',  '1000009', null,       null::bigint, false)
) v(nombre, rol, documento, telefono, sucursal_id, disponible)
where not exists (select 1 from empleado);

insert into material (nombre, unidad)
select * from (values ('Tierra negra (bolsa 25 kg)', 'bolsa'), ('Insecticida orgánico (litro)', 'litro'), ('Macetas de barro N.° 5', 'unidad')) v(nombre, unidad)
where not exists (select 1 from material);

insert into stock_material (material_id, sucursal_id, cantidad, umbral_minimo)
select * from (values (1::bigint, 1::bigint, 40::numeric, 10::numeric), (2::bigint, 1::bigint, 3::numeric, 5::numeric), (3::bigint, 2::bigint, 25::numeric, 10::numeric)) v(m, s, c, u)
where not exists (select 1 from stock_material);
