# Permisos por sección — Mantenimiento — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la Lectura de Mantenimiento se pueda limitar a algunas pestañas, y que quien la tenga limitada no pueda leer el resto tampoco por la base.

**Architecture:** Una migración cierra las dos funciones de acceso de Mantenimiento para un permiso con `secciones`, sin reabrir tablas. Las pantallas y los GET que el portón le permite leen con un cliente elegido en el servidor: el de sesión para quien tiene el módulo entero, el admin para el limitado parado en su sección. El catálogo hace aparecer las casillas.

**Tech Stack:** Next.js 16, Supabase, vitest.

**Spec:** [diseño](../specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md) · relevamientos, con `archivo:línea`: [pantallas](../specs/2026-12-24-permisos-por-seccion-mantenimiento-pantallas.md) · [permisos y base](../specs/2026-12-24-permisos-por-seccion-mantenimiento-permisos.md).

## Por qué no se reabren las tablas

La receta decía reabrir cada tabla por sección con `tiene_seccion()`. Acá no sirve: `ordenes_trabajo` la necesitan nueve secciones y RLS no recorta columnas, así que dar MTBF dejaría leer por PostgREST todas las OT enteras, con costo y descripción. El motivo del pedido es la información que no deben ver. Además, una tabla olvidada en la lista no da error: se ve como una pantalla vacía.

Lo que se acepta: para el limitado, el recorte dentro de una pantalla lo hace el servidor y no RLS.

## Global Constraints

- Todo en castellano. Nunca `git add -A`.
- Con el módulo entero no cambia nada: ni lo que ve, ni el cliente con que se lee.
- El cliente admin se usa sólo para tablas de Mantenimiento. Una tabla cerrada de otro módulo (Inventario, RRHH, Calidad) se sigue leyendo con la sesión.
- El admin se elige **después** de comprobar el permiso, y nunca si la lectura del permiso falló.
- La migración va antes que el catálogo. La corre el usuario.
- Secciones, en el orden del menú (clave → etiqueta): `equipos` Equipos · `mtbf` MTBF · `costos` Costos · `avisos` Avisos · `ordenes` Órdenes de trabajo · `tareas-preventivas` Tareas preventivas · `mantenimientos` Mantenimientos programados · `ordenes-servicio` Órdenes de servicio · `partes-contratista` Partes de contratista · `planificacion` Programación · `analisis` Análisis · `produccion` Producción · `historial` Historial.
- `sinSeccion`: Asignación RR.HH y Configuración. El Tablero es la raíz.
- Un limitado en Mantenimiento no escribe nada, no registra ejecuciones, no aprueba órdenes de servicio, no ve el hilo de una OT, no ve costos en la ficha de un equipo y no aparece como asignable.
- Sí puede dar un aviso y pedir un material desde las pantallas transversales, como cualquiera.

## Review Focus

- **Limitado a Equipos que abre una ficha.** No ve costos, ni un costo más bajo: el bloque no se arma y Odoo no se consulta. Tampoco el bloque de OT.
- **Limitado a MTBF que consulta `ordenes_trabajo` por PostgREST.** Cero filas (migración).
- **Falla la lectura del permiso.** Sin acceso y sin cliente admin. Test en la Task 1.
- **Limitado en Mantenimiento que está en `os_aprobadores`.** El PATCH de órdenes de servicio contesta 403. Test en la Task 1.
- **Limitado con una sección que llama a un GET de otra.** El bloque está escondido, no roto con un 403.

---

### Task 1: La migración y la plomería

**Files:**
- Create: `supabase/migrations/<marca>_mantenimiento_permisos_por_seccion.sql` (con `npm run migracion`)
- Modify: `lib/mantenimiento/auth.ts`, `app/(app)/mantenimiento/layout.tsx`, `lib/core/access.ts` (sólo `APIS_ABIERTAS`)
- Modify: `app/api/mantenimiento/ejecuciones/route.ts`, `app/(app)/mantenimiento/ejecuciones/page.tsx`, `app/api/mantenimiento/ordenes-servicio/route.ts`
- Test: `lib/mantenimiento/auth.test.ts`, `lib/core/access.test.ts`

**Interfaces — Produces** (en `lib/mantenimiento/auth.ts`, con el patrón de `lib/compras/auth.ts`):
- `mantenimientoLimitado(rol: Rol, grants: UsuarioModulo[]): boolean`
- `esMantenimientoLimitado(supabase, userId): Promise<boolean>` — `true` si la lectura falla
- `tieneMantenimientoEntero(supabase, userId): Promise<boolean>` — `false` si la lectura falla
- `nivelMantenimientoDe(supabase, userId)` — pasa `await rutaDelPedido()`; `null` si la lectura falla
- `lecturaDeMantenimiento(supabase, userId): Promise<{ db: SupabaseClient; limitado: boolean } | null>` — `null` sin acceso o si la lectura falla; `db` es el `supabase` recibido con el módulo entero, y el cliente admin para el limitado en una ruta de sus secciones

- [ ] **Step 1: La migración.** `create or replace` de `mant_nivel(uid)` y de `tiene_acceso_mantenimiento()`, copiando el cuerpo vigente (relevamiento de permisos §1.1 y §1.2) con sus atributos (`stable security definer set search_path`) y sumando `and um.secciones is null` / `and secciones is null`. Más una policy de SELECT en `storage.objects` para el bucket `cuaderno-contratista` con `(select tiene_seccion('mantenimiento','partes-contratista'))`: esas fotos se firman desde el navegador. El encabezado explica por qué no se reabren tablas y trae una consulta de comprobación.

- [ ] **Step 2: Tests que fallan.** Con `supabaseDeMentira` y la ruta del pedido simulada:
  - módulo entero → `db` es el mismo cliente recibido, `limitado: false`;
  - limitado con la ruta en su sección → `limitado: true` y `db` no es el recibido;
  - limitado fuera de su sección o sin ruta → `null`;
  - sin permiso → `null`; lectura que falla → `null`, `esMantenimientoLimitado` `true`, `tieneMantenimientoEntero` `false`;
  - `admin_sistema` → `limitado: false`;
  - `usuariosConAccesoMantenimiento` no devuelve a un limitado;
  - `APIS_ABIERTAS.mantenimiento` es exactamente `["/api/mantenimiento/equipos-y-sectores", "/api/mantenimiento/avisos", "/api/mantenimiento/avisos/trabajo", "/api/mantenimiento/fotos"]`.

  Hasta la Task 3 no hay secciones reales de Mantenimiento: el caso «en su sección» necesita simular el catálogo.

- [ ] **Step 3: Implementar.** Además:
  - `layout.tsx` usa `nivelMantenimientoDe`;
  - `POST ejecuciones` y `canExecute` piden `tieneMantenimientoEntero`: quien hoy tiene lectura entera sigue igual;
  - el PATCH de `ordenes-servicio` contesta 403 si `esMantenimientoLimitado`.

- [ ] **Step 4: Verificar.** `npx vitest run lib/mantenimiento lib/core && npm run tipos` → PASS.

- [ ] **Step 5: Commit.** `feat(mantenimiento): un permiso limitado no lee el módulo entero ni por la base`

---

### Task 2: Las pantallas leen por el limitado

**Files:** las páginas y los GET de lectura de las trece secciones (relevamiento de pantallas, hoja por hoja), y los componentes donde se esconde algo.

**Interfaces — Consumes:** `lecturaDeMantenimiento`, `esMantenimientoLimitado` (Task 1).

- [ ] **Step 1: Las lecturas.** Cada `page.tsx` de una sección y cada GET listado en la tabla de la Task 3 llama a `lecturaDeMantenimiento()`. Sin acceso: `redirect("/")` en una página, 403 en un GET. Las tablas de Mantenimiento se leen con `db`. Los GET que hoy sólo piden sesión y que se llaman desde afuera de su sección con el módulo entero siguen contestando igual a quien tiene el módulo. Antes de poner el 403, `grep` de quién llama a cada uno: a quien hoy lo usa sin tener Mantenimiento no se le puede romper.
- [ ] **Step 2: Costos.** `costos/page.tsx` pide `lecturaDeMantenimiento()` antes de leer Odoo.
- [ ] **Step 3: La ficha del equipo.** Con `limitado`, no se leen tarifas, órdenes de servicio, requerimientos ni Odoo; no se monta `CostoDelEquipo` ni el bloque que pide `GET ordenes`. En su lugar, nada: el título del bloque tampoco.
- [ ] **Step 4: Órdenes.** Con `limitado`, no se monta `HiloDeMensajes`, y `GET ordenes` devuelve las filas sin `costo`.
- [ ] **Step 5: Mantenimientos programados.** Con `limitado`, no se abre el cajón que pide `GET ordenes`.
- [ ] **Step 6: Programación.** Con `limitado`, no se llama a `taller-del-mes` (pide admin).
- [ ] **Step 7: Verificar.** `npx vitest run lib/mantenimiento lib/core && npm run tipos` → PASS.
- [ ] **Step 8: Commit.** `feat(mantenimiento): las pantallas permitidas leen por quien tiene el permiso limitado`

---

### Task 3: El catálogo

**Files:** `lib/core/access.ts`, `lib/core/nav.ts`, `CLAUDE.md`, tests de `lib/core` si fijan el catálogo.

- [ ] **Step 1: `SECCIONES.mantenimiento`**, todas las rutas con prefijo `/mantenimiento/` o `/api/mantenimiento/`:

| clave | paginas | apis |
|---|---|---|
| equipos | equipos | equipos |
| mtbf | mtbf | |
| costos | costos | |
| avisos | avisos | avisos |
| ordenes | ordenes | ordenes, repuestos, inventario |
| tareas-preventivas | tareas-preventivas | tareas-preventivas |
| mantenimientos | mantenimientos | |
| ordenes-servicio | ordenes-servicio | comparativas |
| partes-contratista | partes-contratista | cuaderno |
| planificacion | planificacion, ordenes/imprimir | calendario, planificacion |
| analisis | analisis | analisis |
| produccion | produccion | produccion |
| historial | historial | |

  `cubre()` exige `prefijo + "/"`, así que `ordenes` no abre `ordenes-servicio`: fijarlo con un test.

- [ ] **Step 2: El menú.** `seccion` o `sinSeccion` en cada hoja, y `seccion: "ordenes-servicio"` en el atajo del menú de Compras.
- [ ] **Step 3: CLAUDE.md.** En la fila de Permisos por sección: Mantenimiento cierra en la base y **no reabre tablas**, el porqué, `lecturaDeMantenimiento()`, y que una página nueva de una sección que lea con el cliente de sesión le sale vacía al limitado sin ningún error. También que Facturación se salteó y por qué.
- [ ] **Step 4: Verificar.** `npx vitest run lib/core lib/mantenimiento lib/compras && npm run tipos` → PASS.
- [ ] **Step 5: Commit.** `feat(mantenimiento): las pestañas de Mantenimiento se pueden dar por separado`

---

### Task 4: Verificar

- [ ] `npm test`, `npm run tipos`, build, `revisar-arbol-commiteado HEAD`, `revisar-responsive`.
- [ ] **Corte:** el usuario corre la migración y recién después se pushea.
- [ ] La prueba con un usuario limitado real queda para cuando el usuario dé el OK.
