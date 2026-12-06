do $$ begin if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_20_resumen_administracion' then raise exception 'RC2 cambió o está ocupado'; end if; end $$;
create function public.asignar_entrega(p_pedido bigint,p_conductor bigint,p_vehiculo bigint,p_direccion text,p_fecha timestamptz)
returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare pedido public.pedido%rowtype; entrega_actual public.entrega%rowtype; resultado bigint;
begin
 select * into pedido from public.pedido where id=p_pedido for update;
 if not found or auth.uid() is null or private.gestiona(pedido.sucursal_id) is not true then raise exception 'Asignación no autorizada' using errcode='42501'; end if;
 select * into entrega_actual from public.entrega where pedido_id=p_pedido for update;
 if found and entrega_actual.estado='ASIGNADA' and
 (entrega_actual.conductor_id,entrega_actual.vehiculo_id,entrega_actual.direccion_snapshot,entrega_actual.fecha_programada)
 is not distinct from (p_conductor,p_vehiculo,btrim(p_direccion),p_fecha) then return entrega_actual.id; end if;
 if pedido.estado<>'APROBADO' or entrega_actual.estado in ('EN_CAMINO','ENTREGADA','CANCELADA')
 or nullif(btrim(p_direccion),'') is null or p_fecha is null or not isfinite(p_fecha) then
 raise exception 'Se requiere un pedido aprobado, dirección y fecha válidas' using errcode='22023'; end if;
 if not exists(select 1 from public.vehiculo where id=p_vehiculo and sucursal_id=pedido.sucursal_id and estado='ACTIVO')
 or not exists(select 1 from public.empleado e join public.asignacion_personal a on a.empleado_id=e.id
  join public.perfil pf on pf.persona_id=e.persona_id and pf.estado='ACTIVO'
  join public.perfil_rol pr on pr.perfil_id=pf.id join public.rol r on r.id=pr.rol_id and r.nombre='CONDUCTOR'
  where e.id=p_conductor and e.estado='ACTIVO' and a.sucursal_id=pedido.sucursal_id
   and a.desde<=now() and (a.hasta is null or a.hasta>now()))
 then raise exception 'Conductor o vehículo fuera de servicio o de la sucursal' using errcode='22023'; end if;
 if entrega_actual.id is null then
  insert into public.entrega(pedido_id,conductor_id,vehiculo_id,direccion_snapshot,estado,fecha_programada)
  values(p_pedido,p_conductor,p_vehiculo,btrim(p_direccion),'ASIGNADA',p_fecha) returning id into resultado;
 else
  update public.entrega set conductor_id=p_conductor,vehiculo_id=p_vehiculo,direccion_snapshot=btrim(p_direccion),
    estado='ASIGNADA',fecha_programada=p_fecha where id=entrega_actual.id returning id into resultado;
 end if;
 return resultado;
end $$;
revoke execute on function public.asignar_entrega(bigint,bigint,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.asignar_entrega(bigint,bigint,bigint,text,timestamptz) to authenticated;
