-- =====================================================================================
--  rc2_27 · Friends: consumo de materiales al completar una tarea e imágenes de paquetes
--  BORRADOR para revisar y aplicar en vivero-db después de rc2_26 (Friends).
--
--  1. friends_completar_tarea: cierre de la tarea con los materiales realmente usados,
--     según lo acordado con Mapache:
--       - Se usó todo o parte: reserva_stock.utilizada = lo usado, la reserva pasa a CONSUMIDA
--         y se registra una SALIDA en movimiento_stock por lo usado, con reserva_id y el
--         mismo lote (existencia). El sobrante vuelve al disponible al cerrarse la reserva.
--       - No se usó nada: utilizada = 0 y la reserva pasa a LIBERADA, sin salida.
--     Primero se registran las salidas y se cierran las reservas; al final se llama al cambio de
--     estado a COMPLETADA (que ya no encuentra reservas activas, así que no descuenta dos veces).
--     Todo es una sola transacción: un error deshace todo y un reintento falla por versión o por
--     estado (no duplica la salida).
--     El saldo se calcula con movimiento_stock: no se edita existencia.
--
--  2. Bucket de Storage "paquetes" para las imágenes (hasta 3 por paquete, 400 KB cada una)
--     y friends_guardar_imagenes para registrar sus rutas en imagen_paquete.
-- =====================================================================================

-- -------------------------------------------------------------------------------------
--  1. Completar tarea con consumo de materiales (UC4.3, HU-4.3c)
-- -------------------------------------------------------------------------------------
-- p_materiales: [{"material_id": <producto_id>, "cantidad": <usado>}, ...]
-- Un material de la tarea que no venga en la lista se toma como usado por completo (lo reservado).
create or replace function public.friends_completar_tarea(p_tarea bigint, p_version integer, p_materiales jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_material bigint;
  v_usado numeric;
  v_resto numeric;
  v_toma numeric;
  v_nombre text;
  v_reservado numeric;
  v_reserva record;
  v_estado text;
begin
  if p_materiales is null then p_materiales := '[]'::jsonb; end if;
  if jsonb_typeof(p_materiales) <> 'array' then
    raise exception 'Los materiales usados deben enviarse como lista.' using errcode = '22023';
  end if;

  -- Se bloquea la tarea para que dos cierres a la vez no registren el consumo dos veces.
  -- Versión y permisos los revisa friends_cambiar_estado_tarea al final; si fallan, todo se deshace.
  select t.estado::text into v_estado from public.tarea t where t.id = p_tarea for update;
  if not found then raise exception 'La tarea no existe.' using errcode = '22023'; end if;
  if v_estado <> 'EN_PROGRESO' then
    raise exception 'Solo se puede completar una tarea que está En Trabajo.' using errcode = '22023';
  end if;

  -- Validar la lista: cada material debe pertenecer a la tarea, sin repetir y con cantidad >= 0.
  for v_item in select * from jsonb_array_elements(p_materiales) loop
    v_material := (v_item ->> 'material_id')::bigint;
    v_usado := (v_item ->> 'cantidad')::numeric;
    if v_material is null or v_usado is null or v_usado < 0 or v_usado in ('NaN'::numeric, 'Infinity'::numeric) then
      raise exception 'La cantidad usada de cada material debe ser un número igual o mayor que 0.' using errcode = '22023';
    end if;
    if (select count(*) from jsonb_array_elements(p_materiales) x where (x ->> 'material_id')::bigint = v_material) > 1 then
      raise exception 'Un material está repetido en la lista de materiales usados.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.reserva_stock r join public.existencia e on e.id = r.existencia_id
                     join public.stock s on s.id = e.stock_id
                    where r.tarea_id = p_tarea and r.estado = 'ACTIVA' and s.producto_id = v_material) then
      raise exception 'Un material indicado no tiene reserva activa en esta tarea.' using errcode = '22023';
    end if;
  end loop;

  -- Cerrar las reservas activas de la tarea, material por material y lote por lote.
  for v_material, v_nombre, v_reservado in
    select s.producto_id, p.nombre, sum(r.cantidad - r.utilizada)
      from public.reserva_stock r
      join public.existencia e on e.id = r.existencia_id
      join public.stock s on s.id = e.stock_id
      join public.producto p on p.id = s.producto_id
     where r.tarea_id = p_tarea and r.estado = 'ACTIVA'
     group by s.producto_id, p.nombre
     order by s.producto_id
  loop
    select (x ->> 'cantidad')::numeric into v_usado
      from jsonb_array_elements(p_materiales) x where (x ->> 'material_id')::bigint = v_material;
    v_usado := coalesce(v_usado, v_reservado);
    if v_usado > v_reservado then
      raise exception 'Se usó más % (%) de lo reservado (%). Registra primero el material adicional.',
        v_nombre, v_usado, v_reservado using errcode = '22023';
    end if;
    v_resto := v_usado;
    for v_reserva in
      select r.* from public.reserva_stock r
        join public.existencia e on e.id = r.existencia_id
        join public.stock s on s.id = e.stock_id
       where r.tarea_id = p_tarea and r.estado = 'ACTIVA' and s.producto_id = v_material
       order by r.existencia_id, r.id
       for update of r
    loop
      v_toma := least(v_resto, v_reserva.cantidad - v_reserva.utilizada);
      if v_toma > 0 then
        update public.reserva_stock set utilizada = utilizada + v_toma, estado = 'CONSUMIDA' where id = v_reserva.id;
        insert into public.movimiento_stock (tipo, cantidad, actor_id, existencia_id, reserva_id)
        values ('SALIDA', -v_toma, auth.uid(), v_reserva.existencia_id, v_reserva.id);
        v_resto := v_resto - v_toma;
      elsif v_reserva.utilizada > 0 then
        -- Ya tenía consumo anterior: se cierra como CONSUMIDA sin nueva salida.
        update public.reserva_stock set estado = 'CONSUMIDA' where id = v_reserva.id;
      else
        -- No se usó nada de este lote: vuelve completo al disponible.
        update public.reserva_stock set estado = 'LIBERADA' where id = v_reserva.id;
      end if;
    end loop;
  end loop;

  -- Recién ahora el cambio de estado EN_PROGRESO -> COMPLETADA, con las reglas de siempre (versión,
  -- permisos, historial y aviso). Va al final porque esa función también cierra las reservas que
  -- sigan ACTIVAS: como ya quedaron cerradas arriba, el consumo se registra una sola vez.
  perform public.friends_cambiar_estado_tarea(p_tarea, p_version, 'COMPLETAR', null);

  return private.friends_fila_tarea(p_tarea);
end $$;

revoke all on function public.friends_completar_tarea(bigint, integer, jsonb) from public, anon;
grant execute on function public.friends_completar_tarea(bigint, integer, jsonb) to authenticated;

-- -------------------------------------------------------------------------------------
--  2. Imágenes de paquetes (UC6.1, UC6.3)
-- -------------------------------------------------------------------------------------
-- Bucket público de lectura (el catálogo se muestra al Cliente); solo imágenes de hasta 400 KB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('paquetes', 'paquetes', true, 409600, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Subir, reemplazar o borrar imágenes: solo el Administrador o el Diseñador (Encargado de Paquetes).
create policy friends_paquetes_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'paquetes' and ((select private.admin()) or (select private.rol('DISENADOR'))));
create policy friends_paquetes_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'paquetes' and ((select private.admin()) or (select private.rol('DISENADOR'))));
create policy friends_paquetes_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'paquetes' and ((select private.admin()) or (select private.rol('DISENADOR'))));

-- Registra las imágenes ya subidas de un paquete (reemplaza las anteriores, en el orden recibido).
-- p_rutas: ["<paquete_id>/1-foto.jpg", ...]  (máximo 3; deben estar dentro de la carpeta del paquete)
create or replace function public.friends_guardar_imagenes(p_paquete bigint, p_rutas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ruta text; v_orden integer := 0;
begin
  if not private.friends_gestiona_paquetes() then
    raise exception 'Solo el Encargado de Paquetes o el Administrador pueden cambiar las imágenes.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.paquete where id = p_paquete) then
    raise exception 'El paquete no existe.' using errcode = '22023';
  end if;
  if p_rutas is null or jsonb_typeof(p_rutas) <> 'array' or jsonb_array_length(p_rutas) > 3 then
    raise exception 'Puedes guardar como máximo 3 imágenes.' using errcode = '22023';
  end if;
  delete from public.imagen_paquete where paquete_id = p_paquete;
  for v_ruta in select jsonb_array_elements_text(p_rutas) loop
    if v_ruta not like p_paquete::text || '/%' then
      raise exception 'La imagen no pertenece a la carpeta del paquete.' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'paquetes' and name = v_ruta) then
      raise exception 'La imagen % no se subió.', v_ruta using errcode = '22023';
    end if;
    v_orden := v_orden + 1;
    insert into public.imagen_paquete (paquete_id, bucket, object_path, orden) values (p_paquete, 'paquetes', v_ruta, v_orden);
  end loop;
  return private.friends_fila_paquete(p_paquete);
end $$;

revoke all on function public.friends_guardar_imagenes(bigint, jsonb) from public, anon;
grant execute on function public.friends_guardar_imagenes(bigint, jsonb) to authenticated;
