do $$ begin if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_18_despacho_pedido' then raise exception 'RC2 cambió o está ocupado'; end if; end $$;
create function public.entregas_conductor() returns table(id bigint,pedido_id bigint,direccion text,referencia text,estado text,fecha_programada timestamptz)
language sql stable security definer set search_path=pg_catalog as $$
 select e.id,e.pedido_id,e.direccion_snapshot,e.referencia,e.estado::text,e.fecha_programada
 from public.entrega e where private.rol('CONDUCTOR') and e.conductor_id=private.empleado()
 order by e.fecha_programada,e.id
$$;
revoke execute on function public.entregas_conductor() from public,anon,authenticated;
grant execute on function public.entregas_conductor() to authenticated;

create function public.confirmar_recepcion(p_entrega bigint) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare pedido_id bigint; pedido public.pedido%rowtype; entrega_actual public.entrega%rowtype;
begin
 select e.pedido_id into pedido_id from public.entrega e where e.id=p_entrega;
 if not found or auth.uid() is null then raise exception 'Recepción no autorizada' using errcode='42501'; end if;
 select * into pedido from public.pedido where id=pedido_id for update;
 if not found or private.rol('CLIENTE') is not true or pedido.cliente_id is distinct from private.cliente()
 then raise exception 'Recepción no autorizada' using errcode='42501'; end if;
 select * into entrega_actual from public.entrega e where e.id=p_entrega and e.pedido_id=pedido.id for update;
 if not found then raise exception 'Recepción no autorizada' using errcode='42501'; end if;
 if entrega_actual.estado='ENTREGADA' and pedido.estado='COMPLETADO' then return; end if;
 if entrega_actual.estado<>'EN_CAMINO' or pedido.estado<>'APROBADO'
 or not exists(select 1 from public.venta_pedido v where v.pedido_id=pedido.id)
 then raise exception 'El pedido aún no está disponible para confirmar su recepción' using errcode='22023'; end if;
 update public.entrega set estado='ENTREGADA',fecha_recepcion=clock_timestamp() where id=p_entrega;
 update public.pedido p set estado='COMPLETADO' where p.id=entrega_actual.pedido_id;
end $$;
revoke execute on function public.confirmar_recepcion(bigint) from public,anon,authenticated;
grant execute on function public.confirmar_recepcion(bigint) to authenticated;
