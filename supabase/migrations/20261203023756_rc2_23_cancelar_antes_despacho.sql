do $$ begin if not pg_try_advisory_xact_lock(hashtext('vivero_v7_rc2')) or (select name from supabase_migrations.schema_migrations order by version desc limit 1) is distinct from 'rc2_22_operacion_dinamita' then raise exception 'RC2 cambió o está ocupado'; end if; end $$;
create function public.dinamita_cancelar_antes_despacho(p_pedido bigint,p_motivo text) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare ped public.pedido%rowtype;
begin
 select * into ped from public.pedido where id=p_pedido for update;
 if not found or auth.uid() is null or not (private.gestiona(ped.sucursal_id) is true or
 (private.rol('CLIENTE') and ped.cliente_id=private.cliente()) is true)
 then raise exception 'Cancelación no autorizada' using errcode='42501'; end if;
 if nullif(btrim(p_motivo),'') is null then raise exception 'Indica el motivo de la cancelación' using errcode='22023'; end if;
 if ped.estado='CANCELADO' and ped.motivo_cancelacion=btrim(p_motivo) and
   not exists(select 1 from public.venta_pedido where pedido_id=p_pedido) then return; end if;
 if ped.estado not in ('PENDIENTE','APROBADO') or exists(select 1 from public.venta_pedido where pedido_id=p_pedido)
 or exists(select 1 from public.entrega where pedido_id=p_pedido and estado in ('EN_CAMINO','ENTREGADA'))
 then raise exception 'El pedido ya no se puede cancelar antes del despacho' using errcode='22023'; end if;
 update public.entrega set estado='CANCELADA' where pedido_id=p_pedido and estado in ('PENDIENTE','ASIGNADA');
 perform public.cancelar_pedido(p_pedido,btrim(p_motivo));
end $$;
revoke execute on function public.dinamita_cancelar_antes_despacho(bigint,text) from public,anon,authenticated;
grant execute on function public.dinamita_cancelar_antes_despacho(bigint,text) to authenticated;
