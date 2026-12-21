# Permisos por sección — Compras (sólo pantallas) — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que en Administración → Usuarios se pueda limitar la Lectura de Compras a algunas de sus pestañas, cortando pantallas, APIs y botones, sin tocar la base.

**Architecture:**
- Es el primer módulo que sigue la receta de la base común (`docs/superpowers/plans/2026-12-19-permisos-por-seccion-base-comun.md`).
- Agrega `APIS_ABIERTAS`, una lista **de rutas exactas** que el portón deja pasar, para que Mis pedidos siga andando.
- La función de permisos de Compras recibe la ruta del pedido.
- Un limitado no aprueba, no elige presupuesto, no contesta consultas, no ve el hilo y no consulta Odoo.
- La entrada en `SECCIONES` hace aparecer las casillas.

**Tech Stack:** Next.js 16, Supabase, vitest.

**Spec:**
- [docs/superpowers/specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md](../specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md).
- Relevamiento, con `archivo:línea` de todo lo que sigue: [docs/superpowers/specs/2026-12-21-permisos-por-seccion-compras-relevamiento.md](../specs/2026-12-21-permisos-por-seccion-compras-relevamiento.md).

## Por qué sin migración (decidido por el usuario el 21/12/2026)

Casi todas las tablas de Compras tienen el SELECT en `using (true)` desde la 018: cualquiera con sesión las lee, tenga o no el módulo. Una sección de Compras, entonces, **corta pantallas y APIs, no datos**. Un limitado no queda peor que alguien sin Compras. Cerrar los datos de Compras es otro proyecto.

No se toca `tiene_acceso_compras()`. Por eso un limitado sigue leyendo `compras_ajustes`, y el umbral de monto alto no se cae en silencio a 1.500.000.

## Global Constraints

- Todo en castellano. Nunca `git add -A`.
- `APIS_ABIERTAS` compara **por igualdad exacta**, no por prefijo. Un prefijo abriría el subárbol: `/api/compras/requerimientos` abriría también `/[id]`, que aprueba.
- Las secciones de Compras son: `tablero`, `requerimientos`, `comparativas`, `consultas`, `proveedores` y `ubicaciones`. Etiquetas: «Tablero», «Requerimientos», «Comparativas», «Consultas de repuestos», «Proveedores», «Ubicaciones».
- `sinSeccion`: Seguimiento, Aprobaciones, Para aprobar y Configuración. Gráficos es la raíz y queda excluida por la regla.
- Un limitado en Compras **no**:
  - aprueba ni deniega;
  - marca monto alto;
  - elige presupuesto;
  - contesta una consulta;
  - ve el hilo de mensajes;
  - consulta la orden en Odoo (estado y PDF).

  Sí puede crear un requerimiento, como cualquier usuario activo (018).
- Verificación: `npm test`, `npm run tipos`, `NODE_OPTIONS=--max-old-space-size=8192 npm run build` y `node scripts/revisar-arbol-commiteado.mjs HEAD`.

## Review Focus

- **Un aprobador de `compras_aprobadores` con Compras limitado.** No ve el bloque de aprobación en el detalle, y el PATCH de `requerimientos/[id]` con `estado_aprobacion` le devuelve 403. Test en la Task 2.
- **El asignado de una compra con Compras limitado.** No ve «Elegir», y `cotizaciones/[id]/elegir` le devuelve 403. Test en la Task 2.
- **Un usuario sin secciones.** No cambia nada: aprueba, contesta y ve el hilo como hoy. Test en la Task 2.
- **`/api/compras/requerimientos/123` para un limitado.** No pasa por `APIS_ABIERTAS`, aunque `/api/compras/requerimientos` sí. Test en la Task 1.
- **Un limitado a Tablero o Comparativas que hace clic en un pedido.** El portón lo manda a su primera sección. Es aceptado y queda escrito en el catálogo: esas pestañas son útiles sobre todo junto con «requerimientos».

---

### Task 1: Las APIs abiertas del portón

**Files:**
- Modify: `lib/core/access.ts`
- Test: `lib/core/access.test.ts`

**Interfaces:**
- Produces:
  - `export const APIS_ABIERTAS: Partial<Record<Modulo, string[]>>`
  - `decidirPorton(rol, grant, ruta, abiertas = APIS_ABIERTAS)`, que pasa si `abiertas[grant.modulo]?.includes(ruta)`.

- [ ] **Step 1: Test que falla.** Con `abiertas = { inventario: ["/api/inventario/abierta"] }`:

```ts
expect(decidirPorton("operario", limitado, "/api/inventario/abierta", abiertas)).toEqual({ tipo: "pasa" });
expect(decidirPorton("operario", limitado, "/api/inventario/abierta/1", abiertas)).toEqual({ tipo: "prohibido" });
expect(decidirPorton("operario", limitado, "/api/inventario/abiertax", abiertas)).toEqual({ tipo: "prohibido" });
```

  Más un test sobre el valor real, para ver que no se cuele un subárbol:

```ts
expect(APIS_ABIERTAS.compras).toEqual([
  "/api/compras/requerimientos",
  "/api/compras/requerimientos/reutilizar",
  "/api/compras/mi-area",
  "/api/compras/ubicaciones",
  "/api/compras/mis-pedidos/reporte",
]);
```

- [ ] **Step 2: Correrlo.** `npx vitest run lib/core/access.test.ts` → FAIL.

- [ ] **Step 3: Implementar.** El comentario de `APIS_ABIERTAS` dice tres cosas:
  - son rutas que pantallas de fuera del módulo llaman, sobre todo `NuevoRequerimientoModal` desde Mis pedidos (decisión del usuario del 18/12/2026);
  - van exactas porque un prefijo abre el subárbol;
  - cada una tiene que tener su propio chequeo, porque el portón deja de cubrirla.

- [ ] **Step 4: Verificar.** `npx vitest run lib/core && npm run tipos` → PASS.

- [ ] **Step 5: Commit.** Archivos: `lib/core/access.ts` y `lib/core/access.test.ts`. Mensaje: `feat(nucleo): el portón deja pasar las APIs que Mis pedidos necesita`.

---

### Task 2: Los permisos de Compras saben de la ruta y del limitado

**Files:**
- Modify: `lib/compras/auth.ts`, `lib/compras/sesion.ts`
- Modify: `app/api/compras/consultas/route.ts` (el POST)
- Modify: `app/api/compras/cotizaciones/[id]/elegir/route.ts`
- Modify: `app/api/compras/requerimientos/[id]/route.ts` (el camino de aprobar, si no lo cubre `permisosComprasDe`)
- Test: `lib/compras/auth.test.ts` (crear si no existe)

**Interfaces:**
- Consumes: `rutaDelPedido()` (`lib/core/rutaDelPedido.ts`) y `nivelEnModulo(rol, grants, modulo, ruta?)`.
- Produces:
  - `export function comprasLimitado(rol: Rol, grants: UsuarioModulo[]): boolean`. Es pura: `rol !== "admin_sistema"` y el grant de compras tiene `secciones` no vacías.
  - `PermisosCompras` suma `limitado: boolean`. Con `limitado`, `puedeAprobar` y `puedeAprobarOS` son `false`, aunque esté en la lista.
  - `nivelComprasDe` y `permisosComprasActuales` pasan `await rutaDelPedido()` a `nivelEnModulo`.
  - `puedeAprobarCompras(supabase, userId)` devuelve `false` si el usuario es `comprasLimitado`.
  - `export async function tieneComprasEntero(supabase, userId): Promise<boolean>`: `nivelEnModulo` **sin** ruta `!== null`.

- [ ] **Step 1: Tests que fallan**, en `lib/compras/auth.test.ts`:
  - `comprasLimitado("operario", [grant compras con ["requerimientos"]])` → true;
  - con `secciones: null` → false;
  - sin grant de compras → false;
  - `admin_sistema` con un grant limitado → false.

  Y, si `permisosComprasActuales` y `permisosComprasDe` arman el resultado en un paso puro, extraelo como `export function armarPermisosCompras(nivel, limitado, enLista, enListaOS): PermisosCompras` y testealo:
  - `armarPermisosCompras("lectura", true, true, true)` → `puedeAprobar: false`, `puedeAprobarOS: false`, `limitado: true`, `tieneAcceso: true`;
  - `armarPermisosCompras("lectura", false, true, false)` → `puedeAprobar: true`.

  Las dos copias (`auth.ts` y `sesion.ts`) usan esa función, que es la única regla.

- [ ] **Step 2: Correrlos.** `npx vitest run lib/compras/auth.test.ts` → FAIL.

- [ ] **Step 3: Implementar.**
  - **POST de `consultas`:** pasa a `tieneComprasEntero`, con 403 `{ error: "Contestar una consulta pide el módulo Compras entero" }`. El GET sigue con `tieneAccesoCompras`.
  - **`elegir`:** además de lo que pide hoy, 403 si el usuario es `comprasLimitado`.
  - **PATCH de `requerimientos/[id]`:** si aprueba, deniega o marca monto alto por la lista, se apoya en `permisosComprasDe`, que con `limitado` ya da `puedeAprobar: false`. Comprobá leyendo la ruta que no haya otra puerta. Si la hay, cerrala con `comprasLimitado`.

- [ ] **Step 4: Verificar.** `npx vitest run lib/compras lib/core && npm run tipos` → PASS.

- [ ] **Step 5: Commit.** Mensaje: `feat(compras): un permiso limitado no aprueba, no elige ni contesta`.

---

### Task 3: Las pantallas y el catálogo

**Files:**
- Modify: `app/(app)/compras/requerimientos/[id]/page.tsx` y `RequerimientoDetalle.tsx`
- Modify: `app/(app)/compras/consultas/ConsultasClient.tsx` y su `page.tsx`
- Modify: `lib/core/access.ts` (`SECCIONES.compras`)
- Modify: `lib/core/nav.ts` (`seccion` o `sinSeccion` en las hojas de Compras)
- Modify: `CLAUDE.md` (la fila de Permisos por sección)

**Interfaces:**
- Consumes: `PermisosCompras.limitado` (Task 2).

- [ ] **Step 1: El detalle.**
  - `esAsignado` pasa a ser `requerimiento.compra_asignada_a === user.id && !permisos.limitado`.
  - `RequerimientoDetalle` recibe `limitado` y, con `limitado`:
    - no monta `HiloDeMensajes`;
    - no monta `OrdenEnOdoo`, sino una línea: «La orden en Odoo no se muestra con un permiso limitado a secciones.»

- [ ] **Step 2: Consultas.** La página pasa `puedeContestar = !permisos.limitado`, y «Contestar» sólo se muestra con eso.

- [ ] **Step 3: El catálogo.** `SECCIONES.compras`:

| clave | label | paginas | apis |
|---|---|---|---|
| tablero | Tablero | `["/compras/tablero"]` | `[]` |
| requerimientos | Requerimientos | `["/compras/requerimientos"]` | `[]` |
| comparativas | Comparativas | `["/compras/comparativas"]` | `[]` |
| consultas | Consultas de repuestos | `["/compras/consultas"]` | `["/api/compras/consultas"]` |
| proveedores | Proveedores | `["/compras/proveedores"]` | `[]` |
| ubicaciones | Ubicaciones | `["/compras/ubicaciones"]` | `[]` |

  En el menú, cada hoja lleva su `seccion`. Seguimiento, Aprobaciones, Para aprobar y Configuración llevan `sinSeccion`.

  Un comentario en la entrada dice tres cosas:
  - es sólo de pantallas, porque los datos de Compras son `using (true)`;
  - las APIs de escritura no se listan, porque piden edición;
  - Tablero y Comparativas enlazan al detalle de un pedido, que es de «requerimientos».

- [ ] **Step 4: Verificar.** `npx vitest run lib/core lib/compras && npm run tipos` → PASS. El test del menú (Task 2 de la base común) tiene que pasar con las hojas de Compras declaradas.

- [ ] **Step 5: Documentar.** En la fila de `CLAUDE.md`:
  - Compras tiene secciones **sólo de pantallas**, por decisión del usuario del 21/12/2026, y el motivo;
  - `APIS_ABIERTAS` es exacta;
  - un limitado no aprueba, no elige, no contesta, ni ve el hilo o la orden en Odoo.

- [ ] **Step 6: Commit.** Mensaje: `feat(compras): las pestañas de Compras se pueden dar por separado`.

---

### Task 4: Verificar

- [ ] **Step 1:** `npm test`, `npm run tipos`, el build y `revisar-arbol-commiteado HEAD`, uno después del otro. Todo en verde.
- [ ] **Step 2:** La prueba de punta a punta con un usuario limitado **queda pendiente del OK del usuario**, igual que en la base común.
