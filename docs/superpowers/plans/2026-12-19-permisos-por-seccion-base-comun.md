# Permisos por sección — la base común — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar listo el mecanismo que cualquier módulo usa para limitar un permiso de Lectura a algunas pestañas: el catálogo con rutas, el portón en el proxy y la ruta del pedido al alcance de la función de permisos de cada módulo.

**Architecture:** Una función pura decide si una ruta cae en las secciones de un permiso (`rutaPermitida`) y qué hacer con un pedido (`decidirPorton`). El proxy la aplica en cada pedido dentro de un módulo y además anota la ruta en el encabezado `x-sdg-ruta`, que `rutaDelPedido()` le acerca a quien la necesite. Ningún módulo nuevo ofrece casillas en este plan: eso lo hace el plan de cada módulo, siguiendo la receta del final.

**Tech Stack:** Next.js 16 (`proxy.ts`, `headers()` de `next/headers`), Supabase SSR, vitest.

**Spec:** [docs/superpowers/specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md](../specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md), que sigue a [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md).

## Por qué un plan por partes

El spec es la base común y después trece módulos, y cada módulo tiene un corte que lo frena: su migración la corre una persona, y su catálogo no se publica hasta que esté corrida. Un solo plan quedaría parado doce veces esperando. Por eso éste es sólo la base común, y cada módulo tiene su propio plan, que se escribe con la **receta** del final cuando le toca.

## Global Constraints

- Todo en castellano: nombres, comentarios, mensajes, commits.
- Un pedido de un **permiso limitado** fuera de sus secciones: página → redirige a la primera página de su primera sección; API → 403 con `{ error: "Sin acceso a esta sección" }`.
- `x-sdg-ruta` **lo escribe siempre el proxy**, pisando lo que mande el cliente.
- Prefijo: `p` cubre `ruta` si `ruta === p` o `ruta.startsWith(p + "/")`. `/rrhh/empleados` no cubre `/rrhh/empleados-viejos`. El query no cuenta.
- La raíz de un módulo (`/inventario`, `/api/inventario`) no es de ninguna sección.
- Sin secciones, `nivelEnModulo` se comporta exactamente como hoy.
- `admin_sistema` nunca pasa por el portón.
- Inventario **mantiene su código** (`accesoInventarioDe` y el `puedePedir` de Stock): su `nivel` sin ruta es la pregunta «¿tiene el módulo entero?» y de eso depende no mostrar «Pedir». Sólo cambia la forma de su entrada en el catálogo.
- Nunca `git add -A`. Commits con archivos nombrados.
- Verificación antes de pushear: `npm test`, `npm run tipos`, `NODE_OPTIONS=--max-old-space-size=8192 npm run build`, `node scripts/revisar-arbol-commiteado.mjs HEAD`.

## Review Focus

- Un pedido RSC de navegación del cliente (lleva `RSC: 1` o `?_rsc=`) a una página de otra sección: tiene que redirigir igual que la carga completa. Lo cubre el test de `decidirPorton` porque el proxy decide por `pathname`, que es el mismo en los dos casos.
- Un cliente que manda su propio `x-sdg-ruta`: el proxy lo pisa. Test en la Task 3.
- `rutaDelPedido()` llamada fuera de un pedido (un cron, un script): devuelve `undefined` y no tira. Test en la Task 3.
- Un usuario con permiso limitado y además `admin_sistema`: pasa siempre. Test en la Task 1.
- Una sección cuyo prefijo es el de otra (`/x/a` y `/x/a/b`): la ruta más larga pertenece a las dos y pasa con cualquiera de ellas. Test en la Task 1.

---

### Task 1: El catálogo con rutas y la decisión pura

**Files:**
- Modify: `lib/core/access.ts`
- Test: `lib/core/access.test.ts`

**Interfaces:**
- Produces:
  - `export interface Seccion { clave: string; label: string; paginas: string[]; apis: string[] }`
  - `SECCIONES: Partial<Record<Modulo, Seccion[]>>`, con Inventario así: `{ clave: "stock", label: "Stock", paginas: ["/inventario/stock"], apis: ["/api/inventario/articulos"] }`.
  - `rutaDeModulo(modulo: Modulo): string` → `"/" + modulo.replace(/_/g, "-")`.
  - `moduloDeRuta(ruta: string): Modulo | null`: el módulo cuya `rutaDeModulo` o `"/api" + rutaDeModulo` cubre la ruta (regla del prefijo).
  - `rutaPermitida(modulo: Modulo, secciones: string[], ruta: string): boolean`.
  - `primeraPagina(modulo: Modulo, secciones: string[]): string | null`: la primera `paginas[0]` de la primera sección del catálogo, en orden del catálogo, que esté en `secciones`.
  - `nivelEnModulo(rol, grants, modulo, ruta?: string)`: con un grant limitado devuelve `"lectura"` si `ruta` está y `rutaPermitida`, y null si no.
  - `type Porton = { tipo: "pasa" } | { tipo: "redirigir"; a: string } | { tipo: "prohibido" }`
  - `decidirPorton(rol: Rol | null, grant: UsuarioModulo | null, ruta: string): Porton`.

- [ ] **Step 1: Escribir los tests que fallan** en `lib/core/access.test.ts`, en un `describe("rutas de las secciones")`:

```ts
const limitado = { id: "g", usuario_id: "u", modulo: "inventario", nivel: "lectura", secciones: ["stock"] } as UsuarioModulo;
const entero = { ...limitado, secciones: null };

expect(rutaDeModulo("taller_vial")).toBe("/taller-vial");
expect(moduloDeRuta("/seguridad-higiene/condiciones")).toBe("seguridad_higiene");
expect(moduloDeRuta("/api/inventario/articulos")).toBe("inventario");
expect(moduloDeRuta("/inventariox")).toBeNull();
expect(moduloDeRuta("/agenda")).toBeNull();

expect(rutaPermitida("inventario", ["stock"], "/inventario/stock")).toBe(true);
expect(rutaPermitida("inventario", ["stock"], "/inventario/stock/123")).toBe(true);
expect(rutaPermitida("inventario", ["stock"], "/inventario/stockviejo")).toBe(false);
expect(rutaPermitida("inventario", ["stock"], "/inventario")).toBe(false);
expect(rutaPermitida("inventario", ["stock"], "/api/inventario/articulos")).toBe(true);
expect(rutaPermitida("inventario", ["stock"], "/api/inventario/movimientos")).toBe(false);
expect(rutaPermitida("inventario", ["inexistente"], "/inventario/stock")).toBe(false);

expect(primeraPagina("inventario", ["stock"])).toBe("/inventario/stock");
expect(primeraPagina("inventario", ["inexistente"])).toBeNull();

expect(nivelEnModulo("operario", [limitado], "inventario")).toBeNull();
expect(nivelEnModulo("operario", [limitado], "inventario", "/inventario/stock")).toBe("lectura");
expect(nivelEnModulo("operario", [limitado], "inventario", "/inventario/movimientos")).toBeNull();
expect(nivelEnModulo("operario", [entero], "inventario", "/inventario/movimientos")).toBe("lectura");
expect(nivelEnModulo("admin_sistema", [limitado], "inventario", "/inventario/movimientos")).toBe("admin");

expect(decidirPorton("operario", limitado, "/inventario/movimientos")).toEqual({ tipo: "redirigir", a: "/inventario/stock" });
expect(decidirPorton("operario", limitado, "/inventario")).toEqual({ tipo: "redirigir", a: "/inventario/stock" });
expect(decidirPorton("operario", limitado, "/api/inventario/movimientos")).toEqual({ tipo: "prohibido" });
expect(decidirPorton("operario", limitado, "/inventario/stock")).toEqual({ tipo: "pasa" });
expect(decidirPorton("operario", entero, "/inventario/movimientos")).toEqual({ tipo: "pasa" });
expect(decidirPorton("operario", null, "/inventario/movimientos")).toEqual({ tipo: "pasa" });
expect(decidirPorton("admin_sistema", limitado, "/inventario/movimientos")).toEqual({ tipo: "pasa" });
expect(decidirPorton("operario", { ...limitado, secciones: ["inexistente"] }, "/inventario/movimientos")).toEqual({ tipo: "redirigir", a: "/" });
```

Y uno de prefijos anidados, con un catálogo de prueba: si `rutaPermitida` lee `SECCIONES` directamente, agregá un parámetro opcional `catalogo = SECCIONES` a `rutaPermitida` y a `primeraPagina` para poder pasarle `{ inventario: [{clave:"a",…,paginas:["/inventario/a"]},{clave:"b",…,paginas:["/inventario/a/b"]}] }` y comprobar que `/inventario/a/b/1` pasa con `["a"]` y con `["b"]`.

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/core/access.test.ts`
Expected: FAIL (`rutaDeModulo` no existe).

- [ ] **Step 3: Implementar** en `lib/core/access.ts` las firmas de Interfaces. `decidirPorton`:
  - pasa si `rol === "admin_sistema"`, si no hay grant, o si el grant no tiene secciones;
  - pasa si `rutaPermitida(grant.modulo, grant.secciones, ruta)`;
  - si la ruta empieza con `/api/` → prohibido;
  - si no → redirige a `primeraPagina(...) ?? "/"`.

  Actualizá el comentario de `nivelEnModulo` (hoy dice que un grant limitado devuelve siempre null).

- [ ] **Step 4: Correr los tests de núcleo y los tipos**

Run: `npx vitest run lib/core && npm run tipos`
Expected: PASS. `UsuariosClient.tsx` y `cambioDePermisos.ts` sólo leen `clave` y `label`, así que siguen compilando.

- [ ] **Step 5: Commit**

```bash
git add lib/core/access.ts lib/core/access.test.ts
git commit -m "feat(nucleo): las secciones dicen qué rutas cubren"
```

---

### Task 2: El menú y el catálogo dicen lo mismo

**Files:**
- Test: `lib/core/nav.test.ts`

**Interfaces:**
- Consumes: `NAV`, `SECCIONES`, `rutaPermitida`.

- [ ] **Step 1: Escribir el test** `describe("el menú y el catálogo de secciones")`. Recorre `NAV` de forma recursiva y, para cada módulo con entrada en `SECCIONES`, exige que:
  1. toda hoja (item sin `children`) con `modulo` igual a ese módulo y `href` distinto de `rutaDeModulo(modulo)` tenga `seccion`;
  2. toda `seccion` de una hoja exista en `SECCIONES[modulo]`;
  3. `rutaPermitida(modulo, [hoja.seccion], hoja.href.split("?")[0])` sea `true`.

  El mensaje de cada fallo nombra la hoja por `label` y `href`.

- [ ] **Step 2: Correrlo**

Run: `npx vitest run lib/core/nav.test.ts`
Expected: FAIL en la regla 1, por las hojas de Inventario sin `seccion` (Tablero se excluye por la regla de la raíz; Para reponer, Cargar movimiento, Movimientos, Artículos, La lista del pañol y Reservas de Taller Vial no).

- [ ] **Step 3: Resolver la regla 1 para Inventario.** Una hoja sin sección **queda afuera para el limitado**, que es lo correcto, así que la regla no es «toda hoja tiene sección» sino «toda hoja está declarada». Agregá a `NavItem` `sinSeccion?: true`, con el comentario: «la hoja no se ofrece como sección; un permiso limitado no la ve». Marcá con eso las seis hojas de Inventario, y hacé que la regla 1 acepte `seccion` **o** `sinSeccion`. Así, el día que un módulo entra al catálogo, el test obliga a decidir cada pestaña.

- [ ] **Step 4: Correr los tests**

Run: `npx vitest run lib/core && npm run tipos`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/core/nav.ts lib/core/nav.test.ts
git commit -m "test(nucleo): toda pestaña de un módulo con secciones está declarada"
```

---

### Task 3: El portón en el proxy y la ruta del pedido

**Files:**
- Modify: `lib/supabase/middleware.ts`
- Create: `lib/core/rutaDelPedido.ts`, `lib/core/rutaDelPedido.test.ts`
- Create: `lib/supabase/porton.ts`, `lib/supabase/porton.test.ts`
- Modify: `app/(app)/inventario/page.tsx` (sale el redirect a mano: lo hace el portón)

**Interfaces:**
- Consumes: `moduloDeRuta`, `decidirPorton` (Task 1).
- Produces:
  - `export const ENCABEZADO_RUTA = "x-sdg-ruta"` en `lib/core/rutaDelPedido.ts`.
  - `export async function rutaDelPedido(): Promise<string | undefined>`: lee `headers().get(ENCABEZADO_RUTA)` y devuelve `undefined` si no hay o si `headers()` tira (fuera de un pedido).
  - `export function encabezadosConRuta(request: NextRequest): Headers` en `lib/supabase/porton.ts`: copia los encabezados del pedido y pone `x-sdg-ruta = request.nextUrl.pathname`.
  - `export function respuestaDelPorton(request: NextRequest, porton: Porton): NextResponse | null`: `null` para pasa, `NextResponse.redirect` a `porton.a` (misma origin) para redirigir, `NextResponse.json({ error: "Sin acceso a esta sección" }, { status: 403 })` para prohibido.

- [ ] **Step 1: Tests que fallan.**
  - `rutaDelPedido.test.ts`: con `vi.mock("next/headers", …)` que devuelve un `Headers` con `x-sdg-ruta: /rrhh/x` → `"/rrhh/x"`; sin el encabezado → `undefined`; con `headers` que tira → `undefined`.
  - `porton.test.ts`:
    - con `new NextRequest("https://h/inventario/stock", { headers: { "x-sdg-ruta": "/trucho" } })`, `encabezadosConRuta(req).get("x-sdg-ruta")` es `"/inventario/stock"`;
    - `respuestaDelPorton(req, { tipo: "redirigir", a: "/inventario/stock" })` tiene status 307 y `location` `https://h/inventario/stock`;
    - para prohibido, status 403 y el cuerpo exacto;
    - para pasa, `null`.

- [ ] **Step 2: Correrlos**

Run: `npx vitest run lib/core/rutaDelPedido.test.ts lib/supabase/porton.test.ts`
Expected: FAIL (los módulos no existen).

- [ ] **Step 3: Implementar** los dos archivos. Después, en `updateSession`:
  - armar los encabezados una vez con `encabezadosConRuta(request)` y usarlos en **los dos** `NextResponse.next(...)`, el inicial y el de `setAll`, como `NextResponse.next({ request: { headers } })`. Las cookies que `setAll` escribe en `request.cookies` tienen que seguir llegando: después de `request.cookies.set` volvé a armar los encabezados desde el `request`.
  - Después del chequeo de sesión, si hay `user` y `moduloDeRuta(path)` no es null:
    - leer `usuario_modulos` (`modulo, nivel, secciones`) de ese usuario y ese módulo con `.maybeSingle()`;
    - sólo si ese grant tiene `secciones` no vacías, leer `usuarios.rol`;
    - aplicar `decidirPorton` y devolver `respuestaDelPorton` si no es `null`.
  - Un error de la base al leer el grant **no abre**: se trata como pasa sólo si no hubo error. Ante un error, una página redirige a `/` y una API devuelve 503 con `{ error: "No se pudo comprobar el permiso" }`. Dejalo escrito en un comentario: el portón es la única defensa de las pantallas sin guarda propia.

- [ ] **Step 4: Sacar el redirect de `app/(app)/inventario/page.tsx`** (`if (!nivel) redirect(puedeVerStock ? … )`) y reemplazarlo por `if (!nivel) redirect("/")`, con un comentario que diga que el limitado ya no llega acá porque el portón lo manda a Stock.

- [ ] **Step 5: Verificar**

Run: `npx vitest run lib/core lib/supabase && npm run tipos`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/core/rutaDelPedido.ts lib/core/rutaDelPedido.test.ts lib/supabase/porton.ts lib/supabase/porton.test.ts lib/supabase/middleware.ts "app/(app)/inventario/page.tsx"
git commit -m "feat(nucleo): el proxy no deja salir de sus secciones a un permiso limitado"
```

---

### Task 4: Verificar de punta a punta y documentar

**Files:**
- Modify: `CLAUDE.md` (la fila «Permisos por sección»)
- Modify: `docs/superpowers/specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md` (estado: base común hecha)

- [ ] **Step 1: La suite y el build**

Run: `npm test`, `npm run tipos`, `NODE_OPTIONS=--max-old-space-size=8192 npm run build`, `node scripts/revisar-arbol-commiteado.mjs HEAD`.
Expected: todo en verde, salvo fallas que el `git status` muestre como de otra sesión.

- [ ] **Step 2: Punta a punta con un usuario limitado.** **Necesita el OK del usuario** (crear un usuario o tocar permisos en producción). Sin el OK, se anota como no verificado y se sigue. Con el OK, en `npm run dev` o en producción, con un usuario que tenga Inventario en Lectura limitado a Stock:
  - `/inventario/movimientos` → termina en `/inventario/stock`;
  - un clic en el menú hacia otra pantalla de Inventario no es posible (no aparece);
  - `fetch("/api/inventario/movimientos")` desde la consola → 403 con el cuerpo exacto;
  - `/inventario/stock` carga y busca, sin «Pedir».

- [ ] **Step 3: Documentar.** En la fila de `CLAUDE.md`: el portón vive en el proxy (`lib/supabase/porton.ts` + `decidirPorton`); un módulo entra al catálogo por su plan, con la receta de este plan; y una pestaña nueva de un módulo con catálogo no compila el test del menú hasta que se declare con `seccion` o `sinSeccion`.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/superpowers/specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md
git commit -m "docs(nucleo): la base común de los permisos por sección"
```

---

## La receta para cada módulo (no es una tarea de este plan)

Cada módulo tiene su propio plan, `docs/superpowers/plans/AAAA-MM-DD-permisos-por-seccion-<modulo>.md`, con estas tareas:

1. **Relevamiento** (sin código). Para cada hoja del menú del módulo:
   - qué páginas y qué APIs usa (siguiendo sus `fetch`);
   - qué tablas y vistas leen, incluidos los embeds, y con qué cliente (normal o admin);
   - qué acciones muestra a cualquiera con el módulo (como el «Pedir» de Stock);
   - **qué APIs del módulo se llaman desde afuera del módulo**: `grep` de `/api/<modulo>/` en `app/` y `components/`, excluyendo `app/(app)/<modulo>` y `app/api/<modulo>`.

   **Esas APIs quedan abiertas**: es lo que exige la decisión del usuario del 18/12/2026 —pedir desde Mis pedidos queda abierto para el limitado—, y la forma (`APIS_ABIERTAS`) es del diseñador. El portón no tiene noción de una API de módulo que deba seguir abierta a quien no tiene el módulo, y las páginas transversales las llaman: `/mis-pedidos`, vía `NuevoRequerimientoModal`, usa `/api/compras/requerimientos`, `/api/compras/mi-area`, `/api/compras/ubicaciones`, `/api/compras/requerimientos/reutilizar` y `/api/mantenimiento/equipos-y-sectores`; `/disponibilidad` usa `/api/rrhh/ausencias`; `/mis-avisos`, `/api/mantenimiento/avisos/trabajo`; `/mi-remis`, `/api/remises/mi-remis`; `/turnos-semanales`, `/api/rrhh/turnos-semanales/*`; y hay componentes que llaman `/api/rrhh/fichadas` y `/api/rrhh/jornadas`. Sin esto, en cuanto Compras o Mantenimiento tenga catálogo, un usuario limitado recibiría un 403 al crear un requerimiento desde `/mis-pedidos`. Esas APIs se declaran en una lista por módulo, `APIS_ABIERTAS: Partial<Record<Modulo, string[]>>` (prefijos), en `lib/core/access.ts`, que `decidirPorton` deja pasar. **Cada una tiene que tener ya su propio chequeo de permiso**, porque el portón deja de protegerla. La lista la agrega el primer plan de módulo que la necesite, no este.

   Sale una tabla sección → páginas, APIs, tablas, acciones a esconder. Las hojas que no se ofrecen se marcan `sinSeccion`.
2. **Migración**:
   - la función de acceso del módulo excluye `secciones is not null`;
   - cada tabla de la tabla anterior suma `or (select tiene_seccion('<modulo>','<clave>'))` a su policy de SELECT;
   - el encabezado lleva la tabla del relevamiento.

   **Corte: la corre el usuario.**
3. **Código**:
   - `lib/<modulo>/auth.ts` y todo lo que llame a `nivelEnModulo` para ese módulo (layouts, `lib/compras/sesion.ts`, `lib/remises/route-utils.ts`…) pasan `await rutaDelPedido()`;
   - las acciones relevadas se esconden con una pregunta «¿tiene el módulo entero?», que es `nivelEnModulo` **sin** ruta;
   - `HiloDeMensajes` no se monta para el limitado;
   - un layout no se vuelve a renderizar en una navegación blanda dentro de su segmento, así que `rutaDelPedido()` en un layout es la ruta del primer render: **nunca armar ahí una decisión por sección**; el portón del proxy es el que decide.
4. **Catálogo**: la entrada del módulo en `SECCIONES` y las `seccion`/`sinSeccion` del menú. **Va después de que el usuario confirme la migración**, y es lo que hace aparecer las casillas.
5. **Punta a punta** con un usuario limitado de prueba, con el OK del usuario.
