/* Operaciones del repositorio de prueba de José Manuel Yanarico Quispe (Grupo Friends).
 * Se enchufan en repoFriends.js con `...operacionesJose(contexto)`, así comparten los mismos datos,
 * permisos, transacciones "todo o nada", notificaciones y auditoría que el resto del grupo.
 *
 *   UC4.3 Modificar / Reasignar Tarea
 *     HU-4.3a modificarTarea()        datosEdicionTarea(), candidatosReasignacion()
 *     HU-4.3b cambiarEstadoTarea()    iniciar · completar · reabrir
 *     HU-4.3c versión de la tarea     modificarTarea() / cambiarEstadoTarea() rechazan si otro cambió antes
 *   UC6.2 Crear Paquete Personalizado
 *     HU-6.2a crearPaquetePersonalizado()   buscarClientes(), previsualizarPersonalizado()
 *     HU-6.2b (misma operación)             reserva materiales y envía la cotización; reenviarCotizacion()
 *   UC6.6 Asignar Paquete a Proyecto / Cliente
 *     HU-6.6a asignarPaquete()        datosAsignacion(), previsualizarAsignacion()
 *     HU-6.6b registrarAprobacion()   cotizaciones vigentes: cotizacionVigente()
 */
import {
  ESTADOS_ACTIVOS,
  ESTADOS_TAREA,
  ReglaError,
  TAREAS_POR_DIA,
  TIPOS_TRABAJO,
  aNumero,
  codigoCotizacion,
  codigoTarea,
  costoReferencial,
  especialidadCompatible,
  fecha as fechaTexto,
  hoy,
  normalizar,
  redondear,
  versionDeTarea as versionDe,
} from "./reglas.js";
import {
  ACCIONES_ESTADO,
  CAMPOS_TAREA,
  COTIZACION_VIGENTE,
  ESTADOS_EDITABLES,
  PROYECTOS_PRUEBA,
  cambiosDeTarea,
  codigoPaquetePersonalizado,
  motivoTransicionNoPermitida,
  textoEstadoPaquete,
  validarAprobacion,
  validarAsignacion,
  validarEdicionTarea,
  validarMaterialesUsados,
  validarPaquetePersonalizado,
} from "./reglasJose.js";

const PRIORIDAD = { ALTA: "Alta", MEDIA: "Media", BAJA: "Baja" };

export function operacionesJose(c) {
  const { copia, ahora, exigir, nuevoId, auditar, notificar, transaccion, opciones } = c;
  const proyectos = (d) => (d.proyectos ??= copia(PROYECTOS_PRUEBA));
  const asignaciones = (d) => (d.asignaciones ??= []);

  /* ------------------------------ apoyo común ------------------------------ */

  const primerError = (errores) => {
    const campo = Object.keys(errores)[0];
    if (campo) throw new ReglaError(errores[campo], campo, errores);
  };

  /** Fila de trabajador para una fecha, sin contar la tarea que se está editando (HU-4.3a). */
  const filaSinTarea = (d, t, fechaProgramada, tareaId) => {
    const activas = d.tareas.filter((x) => x.id !== tareaId && x.trabajador_id === t.id && ESTADOS_ACTIVOS.includes(x.estado));
    const delDia = fechaProgramada ? activas.filter((x) => x.fecha_programada === fechaProgramada).length : 0;
    let motivo = "";
    if (!t.disponible) motivo = t.nota ?? "No disponible";
    else if (fechaProgramada && t.ausencias.includes(fechaProgramada)) motivo = "Ausente en la fecha programada";
    else if (delDia >= TAREAS_POR_DIA) motivo = `Ya tiene ${delDia} tareas ese día`;
    return { id: t.id, nombre: t.nombre, especialidad: t.especialidad, carga: activas.length, disponible_fecha: !motivo, motivo_no_disponible: motivo };
  };

  const buscarTarea = (d, id) => {
    const t = d.tareas.find((x) => x.id === Number(id));
    if (!t) throw new ReglaError("La tarea ya no existe (pudo ser eliminada por otro usuario).", "no_existe");
    return t;
  };

  const resumenTarea = (d, t) => ({
    id: t.id, codigo: codigoTarea(t.id), estado: t.estado, version: versionDe(t), tipo_trabajo: t.tipo_trabajo, descripcion: t.descripcion,
    ubicacion: t.ubicacion, fecha_programada: t.fecha_programada, prioridad: t.prioridad, trabajador_id: t.trabajador_id,
    trabajador: c.trabajador(d, t.trabajador_id)?.nombre ?? null, sucursal_id: t.sucursal_id,
    materiales: t.materiales.map((m) => ({ ...copia(m), material: c.material(d, m.material_id)?.nombre, unidad: c.material(d, m.material_id)?.unidad })),
  });

  const errorDeVersion = (d, t) =>
    new ReglaError(
      `Otra persona modificó la tarea ${codigoTarea(t.id)} mientras la editabas. No se guardó nada para no perder sus cambios. Revisa los datos actuales y vuelve a intentarlo.`,
      "version", { actual: resumenTarea(d, t) },
    );

  const valorLegible = (d, campo, valor) => {
    if (valor == null || valor === "") return "—";
    if (campo === "trabajador_id") return c.trabajador(d, valor)?.nombre ?? "—";
    if (campo === "prioridad") return PRIORIDAD[valor] ?? valor;
    if (campo === "fecha_programada") return fechaTexto(valor);
    return valor;
  };
  const textoCambios = (d, cambios) =>
    cambios.map((x) => `${CAMPOS_TAREA[x.campo]}: «${valorLegible(d, x.campo, x.antes)}» → «${valorLegible(d, x.campo, x.despues)}»`).join("; ");

  const avisoATrabajador = (dd, trabajadorId, mensaje) => {
    const t = c.trabajador(dd, trabajadorId);
    if (t) return notificar(dd, { destinatario_tipo: "TRABAJADOR", destinatario_id: t.id, destinatario: t.nombre }, mensaje);
    return null;
  };
  const avisoASupervisor = (dd, tarea, mensaje) => {
    const perfilSup = dd.perfiles.find((x) => x.nombre === tarea.creada_por);
    return notificar(dd, { destinatario_tipo: "SUPERVISOR", destinatario_id: perfilSup?.id ?? null, destinatario: tarea.creada_por }, mensaje);
  };

  /** Plan de reservas de un paquete en una sucursal: cuánto pide cada material y cuánto falta. */
  const planReservas = (d, sucursalId, elementos) =>
    [...c.materialesDe(elementos).entries()].map(([mid, cantidad]) => {
      const libre = Math.max(0, c.disponible(d, sucursalId, mid));
      return {
        material_id: mid, material: c.material(d, mid)?.nombre, unidad: c.material(d, mid)?.unidad,
        cantidad: redondear(cantidad), disponible: libre, falta: redondear(Math.max(0, cantidad - libre)),
      };
    });
  const errorStock = (plan) => {
    const faltan = plan.filter((x) => x.falta > 0);
    if (!faltan.length) return;
    throw new ReglaError(
      `Stock insuficiente: ${faltan.map((x) => `${x.material} (faltan ${x.falta} ${x.unidad})`).join("; ")}. No se guardó nada. Ajusta las cantidades o elige otro material.`,
      "elementos", faltan,
    );
  };

  const elementosNormales = (d, elementos) => {
    const lista = elementos.map((el) => ({ tipo: el.tipo, ref_id: Number(el.ref_id), cantidad: aNumero(el.cantidad) }));
    if (lista.some((el) => c.costoDeElemento(d)(el) == null)) throw new ReglaError("Algún elemento ya no existe en el inventario.", "elementos");
    return lista;
  };

  /** Registra la cotización de un paquete y avisa al cliente; si el envío falla queda pendiente de reenvío (HU-6.2b). */
  const emitirCotizacion = (dd, paq, costo) => {
    const ultima = Math.max(0, ...dd.cotizaciones.filter((x) => x.paquete_id === paq.id).map((x) => x.version));
    const cotizacion = { id: nuevoId(dd), paquete_id: paq.id, version: ultima + 1, costo, precio: paq.precio, estado: "ENVIADA", fecha: ahora() };
    dd.cotizaciones.push(cotizacion);
    const cliente = dd.clientes.find((x) => x.id === paq.cliente_id);
    // El Cliente solo ve el precio de venta, nunca el costo referencial (T-10).
    const aviso = notificar(dd, { destinatario_tipo: "CLIENTE", destinatario_id: cliente?.id, destinatario: cliente?.nombre },
      `Tu paquete «${paq.nombre}» fue cotizado. Cotización ${codigoCotizacion(paq.id, cotizacion.version)} por Bs ${paq.precio.toFixed(2)}.`);
    if (aviso.estado === "PENDIENTE") cotizacion.estado = "PENDIENTE_REENVIO";
    return { cotizacion: { ...cotizacion, codigo: codigoCotizacion(paq.id, cotizacion.version) }, aviso };
  };

  const reservarMateriales = (dd, paq, plan) => {
    for (const x of plan)
      dd.reservas.push({ id: nuevoId(dd), material_id: x.material_id, sucursal_id: paq.sucursal_id, cantidad: x.cantidad, consumida: 0, estado: "ACTIVA", paquete_id: paq.id, tarea_id: null, creada_en: ahora() });
  };

  /* ============================ UC4.3 Modificar / Reasignar Tarea ============================ */

  const bloquearSiNoEditable = (t) => {
    if (!ESTADOS_EDITABLES.includes(t.estado))
      throw new ReglaError(
        `La tarea ${codigoTarea(t.id)} está «${ESTADOS_TAREA[t.estado]}» y no puede modificarse. Solo se modifican las tareas Pendiente de asignación, Pendiente o En Trabajo.`,
        "estado",
      );
  };

  return {
    /* ---------------- HU-4.3a: datos para el formulario de edición ---------------- */
    /** Abre la edición: valida permiso y estado, y entrega los datos actuales con su versión (HU-4.3c). */
    async datosEdicionTarea(id) {
      c.refrescar();
      const d = c.db();
      const t = buscarTarea(d, id);
      exigir(c.puedeGestionarTareas(c.perfil(d), t.sucursal_id), "Solo el Supervisor de la sucursal de la tarea (o el Administrador) puede modificarla.");
      bloquearSiNoEditable(t);
      return {
        ...resumenTarea(d, t),
        tipos: Object.keys(TIPOS_TRABAJO),
        puede_reasignar: t.estado !== "EN_TRABAJO",
        estado_texto: ESTADOS_TAREA[t.estado],
      };
    },

    /** Lee la tarea con su versión actual y sus materiales (para iniciar, completar o reabrir). */
    async leerTarea(id) {
      c.refrescar();
      const d = c.db();
      const p = c.perfil(d);
      const t = buscarTarea(d, id);
      exigir(c.puedeGestionarTareas(p, t.sucursal_id) || (p.trabajador_id != null && t.trabajador_id === p.trabajador_id), "No tienes acceso a esta tarea.");
      return resumenTarea(d, t);
    },

    /** Trabajadores de la sucursal de la tarea para una fecha, marcando al actual y la especialidad compatible. */
    async candidatosReasignacion(id, fecha_programada, tipo_trabajo) {
      const d = c.db();
      const t = buscarTarea(d, id);
      exigir(c.puedeGestionarTareas(c.perfil(d), t.sucursal_id), "Solo el Supervisor de la sucursal de la tarea (o el Administrador) puede ver a sus trabajadores.");
      return d.trabajadores
        .filter((x) => x.activo && x.sucursal_id === t.sucursal_id)
        .map((x) => ({
          ...filaSinTarea(d, x, fecha_programada ?? t.fecha_programada, t.id),
          es_actual: x.id === t.trabajador_id,
          especialidad_ok: especialidadCompatible(x, tipo_trabajo ?? t.tipo_trabajo),
        }))
        .sort((a, b) => Number(b.es_actual) - Number(a.es_actual) || a.nombre.localeCompare(b.nombre, "es"));
    },

    /**
     * HU-4.3a (atómica): guarda los cambios, registra valores anteriores y nuevos en el historial y
     * notifica. Si cambia el trabajador exige el motivo y notifica al anterior y al nuevo.
     * control.version: versión que leyó la pantalla (HU-4.3c); control.clave: un reintento no duplica el historial.
     */
    async modificarTarea(id, datos, { version, clave = null } = {}) {
      c.refrescar();
      const d = c.db();
      const p = c.perfil(d);
      const t = buscarTarea(d, id);
      exigir(c.puedeGestionarTareas(p, t.sucursal_id), "Solo el Supervisor de la sucursal de la tarea (o el Administrador) puede modificarla.");

      // HU-4.3c: un reintento (por corte de red) con la misma clave no vuelve a escribir el historial.
      const previo = clave && d.historial_tareas.find((h) => h.tarea_id === t.id && h.clave === clave);
      if (previo) return { tarea: resumenTarea(d, t), cambios: previo.cambios ?? [], repetida: true, notificaciones: [] };

      bloquearSiNoEditable(t); // tarea Cancelada o Completada: se bloquea
      if (version != null && Number(version) !== versionDe(t)) throw errorDeVersion(d, t); // HU-4.3c
      primerError(validarEdicionTarea(datos, t, hoy(opciones.base))); // datos inválidos: no se aplica nada

      const nuevoTrabajador = datos.trabajador_id === "" || datos.trabajador_id == null ? null : Number(datos.trabajador_id);
      const cambio = nuevoTrabajador !== (t.trabajador_id ?? null);
      if (cambio && nuevoTrabajador == null)
        throw new ReglaError("Una tarea con trabajador no puede quedar sin responsable: elige a quien la tomará.", "trabajador_id");
      if (cambio && t.estado === "EN_TRABAJO")
        throw new ReglaError("La tarea ya está En Trabajo: no se puede cambiar de trabajador. Termínala o pide que se reabra después de completarla.", "trabajador_id");
      const reasignada = cambio && t.trabajador_id != null;
      if (reasignada && !normalizar(datos.motivo)) throw new ReglaError("Indica el motivo de la reasignación.", "motivo");

      // El trabajador que quedará a cargo (nuevo o actual) debe poder hacer la tarea en la fecha nueva.
      if (nuevoTrabajador != null) {
        const w = c.trabajador(d, nuevoTrabajador);
        if (!w || !w.activo) throw new ReglaError("El trabajador elegido ya no se encuentra activo.", "trabajador_id");
        if (w.sucursal_id !== t.sucursal_id) throw new ReglaError("El trabajador pertenece a otra sucursal.", "trabajador_id");
        if (!especialidadCompatible(w, datos.tipo_trabajo))
          throw new ReglaError(`${w.nombre} no tiene la especialidad requerida (${TIPOS_TRABAJO[datos.tipo_trabajo]}).`, "trabajador_id");
        const fila = filaSinTarea(d, w, datos.fecha_programada, t.id);
        if (!fila.disponible_fecha)
          throw new ReglaError(`${w.nombre} no está disponible el ${fechaTexto(datos.fecha_programada)} (${fila.motivo_no_disponible.toLowerCase()}). Elige otro trabajador u otra fecha.`, "trabajador_id");
      }

      const cambios = cambiosDeTarea(t, { ...datos, trabajador_id: nuevoTrabajador });
      if (!cambios.length) throw new ReglaError("No hay cambios que guardar.", "sin_cambios");

      return transaccion((dd) => {
        const actual = buscarTarea(dd, id);
        const antes = copia(actual);
        Object.assign(actual, {
          tipo_trabajo: datos.tipo_trabajo, descripcion: normalizar(datos.descripcion), ubicacion: normalizar(datos.ubicacion),
          fecha_programada: datos.fecha_programada, prioridad: datos.prioridad, trabajador_id: nuevoTrabajador,
          estado: nuevoTrabajador != null && actual.estado === "PENDIENTE_ASIGNACION" ? "PENDIENTE" : actual.estado,
          modo_asignacion: cambio ? "MANUAL" : actual.modo_asignacion,
          version: versionDe(actual) + 1, actualizada_en: ahora(), actualizada_por: c.perfil(dd).nombre,
        });
        const motivo = normalizar(datos.motivo);
        const detalle = textoCambios(dd, cambios);
        dd.historial_tareas.push({
          id: nuevoId(dd), tarea_id: actual.id, estado_anterior: antes.estado, estado_nuevo: actual.estado,
          usuario: c.perfil(dd).nombre, fecha: ahora(), clave, cambios,
          motivo: `${reasignada ? "Reasignación" : "Modificación"}. ${detalle}${motivo ? `. Motivo: ${motivo}` : ""}`,
        });
        auditar(dd, "UPDATE", "tarea", actual.id, { antes, despues: copia(actual), cambios, motivo: motivo || null, reasignada });

        // T-07: se avisa a los involucrados; si el envío falla queda pendiente de reenvío.
        const avisos = [];
        const codigo = codigoTarea(actual.id);
        if (reasignada) {
          avisos.push(avisoATrabajador(dd, antes.trabajador_id, `La tarea ${codigo} fue reasignada a ${c.trabajador(dd, nuevoTrabajador).nombre}: ya no está a tu cargo.`));
          avisos.push(avisoATrabajador(dd, nuevoTrabajador, `Se te reasignó la tarea ${codigo}: ${actual.tipo_trabajo} el ${fechaTexto(actual.fecha_programada)} en ${actual.ubicacion}.`));
        } else if (cambio) {
          avisos.push(avisoATrabajador(dd, nuevoTrabajador, `Se te asignó la tarea ${codigo}: ${actual.tipo_trabajo} el ${fechaTexto(actual.fecha_programada)} en ${actual.ubicacion}.`));
        } else if (actual.trabajador_id != null) {
          avisos.push(avisoATrabajador(dd, actual.trabajador_id, `La tarea ${codigo} fue modificada. ${detalle}.`));
        }
        return { tarea: resumenTarea(dd, actual), cambios, reasignada, notificaciones: avisos.filter(Boolean).map((a) => a.estado) };
      });
    },

    /* ---------------- HU-4.3b: iniciar, completar y reabrir ---------------- */
    /**
     * Cambia el estado solo por transiciones autorizadas:
     *   INICIAR   Pendiente → En Trabajo (el trabajador asignado o el Supervisor)
     *   COMPLETAR En Trabajo → Completado, con los materiales usados: se descuentan y se liberan los sobrantes
     *   REABRIR   Completado → Pendiente (solo el Supervisor, con motivo): devuelve lo descontado y revalida las reservas
     * Todo ocurre en una transacción: si falla el descuento de materiales la tarea no cambia de estado.
     * datos.materiales_usados: [{ material_id, cantidad }] (si no se indica una línea se asume lo planificado).
     */
    async cambiarEstadoTarea(id, accion, datos = {}, { version, clave = null } = {}) {
      c.refrescar();
      const d = c.db();
      const p = c.perfil(d);
      const t = buscarTarea(d, id);
      const regla = ACCIONES_ESTADO[accion];
      if (!regla) throw new ReglaError("Acción de estado desconocida.", "accion");
      const esSupervisor = c.puedeGestionarTareas(p, t.sucursal_id);
      const esDueno = p.trabajador_id != null && t.trabajador_id === p.trabajador_id;
      if (accion === "REABRIR") exigir(esSupervisor, "Solo el Supervisor de la sucursal (o el Administrador) puede reabrir una tarea.");
      else exigir(esSupervisor || esDueno, "Solo el trabajador asignado (o el Supervisor de la sucursal) puede cambiar el estado de la tarea.");

      // Reintento: la misma clave no vuelve a descontar materiales ni a repetir el historial.
      const previo = clave && d.historial_tareas.find((h) => h.tarea_id === t.id && h.clave === clave);
      if (previo) return { tarea: resumenTarea(d, t), repetida: true };

      if (!regla.desde.includes(t.estado)) throw new ReglaError(motivoTransicionNoPermitida(accion, t.estado), "transicion");
      if (version != null && Number(version) !== versionDe(t)) throw errorDeVersion(d, t);
      if (accion === "REABRIR" && !normalizar(datos.motivo)) throw new ReglaError("Indica el motivo para reabrir la tarea.", "motivo");
      if (accion === "COMPLETAR") {
        const problema = validarMaterialesUsados(t.materiales, datos.materiales_usados ?? []);
        if (problema) throw new ReglaError(problema, "materiales_usados");
      }

      return transaccion((dd) => {
        const actual = buscarTarea(dd, id);
        const antes = actual.estado;
        const quien = c.perfil(dd).nombre;
        const fecha = ahora();
        let detalle = "";
        const sid = actual.sucursal_id;

        if (accion === "COMPLETAR") {
          const resumen = [];
          for (const linea of actual.materiales) {
            const mat = c.material(dd, linea.material_id);
            const dado = (datos.materiales_usados ?? []).find((u) => Number(u.material_id) === linea.material_id);
            const usada = dado === undefined ? linea.cantidad : redondear(aNumero(dado.cantidad));
            const yaUsada = linea.cantidad_usada ?? 0;
            if (usada < yaUsada) throw new ReglaError(`La cantidad de ${mat?.nombre} no puede ser menor que la ya consumida (${yaUsada}).`, "materiales_usados");
            const delPaquete = Math.min(usada, linea.desde_paquete ?? 0);
            const delPaqueteYaUsado = Math.min(yaUsada, linea.desde_paquete ?? 0);
            let resto = redondear(usada - delPaquete - (yaUsada - delPaqueteYaUsado));

            // 1) lo usado que ya estaba reservado por el paquete (T-03: sin duplicar la reserva)
            let porConsumir = redondear(delPaquete - delPaqueteYaUsado);
            for (const r of dd.reservas.filter((x) => actual.paquete_id != null && x.paquete_id === actual.paquete_id && x.material_id === linea.material_id && x.estado === "ACTIVA")) {
              const toma = Math.min(porConsumir, r.cantidad - r.consumida);
              r.consumida = redondear(r.consumida + toma);
              porConsumir = redondear(porConsumir - toma);
              if (r.consumida === r.cantidad) r.estado = "CONSUMIDA";
            }
            if (porConsumir > 0) throw new ReglaError(`La reserva del paquete no alcanza para completar ${mat?.nombre}.`, "reservas");
            // 2) lo usado de la reserva propia de la tarea; el sobrante se libera
            let sobrante = 0;
            for (const r of dd.reservas.filter((x) => x.tarea_id === actual.id && x.material_id === linea.material_id && x.estado === "ACTIVA")) {
              const toma = Math.min(resto, r.cantidad - r.consumida);
              r.consumida = redondear(r.consumida + toma);
              resto = redondear(resto - toma);
              const libre = redondear(r.cantidad - r.consumida);
              sobrante = redondear(sobrante + libre);
              r.liberada = redondear((r.liberada ?? 0) + libre);
              r.cantidad = r.consumida;
              r.estado = r.cantidad === 0 ? "LIBERADA" : "CONSUMIDA";
            }
            // 3) descuento físico del inventario de todo lo usado
            const existencia = dd.existencias.find((e) => e.sucursal_id === sid && e.material_id === linea.material_id);
            const nuevoConsumo = redondear(usada - yaUsada);
            if (nuevoConsumo > 0) {
              if (!existencia || existencia.cantidad < nuevoConsumo) throw new ReglaError(`No se pudo descontar ${mat?.nombre}: la existencia es menor a lo usado. La tarea sigue En Trabajo.`, "materiales_usados");
              existencia.cantidad = redondear(existencia.cantidad - nuevoConsumo);
            }
            // 4) si se usó más de lo reservado, el excedente no puede quitarle material a las reservas de otros
            const libre = c.disponible(dd, sid, linea.material_id);
            if (resto > 0 && libre < 0)
              throw new ReglaError(`No se pudo descontar ${mat?.nombre}: faltan ${redondear(-libre)} ${mat?.unidad} sin reservar. La tarea sigue En Trabajo.`, "materiales_usados");
            if (opciones.fallarDescuento) throw new Error("Falló el descuento de materiales. No se cambió el estado de la tarea.");

            linea.cantidad_usada = usada;
            linea.desde_paquete = delPaquete; // lo no usado del paquete vuelve a quedar disponible para otras tareas
            resumen.push(`${mat?.nombre}: usó ${usada}${sobrante > 0 ? `, liberó ${sobrante}` : ""} ${mat?.unidad}`);
          }
          detalle = resumen.length ? `Materiales: ${resumen.join("; ")}` : "Sin materiales";
          actual.completada_en = fecha;
        } else if (accion === "REABRIR") {
          // Se devuelve lo descontado y se vuelve a reservar lo planificado, revalidando el inventario.
          const resumen = [];
          for (const linea of actual.materiales) {
            const mat = c.material(dd, linea.material_id);
            const usada = linea.cantidad_usada ?? 0;
            const existencia = dd.existencias.find((e) => e.sucursal_id === sid && e.material_id === linea.material_id);
            if (existencia) existencia.cantidad = redondear(existencia.cantidad + usada);
            let porDevolver = linea.desde_paquete ?? 0;
            for (const r of dd.reservas.filter((x) => x.paquete_id === actual.paquete_id && x.material_id === linea.material_id && x.estado !== "LIBERADA")) {
              const quita = Math.min(porDevolver, r.consumida);
              r.consumida = redondear(r.consumida - quita);
              porDevolver = redondear(porDevolver - quita);
              if (r.estado === "CONSUMIDA" && r.consumida < r.cantidad) r.estado = "ACTIVA";
            }
            linea.desde_paquete = 0;
            const delPaquete = actual.paquete_id ? Math.min(linea.cantidad, Math.max(0, c.restanteDelPaquete(dd, actual.paquete_id, linea.material_id))) : 0;
            const adicional = redondear(linea.cantidad - delPaquete);
            const libre = c.disponible(dd, sid, linea.material_id);
            if (adicional > libre)
              throw new ReglaError(`No se puede reabrir: ${mat?.nombre} no alcanza para volver a reservarlo (faltan ${redondear(adicional - libre)} ${mat?.unidad}).`, "reservas");
            if (adicional > 0)
              dd.reservas.push({ id: nuevoId(dd), material_id: linea.material_id, sucursal_id: sid, cantidad: adicional, consumida: 0, estado: "ACTIVA", paquete_id: null, tarea_id: actual.id, creada_en: fecha });
            linea.desde_paquete = delPaquete;
            delete linea.cantidad_usada;
            resumen.push(`${mat?.nombre}: reserva ${linea.cantidad} ${mat?.unidad}`);
          }
          delete actual.completada_en;
          delete actual.iniciada_en;
          actual.reabierta_en = fecha;
          detalle = resumen.length ? `Reservas revalidadas: ${resumen.join("; ")}` : "";
        } else {
          actual.iniciada_en = fecha; // HU-4.3b: se guarda la fecha y hora de inicio
        }

        actual.estado = regla.hasta;
        actual.version = versionDe(actual) + 1;
        const motivo = normalizar(datos.motivo);
        const texto = { INICIAR: "Tarea iniciada", COMPLETAR: "Tarea completada", REABRIR: "Tarea reabierta" }[accion];
        dd.historial_tareas.push({
          id: nuevoId(dd), tarea_id: actual.id, estado_anterior: antes, estado_nuevo: actual.estado, usuario: quien, fecha, clave,
          motivo: [texto, detalle, motivo ? `Motivo: ${motivo}` : ""].filter(Boolean).join(". "),
        });
        auditar(dd, "UPDATE", "tarea", actual.id, { accion, antes: { estado: antes }, despues: { estado: actual.estado }, motivo: motivo || null, detalle });

        const codigo = codigoTarea(actual.id);
        const avisos = [];
        if (esDueno && !esSupervisor) avisos.push(avisoASupervisor(dd, actual, `${quien} cambió la tarea ${codigo} a «${ESTADOS_TAREA[actual.estado]}».`));
        else if (actual.trabajador_id != null) avisos.push(avisoATrabajador(dd, actual.trabajador_id, `La tarea ${codigo} pasó a «${ESTADOS_TAREA[actual.estado]}»${motivo ? `: ${motivo}` : ""}.`));
        return { tarea: resumenTarea(dd, actual), detalle, notificaciones: avisos.filter(Boolean).map((a) => a.estado) };
      });
    },

    /* ============================ UC6.2 Crear Paquete Personalizado ============================ */

    /** Sucursales que pueden proveer los materiales del paquete y la del perfil actual. */
    async sucursalesParaPaquetes() {
      const d = c.db();
      const p = c.perfil(d);
      exigir(c.puedeGestionarPaquetes(p), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes.");
      return { sucursales: copia(d.sucursales), sucursal_id: p.sucursal_id ?? d.sucursales[0]?.id };
    },

    /** Buscador de cliente del formulario (HU-6.2a). */
    async buscarClientes(texto = "") {
      const d = c.db();
      exigir(c.puedeGestionarPaquetes(c.perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden gestionar paquetes personalizados.");
      const q = normalizar(texto).toLocaleLowerCase("es");
      return copia(d.clientes).filter((x) => !q || x.nombre.toLocaleLowerCase("es").includes(q));
    },

    /** Costo referencial y reservas que haría el paquete, sin guardar nada. */
    async previsualizarPersonalizado({ elementos = [], sucursal_id } = {}) {
      const d = c.db();
      c.exigirGestionPaquetes(d);
      const lista = elementos.filter((el) => el.ref_id && Number.isFinite(aNumero(el.cantidad)));
      return {
        costo: costoReferencial(lista, c.costoDeElemento(d)),
        reservas: sucursal_id ? planReservas(d, Number(sucursal_id), lista) : [],
      };
    },

    /**
     * HU-6.2a + HU-6.2b en una sola operación atómica: valida, comprueba el stock, guarda el paquete
     * (tipo PERSONALIZADO, estado Cotizado, código único), reserva los materiales y envía la cotización.
     * No se publica en el catálogo ni implica aceptación, cobro o ejecución.
     * control.clave: un reintento no duplica el paquete ni repite reservas.
     * control.confirmaPrecioBajo: se acepta un precio menor al costo (D-08: solo se advierte).
     */
    async crearPaquetePersonalizado(datos, { clave = null, confirmaPrecioBajo = false } = {}) {
      c.refrescar();
      const d = c.db();
      exigir(c.puedeGestionarPaquetes(c.perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden crear paquetes personalizados.");
      const repetido = clave && d.paquetes.find((x) => x.clave === clave);
      if (repetido) return { paquete: c.filaPaquete(d, repetido), repetido: true };

      primerError(validarPaquetePersonalizado(datos, hoy(opciones.base)));
      const cliente = d.clientes.find((x) => x.id === Number(datos.cliente_id));
      if (!cliente) throw new ReglaError("El cliente seleccionado no existe. Búscalo de nuevo.", "cliente_id");
      if (!c.sucursal(d, datos.sucursal_id)) throw new ReglaError("La sucursal seleccionada no existe.", "sucursal_id");
      const elementos = elementosNormales(d, datos.elementos);
      const costo = costoReferencial(elementos, c.costoDeElemento(d));
      const precio = redondear(aNumero(datos.precio));
      if (precio < costo && !confirmaPrecioBajo)
        throw new ReglaError(`El precio (Bs ${precio.toFixed(2)}) es menor que el costo referencial (Bs ${costo.toFixed(2)}). Modifica el precio o confirma que deseas mantenerlo.`, "precio_bajo", { precio, costo });
      const plan = planReservas(d, Number(datos.sucursal_id), elementos);
      errorStock(plan); // HU-6.2b: stock insuficiente → se informa y no se guarda a medias

      return transaccion((dd) => {
        const numero = dd.paquetes.filter((x) => x.tipo === "PERSONALIZADO").length + 1;
        const paq = {
          id: c.siguienteId(dd, "paquete", dd.paquetes), tipo: "PERSONALIZADO", codigo: codigoPaquetePersonalizado(numero),
          nombre: normalizar(datos.nombre), tipo_evento: normalizar(datos.tipo_evento) || "Personalizado", estilo: normalizar(datos.estilo) || "A medida",
          estado: "COTIZADO", especificaciones: normalizar(datos.descripcion), elementos, precio,
          cliente_id: cliente.id, sucursal_id: Number(datos.sucursal_id), ubicacion: normalizar(datos.ubicacion), fecha_entrega: datos.fecha_entrega,
          version: 1, creado_por: c.perfil(dd).nombre, creado_en: ahora(), actualizado_en: ahora(), clave,
        };
        dd.paquetes.push(paq);
        reservarMateriales(dd, paq, plan);
        const { cotizacion, aviso } = emitirCotizacion(dd, paq, costo);
        auditar(dd, "INSERT", "paquete", paq.id, { despues: { codigo: paq.codigo, nombre: paq.nombre, cliente: cliente.nombre, elementos, precio, costo }, personalizado: true, precio_menor_al_costo: precio < costo });
        return { paquete: c.filaPaquete(dd, paq), cotizacion, costo, notificacion: aviso.estado, reservas: plan };
      });
    },

    /** HU-6.2b: reenvía la cotización pendiente al cliente sin repetir reservas. */
    async reenviarCotizacion(paqueteId) {
      c.refrescar();
      const d = c.db();
      exigir(c.puedeGestionarPaquetes(c.perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden reenviar cotizaciones.");
      const paq = c.paquete(d, paqueteId);
      if (!paq) throw new ReglaError("El paquete no se encuentra disponible.", "no_existe");
      const pendiente = d.cotizaciones.filter((x) => x.paquete_id === paq.id && x.estado === "PENDIENTE_REENVIO").sort((a, b) => b.version - a.version)[0];
      if (!pendiente) throw new ReglaError("No hay cotizaciones pendientes de reenvío para este paquete.", "sin_pendientes");
      if (opciones.fallarNotificaciones) return { reenviada: false, codigo: codigoCotizacion(paq.id, pendiente.version) };
      return transaccion((dd) => {
        const cot = dd.cotizaciones.find((x) => x.id === pendiente.id);
        cot.estado = "ENVIADA";
        const codigo = codigoCotizacion(paq.id, cot.version);
        for (const n of dd.notificaciones.filter((x) => x.estado === "PENDIENTE" && x.mensaje.includes(codigo))) Object.assign(n, { estado: "ENVIADA", enviada_en: ahora() });
        auditar(dd, "UPDATE", "cotizacion", cot.id, { accion: "REENVIO", codigo });
        return { reenviada: true, codigo };
      });
    },

    /* ============================ UC6.6 Asignar Paquete a Cliente / Proyecto ============================ */

    /** Datos del formulario: clientes, proyectos (con su cliente) y el paquete. */
    async datosAsignacion(paqueteId) {
      const d = c.db();
      exigir(c.puedeGestionarPaquetes(c.perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden asignar paquetes.");
      const paq = c.paquete(d, paqueteId);
      if (!paq) throw new ReglaError("El paquete no se encuentra disponible.", "no_existe");
      return { paquete: c.filaPaquete(d, paq), clientes: copia(d.clientes), proyectos: copia(proyectos(d)), sucursales: copia(d.sucursales) };
    },

    /** Reservas que haría la asignación en la sucursal elegida (informa la falta de disponibilidad antes de guardar). */
    async previsualizarAsignacion(paqueteId, { sucursal_id } = {}) {
      const d = c.db();
      c.exigirGestionPaquetes(d);
      const paq = c.paquete(d, paqueteId);
      if (!paq) throw new ReglaError("El paquete no se encuentra disponible.", "no_existe");
      const reutiliza = paq.estado !== "DISPONIBLE";
      return { reutiliza, reservas: !reutiliza && sucursal_id ? planReservas(d, Number(sucursal_id), paq.elementos) : [] };
    },

    /**
     * HU-6.6a (atómica): vincula el paquete con un cliente y, opcionalmente, un proyecto de ESE cliente,
     * con fecha y ubicación. Un paquete del catálogo no se consume: se crea el paquete del cliente
     * (Cotizado, con sus reservas y su cotización) y el catálogo sigue Disponible (D-04).
     * Si el vínculo ya existe (cliente + paquete + fecha) se reutiliza: no se duplican vínculos ni reservas.
     */
    async asignarPaquete(paqueteId, datos, { clave = null } = {}) {
      c.refrescar();
      const d = c.db();
      exigir(c.puedeGestionarPaquetes(c.perfil(d)), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden asignar paquetes.");
      const origen = c.paquete(d, paqueteId);
      if (!origen) throw new ReglaError("El paquete no se encuentra disponible (pudo ser eliminado por otro usuario).", "no_existe");

      const repetido = clave && d.paquetes.find((x) => x.clave === clave);
      if (repetido) return { paquete: c.filaPaquete(d, repetido), reutilizado: true };

      primerError(validarAsignacion(datos, hoy(opciones.base)));
      const cliente = d.clientes.find((x) => x.id === Number(datos.cliente_id));
      if (!cliente) throw new ReglaError("El cliente seleccionado no existe.", "cliente_id");
      if (!c.sucursal(d, datos.sucursal_id)) throw new ReglaError("La sucursal seleccionada no existe.", "sucursal_id");
      let proyecto = null;
      if (datos.proyecto_id) {
        proyecto = proyectos(d).find((x) => x.id === Number(datos.proyecto_id));
        if (!proyecto) throw new ReglaError("El proyecto seleccionado no existe.", "proyecto_id");
        if (proyecto.cliente_id !== cliente.id)
          throw new ReglaError(`El proyecto «${proyecto.nombre}» pertenece a otro cliente: solo se vincula un proyecto del mismo cliente (${cliente.nombre}).`, "proyecto_id");
      }

      // Vínculo existente: se reutiliza sin duplicar el vínculo ni las reservas.
      const yaAsignado = origen.estado !== "DISPONIBLE";
      if (yaAsignado && origen.cliente_id !== cliente.id)
        throw new ReglaError(`El paquete ya está asignado a ${c.filaPaquete(d, origen).cliente}. Elige un paquete del catálogo para otro cliente.`, "cliente_id");
      const existente = yaAsignado ? origen : d.paquetes.find((x) => x.origen_id === origen.id && x.cliente_id === cliente.id && x.fecha_entrega === datos.fecha_entrega);
      if (existente) {
        const cambia = existente.ubicacion !== normalizar(datos.ubicacion) || existente.fecha_entrega !== datos.fecha_entrega || (existente.proyecto_id ?? null) !== (proyecto?.id ?? null);
        if (!cambia) return { paquete: c.filaPaquete(d, existente), reutilizado: true, actualizado: false };
        return transaccion((dd) => {
          const vinculo = c.paquete(dd, existente.id);
          const antes = { ubicacion: vinculo.ubicacion, fecha_entrega: vinculo.fecha_entrega, proyecto_id: vinculo.proyecto_id ?? null };
          Object.assign(vinculo, { ubicacion: normalizar(datos.ubicacion), fecha_entrega: datos.fecha_entrega, proyecto_id: proyecto?.id ?? null, version: vinculo.version + 1, actualizado_en: ahora() });
          auditar(dd, "UPDATE", "paquete", vinculo.id, { accion: "ACTUALIZAR_VINCULO", antes, despues: { ubicacion: vinculo.ubicacion, fecha_entrega: vinculo.fecha_entrega, proyecto_id: vinculo.proyecto_id } });
          return { paquete: c.filaPaquete(dd, vinculo), reutilizado: true, actualizado: true };
        });
      }

      const plan = planReservas(d, Number(datos.sucursal_id), origen.elementos);
      errorStock(plan); // falta de disponibilidad: se informa y no se guarda nada
      const costo = costoReferencial(origen.elementos, c.costoDeElemento(d));

      return transaccion((dd) => {
        const base = c.paquete(dd, origen.id);
        const { imagenes, clave: _clave, id: _id, ...resto } = copia(base);
        const paq = {
          ...resto, id: c.siguienteId(dd, "paquete", dd.paquetes), tipo: "ASIGNADO", origen_id: base.id, estado: "COTIZADO",
          cliente_id: cliente.id, proyecto_id: proyecto?.id ?? null, sucursal_id: Number(datos.sucursal_id),
          ubicacion: normalizar(datos.ubicacion), fecha_entrega: datos.fecha_entrega, version: 1,
          creado_por: c.perfil(dd).nombre, creado_en: ahora(), actualizado_en: ahora(), clave,
        };
        dd.paquetes.push(paq);
        reservarMateriales(dd, paq, plan);
        asignaciones(dd).push({ id: nuevoId(dd), paquete_origen_id: base.id, paquete_id: paq.id, cliente_id: cliente.id, proyecto_id: proyecto?.id ?? null, fecha_entrega: paq.fecha_entrega, creada_en: ahora() });
        const { cotizacion, aviso } = emitirCotizacion(dd, paq, costo);
        auditar(dd, "INSERT", "paquete", paq.id, { accion: "ASIGNAR", despues: { desde_catalogo: base.nombre, cliente: cliente.nombre, proyecto: proyecto?.nombre ?? null, fecha_entrega: paq.fecha_entrega, ubicacion: paq.ubicacion }, reservas: plan.map(({ material, cantidad }) => ({ material, cantidad })) });
        return { paquete: c.filaPaquete(dd, paq), cotizacion, notificacion: aviso.estado, reservas: plan, reutilizado: false };
      });
    },

    /** Cotización vigente de un paquete (la última versión) o null. */
    async cotizacionVigente(paqueteId) {
      const d = c.db();
      c.exigirGestionPaquetes(d);
      const paq = c.paquete(d, paqueteId);
      if (!paq) throw new ReglaError("El paquete no se encuentra disponible.", "no_existe");
      const ultima = d.cotizaciones.filter((x) => x.paquete_id === paq.id).sort((a, b) => b.version - a.version)[0];
      return ultima ? { ...copia(ultima), codigo: codigoCotizacion(paq.id, ultima.version), vigente: COTIZACION_VIGENTE.includes(ultima.estado) } : null;
    },

    /**
     * HU-6.6b (atómica): registra la aprobación de la cotización vigente con su evidencia y pasa el
     * paquete de «Cotizado» a «Aceptado». No vuelve a reservar, cobrar ni iniciar trabajos.
     * datos: { evidencia, cotizacion_id? }  ·  control.version: versión del paquete que leyó la pantalla.
     */
    async registrarAprobacion(paqueteId, datos, { version } = {}) {
      c.refrescar();
      const d = c.db();
      const yo = c.perfil(d);
      exigir(c.puedeGestionarPaquetes(yo), "Solo el Diseñador (Encargado de Paquetes) o el Administrador pueden registrar la aprobación.");
      const paq = c.paquete(d, paqueteId);
      if (!paq) throw new ReglaError("El paquete no se encuentra disponible.", "no_existe");
      primerError(validarAprobacion(datos));
      if (paq.estado !== "COTIZADO")
        throw new ReglaError(`El paquete está «${textoEstadoPaquete(paq.estado)}»: solo se registra la aprobación de un paquete Cotizado.`, "estado");
      const cotizaciones = d.cotizaciones.filter((x) => x.paquete_id === paq.id).sort((a, b) => b.version - a.version);
      const vigente = cotizaciones[0];
      if (!vigente || !COTIZACION_VIGENTE.includes(vigente.estado))
        throw new ReglaError("No hay una cotización vigente para aprobar.", "cotizacion");
      if (datos.cotizacion_id != null && Number(datos.cotizacion_id) !== vigente.id)
        throw new ReglaError(`Esa cotización ya no está vigente: la vigente es ${codigoCotizacion(paq.id, vigente.version)}. Revisa la cotización más reciente.`, "cotizacion");
      if (version != null && Number(version) !== paq.version)
        throw new ReglaError("Otro usuario modificó este paquete mientras lo revisabas. Vuelve a abrirlo para ver los datos actuales.", "version");

      return transaccion((dd) => {
        const actual = c.paquete(dd, paqueteId);
        const cot = dd.cotizaciones.find((x) => x.id === vigente.id);
        const evidencia = normalizar(datos.evidencia);
        Object.assign(cot, { estado: "APROBADA", aprobada_por: c.perfil(dd).nombre, aprobada_en: ahora(), evidencia });
        Object.assign(actual, { estado: "ACEPTADO", version: actual.version + 1, actualizado_en: ahora() });
        // No se toca dd.reservas: la aceptación NO vuelve a reservar, ni cobra, ni inicia trabajos.
        auditar(dd, "UPDATE", "paquete", actual.id, {
          accion: "APROBAR_COTIZACION", antes: { estado: "COTIZADO" }, despues: { estado: "ACEPTADO" },
          cotizacion: codigoCotizacion(actual.id, cot.version), evidencia,
        });
        return { paquete: c.filaPaquete(dd, actual), cotizacion: { ...cot, codigo: codigoCotizacion(actual.id, cot.version) } };
      });
    },
  };
}
