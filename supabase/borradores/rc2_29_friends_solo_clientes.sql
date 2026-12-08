-- =====================================================================================
--  BORRADOR rc2_29 · Grupo Friends · lista de clientes sin cuentas del personal
--  Para revisar y aplicar en vivero-db después de rc2_28_friends_paquetes.
--
--  En «Paquete personalizado» y «Asignar paquete» la lista de clientes salía de toda la
--  tabla cliente, que también tiene filas de cuentas del personal (Administrador,
--  Conductor, Diseñador, Jardinero, Supervisor). Esta versión de friends_datos_paquetes
--  solo lista clientes cuya persona no es empleado ni tiene un rol distinto de CLIENTE.
--  Lo demás (sucursales y proyectos) queda igual que en rc2_28.
--  No toca tablas ni datos: solo reemplaza la función.
-- =====================================================================================

create or replace function public.friends_datos_paquetes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.friends_exigir_paquetes();
  return jsonb_build_object(
    'sucursales', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]'::jsonb)
                     from public.sucursal where estado = 'ACTIVA'),
    'clientes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', private.friends_nombre_cliente(c.id))
                          order by private.friends_nombre_cliente(c.id)), '[]'::jsonb)
                   from public.cliente c
                  -- Fuera las personas del personal: empleados o cuentas con un rol que no es CLIENTE.
                  where not exists (select 1 from public.empleado e where e.persona_id = c.persona_id)
                    and not exists (select 1 from public.perfil f
                                      join public.perfil_rol pr on pr.perfil_id = f.id
                                      join public.rol r on r.id = pr.rol_id
                                     where f.persona_id = c.persona_id and r.nombre <> 'CLIENTE')),
    'proyectos', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'nombre', y.nombre, 'sucursal_id', y.sucursal_id,
                          'cliente_id', private.friends_cliente_de(y.id)) order by y.nombre), '[]'::jsonb)
                    from public.proyecto y where y.estado in ('PENDIENTE', 'EN_PROGRESO')));
end $$;
