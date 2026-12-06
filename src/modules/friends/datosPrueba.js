/* Datos de prueba del Grupo Friends (Módulos 4 y 6).
 * La ingeniera pidió que cada grupo trabaje con datos de prueba propios mientras se integra la
 * base común. Los nombres de sucursales, empleados y materiales coinciden con los datos de prueba
 * del Grupo Mapache para que la demostración sea coherente entre módulos.
 * Las fechas se calculan desde el día de hoy para que la demostración funcione cualquier día. */
import { hoy } from "./reglas.js";

/** Fecha AAAA-MM-DD a "dias" días de hoy. */
export function dia(dias, base = new Date()) {
  const f = new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias);
  return hoy(f);
}

export const PERFIL_CLIENTE_PRUEBA = { id: 6, nombre: "Carla Méndez Ortiz", rol: "cliente", sucursal_id: null };

const IMAGENES_CATALOGO = {
  1: { nombre: "Arco de rosas y helechos en un jardín", datos: "/friends/boda-jardin-clasico.jpg" },
  2: { nombre: "Suculentas en macetas sobre una mesa", datos: "/friends/cumpleanos-suculento.jpg" },
};

export function imagenesCatalogoInicial(paquete) {
  // Las dos fichas de prueba originales no tienen creado_en ni imágenes guardadas.
  const imagen = !paquete.creado_en && IMAGENES_CATALOGO[paquete.id];
  return imagen ? [imagen] : [];
}

export function completarDatosDePrueba(datos) {
  // En el conjunto original, los consumos de las reservas 105 y 106 corresponden a la tarea 6.
  const tarea = datos.tareas.find((t) => t.clave === "semilla-6" && t.estado === "EN_TRABAJO" && !t.reabierta_en);
  if (tarea) {
    for (const linea of tarea.materiales) {
      const reserva = datos.reservas.find((r) => [105, 106].includes(r.id) && r.paquete_id === tarea.paquete_id && r.material_id === linea.material_id);
      if (reserva) linea.cantidad_usada ??= Math.min(linea.desde_paquete, reserva.consumida);
    }
  }
  return datos;
}

export function semillaFriends(base = new Date()) {
  const T0 = new Date(base.getFullYear(), base.getMonth(), base.getDate() - 10, 9).toISOString();
  const d = (n) => dia(n, base);
  return completarDatosDePrueba({
    seq: 5000,

    sucursales: [
      { id: 1, nombre: "Sucursal Central" },
      { id: 2, nombre: "Sucursal Quillacollo" },
    ],

    /* Cuentas para "Probar como": cada una tiene su rol y su sucursal (T-01). */
    perfiles: [
      { id: 1, nombre: "Administrador", rol: "administrador", sucursal_id: null },
      { id: 2, nombre: "Lucía Fernández Vega", rol: "supervisor", sucursal_id: 1 },
      { id: 3, nombre: "Jorge Vargas Cruz", rol: "supervisor", sucursal_id: 2 },
      { id: 4, nombre: "Andrea Salazar Ríos", rol: "disenador", sucursal_id: 1, trabajador_id: 5 },
      { id: 5, nombre: "Pedro Quispe Choque", rol: "jardinero", sucursal_id: 1, trabajador_id: 1 },
      { ...PERFIL_CLIENTE_PRUEBA },
    ],

    /* Trabajadores (jardineros y diseñadores) con su especialidad y disponibilidad. */
    trabajadores: [
      { id: 1, nombre: "Pedro Quispe Choque", rol: "jardinero", especialidad: "Poda y mantenimiento", sucursal_id: 1, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2024-03-01" },
      { id: 2, nombre: "Rosa Mamani Flores", rol: "jardinero", especialidad: "Riego", sucursal_id: 1, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2023-08-15" },
      { id: 3, nombre: "Carlos Gutiérrez Paz", rol: "jardinero", especialidad: "Fitosanidad", sucursal_id: 1, activo: true, disponible: true, ausencias: [d(1)], fecha_ingreso: "2025-01-10" },
      { id: 4, nombre: "Sofía Céspedes Rojas", rol: "jardinero", especialidad: "Poda y mantenimiento", sucursal_id: 1, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2025-06-02" },
      { id: 5, nombre: "Andrea Salazar Ríos", rol: "disenador", especialidad: "Decoración", sucursal_id: 1, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2022-11-20" },
      { id: 6, nombre: "Marco Antezana Soria", rol: "jardinero", especialidad: "Propagación y trasplante", sucursal_id: 1, activo: true, disponible: false, ausencias: [], fecha_ingreso: "2021-04-05", nota: "Con licencia médica" },
      { id: 7, nombre: "Diego Arce Villca", rol: "jardinero", especialidad: "Riego", sucursal_id: 1, activo: false, disponible: false, ausencias: [], fecha_ingreso: "2020-02-01", nota: "Dado de baja" },
      { id: 8, nombre: "Elena Rocha Mendoza", rol: "jardinero", especialidad: "Poda y mantenimiento", sucursal_id: 2, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2023-02-14" },
      { id: 9, nombre: "Luis Choque Vera", rol: "jardinero", especialidad: "Riego", sucursal_id: 2, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2024-09-09" },
      { id: 10, nombre: "Ana Torrico Lima", rol: "disenador", especialidad: "Decoración", sucursal_id: 2, activo: true, disponible: true, ausencias: [], fecha_ingreso: "2023-05-30" },
    ],

    materiales: [
      { id: 1, nombre: "Tierra negra (bolsa 25 kg)", unidad: "bolsa", costo: 35 },
      { id: 2, nombre: "Insecticida orgánico", unidad: "litro", costo: 60 },
      { id: 3, nombre: "Maceta de barro N.° 5", unidad: "unidad", costo: 12 },
      { id: 4, nombre: "Abono compost (bolsa 10 kg)", unidad: "bolsa", costo: 28 },
      { id: 5, nombre: "Malla sombra", unidad: "m²", costo: 18 },
      { id: 6, nombre: "Guirnalda de luces LED", unidad: "unidad", costo: 45 },
      { id: 7, nombre: "Cinta decorativa de yute", unidad: "rollo", costo: 8 },
    ],

    /* Existencias físicas por sucursal. Lo disponible = cantidad - reservas activas. */
    existencias: [
      { sucursal_id: 1, material_id: 1, cantidad: 60 },
      { sucursal_id: 1, material_id: 2, cantidad: 8 },
      { sucursal_id: 1, material_id: 3, cantidad: 80 },
      { sucursal_id: 1, material_id: 4, cantidad: 30 },
      { sucursal_id: 1, material_id: 5, cantidad: 40 },
      { sucursal_id: 1, material_id: 6, cantidad: 25 },
      { sucursal_id: 1, material_id: 7, cantidad: 40 },
      { sucursal_id: 2, material_id: 1, cantidad: 20 },
      { sucursal_id: 2, material_id: 3, cantidad: 30 },
      { sucursal_id: 2, material_id: 4, cantidad: 15 },
      { sucursal_id: 2, material_id: 6, cantidad: 10 },
      { sucursal_id: 2, material_id: 7, cantidad: 12 },
    ],

    plantas: [
      { id: 1, nombre: "Rosa roja", costo: 15 },
      { id: 2, nombre: "Lavanda", costo: 18 },
      { id: 3, nombre: "Helecho Boston", costo: 22 },
      { id: 4, nombre: "Suculenta surtida", costo: 10 },
      { id: 5, nombre: "Orquídea Phalaenopsis", costo: 85 },
      { id: 6, nombre: "Ficus benjamina", costo: 60 },
    ],

    servicios: [
      { id: 1, nombre: "Montaje y decoración", costo: 300 },
      { id: 2, nombre: "Transporte", costo: 120 },
      { id: 3, nombre: "Diseño personalizado", costo: 200 },
      { id: 4, nombre: "Mantenimiento posterior al evento", costo: 150 },
    ],

    clientes: [
      { id: 1, nombre: "Carla Méndez Ortiz" },
      { id: 2, nombre: "Eventos Sol S.R.L." },
      { id: 3, nombre: "Juan Pérez Rocha" },
    ],

    /* Paquetes: dos del catálogo (Disponible) y tres vinculados a clientes. */
    paquetes: [
      {
        id: 1, nombre: "Boda Jardín Clásico", tipo_evento: "Boda", estilo: "Clásico", estado: "DISPONIBLE",
        especificaciones: "Arco floral de rosas, centros de mesa con helechos y macetas de barro decoradas con yute.",
        elementos: [
          { tipo: "PLANTA", ref_id: 1, cantidad: 40 }, { tipo: "PLANTA", ref_id: 3, cantidad: 10 },
          { tipo: "MATERIAL", ref_id: 3, cantidad: 20 }, { tipo: "MATERIAL", ref_id: 7, cantidad: 10 },
          { tipo: "SERVICIO", ref_id: 1, cantidad: 1 }, { tipo: "SERVICIO", ref_id: 2, cantidad: 1 },
        ],
        precio: 2100, cliente_id: null, sucursal_id: null, fecha_entrega: null, version: 1, creado_por: "Andrea Salazar Ríos", actualizado_en: T0,
      },
      {
        id: 2, nombre: "Cumpleaños Suculento", tipo_evento: "Cumpleaños", estilo: "Moderno", estado: "DISPONIBLE",
        especificaciones: "Mesas con suculentas en macetas pequeñas como recuerdo para los invitados.",
        elementos: [
          { tipo: "PLANTA", ref_id: 4, cantidad: 30 }, { tipo: "MATERIAL", ref_id: 3, cantidad: 30 },
          { tipo: "SERVICIO", ref_id: 2, cantidad: 1 },
        ],
        precio: 950, cliente_id: null, sucursal_id: null, fecha_entrega: null, version: 1, creado_por: "Andrea Salazar Ríos", actualizado_en: T0,
      },
      {
        id: 3, nombre: "Graduación Primavera", tipo_evento: "Graduación", estilo: "Primaveral", estado: "COTIZADO",
        especificaciones: "Entrada con ficus iluminados y mesas con lavanda.",
        elementos: [
          { tipo: "PLANTA", ref_id: 6, cantidad: 4 }, { tipo: "PLANTA", ref_id: 2, cantidad: 20 },
          { tipo: "MATERIAL", ref_id: 6, cantidad: 8 }, { tipo: "MATERIAL", ref_id: 3, cantidad: 20 },
          { tipo: "SERVICIO", ref_id: 1, cantidad: 1 },
        ],
        precio: 1700, cliente_id: 1, sucursal_id: 1, fecha_entrega: d(10), version: 1, creado_por: "Andrea Salazar Ríos", actualizado_en: T0,
      },
      {
        id: 4, nombre: "Evento Corporativo Verde", tipo_evento: "Corporativo", estilo: "Minimalista", estado: "ACEPTADO",
        especificaciones: "Recepción con helechos, malla sombra en la terraza y luces cálidas.",
        elementos: [
          { tipo: "PLANTA", ref_id: 3, cantidad: 15 }, { tipo: "MATERIAL", ref_id: 5, cantidad: 20 },
          { tipo: "MATERIAL", ref_id: 6, cantidad: 6 }, { tipo: "SERVICIO", ref_id: 1, cantidad: 1 },
          { tipo: "SERVICIO", ref_id: 2, cantidad: 1 },
        ],
        precio: 2050, cliente_id: 2, sucursal_id: 1, fecha_entrega: d(6), version: 1, creado_por: "Andrea Salazar Ríos", actualizado_en: T0,
      },
      {
        id: 5, nombre: "Aniversario Lavanda", tipo_evento: "Aniversario", estilo: "Rústico", estado: "EN_EJECUCION",
        especificaciones: "Caminos de lavanda, macetas de barro con tierra negra y cinta de yute.",
        elementos: [
          { tipo: "PLANTA", ref_id: 2, cantidad: 30 }, { tipo: "MATERIAL", ref_id: 1, cantidad: 6 },
          { tipo: "MATERIAL", ref_id: 3, cantidad: 12 }, { tipo: "MATERIAL", ref_id: 7, cantidad: 6 },
          { tipo: "SERVICIO", ref_id: 1, cantidad: 1 },
        ],
        precio: 1400, cliente_id: 3, sucursal_id: 2, fecha_entrega: d(3), version: 1, creado_por: "Ana Torrico Lima", actualizado_en: T0,
      },
    ],

    /* Reservas de material de los paquetes asignados (y de las tareas que se registren). */
    reservas: [
      { id: 101, material_id: 6, sucursal_id: 1, cantidad: 8, consumida: 0, estado: "ACTIVA", paquete_id: 3, tarea_id: null, creada_en: T0 },
      { id: 102, material_id: 3, sucursal_id: 1, cantidad: 20, consumida: 0, estado: "ACTIVA", paquete_id: 3, tarea_id: null, creada_en: T0 },
      { id: 103, material_id: 5, sucursal_id: 1, cantidad: 20, consumida: 0, estado: "ACTIVA", paquete_id: 4, tarea_id: null, creada_en: T0 },
      { id: 104, material_id: 6, sucursal_id: 1, cantidad: 6, consumida: 0, estado: "ACTIVA", paquete_id: 4, tarea_id: null, creada_en: T0 },
      { id: 105, material_id: 1, sucursal_id: 2, cantidad: 6, consumida: 4, estado: "ACTIVA", paquete_id: 5, tarea_id: null, creada_en: T0 },
      { id: 106, material_id: 3, sucursal_id: 2, cantidad: 12, consumida: 8, estado: "ACTIVA", paquete_id: 5, tarea_id: null, creada_en: T0 },
      { id: 107, material_id: 7, sucursal_id: 2, cantidad: 6, consumida: 0, estado: "ACTIVA", paquete_id: 5, tarea_id: null, creada_en: T0 },
      { id: 108, material_id: 2, sucursal_id: 1, cantidad: 1, consumida: 0, estado: "ACTIVA", paquete_id: null, tarea_id: 3, creada_en: T0 },
    ],

    /* Tareas existentes: dan la carga de trabajo que muestra UC4.5. */
    tareas: [
      { id: 1, sucursal_id: 1, tipo_trabajo: "Poda", descripcion: "Poda de setos del ingreso principal", ubicacion: "Vivero Central, ingreso", fecha_programada: d(3), prioridad: "MEDIA", estado: "PENDIENTE", trabajador_id: 1, paquete_id: null, materiales: [], creada_por: "Lucía Fernández Vega", creada_en: T0, clave: "semilla-1" },
      { id: 2, sucursal_id: 1, tipo_trabajo: "Mantenimiento de jardín", descripcion: "Mantenimiento del jardín de la Casa Ortiz", ubicacion: "Calle Jordán #455", fecha_programada: d(3), prioridad: "ALTA", estado: "EN_TRABAJO", trabajador_id: 1, paquete_id: null, materiales: [], creada_por: "Lucía Fernández Vega", creada_en: T0, clave: "semilla-2" },
      { id: 3, sucursal_id: 1, tipo_trabajo: "Control de plagas", descripcion: "Fumigación de rosales del invernadero 2", ubicacion: "Invernadero 2", fecha_programada: d(2), prioridad: "ALTA", estado: "PENDIENTE", trabajador_id: 3, paquete_id: null, materiales: [{ material_id: 2, cantidad: 1, desde_paquete: 0 }], creada_por: "Lucía Fernández Vega", creada_en: T0, clave: "semilla-3" },
      { id: 4, sucursal_id: 1, tipo_trabajo: "Riego", descripcion: "Riego de almácigos", ubicacion: "Vivero Central, almácigos", fecha_programada: d(-2), prioridad: "BAJA", estado: "COMPLETADO", trabajador_id: 2, paquete_id: null, materiales: [], creada_por: "Lucía Fernández Vega", creada_en: T0, clave: "semilla-4" },
      { id: 5, sucursal_id: 1, tipo_trabajo: "Poda", descripcion: "Poda de árboles frutales", ubicacion: "Huerto norte", fecha_programada: d(5), prioridad: "MEDIA", estado: "PENDIENTE", trabajador_id: 4, paquete_id: null, materiales: [], creada_por: "Lucía Fernández Vega", creada_en: T0, clave: "semilla-5" },
      { id: 6, sucursal_id: 2, tipo_trabajo: "Decoración de evento", descripcion: "Armado de caminos de lavanda (Aniversario Lavanda)", ubicacion: "Salón Los Molles, Quillacollo", fecha_programada: d(1), prioridad: "ALTA", estado: "EN_TRABAJO", trabajador_id: 10, paquete_id: 5, materiales: [{ material_id: 3, cantidad: 8, desde_paquete: 8 }, { material_id: 1, cantidad: 4, desde_paquete: 4 }], creada_por: "Jorge Vargas Cruz", creada_en: T0, clave: "semilla-6" },
    ],

    historial_tareas: [],
    cotizaciones: [
      { id: 1, paquete_id: 3, version: 1, costo: 0, precio: 1700, estado: "ENVIADA", fecha: T0 },
      { id: 2, paquete_id: 4, version: 1, costo: 0, precio: 2050, estado: "APROBADA", fecha: T0 },
      { id: 3, paquete_id: 5, version: 1, costo: 0, precio: 1400, estado: "APROBADA", fecha: T0 },
    ],
    notificaciones: [],
    bitacora: [],
  });
}
