# Permisos por sección — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un permiso de Lectura pueda limitarse a algunas secciones de un módulo, con el corte en la base, empezando por Inventario → Stock.

**Architecture:** `usuario_modulos.secciones text[]` (null = módulo entero). En la base, `tiene_acceso_inventario()` pasa a significar «módulo entero» y una función `tiene_seccion()` reabre sólo `inventario_articulos`. En el código, `nivelEnModulo()` devuelve null para un permiso limitado (cerrado por defecto) y `puedeVerSeccion()` abre las páginas y rutas de la sección.

**Tech Stack:** Next.js 16 (App Router), Supabase/Postgres RLS, vitest.

**Spec:** [docs/superpowers/specs/2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md)

## Global Constraints

- Todo en castellano: nombres, comentarios, mensajes, commits (`feat(nucleo): …`).
- La migración la aplica el usuario a mano en el editor SQL de Supabase. Se crea con `npm run migracion "permisos por seccion"`.
- **Orden de despliegue:** el código nombra `secciones` en ~20 `select()`. Si llega a producción antes que la columna, **todos** los módulos dejan de leer permisos. Se commitea todo y se **pushea sólo después** de que el usuario confirme que corrió la migración.
- Policy nueva envuelta: `using ((select tiene_seccion('inventario', 'stock')))`.
- `secciones` sólo con nivel `lectura` y no vacía: `check (secciones is null or (nivel = 'lectura' and cardinality(secciones) > 0))`.
- Nunca `git add -A`: sólo los archivos tocados, por nombre.
- Verificación: `npm test`, `npm run tipos`, `node scripts/revisar-arbol-commiteado.mjs`.

## Review Focus

1. **Un `select` de `usuario_modulos` sin `secciones`** que alimenta `nivelEnModulo()` le da el módulo entero a un limitado sin avisar. Lo cubre el test de la Tarea 2, que recorre `app/` y `lib/`.
2. **Un limitado no recibe avisos de Inventario** ni en la campana ni en el push («Movimientos que no llegaron a la planilla»). Tarea 4.
3. **La tarjeta del Inicio y la raíz `/inventario`** llevan al tablero, que el limitado no ve. Tiene que caer en `/inventario/stock` y no en `/`. Tarea 5.
4. **Achicar las secciones se audita como `quitar_acceso`**, aunque la cantidad de módulos no cambie. Tarea 6.
5. **Taller Vial no cambia para quien tiene Taller Vial.** La policy de `taller_vial_repuestos_asignados` es `tiene_acceso_taller_vial() or tiene_acceso_inventario()`, así que un limitado en Inventario sin Taller Vial deja de ver las reservas, que es lo correcto. Se anota en la migración.

---

### Task 1: La migración

**Files:**
- Create: `supabase/migrations/<timestamp>_permisos_por_seccion.sql` (con `npm run migracion "permisos por seccion"`)

- [ ] **Step 1: Escribir la migración**, con un encabezado que explique el porqué (el spec). Contenido:
  - `alter table usuario_modulos add column if not exists secciones text[];` y el `check` de Global Constraints, con nombre `usuario_modulos_secciones_solo_lectura`.
  - Redefinir `tiene_acceso_inventario()` igual a la de `20260908083338` y agregar `and secciones is null` al `exists`.
  - `create or replace function public.tiene_seccion(p_modulo text, p_seccion text) returns boolean language sql stable security definer set search_path = public`: `es_admin_sistema() or exists (select 1 from usuario_modulos where usuario_id = auth.uid() and modulo::text = p_modulo and (secciones is null or p_seccion = any(secciones)))`, con `coalesce(…, false)`.
  - `drop policy if exists inventario_articulos_select on inventario_articulos;` y recrearla con `using ((select tiene_seccion('inventario', 'stock')))`.
  - Comentario: `puede_editar_inventario()` y `es_admin_inventario()` no se tocan, porque el `check` impide que un limitado tenga otro nivel. Y la nota de Taller Vial del punto 5 de Review Focus.
- [ ] **Step 2: Revisar contra las trampas** de `supabase/migrations/README.md`. No hay enum nuevo, no hay índice. Confirmar el tipo de `usuario_modulos.modulo` en `001_nucleo_schema.sql`: si es enum, la comparación va con `modulo::text`.
- [ ] **Step 3: Commit** (`git add` sólo ese archivo). `feat(nucleo): la migración de los permisos por sección`. **Avisarle al usuario que la tiene que correr.**

### Task 2: El núcleo de permisos

**Files:**
- Modify: `lib/core/types.ts` (`UsuarioModulo`), `lib/core/access.ts`
- Test: `lib/core/access.test.ts`, Create: `lib/core/permisosConSecciones.test.ts`

**Interfaces:**
- Produces:
  - `UsuarioModulo.secciones: string[] | null`
  - `SECCIONES: Partial<Record<Modulo, { clave: string; label: string }[]>>` = `{ inventario: [{ clave: "stock", label: "Stock" }] }`
  - `nivelEnModulo(rol, grants, modulo)`: igual que hoy, pero `null` si el grant tiene `secciones` no vacías.
  - `puedeVerSeccion(rol: Rol, grants: UsuarioModulo[], modulo: Modulo, seccion: string): boolean`: admin_sistema verdadero; si no, el grant existe y (`secciones` null o la incluye).
  - `seccionesLimitadas(rol, grants): Partial<Record<Modulo, string[]>>`: sólo los módulos con grant limitado (para admin_sistema, `{}`).
  - `modulosConAccesoCompleto(rol, grants): Modulo[]`: `MODULOS_ORDEN` filtrado por `nivelEnModulo(...) !== null`.
  - `modulosVisibles()` no cambia: un grant limitado igual hace visible el módulo.

- [ ] **Step 1: Tests en `access.test.ts`**:
  - `nivelEnModulo` con `{modulo:"inventario", nivel:"lectura", secciones:["stock"]}` → `null`. Con `secciones: null` → `"lectura"`.
  - `puedeVerSeccion(..., "inventario", "stock")`: limitado a stock → true. Limitado a stock, preguntando `"movimientos"` → false. Grant entero → true. Sin grant → false. admin_sistema sin grants → true.
  - `modulosVisibles` incluye `inventario` para el limitado. `modulosConAccesoCompleto` no lo incluye.
  - `seccionesLimitadas` → `{ inventario: ["stock"] }`.
- [ ] **Step 2: `npx vitest run lib/core/access.test.ts`** → FAIL.
- [ ] **Step 3: Implementar** en `types.ts` y `access.ts`. Comentario en `nivelEnModulo`: por qué null (cerrado por defecto, espejo de `tiene_acceso_inventario()`).
- [ ] **Step 4: El test de cobertura** `permisosConSecciones.test.ts`, al estilo de `lib/core/embedsAmbiguos.test.ts`: recorre `app/` y `lib/` (sin `.claude/worktrees`). En cada `.from("usuario_modulos")` seguido de un `.select("…")` cuyo literal nombra `nivel`, exige que nombre también `secciones`. Si falla, el mensaje dice archivo y línea.
- [ ] **Step 5: Agregar `secciones`** a todos los `select` que señale el test: los `lib/*/auth.ts`, `lib/compras/sesion.ts`, `app/(app)/layout.tsx`, `app/(app)/{mantenimiento,remises,rrhh}/layout.tsx`, `app/(app)/page.tsx`, `app/api/home/resumen/route.ts`, `app/api/asistente/route.ts`, `lib/home/avisosDeUsuario.ts`, `lib/rrhh/turnosDeLaSemana/permisos.ts` y los que aparezcan.
- [ ] **Step 6: `npm test` y `npm run tipos`** → verde.
- [ ] **Step 7: Commit** con los archivos por nombre. `feat(nucleo): un permiso de lectura se puede limitar a secciones`.

### Task 3: El menú

**Files:**
- Modify: `lib/core/nav.ts` (`NavItem`, `ContextoNav`, `puedeVerItem`, hijos de Inventario), `components/Sidebar.tsx`, `app/(app)/layout.tsx`
- Test: `lib/core/nav.test.ts`

**Interfaces:**
- Consumes: `seccionesLimitadas()` (Tarea 2).
- Produces: `NavItem.seccion?: string`. `ContextoNav.secciones: Partial<Record<Modulo, string[]>>`. Prop `secciones` del `Sidebar`.

- [ ] **Step 1: Tests**: con `ctx.secciones = { inventario: ["stock"] }`, de los hijos de Inventario sólo pasa `/inventario/stock` (el Tablero no pasa). El grupo Inventario sí pasa. Sin `secciones` para el módulo, pasan los mismos que hoy.
- [ ] **Step 2: FAIL**, después implementar. En `puedeVerItem`, si `item.modulo` está en `ctx.secciones` y el item no es un grupo con hijos, pasa sólo si `item.seccion` está en la lista. El hijo Stock lleva `seccion: "stock"`.
- [ ] **Step 3:** El layout calcula `seccionesLimitadas(rol, grantsList)` y se lo pasa al `Sidebar`, que lo mete en `ctx`.
- [ ] **Step 4: `npx vitest run lib/core/nav.test.ts`** → PASS. Commit: `feat(nucleo): el menú muestra sólo las secciones del permiso`.

### Task 4: Los avisos

**Files:**
- Modify: `lib/home/avisosDeUsuario.ts:287`, `app/api/home/resumen/route.ts:27`

- [ ] **Step 1:** Las dos usan `modulosConAccesoCompleto()` en vez de `modulosVisibles()`. Un aviso de módulo describe el módulo entero, no la sección.
- [ ] **Step 2:** Si `avisosDeUsuario` tiene test, agregar uno donde un limitado a stock de Inventario no recibe `inv-sin-planilla`. Si no, testear la función pura que filtre por módulo.
- [ ] **Step 3: `npm test`** → verde. Commit: `feat(home): un permiso limitado no recibe los avisos del módulo`.

### Task 5: Inventario — Stock y la raíz

**Files:**
- Modify: `lib/inventario/auth.ts`, `app/(app)/inventario/stock/page.tsx`, `app/(app)/inventario/stock/StockClient.tsx`, `app/api/inventario/articulos/route.ts`, `app/(app)/inventario/page.tsx`

**Interfaces:**
- Produces: `puedeVerStockInventario(supabase, userId): Promise<boolean>` en `lib/inventario/auth.ts`, que lee usuario y grants (con `secciones`) y llama a `puedeVerSeccion(..., "inventario", "stock")`. `nivelInventarioDe` sigue igual (ya devuelve null para el limitado por la Tarea 2).

- [ ] **Step 1:** `stock/page.tsx`: entra si `puedeVerStockInventario`; si no, `redirect("/")`. Pasa `puedeOperar` (como hoy, desde `nivel`) y un `puedePedir={nivel !== null}`. Para el limitado `nivel` es null, así que las dos van en falso.
- [ ] **Step 2:** `StockClient`: con `puedePedir` falso no muestra «Pedir» y no pide `pedidos=1`.
- [ ] **Step 3:** `GET /api/inventario/articulos`: 403 si no `puedeVerStockInventario`. Ignora `pedidos=1` si `nivelInventarioDe` es null. Ojo: este buscador también lo usa el formulario de movimiento. Para quien tiene el módulo entero, el comportamiento queda igual.
- [ ] **Step 4:** `inventario/page.tsx` (tablero): si `nivel` es null pero `puedeVerStockInventario`, `redirect("/inventario/stock")`.
- [ ] **Step 5:** Revisar que el resto de las páginas y rutas de `app/(app)/inventario` y `app/api/inventario` cierren con `nivelInventarioDe`/`tieneAccesoInventario`. Con la Tarea 2 cierran solas, pero hay que confirmarlo leyendo cada una: una que no compruebe nada y confíe sólo en RLS mostraría la pantalla vacía en vez de redirigir. Se agrega el chequeo donde falte.
- [ ] **Step 6:** Ejercitar la operación final contra la base real (memoria «Ejercitar la operación final»), **después** de que el usuario aplique la migración. Darle a un usuario de prueba `secciones: ["stock"]` por PostgREST y, con su sesión, confirmar que `inventario_articulos` devuelve filas y que `inventario_movimientos`, `inventario_destinos` e `inventario_solicitantes` devuelven 0. Si no hay cómo tener su sesión, se informa como no verificado.
- [ ] **Step 7: `npm test`, `npm run tipos`** → verde. Commit: `feat(inventario): Stock se puede dar sola, sin pedir ni mover`.

### Task 6: La pantalla de usuarios y su ruta

**Files:**
- Modify: `app/(app)/administracion/usuarios/UsuariosClient.tsx`, `app/(app)/administracion/usuarios/page.tsx` (el `select` de grants), `app/api/administracion/usuarios/[id]/modulos/route.ts`
- Create: `lib/core/cambioDePermisos.ts`, Test: `lib/core/cambioDePermisos.test.ts`

**Interfaces:**
- Consumes: `SECCIONES` (Tarea 2).
- Produces:
  - `permisosComoTexto(gs: {modulo: string; nivel: string; secciones?: string[] | null}[]): string`. Ordenado, `inventario:lectura[stock]` para el limitado, `"(ninguno)"` si está vacío.
  - `ganoAlgo(antes, despues): boolean`. Verdadero si después hay un módulo que antes no estaba, un nivel mayor (`lectura < edicion < admin`), una sección nueva, o un paso de limitado a entero.

- [ ] **Step 1: Tests de `cambioDePermisos`**:
  - De `inventario:lectura` a `inventario:lectura[stock]` → `ganoAlgo` falso.
  - Al revés → verdadero.
  - De `[stock]` a `[stock, x]` → verdadero.
  - Bajar de `edicion` a `lectura` → falso.
  - Sumar un módulo → verdadero.
  - El texto del limitado es `inventario:lectura[stock]`.
- [ ] **Step 2: FAIL**, implementar, PASS.
- [ ] **Step 3: La ruta:**
  - Valida `secciones`: ausente o null, o un arreglo no vacío de claves que estén en `SECCIONES[modulo]`, y sólo con `nivel === "lectura"`. Si no, 400 con un mensaje en castellano que diga cuál.
  - Inserta `secciones` y lee `antes` con `secciones`.
  - El verbo sale de `ganoAlgo` y el texto de `permisosComoTexto`.
  - Actualizar el docstring del body.
- [ ] **Step 4: La pantalla:**
  - Si el nivel elegido es Lectura y el módulo tiene `SECCIONES`, debajo del desplegable va la casilla «Todo el módulo», marcada por defecto. Desmarcarla muestra las casillas de las secciones.
  - Cambiar el nivel a otro que no sea Lectura borra las secciones.
  - No se guarda si está desmarcado «Todo el módulo» y no hay ninguna sección.
  - El listado dice «Inventario: Lectura (Stock)».
  - Respetar `grid-cols-1 sm:…` y el ancho en un `div` envoltorio (CLAUDE.md).
- [ ] **Step 5: `npm test`, `npm run tipos`, `node scripts/revisar-responsive.mjs`** → sin ROMPE nuevo. Commit: `feat(administracion): elegir las secciones de un permiso de lectura`.

### Task 7: Documentación y cierre

**Files:**
- Modify: `CLAUDE.md` (una fila corta en la tabla, «Permisos por sección», que apunta al spec y nombra la trampa del `select` sin `secciones` y el orden migración → push), `docs/API.md` si describe la ruta de permisos.

- [ ] **Step 1:** Escribir las dos notas. Commit: `docs(nucleo): los permisos por sección`.
- [ ] **Step 2:** `npm test`, `npm run tipos`, `npm run build` (sin dev server levantado), `node scripts/revisar-arbol-commiteado.mjs HEAD`.
- [ ] **Step 3:** **No pushear** hasta que el usuario confirme que corrió la migración. Después, el push según la memoria «Pushear desde un worktree» / «El árbol puede no estar en main». El checkout está en la rama `sincronizaciones-despliegue-canonico` con trabajo ajeno, así que conviene un worktree propio desde `main`.
