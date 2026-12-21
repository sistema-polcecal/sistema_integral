# Relevamiento de Compras para permisos por sección

Relevado el 21/12/2026 en la rama `permisos-por-seccion`, sin tocar código. Las rutas de archivo son relativas al worktree. «(inferido)» marca lo que no leí directamente.

## Lo primero: la base de Compras casi no cierra nada

Esto cambia el plan de la migración más que cualquier otra cosa. **Casi todas las tablas de Compras tienen el SELECT en `using (true)` para `authenticated`.** O sea que cualquier usuario con sesión las lee hoy, tenga o no el módulo:

- `compras_requerimientos`, `compras_cotizaciones`, `compras_historial`, `compras_areas` y `compras_sincronizaciones`: `supabase/migrations/018_compras_rls.sql:22-23,33-34,71-72,80-81,88-89`.
- `proveedores`: `016_nucleo_ajustes_compras.sql:106-107`.
- `compras_ubicaciones`: `019_compras_ubicaciones.sql:108-109`.
- `compras_aprobadores`: `021_compras_alias_planilla.sql:47-48`.
- `proveedores_odoo`: `20260903091434_…:84-85`.
- `compras_odoo_ordenes`: `20260904084145_…:85-86`.
- `usuario_areas_compras`: `20260904103615_…:46-47`.
- `os_aprobadores`: `20260904140041_os_aprobadores.sql:47-48`.
- `compras_producto_odoo`: `20260910112738_…:44-45`.
- `compras_requerimiento_proveedores`: `20261019110519_…:54-55`.
- `compras_consultados`: `20261029082249_…:163-164`.
- La vista `compras_resumen_por_estado` es `security_invoker` sobre `compras_requerimientos` (`030_compras_resumen_por_estado.sql:23-35`), así que también es abierta.

El encabezado de `030` y el de `lib/mensajes/entidades.ts:17-19` lo dicen con todas las letras: un requerimiento lo ven los catorce aunque el módulo lo tengan ocho. Es una decisión (018: «el alta de un RI la puede hacer cualquier usuario activo»).

Sólo **tres tablas** usan `tiene_acceso_compras()` en su SELECT:

| Tabla | Policy | Quién la lee |
|---|---|---|
| `compras_ajustes` | `20261019092428_compras_el_monto_que_se_sabe_de_un_ri.sql:59-61` | `umbralDeMontoAlto()` (`lib/compras/ajustes.ts:27-34`): la página Requerimientos, el detalle, Configuración y el GET de `/api/compras/requerimientos` |
| `compras_comparativa_correcciones` | `20261217183529_compras_comparativa_sugerida.sql:109-112` | Ninguna pantalla. La escribe y la lee sólo el cliente admin en `app/api/compras/requerimientos/[id]/comparativa/route.ts:303` |
| `compras_informes_mensuales` | `20261218094605_compras_informe_mensual.sql:121-123` | `/compras/informes` y `/compras/informes/[mes]` (`lib/compras/informeDelMes.ts:271`) |

Además, `compras_historial` tiene un INSERT con `with check (tiene_acceso_compras())` (`018_compras_rls.sql:83-84`). Y `proveedores_no_son_el_mismo` es sólo de `es_admin_sistema()` (`20261130094440_…:77-79`).

**Consecuencia.** Excluir `secciones is not null` de `tiene_acceso_compras()` le cierra a un limitado sólo esas tres tablas. Las demás ya están abiertas para todos, así que **no hay nada que reabrir con `tiene_seccion`**, salvo:

- `compras_ajustes` para la sección que muestre el umbral (Requerimientos);
- `compras_informes_mensuales` si el informe se ofrece como sección.

A diferencia de Inventario, **en Compras el aislamiento por sección es sólo de pantallas y APIs, nunca de datos.** Un limitado puede leer `compras_requerimientos` entero desde el navegador con su JWT, igual que hoy cualquier usuario sin el módulo.

## Hojas del menú

`lib/core/nav.ts:228-281`. La raíz `/compras` («Gráficos») no la puede cubrir ninguna sección.

### Gráficos — `/compras` (la raíz)

| | |
|---|---|
| Páginas | `/compras` (`app/(app)/compras/page.tsx`). Fuera del menú pero colgadas de acá: `/compras/informes` y `/compras/informes/[mes]`, a las que lleva `DashboardClient.tsx:249` («Informe mensual») |
| APIs | La raíz no llama ninguna. El informe llama `/api/compras/informes/[mes]`: PATCH en `InformeClient.tsx:214` y POST en `:249`, los dos con `puedeEditarCompras` (`app/api/compras/informes/[mes]/route.ts:56-70`). El GET no comprueba nada más que la sesión (`:38-53`) |
| Tablas (cliente) | **Raíz**, con el cliente de sesión: `compras_requerimientos` (conteos en `page.tsx:14`, y las filas de `:47-51` y `:58-59`), con embeds `empresas!empresa_id`, `compras_areas` y `proveedores!proveedor_id`. **Informe**, también con sesión: `compras_informes_mensuales` (`lib/compras/informeDelMes.ts:271`) y, si el mes no está emitido, `informeDelMes()` (`:301`). Ésa lee `compras_requerimientos` con embeds `compras_areas`, `compras_ubicaciones`, `empresas!empresa_id` y `proveedores!compras_requerimientos_proveedor_id_fkey` (`:84-87`), más `calidad_movimientos` (`:118`) y `calidad_envases_movimientos` (`:154`), que están cerradas por `tiene_acceso_calidad()` (la de envases en `20260916093203_…:90-91`; la de `calidad_movimientos` es inferida) |
| Acciones a esconder | Raíz: «Cargar respuesta de proveedor» (`DashboardClient.tsx:251`), que ya sale sólo con `puedeEditar` del contexto. Informe: la edición (`InformeClient.tsx:302,456,466,475`), con `puedeEditar` |
| Hilo | No |
| APIs de otros módulos | No |

### Tablero — `/compras/tablero`

| | |
|---|---|
| Páginas | `/compras/tablero` |
| APIs | Ninguna |
| Tablas (cliente) | Las dos con el cliente de sesión: `compras_resumen_por_estado` (`tablero/page.tsx:29`), que es una vista `security_invoker` sobre `compras_requerimientos`, y `ultima_sincronizacion` (`:33`, vía `lib/core/sincronizaciones.ts:224`), que es una vista `security_invoker` sobre `sincronizaciones`, abierta (`037_sincronizaciones.sql:33-34`) |
| Acciones a esconder | Ninguna. Sus tarjetas llevan a `/compras/requerimientos?estado_aprobacion=…` o a `/compras/para-aprobar` (`lib/compras/tablero.ts:57-60`), que son **otras secciones** |
| Hilo | No |
| APIs de otros módulos | No |

### Requerimientos — `/compras/requerimientos`, más el detalle `/compras/requerimientos/[id]`

**Páginas.** `/compras/requerimientos` y `/compras/requerimientos/[id]`.

**APIs que llama:**

- Lecturas que cualquiera dispara desde el detalle:
  - `GET /api/compras/requerimientos/[id]/odoo/estado` (`OrdenEnOdoo.tsx:188`), con `tieneAccesoCompras` (`route.ts:60`) y cliente admin (`:45`, `:92`);
  - `GET /api/compras/requerimientos/[id]/odoo/pdf` (`OrdenEnOdoo.tsx:281`), con `tieneAccesoCompras` (`route.ts:39`) y cliente admin (`:58`).
- Escrituras: `PATCH /api/compras/requerimientos/[id]` (`RequerimientosClient.tsx:402,465`, `RequerimientoDetalle.tsx:103`) y `POST …/pasar-a-comparativa` (`RequerimientosClient.tsx:535`).
- Desde el detalle, todas con `puedeEditarCompras` salvo donde se dice otra cosa:
  - `POST …/odoo` y su GET de ensayo (`OrdenEnOdoo.tsx:219,348`);
  - `POST …/odoo/estado` (`:320`);
  - `POST …/comparativa`, `…/comparativa/subir` y `…/comparativa/confirmar` (`Comparativa.tsx:164,189,219`);
  - `POST /api/compras/cotizaciones/[id]/elegir` (`Comparativa.tsx:234`), que **no** pide `puedeEditarCompras` sino estar en la lista de aprobadores y ser el asignado (`elegir/route.ts:72`);
  - `DELETE /api/compras/cotizaciones/[id]` (`Comparativa.tsx:248`);
  - `POST/PATCH …/cotizaciones` (`PresupuestoForm.tsx:152`);
  - `GET /api/compras/comparativas` (`SelectorComparativa.tsx:54`, que pide `puedeEditar`);
  - `POST /api/compras/proveedores/con-odoo` (`NuevoProveedorModal.tsx:129`).
- `NuevoRequerimientoModal` llama `/api/compras/mi-area` (`:139`), `/api/compras/ubicaciones` (`:236`), `/api/compras/requerimientos/reutilizar` (`:336`) y `POST /api/compras/requerimientos` (`:447`).

**Tablas que lee:**

- **Listado, en el servidor y con sesión:** `compras_areas`, `proveedores`, `empresas`, `compras_ubicaciones` y `equipos` (`requerimientos/page.tsx:32-45`), `sectores` (por `sectoresDePlanta`), `compras_ajustes` (por `umbralDeMontoAlto`) y `ultima_sincronizacion` (`:60`). Además `compras_aprobadores` con un embed de `usuarios`, por **cliente admin** (`aprobadoresDeCompras`, `lib/compras/auth.ts:182-185`).
- **Listado, desde el navegador** (`createClient()` del navegador): `compras_requerimientos` con embeds `compras_areas`, `empresas!empresa_id`, `proveedores!proveedor_id` y `compras_ubicaciones` (`RequerimientosClient.tsx:263-268`), y `compras_cotizaciones` (`:360-364`).
- **Detalle, con sesión:**
  - `compras_requerimientos` con embeds `compras_areas`, `empresas!empresa_id`, `proveedores!proveedor_id` y `compras_ubicaciones` (`[id]/page.tsx:44-46`);
  - `compras_historial` (`:54`);
  - `compras_cotizaciones` con un embed `proveedores(nombre, cuit)` (`:59-60`);
  - `proveedores` (`:66`) y `empresas` (`:74`);
  - `compras_ajustes` (`:87`);
  - `inventario_movimientos` con un embed `inventario_articulos` (`:97-100`), cerrada con `tiene_acceso_inventario()` (`046_inventario_schema.sql:282-283`): a quien no tiene Inventario le llega vacía;
  - `compras_odoo_ordenes` con un embed `empresas` (`:161-162`);
  - `compras_requerimientos` otra vez, por el histórico del artículo (`:181-182`).
- **Detalle, con cliente admin:**
  - `compras_aprobadores` (`:78`);
  - `cotizaciones_dolar` (`lib/compras/dolar.ts:57-100`);
  - `ordenes_trabajo` y `ordenes_trabajo_repuestos`, por el origen en la OT (`:140-144`);
  - y sólo con `puedeEditar`, `inventario_movimientos`, `ordenes_trabajo_repuestos` y `ordenes_trabajo`, por las salidas del pañol (`:117`, `:276-343`).

**Acciones que hoy ve alguien con nivel lectura:**

- **«+ Nuevo requerimiento»**: `RequerimientosClient.tsx:615-620`, **sin condición**. Por diseño, crear un RI lo puede cualquier usuario activo (018), así que es discutible si esconderlo.
- **Bloque «Aprobación»**: `RequerimientoDetalle.tsx:395`, con `puedeAprobar`, que es **estar en `compras_aprobadores`** y no depende del nivel (`lib/compras/sesion.ts:57-61`).
- **Marcar monto alto**: `RequerimientoDetalle.tsx:529` → `MontoAlto.tsx:72`, con `puedeEditar || puedeAprobar`.
- **Elegir un presupuesto**: `Comparativa.tsx:142`, con `esAsignado`, que es `compra_asignada_a === user.id` (`[id]/page.tsx:91`) y tampoco depende del nivel.
- **Bajar el PDF de la orden y ver su estado en Odoo**: `OrdenEnOdoo.tsx:188,281`, para cualquiera con acceso. Son lecturas, pero llaman a Odoo con el cliente admin.
- El resto ya está detrás de `puedeEditar`/`canEdit`:
  - en el detalle, `RequerimientoDetalle.tsx:232,325,662`, `Comparativa.tsx:114` y `OrdenEnOdoo.tsx:551,646,684`;
  - en el listado, `RequerimientosClient.tsx:759,819,847,864,908,1068,1120`.

**Hilo.** **Sí**: `RequerimientoDetalle.tsx:365`, **sin condición**.

**APIs de otros módulos.** `/api/mantenimiento/equipos-y-sectores` (`NuevoRequerimientoModal.tsx:210`).

### Seguimiento — `/compras/seguimiento`

| | |
|---|---|
| Páginas | `/compras/seguimiento` |
| APIs | `PATCH /api/compras/requerimientos/[id]` (`FormularioRecepcion.tsx:64`) |
| Tablas (cliente) | `compras_requerimientos` con embeds `compras_areas`, `empresas!empresa_id` y `proveedores!proveedor_id`, con sesión (`seguimiento/page.tsx:20-24`) |
| Acciones a esconder | No hace falta: **la página echa a quien no tenga `puedeEditar`** (`seguimiento/page.tsx:15-16`). Con lectura no se puede usar, así que **conviene marcarla `sinSeccion`** |
| Hilo | No |
| APIs de otros módulos | No |

### Aprobaciones — `/compras/aprobaciones` (soloAprobadorDeAlgo)

| | |
|---|---|
| Páginas | `/compras/aprobaciones`. No tiene guarda propia más allá del layout (`aprobaciones/page.tsx:16`) |
| APIs | `PATCH /api/compras/requerimientos/[id]` (`RequerimientosPendientes.tsx:69`) |
| Tablas (cliente) | Con sesión: `compras_requerimientos` con embeds `compras_areas`, `empresas!empresa_id`, `proveedores!proveedor_id` y `compras_ubicaciones` (`page.tsx:21-24`), y **`ordenes_servicio`** con embeds `equipos` y `sectores` (`:37-39`). `ordenes_servicio` es de Mantenimiento y está cerrada por `mant_puede_ver()` (según el encabezado de `20260916110349_…:6`; la policy en sí es inferida), así que a quien no tiene Mantenimiento le llega vacía |
| Acciones a esconder | `RequerimientosPendientes.tsx:117,126,136,165`, con `puedeAprobar` (la lista). `OrdenesServicioPendientes.tsx:203`, con `puedeAprobarOS` (la lista `os_aprobadores`). **Ninguna de las dos depende del nivel** |
| Hilo | No |
| APIs de otros módulos | **`PATCH /api/mantenimiento/ordenes-servicio`** (`OrdenesServicioPendientes.tsx:59`), que acepta `puedeEditarMantenimiento \|\| puedeAprobarOS` (`app/api/mantenimiento/ordenes-servicio/route.ts:170-178`) y que el portón decide con el grant de **Mantenimiento** |

### Para aprobar — `/compras/para-aprobar` (soloAprobadorCompras)

| | |
|---|---|
| Páginas | `/compras/para-aprobar`. **La página echa a quien no esté en `compras_aprobadores`** (`para-aprobar/page.tsx:17-18`) |
| APIs | `POST /api/compras/cotizaciones/[id]/elegir` (`BandejaClient.tsx:59`) y `PATCH /api/compras/requerimientos/[id]` (`:84,115`). Las dos deciden por la lista, no por el nivel |
| Tablas (cliente) | Con sesión: `compras_requerimientos` con embeds (`page.tsx:22-24`), `compras_cotizaciones` con embeds `proveedores` y `compras_requerimientos!inner` (`:40-43`) y `proveedores` (`:56`). Con cliente admin, `cotizaciones_dolar` |
| Acciones a esconder | La pantalla entera es una acción de aprobador. **Conviene `sinSeccion`**: no hay una versión de sólo lectura |
| Hilo | No |
| APIs de otros módulos | No |

### Consultas de repuestos — `/compras/consultas`

| | |
|---|---|
| Páginas | `/compras/consultas`, con guarda propia `tieneAcceso` (`consultas/page.tsx:31-32`) |
| APIs | `GET /api/compras/consultas` (`ConsultasClient.tsx:49`) y `POST /api/compras/consultas` (`:76`). **Las dos piden sólo `tieneAccesoCompras`** (`route.ts:67,184`), no edición |
| Tablas (cliente) | Todo con **cliente admin** (`route.ts:74,214`): `ordenes_trabajo_notas` con un embed `autor:usuarios(nombre)` (`:93`), `ordenes_trabajo` (`:110`) y `ordenes_trabajo_repuestos` (`:125`). El POST además escribe en `ordenes_trabajo_notas` (`:217-265`, inferido que es un insert). La página consulta `puedeVerMantenimiento` (`page.tsx:35`), sólo para mostrar el enlace a la OT |
| Acciones a esconder | **«Contestar»** (`ConsultasClient.tsx:206-212`), **sin condición**: hoy contesta cualquiera con nivel lectura |
| Hilo | No |
| APIs de otros módulos | No |

### Comparativas — `/compras/comparativas`

| | |
|---|---|
| Páginas | `/compras/comparativas`. Su enlace a cada pedido (`ComparativasClient.tsx:219`) lleva a `/compras/requerimientos/[id]`, que es **otra sección** |
| APIs | Ninguna |
| Tablas (cliente) | Con sesión: `compras_cotizaciones` con embeds `proveedores(id, nombre)` y `compras_requerimientos(…)` (`comparativas/page.tsx:55-61`) |
| Acciones a esconder | Ninguna: los botones de `:136` y `:143` parecen filtros (inferido) |
| Hilo | No |
| APIs de otros módulos | No |

### Proveedores — `/compras/proveedores`

| | |
|---|---|
| Páginas | `/compras/proveedores`. `/compras/proveedores/duplicados` es sólo para el admin del núcleo (`duplicados/page.tsx:23-24`) |
| APIs | `POST /api/compras/proveedores` y `PATCH …/[id]`, con `puedeEditarCompras`. `GET/POST/DELETE …/[id]/odoo` y `…/duplicados*` y `…/fusionar`, con `es_admin_check` (`route.ts:111,136,406` y otros) |
| Tablas (cliente) | Con sesión: `proveedores` (`page.tsx:17`), `compras_requerimientos` (`:24-25`), `empresas` (`:43`), `proveedores_odoo` (`:50-51`) y `usuarios` (sólo la fila propia, `:61`) |
| Acciones a esconder | Alta y edición, con `canEdit` (`ProveedoresClient.tsx:114,233`). Enlazar con Odoo y fusionar, con `esAdmin` del núcleo (`:98,106,250`) |
| Hilo | No |
| APIs de otros módulos | `/api/odoo/proveedores/preview` y `/api/odoo/proveedores/enlazar` (`ProveedoresClient.tsx:652` y otros), sólo para el admin. `/api/odoo` no es de ningún módulo (`moduloDeRuta` devuelve null), así que el portón no lo toca |

### Ubicaciones — `/compras/ubicaciones`

| | |
|---|---|
| Páginas | `/compras/ubicaciones` |
| APIs | `PATCH/DELETE /api/compras/ubicaciones/[id]` y `POST …/[id]/fusionar` (`UbicacionesClient.tsx:104,311,432`), todas con `puedeEditarCompras` |
| Tablas (cliente) | Con sesión: `compras_ubicaciones` (`ubicaciones/page.tsx:18`), `sectores` (`sectoresDePlanta`), `equipos` (`:30`) y `compras_requerimientos` (`:40`) |
| Acciones a esconder | Todas con `canEdit` (`UbicacionesClient.tsx:134,149,229`) |
| Hilo | No |
| APIs de otros módulos | No |

### Configuración — `/compras/configuracion` (soloAdmin)

| | |
|---|---|
| Páginas | `/compras/configuracion`. **La página echa a quien no tenga `puedeEditar`** (`configuracion/page.tsx:20-21`) |
| APIs | `aprobadores`, `aprobadores-os`, `consultados`, `ajustes`, `proveedores/importar` y `odoo/pendientes` POST, con `esAdminCompras`. `comparativas/vincular`, `sheets/sync` y `sheets/reintentar`, con `puedeEditarCompras`. `sheets/opciones` y `odoo/pendientes` GET, sólo con sesión o acceso |
| Tablas (cliente) | Con sesión: `compras_requerimientos`, `compras_sincronizaciones`, `compras_aprobadores` y `compras_ajustes`. Con admin: `usuarios` (`:99`) y las tres listas (`aprobadoresDeCompras`, `aprobadoresDeOS`, `consultadosDeCompras`) |
| Acciones a esconder | No hace falta: se debe marcar **`sinSeccion`** |
| Hilo | No |
| APIs de otros módulos | No |

### Páginas fuera del menú

| Página | A qué hoja pertenece | Nota |
|---|---|---|
| `/compras/requerimientos/[id]` | Requerimientos | Llegan acá links desde la raíz (`DashboardClient.tsx:220,226`), Comparativas (`ComparativasClient.tsx:219`), Facturación (`BuzonClient.tsx:950`) e Inventario (`StockClient.tsx:236`, `ArticulosClient.tsx:214`, `ReponerClient.tsx:256`) |
| `/compras/informes`, `/compras/informes/[mes]` | Gráficos (raíz) | La raíz no se puede cubrir: o sección propia `informes`, o queda fuera |
| `/compras/presupuestos` | (Requerimientos / la raíz) | Echa a quien no tenga `puedeEditar` (`presupuestos/page.tsx:17-18`): `sinSeccion` de hecho |
| `/compras/proveedores/duplicados` | Proveedores | Sólo para el admin del núcleo (`duplicados/page.tsx:24`) |

## APIs de `/api/compras/` que se llaman desde fuera del módulo

`NuevoRequerimientoModal` lo importan `mis-pedidos/MisPedidosClient.tsx:9`, `inventario/stock/StockClient.tsx:15`, `inventario/articulos/ArticulosClient.tsx:16`, `inventario/movimientos/nuevo/NuevoMovimientoClient.tsx:13`, `inventario/reponer/ReponerClient.tsx:22` y `mantenimiento/ordenes/RepuestosOTModal.tsx:14`.

| API | Quién la llama | Chequeo propio de la ruta |
|---|---|---|
| `POST /api/compras/requerimientos` | El modal (`:447`) | Sesión y usuario activo (`route.ts:53-62`). No pide el módulo, a propósito |
| `GET /api/compras/mi-area` | El modal (`:139`) | Sólo sesión (`route.ts:22`). Lee `usuario_areas_compras` con sesión |
| `GET /api/compras/ubicaciones` | El modal (`:236`) | Sólo sesión (`route.ts:24-27`). Lee `compras_ubicaciones` con sesión. **El POST de la misma ruta** pide `puedeEditarCompras` (`:43`) |
| `GET /api/compras/requerimientos/reutilizar` | El modal (`:336`) | Sólo sesión (`route.ts:32`). Lee `compras_requerimientos` con sesión |
| `GET /api/compras/mis-pedidos/reporte` | `MisPedidosClient.tsx:657` (un `href`) | Sólo sesión (`route.ts:50`). Lee `usuario_areas_compras`, `compras_requerimientos` y `mensajes`, con sesión |

Las cinco protegen bien sus datos para quien no tiene el módulo, porque esos datos ya están abiertos. Pero `decidirPorton` (`lib/core/access.ts:116-121`) le contesta **403** a un limitado en Compras cuyo catálogo no las cubra. Por eso tienen que ir a `APIS_ABIERTAS`, y ahí está la trampa de los prefijos de abajo.

Además, la carpeta `/mis-pedidos/` lee el grant de Compras directo (`mis-pedidos/page.tsx:68-74`, `nivel in ('edicion','admin')` con cliente admin): un limitado queda afuera por construcción.

## La plomería de permisos

| Dónde | Qué hace |
|---|---|
| `lib/compras/auth.ts:21-38` `nivelComprasDe` | Lee el rol y los grants (incluye `secciones`) y llama `nivelEnModulo(rol, grants, "compras")` **sin ruta**, así que para un limitado da **null** hoy |
| `:40-46` `puedeEditarCompras` | `nivel ∈ {edicion, admin}`. Un limitado nunca llega, con o sin ruta |
| `:58-69` `puedeAprobarCompras` y `:88-99` `puedeAprobarOS` | Pertenecer a `compras_aprobadores` u `os_aprobadores`. **Ignoran el nivel y las secciones** |
| `:117-128` `esConsultadoDeCompras` | Pertenecer a `compras_consultados`. Es un destinatario y no un permiso |
| `:131-136` `esAdminCompras` | `nivel === "admin"` |
| `:258-263` `tieneAccesoCompras` | `nivel !== null`. Lo usan `consultas` GET y POST, `odoo/pendientes` GET, `requerimientos/[id]/odoo/estado` GET y `…/odoo/pdf` GET. **Con ruta, un limitado pasaría también el POST de consultas** |
| `:275-299` `permisosComprasDe` | El nivel más las dos listas. Lo usan `requerimientos/[id]` PATCH (`route.ts:101`) y `pasar-a-comparativa` (`:79`). También está importado y sin usar en `requerimientos/[id]/page.tsx:4` |
| `lib/compras/sesion.ts:35-65` `permisosComprasActuales` | Copia en paralelo la lógica de `nivelComprasDe` con `cache()`. Llama `nivelEnModulo` **sin ruta** (`:54`). La usan el layout y casi todas las páginas |
| `app/(app)/compras/layout.tsx:12-14` | `if (!nivel) redirect("/mis-pedidos")`: hoy un limitado no entra a ninguna página de Compras. Pasa `nivel` a `NivelComprasProvider` |
| `lib/compras/context.tsx:26-33` | `usePuedeEditarCompras` y `usePuedeAprobarCompras` leen el `nivel` del provider. Sólo los usa `DashboardClient.tsx:60` |
| Fuera del módulo | Ninguna otra llamada a `nivelEnModulo(…, "compras")`. Las cartas del inicio y los avisos usan `modulosVisibles`/`tiene("compras")` (`InicioClient.tsx:142`, `lib/home/avisosDeUsuario.ts:148,155`), es decir `nivelEnModulo` sin ruta: **un limitado no ve la carta ni los avisos de Compras**, igual que en Inventario |

## La función de acceso de la base

La definición vigente de `public.tiene_acceso_compras()` es la de `supabase/migrations/20260908083338_admin_es_del_nucleo_no_del_modulo.sql:236-249`. No la redefinió nada después; `20261217190121_permisos_por_seccion.sql` sólo tocó la de Inventario:

```sql
create or replace function public.tiene_acceso_compras()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'compras'
    ),
    false
  )
$$;
```

`puede_editar_compras()` (`:221-234`, `nivel in ('edicion','admin')`) no hace falta tocarla.

Las tablas cuyo SELECT la usa son tres: `compras_ajustes`, `compras_comparativa_correcciones` y `compras_informes_mensuales`, todas envueltas en `(select …)`. El INSERT de `compras_historial` también la usa (`018:83-84`).

Las que usan otra cosa:

- `using (true)`: todas las de la lista del principio.
- `es_admin_sistema()`: `proveedores_no_son_el_mismo`.
- Tablas de otros módulos que Compras lee con sesión:
  - `inventario_movimientos`, con `tiene_acceso_inventario()`;
  - `ordenes_servicio` y `ordenes_trabajo_notas`, con `mant_puede_ver()` (`20261016092258_…:46-47`);
  - `calidad_envases_movimientos`, con `tiene_acceso_calidad()`;
  - `mensajes`, con su `case entidad_tipo` (`20261111110717_…:124-141`).
- Abiertas en el núcleo: `empresas`, `sectores`, `equipos`, `cotizaciones_dolar` y `sincronizaciones`.

## Tablas que leen varias hojas

- `compras_requerimientos`: la raíz e Informes, Tablero (por la vista), Requerimientos y su detalle, Seguimiento, Aprobaciones, Para aprobar, Comparativas (embed), Proveedores, Ubicaciones, Configuración y Presupuestos.
- `proveedores`: Requerimientos y su detalle, Para aprobar, Comparativas (embed), Proveedores, Presupuestos, y los embeds en la raíz, Seguimiento y Aprobaciones.
- `compras_cotizaciones`: Requerimientos y su detalle, Para aprobar y Comparativas.
- `empresas`, `compras_areas` y `compras_ubicaciones`: la raíz, Requerimientos, Seguimiento, Aprobaciones y Para aprobar (como embeds).
- `equipos` y `sectores`: Requerimientos, Ubicaciones y Aprobaciones (embed de `ordenes_servicio`).
- `compras_ajustes`: Requerimientos, el detalle y Configuración. **Es la única que cerraría de verdad.**
- `compras_aprobadores` (por cliente admin): Requerimientos, el detalle y Configuración.
- `ultima_sincronizacion`: Tablero y Requerimientos.

## Preguntas abiertas y riesgos

1. **Un prefijo cubre su subárbol.** `cubre()` (`lib/core/access.ts:38-40`) acepta todo lo que cuelga de `prefijo + "/"`. Si `APIS_ABIERTAS` lleva `/api/compras/requerimientos` para `/mis-pedidos`, abre también:
   - `…/[id]` PATCH, que aprueba por la lista;
   - `…/[id]/odoo`, `…/comparativa`, `…/cotizaciones` y `…/pasar-a-comparativa`.

   Esas rutas siguen teniendo su propio chequeo, pero **dejan de estar protegidas por el portón para cualquier limitado**. Lo mismo pasa con `/api/compras/ubicaciones`, que abre `[id]` y `[id]/fusionar`, aunque los dos piden edición. Hace falta coincidencia exacta o separar por método, y eso lo decide el diseñador.
2. **El portón no mira el método.** Si la sección «consultas» abre `/api/compras/consultas` y `tieneAccesoCompras` pasa la ruta, un limitado de **lectura** puede **contestar**: `POST`, que escribe con el cliente admin en `ordenes_trabajo_notas`. Hay que esconder el botón (`ConsultasClient.tsx:206`) **y** cambiar la guarda del POST a «módulo entero» (sin ruta).
3. **Aprobar no es un nivel.** `puedeAprobar`, `puedeAprobarOS` y `esAsignado` dependen de listas y de una columna, nunca de `secciones`. Un limitado que esté en `compras_aprobadores` u `os_aprobadores`, o que sea el asignado de una compra, vería y podría ejecutar:
   - aprobar o denegar (`RequerimientoDetalle.tsx:395`, `RequerimientosPendientes.tsx:117-165`);
   - aprobar una OS (`OrdenesServicioPendientes.tsx:203`);
   - marcar monto alto (`MontoAlto.tsx:72`);
   - elegir un presupuesto (`Comparativa.tsx:142`).

   Las rutas (`requerimientos/[id]` PATCH y `cotizaciones/[id]/elegir`) lo aceptan sin mirar el nivel. **Hay que decidir** si una persona de esas listas puede tener Compras limitado. Lo más simple es prohibirlo, o que la UI pregunte «¿módulo entero?» antes de ofrecer la acción.
4. **El umbral cae en silencio.** Si `compras_ajustes` se cierra y no se reabre para Requerimientos, `umbralDeMontoAlto` vuelve a 1.500.000 sin error (`lib/compras/ajustes.ts:27-34`): las marcas de monto alto salen distintas y nada avisa. Hay que reabrirla con `tiene_seccion('compras','requerimientos')`.
5. **El aislamiento es sólo de pantalla.** Como el 90 % de las tablas es `using (true)`, la migración casi no cierra nada. Que el encabezado de la migración lo diga, para que nadie crea que una sección de Compras oculta datos.
6. **Los links entre hojas.** Tablero lleva a Requerimientos y a Para aprobar. Comparativas, la raíz, Inventario y Facturación llevan al detalle de un RI. Un limitado a Tablero o a Comparativas va a rebotar en cada clic. Hay que decidir si esas hojas se ofrecen solas o sólo junto con «requerimientos».
7. **Tres hojas no tienen versión de sólo lectura**, por guarda propia: Seguimiento, Para aprobar y Configuración. Presupuestos y Duplicados tampoco. Todas tendrían que quedar `sinSeccion`.
8. **El `HiloDeMensajes` del detalle está montado sin condición** (`RequerimientoDetalle.tsx:365`). La receta pide no montarlo para el limitado; además, cualquiera con sesión ve el hilo, porque `requerimiento` es el `else true` de la policy de `mensajes`.
9. **El informe mensual mezcla módulos.** Si el mes no está emitido, `informeDelMes` lee `calidad_*` con sesión, y a quien no tiene Calidad le llega vacío en silencio (pasa hoy también). Y el GET de `/api/compras/informes/[mes]` no comprueba el acceso al módulo (`route.ts:38-53`); la tabla sí, por RLS.
10. **Aprobaciones depende de Mantenimiento**, para leer `ordenes_servicio` (RLS) y para el PATCH de `/api/mantenimiento/ordenes-servicio` (portón de Mantenimiento). Con Compras limitado y Mantenimiento entero anda; con los dos limitados no (inferido).
11. **El estado y el PDF de la orden en Odoo**, en el detalle, pasan por `tieneAccesoCompras` (`odoo/estado` y `odoo/pdf` GET). Con la ruta del pedido, un limitado a «requerimientos» los leería, y hablan con Odoo con credenciales de servicio. Hay que decidir si eso es lectura aceptable.
12. **«+ Nuevo requerimiento»** (`RequerimientosClient.tsx:615`) no tiene condición. Es consistente con que cualquiera crea un RI desde `/mis-pedidos`, pero hay que confirmar si se deja o se esconde para el limitado.
13. **Dos copias de la misma regla.** `lib/compras/sesion.ts` repite la lógica de `nivelComprasDe` en vez de llamarla, así que la ruta hay que pasarla **en los dos lados** (`auth.ts:37` y `sesion.ts:54`).
14. **El GET de `/api/compras/requerimientos`** (`route.ts:346-386`) no comprueba el módulo y no encontré quién lo llame (inferido: ninguno). Si se lo cubre o se lo deja abierto da lo mismo para los datos, que son `using (true)`.
