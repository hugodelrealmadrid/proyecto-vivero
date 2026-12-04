# Grupo Friends · Módulos 4 (Tareas) y 6 (Paquetes)

Integrantes: Maya Juana Mercado Ontiveros, Mayerli Quinteros Silva, José Manuel Yanarico Quispe y Hugo David García Salazar.

## Ramas

| Rama | Para qué |
| --- | --- |
| `friends-integracion` | Rama del grupo. Sale de `dinamita-integracion` (Mapache + Dinamita). Aquí se unen las partes de los cuatro. |
| `friends-mayerli` | Parte de Mayerli. Se une a `friends-integracion` con un Pull Request. |

Cada integrante crea su rama desde `friends-integracion` (por ejemplo `friends-maya`, `friends-jose`, `friends-hugo`), trabaja en `src/modules/friends/` y abre un Pull Request hacia `friends-integracion`.

```cmd
git fetch origin
git checkout -b friends-maya origin/friends-integracion
```

## Datos de prueba

Por indicación de la ingeniera, el grupo trabaja con datos de prueba propios mientras se integra la base común. Están en `src/modules/friends/datosPrueba.js` y se guardan en el navegador (localStorage). Las fechas se calculan desde el día de hoy para que la demostración funcione cualquier día.

- 2 sucursales (Central y Quillacollo), con los mismos nombres que usa el Grupo Mapache.
- 10 trabajadores con especialidad, disponibilidad y carga: uno con licencia, uno dado de baja, uno ausente mañana y Pedro con 2 tareas dentro de 3 días (lleno ese día).
- 7 materiales con existencias por sucursal, 6 plantas y 4 servicios con costo referencial.
- 5 paquetes: 2 Disponibles (catálogo), 1 Cotizado, 1 Aceptado y 1 En ejecución con material ya consumido.
- 6 tareas y sus reservas, para que la carga de trabajo no empiece en cero.
- 5 perfiles para «Probar como»: Administrador, Supervisora de la Central, Supervisor de Quillacollo, Diseñadora y Jardinero.

El botón **Reiniciar datos de prueba** vuelve a los datos iniciales.

## Parte de Mayerli Quinteros Silva

| Caso de uso / historia | Dónde está |
| --- | --- |
| UC4.1 Registrar Tarea (HU-4.1a, 4.1b, 4.1c) | `Tareas.jsx` → `RegistrarTarea`; `repoFriends.js` → `registrarTarea()` |
| UC4.5 Visualizar Trabajador (HU-4.5) | `Tareas.jsx` → `VisualizarTrabajadores`; `repoFriends.js` → `listarTrabajadores()`, `detalleTrabajador()`, `verificarTrabajador()` |
| UC6.4 Modificar Paquete (HU-6.4a, 6.4b) | `Paquetes.jsx` → `ModificarPaquete`; `repoFriends.js` → `previsualizarCambios()`, `modificarPaquete()` |
| Reglas puras (validaciones, asignación automática, costos) | `reglas.js` |
| Pruebas (23) | `tests/friends.test.js` |

Pantallas: **Tareas y decoración → Tareas** (`#tareas/tarea`) y **Tareas y decoración → Paquetes de decoración** (`#tareas/paquete`).

### Qué cubre

- **UC4.1**: campos obligatorios y fecha no pasada (4.a); asignación manual desde UC4.5, automática por especialidad, disponibilidad y menor carga, o sin trabajador como «Pendiente de asignación» (4.b); verificación de materiales (5.a); la tarea de un paquete usa primero la reserva del paquete y solo reserva lo adicional; resumen y confirmación (paso 6); tarea, reservas e historial en una sola operación todo o nada; notificación al trabajador, que queda pendiente de reenvío si falla; un reintento del mismo formulario no duplica la tarea; solo el Supervisor de la sucursal o el Administrador registran.
- **UC4.5**: solo trabajadores activos de la sucursal del Supervisor, con especialidad, disponibilidad en la fecha, carga (tareas Pendiente / En Trabajo) y motivo cuando no está disponible; filtros por especialidad, disponibilidad y carga; detalle con sus tareas activas; «Seleccionar» revalida la disponibilidad (9.a) y vuelve al formulario sin asignar todavía; consultar no cambia nada.
- **UC6.4**: Disponible (2.a) recalcula costo y precio y actualiza el catálogo sin reservas ni cotización; asignado (Cotizado, Aceptado, En ejecución) libera lo quitado sin tocar lo consumido, reserva lo nuevo, genera una nueva cotización y avisa al Cliente sin mostrarle el costo; en ejecución exige motivo y deja auditoría (3.a); alerta si el costo sube más del 10 % (6.a); materiales insuficientes (7.a); cancelar no cambia nada (8.a); control de versión para no pisar cambios de otro usuario; todo o nada.

### Decisiones pendientes que se aplicaron como propuesta

- **D-01** desempate de la asignación automática: menor carga y luego orden alfabético.
- **D-03** nueva cotización de un paquete Aceptado / En ejecución: queda «pendiente de aprobación».
- **D-04** modificar un paquete asignado: se modifica el paquete del cliente; los Disponibles son el catálogo.
- **D-08** precio menor al costo: solo se muestra un aviso.

## Verificar

```cmd
npm test
npm run build
npm run dev
```

Entrar con la cuenta de prueba del README (`admin@gmail.com`) y abrir `#tareas/tarea` o `#tareas/paquete`. Usar «Probar como» para cambiar de rol.
