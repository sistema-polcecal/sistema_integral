# Relevamiento de pantallas de Mantenimiento para permisos por sección

Rama `permisos-por-seccion`, sólo lectura. No releva RLS, funciones de la base ni APIs llamadas desde afuera (las nombro sólo donde las vi al pasar). «(inferido)» = no lo leí directamente. Rutas de `app/(app)/mantenimiento/` abreviadas sin prefijo; APIs abreviadas sin `app/api/mantenimiento/`.

## Lo primero: cómo pega un grant limitado hoy

- `nivelEnModulo()` sin ruta devuelve **null** a un limitado (`lib/core/access.ts`). `lib/mantenimiento/auth.ts` (`nivelMantenimientoDe`) y `layout.tsx:30-36` lo llaman **sin ruta**: hoy un limitado rebota a `/` en toda pantalla y recibe 403 en toda ruta con `puedeVer…`. Hay que pasar `rutaDelPedido()` en `nivelMantenimientoDe` (como `lib/compras/auth.ts:67-73`) y que el layout lo use. Con eso, limitado = `lectura`, `canEdit=false`, `esAdmin=false` dentro de sus secciones.
- Muchas páginas **no tienen guarda propia** (dependen del layout): tablero, costos, ejecuciones, equipos, equipos/[id], checklist, historial, mantenimientos, ordenes, ordenes-servicio, planificacion, planificacion/[id], produccion, sectores/historial, tareas-preventivas. Con guarda `if (!nivel) redirect("/")`: analisis:16, avisos:19, configuracion:31, ordenes/imprimir:49, partes-contratista:28, planificacion/[id]/imprimir:17, parte-diario:31. Con guarda de admin: programacion:18.
- Muchísimos GET comprueban **sólo la sesión**. Para un limitado, la única barrera es el portón (prefijo de ruta, sin método):
  `ordenes`, `ordenes/reutilizar`, `ordenes/[id]/repuestos`, `ordenes-servicio`, `comparativas`, `operarios`, `proveedores`, `tarifa-hora`, `tipos`, `equipos-y-sectores`, `equipos/[id]/componentes|repuestos`, `cuaderno`, `cuaderno/repetidos`, `partes-contratista`, `planificacion`, `planificacion/[id]`, `planificacion/[id]/operarios`, `produccion`, `inventario`, `avisos/foto`, `avisos/enlazar`, `avisos/trabajo`, `tareas-preventivas`. Y POST sin permiso: `ejecuciones` (escribe), `equipos/export` (sólo devuelve lo que recibe), `inventario` (consulta).
- GET con `puedeVerMantenimiento`: analisis, calendario, indicadores-por-sector, mtbf, ordenes/justificadas, ordenes/[id]/notas, proveedores/sueltos, razones-postergacion, repuestos/[id]/ri. Con `puedeEditar`: ciclos/[id], ordenes/[id]/calendario, repuestos/[id]/movimiento. Con `esAdmin`: ausencias, personal, programacion*, taller-del-mes.
- Todas las escrituras restantes piden `puedeEditar` o `esAdmin` (operarios, tipos, tarifa-hora, ausencias, personal, programacion). Un limitado no las pasa.
- «Cliente admin» abajo = la ruta salta RLS.

## Hojas

Menú: `lib/core/nav.ts:133-212`. En todas las tablas, `usuarios` + `usuario_modulos` (sesión, por la guarda) se omiten.

### Tablero — `/mantenimiento`
- **Páginas:** `page.tsx`. Cuelga además `/mantenimiento/sectores/historial` (sólo enlazada desde acá: `DashboardClient.tsx:735,980`, `IndicadoresPorSector.tsx:462`).
- **APIs al cargar:** GET `mtbf` (`DashboardClient:334`, puedeVer, sesión), GET `equipos-y-sectores` (`:335`, sesión), GET `indicadores-por-sector` (`IndicadoresPorSector:73`, puedeVer, sesión). **Escritura:** PATCH `sectores/status` (`:675`, puedeEditar, admin).
- **Tablas (sesión, servidor):** equipos(sectores, empresas), mantenimientos_programados(equipos, usuarios), empresas, sectores, sectores_status_log(sectores, usuarios), mantenimientos_ejecuciones, ordenes_trabajo, produccion_semanal, avisos, ordenes_servicio (`page.tsx:41-178`). Historial de sectores: sectores_status_log(sectores, usuarios) (`sectores/historial/page.tsx:37`).
- **Acciones de lectura:** enlaces a todas las hojas (`:727-736`); ninguna escritura sin `canEdit` (`:955`).
- **Hilo:** no. **Sensible:** nombres de quien cambió estados y de responsables; atrasadas; reparto propio/contratado.

### Equipos — `/mantenimiento/equipos`
- **Páginas:** `equipos`, `equipos/[id]`, `equipos/[id]/checklist`.
- **APIs de lectura:** GET `ordenes?equipment_id=` (`EquipoDetalle:76`, **sólo sesión**, devuelve `select *`), GET `equipos/[id]/componentes` y `/repuestos` (`ComponentesYRepuestos:46-47`, sólo sesión). POST `equipos/export` (`EquiposClient:84`, sólo sesión).
- **Escrituras:** PATCH `equipos/[id]` (puedeEditar, admin), POST/DELETE componentes y repuestos (puedeEditar, admin), POST `equipos/import` (puedeEditar, admin), PATCH `ciclos/[id]` y POST `…/reiniciar` (`CicloDeOT:61,72`, puedeEditar, admin). Checklist: **insert/update desde el navegador** a equipos_checklists (`ChecklistEditor:69-73`).
- **Tablas (sesión, servidor):** equipos(sectores, empresas), empresas, sectores, equipos_status_log(usuarios), equipos_checklists, ordenes_trabajo, mant_ciclos_de_ot(tareas), compras_ubicaciones(sectores), mantenimiento_tarifas_hora, compras_requerimientos, ordenes_servicio (`[id]/page.tsx:37-247`). **Odoo** con credenciales del servidor (`materialesDeOdoo`).
- **Acciones de lectura:** «Exportar Excel» (`EquiposClient:241`). Importar y editar detrás de `canEdit`.
- **Enlaces afuera:** `/compras/requerimientos?equipo|sector=` (`CostoDelEquipo:58,289`), `/compras/ubicaciones` (`:277`), configuracion, mtbf, ordenes.
- **Hilo:** no. **Sensible:** **la ficha muestra costos** (materiales de Odoo, costo de OS, horas × tarifa, RI con costo), sin condición de nivel; nombres de quien cambió el estado.

### MTBF — `/mantenimiento/mtbf`
- **Páginas:** `mtbf`. **APIs:** ninguna. **Tablas (sesión):** equipos, sectores, ordenes_trabajo (`mtbfDatos.ts:44`; `indicadoresDeLaPlanta` importa `lib/core/sheets`, si lee una planilla es (inferido)).
- **Acciones:** ninguna de escritura. Enlaza a la ficha del equipo (`MtbfClient:298,362`), otra sección. Sin datos personales ni costos.

### Costos — `/mantenimiento/costos`
- **Páginas:** `costos`. **APIs:** ninguna. **Tablas:** equipos (sesión) + Odoo (servidor, `leerGastoDeMantenimiento`).
- **Acciones:** sólo el período (`CostosClient:47`). **Sensible:** plata, por máquina y por cuenta.

### Avisos — `/mantenimiento/avisos`
- **Páginas:** `avisos`.
- **APIs de lectura:** GET `avisos/foto` (usuario activo, sesión + Drive), vía `FotosDelAviso`.
- **Escrituras:** POST `avisos/sync` (puedeEditar), POST/DELETE `avisos/desestimar` y GET/POST/DELETE `avisos/enlazar` (escrituras puedeEditar, admin; el GET sólo sesión), POST `avisos` (**cualquier usuario activo**, admin), POST `fotos` (cualquier activo, admin). Desde `NuevaOTModal`: GET `ordenes/reutilizar`, `operarios`, `proveedores`, `inventario`, POST `ordenes` (puedeEditar).
- **Al abrir el alta:** GET `equipos-y-sectores`.
- **Tablas (sesión, servidor):** avisos(equipos, sectores, ordenes_trabajo), compras_areas, usuario_areas_compras, usuarios, equipos, sectores, ultima_sincronizacion (`avisos/page.tsx:23-47`).
- **Acciones de lectura:** ninguna: todo detrás de `puedeEditar` (`AvisosClient:249,362,367,561,597`).
- **Hilo:** no. **Sensible:** nombre de quién avisó y quién desestimó, fotos.

### Órdenes de trabajo — `/mantenimiento/ordenes`
- **Páginas:** `ordenes`, `ordenes/imprimir` (la abre el calendario; `conFranja` sólo admin, `imprimir/page.tsx`).
- **APIs de lectura:** GET `ordenes` (`OrdenesClient:200,332,389`; sólo sesión; además dispara con `after()` la exportación a planillas con cliente admin, `ordenes/route.ts:260`), GET `ordenes/justificadas` (`:321`, puedeVer), GET `ordenes/[id]/notas` (`JustificacionOT:72`, puedeVer, admin), GET `ordenes/[id]/repuestos` (`RepuestosOTModal:212`, sólo sesión; **usa admin** para las salidas del pañol, con solicitante; lee compras_requerimientos), GET `inventario?articulos=1` (`:157`), GET `repuestos/[id]/ri` (`:674`, puedeVer, admin), GET `repuestos/[id]/movimiento` (`:1081`, puedeEditar).
- **Escrituras (todas puedeEditar, admin):** POST/PATCH `ordenes`, `ordenes/sync`, `ordenes/orden`, `[id]/{gut,postergar,calendario,fue-un-cambio,notas,repuestos}`, `repuestos/[id]/{ri,articulo,movimiento}`, `ciclos/[id]` (GET), `equipos/[id]` (`IniciarOTModal:82`), `fotos`, `proveedores` POST; `ejecuciones` POST (**sin permiso**, `RegistrarOTModal:384`).
- **Tablas:** página (sesión): sectores, equipos, proveedores, compras_areas, empresas, compras_ubicaciones, ultima_sincronizacion (`ordenes/page.tsx`). Por API: ordenes_trabajo + embed mantenimientos_ejecuciones, mant_reprogramaciones_ot, ordenes_trabajo_notas, ordenes_trabajo_repuestos(inventario_articulos), inventario_movimientos, compras_requerimientos, mant_ciclos_de_ot, agenda_eventos/invitados.
- **Acciones de lectura:** filtros, Lista/Kanban/«Qué hacer primero», «Repuestos que hacen falta» (modal de lectura, `OrdenesClient` OTDetail) y **escribir en el hilo**. El resto detrás de `canEdit`.
- **Hilo:** **sí**, `OrdenesClient:1432`, sin condición. `/api/mensajes` no es del módulo: el portón no lo toca y `ENTIDADES.orden_trabajo.puedeVerlo = porNivel(nivelMantenimientoDe)` (`lib/mensajes/entidades.ts`) evalúa la ruta `/api/mensajes` → **null → 403** para un limitado. Decidir: ocultar el hilo o habilitarlo (la policy de `mensajes` es de la otra mitad).
- **Otros módulos:** `/mis-pedidos`, `/compras/requerimientos?q=` (`RepuestosOTModal:561,921,1484`).
- **Sensible:** operarios, contratista, observaciones, justificaciones con autor; `select *` incluye `costo`, que la pantalla no muestra (no vi `o.costo` en `OrdenesClient`).

### Tareas preventivas — `/mantenimiento/tareas-preventivas`
- **Páginas:** la misma. **APIs:** GET `tareas-preventivas` (sólo sesión); POST/DELETE (puedeEditar, admin).
- **Tablas:** equipos (sesión, página); ordenes_trabajo, equipos_componentes, mant_tareas_preventivas (sesión, API).
- **Acciones de lectura:** ninguna (`TareasPreventivasClient:233,270,292`). Sin datos sensibles.

### Mantenimientos programados — `/mantenimiento/mantenimientos`
- **Páginas:** `mantenimientos`. Ubico acá `/mantenimiento/ejecuciones` (fuera del menú; no encontré ningún enlace hacia ella) (la asignación es inferida).
- **APIs de lectura:** GET `ordenes?…` (`MantenimientosClient:638`, sólo sesión).
- **Escrituras:** POST `ordenes/link`, POST `ordenes` (`GenerarOTDeMantenimiento:72`), y **desde el navegador** insert/update/delete de mantenimientos_programados (`:228-285`) y storage `execution-photos` (`:156-160`). Ejecuciones: POST `ejecuciones` (**sin chequeo**) y storage desde el navegador (`EjecucionesClient:108,150`).
- **Tablas (sesión):** mantenimientos_programados(equipos, sectores, usuarios), equipos, ordenes_trabajo, `usuariosConAccesoMantenimiento`. Ejecuciones: mantenimientos_ejecuciones(programado, usuarios), equipos_checklists (navegador).
- **Acciones de lectura:** en `mantenimientos`, nada (`:331,397,430,443` con `canEdit`). En **`ejecuciones`, `canExecute = nivel !== null`** (`ejecuciones/page.tsx`, `EjecucionesClient:184,231`): un lectura **puede registrar ejecuciones**. Hay que cambiarlo (un limitado que llegara ahí lo vería, y la API no lo frena).
- **Sensible:** nombres de asignados y ejecutores.

### Órdenes de servicio — `/mantenimiento/ordenes-servicio`
- **Páginas:** la misma (también desde el menú de Compras, `nav.ts:252`).
- **APIs de lectura:** GET `comparativas?os=` (`DetalleOS:88`, sólo sesión, `select *` de os_comparativas).
- **Escrituras:** PATCH `ordenes-servicio` (puedeEditar **o** `puedeAprobarOS`, admin), `ordenes-servicio/sync`, `comparativas/sync`, POST/PATCH/DELETE `comparativas` (puedeEditar, admin), GET/POST `proveedores` (`CotizacionForm:46`).
- **Tablas (sesión):** ordenes_servicio(equipos, sectores), os_comparativas, ultima_sincronizacion.
- **Acciones de lectura:** ninguna de escritura (campos `disabled={!puedeEditar}`, `DetalleOS:210-411`). Enlace a la comparativa de Drive (`:315`).
- **Sensible:** costos, precios cotizados, proveedores.

### Partes de contratista — `/mantenimiento/partes-contratista`
- **Páginas:** la misma (dos modos: partes y cuaderno).
- **APIs de lectura:** GET `cuaderno?id=` (`CuadernoClient:275`), GET `cuaderno/repetidos` (`:854`): las dos sólo sesión.
- **Escrituras:** `partes-contratista` POST/PUT + `generar`; `cuaderno` POST/DELETE, `excel`, `fotos`, `renglones`, `repetidos` DELETE, `generar` (todas puedeEditar, admin).
- **Tablas (sesión, página):** proveedores, equipos, sectores, mant_contratista_lugares, mant_partes_contratista(renglones), mant_cuadernos(fotos). Navegador: signed URLs del bucket `cuaderno-contratista` (`CuadernoClient:334`).
- **Acciones de lectura:** ver cargas, renglones y fotos; nada de escritura (`puedeEditar` en `:1195-2103`).
- **Sensible:** **costos y horas que se le pagan al contratista**, fotos del cuaderno.

### Programación — `/mantenimiento/planificacion`
- **Páginas:** `planificacion`, `[id]`, `[id]/imprimir`, `[id]/parte-diario`. Vista «mes» usa `MesDeOrdenes` (`PlanificacionClient:123`) e imprime por `/mantenimiento/ordenes/imprimir`.
- **APIs de lectura:** GET `calendario` (`CalendarioDeOT:298`, puedeVer; **usa admin**: padrón, ausencias, francos; devuelve conteos por oficio y los operarios de cada OT), GET `taller-del-mes` (`MesDeOrdenes:245`, **esAdmin**; si se llama con lectura da 403), GET `planificacion/[id]/operarios` (`ParteDiarioClient:92`, sólo sesión, nombres), GET `razones-postergacion` (al postergar).
- **Escrituras:** POST `planificacion`, PATCH/DELETE `[id]` (puedeEditar, **sesión**), `[id]/calendario` (puedeEditar, admin), `[id]/operarios` POST/DELETE (puedeEditar), PATCH `ordenes` (`AsignarOperariosModal:144`), `ordenes/[id]/postergar`.
- **Tablas (sesión):** planificacion_diaria(items, usuarios), ordenes_trabajo (300 pendientes, `[id]/page.tsx:25`), usuarios asignables, sectores; parte diario: mant_personal_taller(**empleados**), mant_programacion_referencia; API: planificacion_diaria_operarios(empleados).
- **Acciones de lectura:** ver, imprimir, parte diario (`puedeEditar` se le pasa). Borrar/nuevo detrás de `canEdit` (`PlanificacionClient:84,167`; `PlanDetalle:274-362`).
- **Sensible:** nombres de operarios y sus turnos.

### Asignación RR.HH — `/mantenimiento/programacion` (soloAdmin)
- **Páginas:** la misma, con guarda de admin (`page.tsx:18`).
- **APIs (todas esAdmin, admin):** `programacion` GET, `referencia` GET/POST/PUT, `pisadas` POST/DELETE, `ausencias` GET/POST/PATCH/DELETE, `personal` GET/POST/PATCH/DELETE; más `taller-del-mes`, `calendario`.
- **Tablas:** empleados (sesión); padrón, referencia, pisadas, ausencias, francos, liquidaciones, usuarios (admin).
- **Hilo:** no. **Sensible:** ausencias, turnos. **No ofrecible:** un limitado es lectura.

### Análisis — `/mantenimiento/analisis`
- **APIs:** GET `analisis?semana=` (`AnalisisClient:66`, puedeVer; sesión + **admin** para nombres de autores). Escritura: `ordenes/[id]/postergar` (+ GET `razones-postergacion`).
- **Tablas:** ordenes_trabajo, mant_reprogramaciones_ot, usuarios.
- **Acciones de lectura:** ninguna (`:194,275`). **Sensible:** quién reprogramó y por qué.

### Producción — `/mantenimiento/produccion`
- **APIs:** GET `produccion?semana=` (sólo sesión, `produccion_semanal` + sectores, incluye responsable); PUT (puedeEditar, admin).
- **Tablas (sesión):** sectores, ordenes_trabajo, ordenes_servicio, produccion_semanal.
- **Acciones de lectura:** ninguna (`ProduccionClient:356-395` disabled). Enlaza a ordenes (`:491`). Sensible: responsable por nombre.

### Historial — `/mantenimiento/historial`
- **APIs:** ninguna (Excel se arma en el navegador; inferido). **Tablas (sesión):** mantenimientos_ejecuciones(programado, orden, equipo, sectores, usuarios), 200 últimas.
- **Acciones:** filtrar/exportar. Sensible: ejecutor.

### Configuración — `/mantenimiento/configuracion` (soloAdmin en el menú)
- **La página sólo exige `nivel`, no admin** (`page.tsx:31`): con lectura entera se ve por URL.
- **APIs:** `operarios`, `proveedores`, `proveedores/sueltos`, `tipos`, `tarifa-hora`, `razones-postergacion`, `ciclos`.
- **Tablas (sesión):** operarios, proveedores (CUIT), equipos_tipos, sectores, **mantenimiento_tarifas_hora**, razones, mant_ciclos_de_ot, mantenimientos_programados, tareas, equipos, componentes, ordenes_trabajo.
- **No ofrecer.**

## Propuesta de secciones

| clave | ¿ofrecer? | paginas | apis (para lectura) | motivo / cuidado |
|---|---|---|---|---|
| Tablero | **No** | `/mantenimiento` | — | El prefijo cubre todo el módulo. Igual que «Gráficos» en Compras |
| avisos | Sí | `/mantenimiento/avisos` | `avisos` | Limpia. El prefijo trae `enlazar` GET y `trabajo` (inocuos). Falta `equipos-y-sectores` sólo para el alta (edición) |
| ordenes | Sí | `/mantenimiento/ordenes` | `ordenes`, `repuestos`, `inventario` | La central. Decidir el hilo. `repuestos` abre también el GET `ri` |
| programacion (`/planificacion`) | Sí | `/mantenimiento/planificacion`, `/mantenimiento/ordenes/imprimir` | `calendario`, `planificacion` | Muestra nombres y turnos. `imprimir` permite elegir cualquier rango de OT |
| ordenes-servicio | Sí | `/mantenimiento/ordenes-servicio` | `comparativas` (**no** hace falta `ordenes-servicio`: la página lee en el servidor) | Tiene precios: sección aparte, se concede o no |
| partes-contratista | Sí, aparte | `/mantenimiento/partes-contratista` | `cuaderno`, `partes-contratista`* | Plata de terceros. *La página lee en el servidor; `partes-contratista` GET no lo llama nadie en la pantalla: no listarlo. `cuaderno` sí |
| equipos | Sí, **con decisión previa** | `/mantenimiento/equipos` | `equipos` | La ficha muestra costos. Opciones: ocultar el bloque de costo a limitados (recomendado) o no ofrecer. Su bloque de OT pide `ordenes`: ocultarlo, no listar el prefijo |
| mtbf | Sí | `/mantenimiento/mtbf` | — | Sin datos sensibles |
| costos | Sí, aparte | `/mantenimiento/costos` | — | Es plata; no la incluye ninguna otra |
| tareas-preventivas | Sí | `/mantenimiento/tareas-preventivas` | `tareas-preventivas` | Limpia |
| mantenimientos | Sí, con arreglo | `/mantenimiento/mantenimientos` | — (el cajón usa `ordenes`: ocultarlo) | **No** incluir `/ejecuciones` hasta arreglar `canExecute` |
| analisis | Sí | `/mantenimiento/analisis` | `analisis` | Nombres de autores |
| produccion | Sí | `/mantenimiento/produccion` | `produccion` | Limpia |
| historial | Sí | `/mantenimiento/historial` | — | Limpia |
| asignacion (`/programacion`) | **No** | | | Sólo admin, ausencias |
| configuracion | **No** | | | Sólo admin; tarifas |

`sectores/historial`: sin sección (cuelga del tablero), salvo que se quiera sumar a `produccion`.

Orden sugerido en `SECCIONES`: el del menú (define `primeraPagina`).

**APIS_ABIERTAS a evaluar** (exactas; las llaman pantallas de fuera del módulo, lo releva el otro agente): `equipos-y-sectores` (Mis pedidos, Mis avisos, `/cargar`), `avisos` (sólo tiene POST), `avisos/trabajo` (Mis avisos; devuelve sólo estado de OT), `avisos/foto`, `fotos` (sólo POST). `operarios` (`/cargar`, para OT: un limitado no puede cargar OT, no abrir). **No abrir `ordenes-servicio`** para la aprobación desde Compras: es el mismo path que un GET con 500 OS y costos; decidir si un aprobador limitado puede aprobar (hoy quedaría 403 por el portón, y `puedeAprobarOS` sólo excluye limitados de Compras, `lib/compras/auth.ts:152`).

## Tablas que leen varias hojas

| Tabla | Hojas |
|---|---|
| ordenes_trabajo | tablero, equipos, mtbf, avisos, órdenes, tareas, mantenimientos, programación, análisis, producción, configuración |
| equipos / sectores | casi todas |
| mantenimientos_ejecuciones | tablero, órdenes, mantenimientos, ejecuciones, historial |
| mantenimientos_programados | tablero, mantenimientos, ejecuciones, configuración |
| ordenes_servicio | tablero, equipos (costo), órdenes de servicio, producción |
| proveedores | órdenes, OS, partes, configuración |
| compras_requerimientos / ubicaciones | equipos, órdenes |
| mant_personal_taller, referencia, ausencias, francos | asignación, programación (calendario, parte diario) |
| usuarios / empleados (nombres) | tablero, mantenimientos, historial, análisis, programación, asignación |

Consecuencia: si la base se cierra por sección, casi ninguna de estas tablas admite una sola sección.

## Riesgos

1. **Prefijos que abren de más.** `/api/mantenimiento/ordenes` abre `reutilizar`, `[id]/repuestos`, `[id]/notas`, `justificadas`, y el GET `select *` (con `costo`, operarios, contratista). Listarlo en `equipos` o `mantenimientos` sólo por un bloque daría todas las OT. `/api/mantenimiento/equipos` incluye `export`/`import` (import está protegido). `/api/mantenimiento/planificacion` incluye `[id]/operarios` (nombres, sin chequeo).
2. **Costos dentro de pantallas «operativas».** La ficha del equipo muestra gasto de Odoo, OS y mano de obra sin mirar nivel. Ofrecer «Equipos» tal cual contradice el motivo del usuario.
3. **GET que dan más que la pantalla:** `ordenes` (`select *` hasta 300 con `pendientes=1`); `ordenes-servicio` (`select *`, 500, con costos); `partes-contratista` (todo el histórico, sin uso en pantalla); `tarifa-hora` y `proveedores` (CUIT) sin chequeo; `ordenes/[id]/repuestos` trae salidas del pañol con cliente admin (solicitante) y RI de Compras.
4. **Escritura al alcance de lectura:** `POST ejecuciones` no comprueba permiso y `/ejecuciones` le muestra el botón a `lectura` (ya hoy).
5. **Configuración visible por URL a `lectura`** (tarifas, CUIT) — ya hoy; el portón la tapa a los limitados si no se ofrece.
6. **El hilo de la OT se rompe para limitados** (403 en `/api/mensajes`), y el layout/`nivelMantenimientoDe` sin ruta los echa de todo (ver arriba).
7. `usuariosConAccesoMantenimiento` (`lib/mantenimiento/auth.ts:87-103`) no mira `secciones`: un limitado aparecería como asignable de planes y mantenimientos.
8. Enlaces entre secciones que van a redirigir en silencio: MTBF/tablero → ficha de equipo; ficha → compras, mtbf, ordenes; producción → ordenes; programación → imprimir; menú Compras → órdenes de servicio.
