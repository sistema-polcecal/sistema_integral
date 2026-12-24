# Mantenimiento por sección: permisos y base

Relevamiento de sólo lectura, 24/12/2026, rama `permisos-por-seccion` (`c2137394`). No se cambió código, ni git, ni la base.

**De dónde sale lo de la base.** Las funciones, policies, vistas y buckets se leyeron del catálogo de **producción** (`pg_proc`, `pg_policies`, `pg_class`, `storage.buckets`), por el mismo camino de sólo lectura que usa `scripts/simular-rls.mjs`: service role de `.env.local`, función `asistente_consulta` por GET. Eso cubre lo del delta aplicado a mano: **no quedó ninguna tabla sin ver**. Lo que no está en el repo se dice.

«Limitado» = fila de `usuario_modulos` con `nivel='lectura'` y `secciones` no nulo. Lo marcado «(inferido)» no se leyó directamente.

---

## 0. Lo primero

1. **Hace falta migración.** 30 tablas están cerradas con `mant_puede_ver()`, que hoy da `true` a un limitado. El portón tapa la pantalla y la API, pero con su propia sesión lee todo por PostgREST y por el asistente.
2. **Son DOS funciones y no una**: `mant_nivel()` (SELECT de las tablas, hilos de OT, cuadernos) y `tiene_acceso_mantenimiento()` (dos **escrituras** y el bucket de fotos). Cambiar sólo la segunda, que es la del nombre obvio, no cierra casi nada.
3. **Hoy un nivel `lectura` puede escribir**: insertar ejecuciones y mover la próxima fecha de un preventivo (§1.3). Un limitado también.
4. **`ordenes_trabajo` es el nudo.** La necesitan 9 de las 14 secciones de §7.3 y RLS no recorta columnas: habilitar MTBF deja leer por PostgREST todas las OT enteras, con costo y descripción.
5. **Costos no lo cubre RLS**: sale de Odoo y la página no tiene guarda propia. Y la ficha de un equipo muestra costos también, así que dar «Equipos» es dar costo por máquina.
6. **Sin tocar TypeScript no abre ninguna sección**: `layout.tsx` y `nivelMantenimientoDe` preguntan el nivel sin ruta y rebotan a todo limitado.
7. Hoy hay **0 permisos con `secciones`** en todo el sistema y 10 de Mantenimiento (3 admin, 1 edición, 6 lectura): la migración no le cambia nada a nadie el día que se aplica.

---

## 1. Las funciones de acceso

### 1.1 Las que gobiernan la lectura

| Función | Definida en | Qué hace |
|---|---|---|
| `mant_nivel(uid default auth.uid())` | `029_mantenimiento_cimientos.sql:19` (última) | `SECURITY DEFINER`, `STABLE`. Devuelve el nivel; no mira `secciones` |
| `mant_puede_ver(uid …)` | **en ninguna migración**; leída de producción | `select mant_nivel(uid) >= 'lectura'` |
| `mant_puede_editar(uid …)` | ídem | `>= 'edicion'` |
| `mant_es_admin(uid …)` | ídem | `>= 'admin'` |

```sql
-- mant_nivel, cuerpo vigente
select case
  when exists (select 1 from usuarios u where u.id = uid and u.rol = 'admin_sistema')
    then 'admin'::nivel_acceso
  else (select um.nivel from usuario_modulos um
         where um.usuario_id = uid and um.modulo = 'mantenimiento'
         order by um.nivel desc limit 1)
end
```

Sin permiso `mant_nivel` da NULL, la comparación da NULL y RLS niega. Las tres derivadas **no** son `SECURITY DEFINER`; no necesitan cambio.

### 1.2 Las del núcleo

| Función | Definida en | Qué hace |
|---|---|---|
| `tiene_acceso_mantenimiento()` | `20260908083338_admin_es_del_nucleo_no_del_modulo.sql:123-135` | `coalesce(es_admin_sistema() or exists(select 1 from usuario_modulos where usuario_id = auth.uid() and modulo = 'mantenimiento'), false)`. No mira `secciones` |
| `puede_editar_mantenimiento()` | misma, `:108-121` | ídem con `nivel in ('edicion','admin')` |
| `puede_aprobar_os()` | `20260904140041_os_aprobadores.sql:75` | estar en `os_aprobadores`. **Ninguna policy la usa** |
| `tiene_seccion(p_modulo, p_seccion)` | `20261217190121_permisos_por_seccion.sql:63` | **ya está aplicada en producción**; no hay que crearla |

Las de edición y admin no cambian: el `check` de `usuario_modulos` sólo admite `secciones` con `nivel='lectura'`.

### 1.3 `tiene_acceso_mantenimiento()` habilita escrituras

| Objeto | Policy | Dónde |
|---|---|---|
| `mantenimientos_programados` | `mp_update` (UPDATE) | `006_mantenimiento_rls.sql:28` |
| `mantenimientos_ejecuciones` | `me_insert` (INSERT) | `006:35` |
| `storage.objects`, bucket `execution-photos` | INSERT y SELECT | `006:63-67` |

`POST /api/mantenimiento/ejecuciones` se apoya en eso y sólo pide sesión.

---

## 2. Policy de SELECT de cada tabla

### 2.1 Abiertas a cualquier autenticado (`using (true)`)

La migración no las toca y **un limitado las sigue leyendo enteras**, como cualquier empleado hoy.

| Tabla | Dónde | Nota |
|---|---|---|
| `avisos` | `20261022101507:88-90` | reabierta a propósito, por `/mis-avisos` |
| `equipos` | `006:15` | a propósito (`20260916110349`) |
| `sectores` | `002:33` | núcleo |
| `sectores_status_log` | `004:88` | historial de sectores |
| `empresas`, `empresa_status_log`, `proveedores` | leídas de producción | núcleo |
| `os_aprobadores` | `20260904140041:47-48` | |

### 2.2 Cerradas por `(select mant_puede_ver())`: 30 tablas

Todas ya van envueltas en el subselect (`20261014090512` y `20261014104956`).

| Tabla | Policy | Dónde |
|---|---|---|
| `ordenes_servicio`, `os_comparativas`, `produccion_semanal`, `ordenes_trabajo_repuestos`, `operarios`, `equipos_tipos`, `equipos_componentes`, `equipos_repuestos` | `<tabla>_read` | `029:66-97` (tablas del delta a mano) |
| `ordenes_trabajo` | `ot_select` | `20260916110349:56` |
| `mantenimientos_programados` | `mp_select` | `:61` |
| `mantenimientos_ejecuciones` | `me_select` | `:65` |
| `planificacion_diaria` | `pd_select` | `:70` |
| `planificacion_diaria_items` | `pdi_select` | `:74` |
| `equipos_checklists` | `equipos_checklists_select` | `:79` |
| `equipos_status_log` | `equipos_status_log_select` | `:83` |
| `mantenimiento_tarifas_hora` | `mantenimiento_tarifas_hora_read` | `043:45` |
| `ordenes_trabajo_notas` | `ordenes_trabajo_notas_read` | `20261016092258:46` |
| `mant_partes_contratista` | `mant_partes_contratista_select` | `20261020125508:193` |
| `mant_partes_contratista_renglones` | `mant_partes_renglones_select` | `:203` |
| `mant_contratista_lugares` | `mant_contratista_lugares_select` | `:213` |
| `mantenimiento_divergencias` | `mantenimiento_divergencias_leer` | `20261029081750:55` |
| `mant_razones_de_postergacion` | `mant_razones_de_postergacion_leer` | `20261029111915:80` |
| `mant_cuadernos`, `mant_cuadernos_fotos`, `mant_cuadernos_renglones` | `<tabla>_select` | `20261101224005:163, 173, 183` |
| `mant_tareas_preventivas` | `mant_tareas_preventivas_select` | `20261112101003:112` |
| `mant_ciclos_de_ot` | `mant_ciclos_de_ot_select` | `20261112105418:126` |
| `planificacion_diaria_operarios` | `pdo_select` | `20261113080216:82` |
| `mant_ri_de_repuesto` | `mant_ri_de_repuesto_select` | `20261116082907:117` |
| `mant_reprogramaciones_ot` | `mant_reprogramaciones_ot_leer` | `20261119113422:189` |

`contratistas` ya no existe (`032:21`).

### 2.3 Otras

- **Sólo admin** (`mant_es_admin()`, FOR ALL): `mant_personal_taller`, `mant_programacion_referencia`, `mant_programacion_pisadas` (`20261023105615:128, 136, 144`). Un limitado nunca entra, antes ni después.
- **RLS prendida y sin policy** (sólo cliente admin): `cargas_offline`, `avisos_fotos`, `avisos_vistos`, `agenda_canales`.
- **Vistas**: hay tres en `public`, las tres `security_invoker=true` (`compras_resumen_por_estado`, `inicio_ritmo_modulos`, `ultima_sincronizacion`). **Ninguna es de Mantenimiento.**

### 2.4 Storage

- `cuaderno-contratista`: privado. SELECT con `mant_puede_ver()`, escritura con `mant_puede_editar()` (`20261101224005:210-220`). Se cierra con `mant_nivel`, y hay que reabrirlo si se ofrece la sección de partes de contratista.
- `execution-photos`: **en producción es público**, aunque la 006 lo creó privado. Quien tenga la URL ve la foto, diga lo que diga la policy.

---

## 3. Qué pasa si las funciones excluyen `secciones is not null`

### 3.1 Con `mant_nivel`

Para un limitado, las 30 tablas dan **cero filas y ningún error**, y además:

- **`mensajes`**: `mensajes_leer` y `mensajes_insertar` usan `when 'orden_trabajo' then (select mant_puede_ver())` (`20261111110717:124-151`). Deja de leer y escribir hilos de OT. Es lo que se quiere.
- **Asistente**: `asistente_consulta` corre con la RLS del usuario. El catálogo ya se arma con `modulosConAccesoCompleto` (`app/api/asistente/route.ts:73`), pero el corte de verdad es la RLS.
- **`equipos`** y **`avisos`** no cambian.

### 3.2 Con `tiene_acceso_mantenimiento()`

Se cierran las dos escrituras y el INSERT de fotos por sesión. `POST /api/mantenimiento/fotos` sólo pide usuario activo y sirve a `/mis-avisos` para gente sin el módulo, así que no depende de esto: sube con cliente admin (`fotos/route.ts:96-100`).

### 3.3 Otros módulos

Con **cliente de sesión** (los alcanza la migración):

| Dónde | Efecto en un limitado de Mantenimiento |
|---|---|
| `app/(app)/agenda/page.tsx:103` | «una orden de trabajo», sin número. Falla bien |
| `app/(app)/compras/aprobaciones/page.tsx:38` (`ordenes_servicio`) | **bloque vacío sin aviso**, igual que hoy a quien no tiene Mantenimiento |
| `app/api/home/resumen/route.ts:154, 163, 175` | nada: ya va detrás de `modulosConAccesoCompleto` |
| `lib/home/avisosDeUsuario.ts:127, 142-148, 254, 275, 297` | nada, mismo motivo (§6) |

Con **cliente admin** (la migración **no** los cierra; decide el permiso del otro módulo): `compras/requerimientos/[id]/page.tsx:144-146, 326, 346`, `app/api/compras/consultas/route.ts:93-125, 221-307`, `app/api/compras/requerimientos/route.ts:130`, `lib/home/consultas.ts:244-256`, `lib/produccion/molinos/consultas.ts:329, 443, 455`, `app/api/rrhh/turnos-semanales/*` con `lib/rrhh/turnosDeLaSemana/lecturas.ts:136, 143`, `lib/mensajes/entidades.ts:112`. Quien tenga Compras seguirá viendo notas de OT en Consultas: es una decisión anterior.

No verifiqué qué cliente reciben `lib/agenda/alNacerLaOT.ts:79`, `barridoDeNuevas.ts:165`, `cargar.ts:90` y `mandarLaOT.ts:213`.

---

## 4. La plomería TypeScript

### 4.1 Dónde pasar `rutaDelPedido()`

| Dónde | Hoy | Qué hacer |
|---|---|---|
| `lib/mantenimiento/auth.ts:38`, en `nivelMantenimientoDe` | `nivelEnModulo` sin ruta: un limitado da `null` siempre | pasar `await rutaDelPedido()` |
| `app/(app)/mantenimiento/layout.tsx:31-35` | consulta por su cuenta, sin ruta: lo manda a `/` | pasar la ruta, o usar `nivelMantenimientoDe` |

De la primera salen `puedeVerMantenimiento` (`:49`), `puedeEditarMantenimiento` (`:56`) y `esAdminMantenimiento` (`:71`). Las dos últimas no cambian: con ruta un limitado recibe a lo sumo `"lectura"`.

Cuatro cosas más de ese archivo:

- **Hacen falta los equivalentes de `lib/compras/auth.ts`**: `tieneMantenimientoEntero` (sin ruta) y `esMantenimientoLimitado`.
- `nivelMantenimientoDe` **descarta el `error`** de sus dos lecturas: una falla cierra, pero no se distingue de «sin permiso». Compras ya lo separa.
- `usuariosConAccesoMantenimiento` (`:88-111`) **no mira `secciones`**: un limitado aparece como asignable en `mantenimientos/page.tsx:24` y `planificacion/[id]/page.tsx:30`. El spec del 19/12 lo daba por hecho y no está.
- **Trampa**: `nivelMantenimientoDe` se llama también para **otras** personas (`lib/mensajes/entidades.ts:219`, `app/api/mensajes/route.ts:288`, `menciones.ts:66`) y la ruta es la de quien pide. Hoy es inocuo porque ninguna de esas rutas es de Mantenimiento.

### 4.2 Páginas sin guarda propia

Dependen sólo del portón y del layout: `costos/page.tsx`, `historial/page.tsx`, `mtbf/page.tsx`, `sectores/historial/page.tsx`. En las que leen tablas alcanza con RLS. **`costos` lee Odoo** (`leerGastoDeMantenimiento`) y de la base sólo `equipos`, que es abierta: conviene ponerle `puedeVerMantenimiento`.

### 4.3 Dónde `lectura` alcanza para escribir

- `ejecuciones/page.tsx:28`: `canExecute = nivel !== null`. Un limitado con esa sección vería el formulario. Usar módulo entero, en la página y en `POST /api/mantenimiento/ejecuciones`.
- `POST avisos`, `POST fotos`: sólo usuario activo, a propósito.
- `DELETE ordenes/[id]/notas`: filtra por `creado_por` (`route.ts:317-323`). Bien.

### 4.4 Permisos que no salen de `nivelEnModulo`

- **`os_aprobadores`**: el PATCH de órdenes de servicio acepta `puedeEditarMantenimiento || puedeAprobarOS` (`route.ts:170-178`). `puedeAprobarOS` (`lib/compras/auth.ts:152-169`) da `false` a un limitado **en Compras**, pero **no** a uno limitado en Mantenimiento. Falta sumar ese chequeo. Hoy no afecta a nadie: hay un aprobador y es `admin_sistema`.
- `mant_personal_taller` no da permisos.
- `lib/mantenimiento/recordatorioDeOT.ts:199` pide admin.

### 4.5 Quién llama a `puedeVerMantenimiento` desde afuera

`compras/consultas/page.tsx:35`, `mis-avisos/page.tsx:42`, `produccion/molinos/sin-explicar/page.tsx:46`, `app/api/produccion/molinos/paradas/route.ts:54`. Su ruta no es de Mantenimiento, así que un limitado sigue dando `false`: correcto, sólo deja de ver el enlace a la OT.

### 4.6 Menú e inicio

- `lib/core/nav.ts:126-216`: ninguna hoja de Mantenimiento tiene `seccion` ni `sinSeccion`; sin eso, a un limitado no se le muestra ninguna.
- `nav.ts:250-254`: el atajo «Órdenes de servicio» del menú de Compras es `modulo: "mantenimiento"` y también necesita su `seccion`.
- `app/(app)/page.tsx:26` y `app/(app)/layout.tsx:66, 149` usan `modulosVisibles`, que incluye limitados: posible tarjeta de Mantenimiento sin números, enlazada a la raíz (inferido).

### 4.7 Las APIs cuya única defensa es otra

- **Sólo sesión más RLS** (GET): `avisos/enlazar`, `comparativas`, `cuaderno`, `cuaderno/repetidos`, `equipos/[id]/componentes`, `equipos/[id]/repuestos`, `operarios`, `ordenes`, `ordenes/[id]/repuestos`, `ordenes/reutilizar`, `ordenes-servicio`, `partes-contratista`, `planificacion`, `planificacion/[id]`, `planificacion/[id]/operarios`, `produccion`, `proveedores`, `tareas-preventivas`, `tarifa-hora`, `tipos`, `inventario`, `equipos-y-sectores`; y `equipos/export` (POST).
- **`puedeVerMantenimiento` más cliente admin**, total o parcial (acá RLS no ayuda): `analisis:49`, `calendario:55`, `ordenes/[id]/notas:78`, `repuestos/[id]/ri:83`, `proveedores/sueltos:39`. `calendario` cruza además `ausencias` y `francos` de RRHH.
- `/api/mantenimiento/sheets/webhook` está exento del portón (`lib/supabase/middleware.ts:56`).

---

## 5. APIs de Mantenimiento llamadas desde afuera

**Ninguna tiene segmento dinámico**, así que todas se pueden escribir en `APIS_ABIERTAS`. Recordar que esa lista **no mira el método**.

| API | Quién la llama | Chequeo propio | ¿Abrir? |
|---|---|---|---|
| `GET /api/mantenimiento/equipos-y-sectores` | `NuevoRequerimientoModal.tsx:210`, `NuevoAvisoModal.tsx:112`, `app/cargar/catalogos.ts:129` | sesión; tablas abiertas. Suficiente | **Sí** |
| `POST /api/mantenimiento/avisos` | `NuevoAvisoModal.tsx:185`, `CargarClient.tsx:549`, `public/cola/colaOffline.js:69` | usuario activo; la ruta sólo tiene POST. Suficiente | **Sí** |
| `POST /api/mantenimiento/fotos` | `NuevoAvisoModal.tsx:143` | usuario activo, tipo y tamaño. Suficiente | **Sí** |
| `GET /api/mantenimiento/avisos/trabajo` | `MisAvisosClient.tsx:125` | **sólo sesión, con cliente admin**: da id, número, estado y cierre de las OT enlazadas a avisos. Ya está abierta así para quien no tiene el módulo | **Sí** |
| `PATCH /api/mantenimiento/ordenes-servicio` | `OrdenesServicioPendientes.tsx:59` | edición u `os_aprobadores`. **Su GET no tiene guarda** y lista todas las OS | **No** |
| `POST /api/mantenimiento/ordenes` | `/cargar`, `colaOffline.js:70` | edición (`route.ts:345`). **Su GET no tiene guarda** | **No** |
| `GET /api/mantenimiento/operarios` | `catalogos.ts:142` | sesión y RLS | **No hace falta**: sirve para cargar una OT, que pide edición. Ante un 403 queda el catálogo guardado |
| `GET /api/mantenimiento/inventario` | `RepuestosDeLaOT.tsx:158`, desde `FormularioOTOffline.tsx:355` | sesión y RLS de Inventario | **No hace falta**, mismo motivo |

El 403 del portón trae `error` en el cuerpo (`lib/supabase/porton.ts:49`), y la cola sin señal lo toma como rechazo definitivo (`colaOffline.js:269`).

### 5.1 Y entre secciones del propio módulo

No se arregla con `APIS_ABIERTAS` sino con los `apis` de la sección, que son **prefijos**:

- La ficha de un **equipo** pide `GET /api/mantenimiento/ordenes?equipment_id=…` (`EquipoDetalle.tsx:76`). Declarar `/api/mantenimiento/ordenes` en Equipos abre todo ese subárbol.
- **Preventivos** pide el mismo listado (`MantenimientosClient.tsx:638`).
- **Planificación** muestra el calendario, que usa `/api/mantenimiento/calendario` y `/api/mantenimiento/razones-postergacion`.

---

## 6. Avisos, push y cron

| Qué | Cómo decide | Un limitado |
|---|---|---|
| Campana y resumen diario | `modulosConAccesoCompleto` (`lib/home/avisosDeUsuario.ts:458`) | no recibe `mant-atrasadas-por-fecha`, `mant-divergencias` ni los de ciclos (`avisos.ts:56, 60, 523`) |
| `cron/avisos-al-instante` | ídem (`route.ts:276`) | no recibe |
| `cron/avisos-diarios` | lee los permisos y llama a `avisosDeUsuario` (`route.ts:152-154`) | no recibe |
| `cron/mantenimiento-recordatorios` | sólo admins | no recibe |
| Menciones y correos de una OT | `nivelMantenimientoDe` en ruta ajena | no es mencionable ni le llega |
| **Agenda** | dueño e invitados, **sin mirar Mantenimiento** | ve el evento de una OT si lo invitan, con lo que diga el título |
| **Buscador global** | `app/api/buscar/route.ts:35, 67` | ve los equipos; el enlace a la ficha lo rebota si no tiene la sección |

Nada de esto necesita cambios para el corte.

---

## 7. Recomendación

### 7.1 Sí a la migración

La diferencia con Compras es que acá las tablas **ya están cerradas por módulo** y la función que las cierra es una sola, así que el corte cuesta dos funciones y las reaperturas.

```sql
-- 1. La lectura. Sólo cambia la última condición del WHERE.
--    Partir de pg_get_functiondef de producción, no de este texto.
create or replace function public.mant_nivel(uid uuid default auth.uid())
...
       where um.usuario_id = uid
         and um.modulo = 'mantenimiento'
         and um.secciones is null
...

-- 2. Las escrituras de nivel lectura y el bucket.
create or replace function public.tiene_acceso_mantenimiento()
...  and modulo = 'mantenimiento' and secciones is null ...

-- 3. Una policy MÁS por cada tabla y sección. Las de SELECT son permisivas
--    y se suman: no hace falta tocar las que están.
create policy ordenes_trabajo_seccion on public.ordenes_trabajo
  for select to authenticated
  using ((select tiene_seccion('mantenimiento', 'ordenes'))
      or (select tiene_seccion('mantenimiento', 'mtbf')));
```

Es el patrón de `20261217190121:81-83` con Inventario. Cada llamada a `tiene_seccion` va envuelta por separado.

**No se reabre para nadie:** `mensajes`, el bucket `execution-photos`, `mant_personal_taller`, `mant_programacion_referencia`, `mant_programacion_pisadas`, `mantenimiento_divergencias`, `operarios`, `equipos_tipos`. Tampoco se tocan las policies de escritura.

### 7.2 Orden

Migración (la corre el usuario a mano), comprobarla, **después** el catálogo `SECCIONES`. Al revés, la pantalla de usuarios deja crear un limitado que por la base lee todo.

### 7.3 Tablas a reabrir, por sección

Sale de los `.from()` de cada página, sus `lib` y los GET que llama. Sólo tablas cerradas; las abiertas de §2.1 no necesitan nada. Las claves son propuestas.

| Sección | Reabrir | Ojo con |
|---|---|---|
| `equipos` | `ordenes_trabajo`, `equipos_status_log`, `equipos_componentes`, `equipos_repuestos`, `equipos_checklists`, `mant_ciclos_de_ot`, `mant_tareas_preventivas` | **La ficha muestra costos.** Para el bloque de costo lee además `mantenimiento_tarifas_hora` y `ordenes_servicio` (`equipos/[id]/page.tsx:174, 197`) y los materiales de Odoo (`:225`). Recomiendo no reabrir esas dos y **no armar el bloque** a un limitado; si sólo se cierran las tablas, el costo sale bajo y sin aviso. El ciclo embebe `mant_tareas_preventivas` dos veces (`:117`): sin ella viene en null |
| `mtbf` | `ordenes_trabajo` | `mtbfDatos.ts:44` |
| `costos` | ninguna | Odoo. La defensa es TypeScript |
| `avisos` | `ordenes_trabajo` | sólo por el embed de número y estado (`avisos/page.tsx:24`). **Alternativa sin reabrir**: `GET avisos/trabajo` ya da esos datos |
| `ordenes` | `ordenes_trabajo`, `ordenes_trabajo_repuestos`, `ordenes_trabajo_notas`, `mantenimientos_ejecuciones`, `mant_reprogramaciones_ot`, `mant_razones_de_postergacion` | `mant_ri_de_repuesto` se lee con cliente admin; no hace falta. Incluye `ordenes/imprimir` |
| `tareas-preventivas` | `mant_tareas_preventivas`, `equipos_componentes`, `ordenes_trabajo` | `route.ts:48-60` |
| `mantenimientos` | `mantenimientos_programados`, `ordenes_trabajo` | `mantenimientos/page.tsx:16, 26` |
| `ordenes-servicio` | `ordenes_servicio`, `os_comparativas` | montos y proveedores |
| `partes-contratista` | `mant_partes_contratista`, `mant_partes_contratista_renglones`, `mant_contratista_lugares`, `mant_cuadernos`, `mant_cuadernos_fotos`, `mant_cuadernos_renglones` | lo que se le paga al contratista. **Las fotos se firman desde el navegador con la sesión** (`CuadernoClient.tsx:334-335`): hay que sumar una policy de SELECT en `storage.objects` para el bucket `cuaderno-contratista`, o no se ven |
| `planificacion` | `planificacion_diaria`, `planificacion_diaria_items`, `planificacion_diaria_operarios`, `ordenes_trabajo`, `mant_razones_de_postergacion` | el calendario sale con cliente admin y **cruza ausencias y francos** |
| `analisis` | `ordenes_trabajo`, `mant_reprogramaciones_ot` | `analisis/route.ts:69, 92, 120` |
| `produccion` | `produccion_semanal`, `ordenes_trabajo`, `ordenes_servicio` | `produccion/page.tsx:26, 33` |
| `historial` | `mantenimientos_ejecuciones`, `mantenimientos_programados`, `ordenes_trabajo` | por los embeds `schedule_id` y `work_order_id` (`historial/page.tsx:22`) |
| `ejecuciones` | `mantenimientos_programados`, `mantenimientos_ejecuciones`, `equipos_checklists` | es para cargar, no para mirar: **recomiendo no ofrecerla** |

Quedan afuera la raíz `/mantenimiento` (tablero), `configuracion` y `programacion`, que piden admin. `sectores/historial` lee sólo tablas abiertas.

Sin contar `ejecuciones` ni `costos`, y resolviendo `avisos` con `avisos/trabajo`, `ordenes_trabajo` se reabre para: `equipos`, `mtbf`, `ordenes`, `tareas-preventivas`, `mantenimientos`, `planificacion`, `analisis`, `produccion`, `historial`.

### 7.4 Si las OT son lo que se quiere esconder

La reapertura directa no sirve para `mtbf`, `analisis` o `equipos`. Hay dos salidas: no reabrir y que esas páginas lean con cliente admin detrás de `puedeVerMantenimiento` (la base queda cerrada y la persona ve sólo lo que la pantalla arma), o una función que devuelva sólo las columnas del cálculo. La primera es más barata, pero deja la defensa en TypeScript.

---

## 8. Preguntas abiertas y riesgos

**Para el usuario**

1. ¿Qué secciones se van a dar de verdad? La lista de tablas depende de eso, y conviene reabrir sólo ésas.
2. ¿Las OT enteras (costo, descripción, contratista) son parte de lo que no deben ver? Decide entre §7.3 y §7.4.
3. ¿Quien reciba «Equipos» puede ver el costo por máquina?

**Riesgos**

1. **Un corte aparente.** Sin migración, o cambiando una sola función, la pantalla se cierra y la base no.
2. **`ordenes_trabajo` reabierta para casi todo** expone la fila entera a quien sólo tiene un indicador.
3. **Lo que RLS no cubre**: Costos (Odoo), los cinco GET con cliente admin, `avisos`, `equipos` y `proveedores` abiertas, y `execution-photos` público.
4. **Una tabla olvidada no da error**: pantalla vacía, embed en null o un costo más bajo. Hay que probar cada sección con un usuario limitado real.
5. **Escrituras con nivel lectura** (§1.3 y §4.3): si no se cambia `tiene_acceso_mantenimiento()`, siguen abiertas al limitado. A los 6 de lectura completa les quedan abiertas igual; es anterior a esto.
6. **Los prefijos de `apis`**: poner `/api/mantenimiento/ordenes` en Equipos o Preventivos abre todo su subárbol.
7. **Las definiciones de `mant_puede_ver`, `mant_puede_editar` y `mant_es_admin` no están en el repo.** Conviene que la migración las deje escritas, sin cambiarlas.

**Lo que no se comprobó**: ninguna pantalla se abrió, la migración no se ensayó y no se corrieron tests ni build. Lo marcado «(inferido)» queda por confirmar.
