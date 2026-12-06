import { ReglaError, codigoTarea, normalizar, redondear, versionDeTarea } from "./reglas.js";
import { filtrarCatalogo, motivoNoRetirarTarea, pendienteDelPaquete, perteneceAlCatalogo, reservasPropiasTarea } from "./reglasHugo.js";
import { imagenesCatalogoInicial } from "./datosPrueba.js";

export function operacionesHugo(c) {
  const historialDe = (d, tarea) => d.historial_tareas.filter((h) => h.tarea_id === tarea.id);

  function buscarTarea(d, id) {
    const tarea = d.tareas.find((t) => t.id === Number(id));
    if (!tarea) throw new ReglaError("La tarea ya no existe. Actualiza la lista de tareas.", "no_existe");
    c.exigir(c.puedeGestionarTareas(c.perfil(d), tarea.sucursal_id), "Solo el Supervisor de la sucursal o el Administrador pueden retirar la tarea.");
    return tarea;
  }

  function materialesAfectados(d, tarea) {
    const propias = reservasPropiasTarea(d.reservas, tarea).filter((r) => r.estado === "ACTIVA");
    return c.filaTarea(d, tarea).materiales.map((linea) => {
      const reservas = propias.filter((r) => r.material_id === linea.material_id);
      const saldo = tarea.paquete_id == null ? 0 : c.restanteDelPaquete(d, tarea.paquete_id, linea.material_id);
      const liberada = reservas.reduce((total, r) => total + Math.max(0, c.pendiente(r)), 0);
      const devuelta = tarea.paquete_id == null ? 0 : Math.max(0, saldo + pendienteDelPaquete(linea)) - Math.max(0, saldo);
      return { ...linea, liberada: redondear(liberada), devuelta_al_paquete: redondear(devuelta) };
    });
  }

  function avisarRetiro(d, tarea, accion, motivo) {
    const yo = c.perfil(d);
    const empleado = c.trabajador(d, tarea.trabajador_id);
    const mensaje = `La tarea ${codigoTarea(tarea.id)} fue ${accion === "CANCELAR" ? "cancelada" : "eliminada"}.`;
    const avisos = [];
    if (empleado) avisos.push(c.notificar(d, { destinatario_tipo: "TRABAJADOR", destinatario_id: empleado.id, destinatario: empleado.nombre }, `${mensaje}${motivo ? ` Motivo: ${motivo}` : ""}`));
    for (const supervisor of d.perfiles.filter((p) => p.rol === "supervisor" && p.sucursal_id === tarea.sucursal_id && p.id !== yo.id)) {
      avisos.push(c.notificar(d, { destinatario_tipo: "SUPERVISOR", destinatario_id: supervisor.id, destinatario: supervisor.nombre }, mensaje));
    }
    const clienteId = c.paquete(d, tarea.paquete_id)?.cliente_id;
    const cliente = d.clientes.find((registro) => registro.id === clienteId);
    if (cliente) avisos.push(c.notificar(d, { destinatario_tipo: "CLIENTE", destinatario_id: cliente.id, destinatario: cliente.nombre }, mensaje));
    return avisos.map((a) => a.estado);
  }

  function retirar(id, accion, datos, control) {
    const { version, clave, confirmar } = control;
    const cancelar = accion === "CANCELAR";
    const motivo = cancelar ? normalizar(datos.motivo) : "";
    c.refrescar();
    const d = c.db();
    const yo = c.perfil(d);
    const previo = clave && d.bitacora.find((b) => b.entidad === "tarea" && b.entidad_id === Number(id)
      && b.cambios.accion === accion && b.cambios.usuario_id === yo.id && b.cambios.clave === clave
      && b.cambios.version === Number(version) && b.cambios.motivo === motivo);
    if (previo) {
      c.exigir(c.puedeGestionarTareas(yo, previo.cambios.antes.sucursal_id), "No tienes permiso para gestionar esa tarea.");
      return { id: Number(id), codigo: codigoTarea(id), repetida: true };
    }
    const tarea = buscarTarea(d, id);
    if (version == null || Number(version) !== versionDeTarea(tarea)) {
      throw new ReglaError("La versión de la tarea cambió o no está disponible. Carga los datos actuales antes de confirmar.", "version");
    }
    const historial = historialDe(d, tarea);
    const restricciones = motivoNoRetirarTarea(tarea, accion, historial, reservasPropiasTarea(d.reservas, tarea));
    if (restricciones) throw new ReglaError(restricciones, "estado");
    if (cancelar && !motivo) throw new ReglaError("Indica el motivo de cancelación.", "motivo");
    if (confirmar !== true) throw new ReglaError("Confirma la operación para continuar.", "confirmar");

    return c.transaccion((dd) => {
      const antes = c.copia(tarea);
      const materiales = materialesAfectados(dd, tarea);
      const fecha = c.ahora();
      for (const r of reservasPropiasTarea(dd.reservas, tarea).filter((r) => r.estado === "ACTIVA")) {
        r.liberada = redondear((r.liberada ?? 0) + Math.max(0, c.pendiente(r)));
        r.cantidad = r.consumida;
        r.estado = r.consumida > 0 ? "CONSUMIDA" : "LIBERADA";
      }
      const cambios = { accion, antes, usuario_id: yo.id, motivo, version: Number(version), clave, materiales };
      if (cancelar) {
        Object.assign(tarea, { estado: "CANCELADA", version: versionDeTarea(tarea) + 1, actualizada_en: fecha, actualizada_por: yo.nombre });
        dd.historial_tareas.push({ id: c.nuevoId(dd), tarea_id: tarea.id, estado_anterior: antes.estado, estado_nuevo: tarea.estado, motivo, usuario: yo.nombre, fecha });
        cambios.despues = { estado: tarea.estado, version: tarea.version };
      } else {
        cambios.historial = c.copia(historial);
        dd.historial_tareas = dd.historial_tareas.filter((h) => h.tarea_id !== tarea.id);
        dd.tareas = dd.tareas.filter((t) => t.id !== tarea.id);
      }
      c.auditar(dd, cancelar ? "UPDATE" : "DELETE", "tarea", tarea.id, cambios);
      const notificaciones = avisarRetiro(dd, tarea, accion, motivo);
      return { id: tarea.id, codigo: codigoTarea(tarea.id), notificaciones };
    });
  }

  function proyectar(paquete) {
    return {
      id: paquete.id,
      nombre: paquete.nombre,
      descripcion: paquete.especificaciones,
      tipo_evento: paquete.tipo_evento,
      estilo: paquete.estilo,
      precio: paquete.precio,
      imagenes: (paquete.imagenes ?? imagenesCatalogoInicial(paquete)).map(({ nombre, datos }) => ({ nombre, datos })),
    };
  }

  return {
    async accionesRetiroTarea(id) {
      c.refrescar();
      const d = c.db();
      const tarea = buscarTarea(d, id);
      const historial = historialDe(d, tarea);
      const reservas = reservasPropiasTarea(d.reservas, tarea);
      return {
        ...c.filaTarea(d, tarea), version: versionDeTarea(tarea), materiales: materialesAfectados(d, tarea),
        cancelar: !motivoNoRetirarTarea(tarea, "CANCELAR"),
        eliminar: !motivoNoRetirarTarea(tarea, "ELIMINAR", historial, reservas),
      };
    },
    async cancelarTarea(id, datos = {}, control = {}) {
      return retirar(id, "CANCELAR", datos, control);
    },
    async eliminarTarea(id, control = {}) {
      return retirar(id, "ELIMINAR", {}, control);
    },
    async bitacoraRetiroTareas() {
      c.refrescar();
      const d = c.db();
      const p = c.perfil(d);
      return d.bitacora.filter((b) => b.entidad === "tarea" && ["CANCELAR", "ELIMINAR"].includes(b.cambios.accion)
        && c.puedeGestionarTareas(p, b.cambios.antes.sucursal_id))
        .map((b) => ({ id: b.id, codigo: codigoTarea(b.entidad_id), descripcion: b.cambios.antes.descripcion,
          accion: b.cambios.accion, motivo: b.cambios.motivo, usuario: b.usuario, fecha: b.fecha })).reverse();
    },
    async consultarCatalogoPaquetes(filtros) {
      c.refrescar();
      const d = c.db();
      return filtrarCatalogo(d.paquetes.filter(perteneceAlCatalogo).map(proyectar), filtros);
    },
    async detalleCatalogoPaquete(id) {
      c.refrescar();
      const d = c.db();
      const paquete = c.paquete(d, id);
      if (!paquete || !perteneceAlCatalogo(paquete)) throw new ReglaError("Este paquete ya no está disponible en el catálogo.", "no_disponible");
      return {
        ...proyectar(paquete),
        elementos: paquete.elementos.map((e) => ({ tipo: e.tipo, nombre: c.nombreElemento(d, e), cantidad: e.cantidad })),
      };
    },
  };
}
