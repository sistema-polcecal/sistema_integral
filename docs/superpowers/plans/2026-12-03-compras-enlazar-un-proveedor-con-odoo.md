# Compras — enlazar un proveedor con Odoo · Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `/compras/proveedores` muestre el enlace a Odoo de cada proveedor, que un admin pueda disparar el cruce masivo que hoy no tiene pantalla, y que pueda enlazar a mano los que no se derivan del CUIT.

**Architecture:** Dos fases. La A no necesita migración: lee `proveedores_odoo` en la página y agrega un botón de dos pasos que llama a las rutas de cruce que ya existen. La B agrega el enlace a mano, y **depende de una migración que corre el usuario**. Toda la lógica que decide algo vive en módulos puros de `lib/compras/` con tests de vitest; las rutas y las pantallas no tienen tests en este repo.

**Tech Stack:** Next.js 16 (App Router), Supabase/PostgREST, Odoo por JSON-RPC, vitest, Tailwind v4.

**Spec:** [docs/superpowers/specs/2026-12-03-compras-enlazar-un-proveedor-con-odoo-design.md](../specs/2026-12-03-compras-enlazar-un-proveedor-con-odoo-design.md)

## Global Constraints

- **Todo en castellano**: nombres, comentarios, mensajes de pantalla y de commit.
- **Nunca `git add -A`.** Agregar sólo los archivos tocados, por nombre. Puede haber otra sesión en el mismo árbol.
- **Ninguna ruta de este plan escribe en Odoo.** El `res.partner` lo crea la generación de la orden de compra, y eso no se toca.
- **Nada enlaza por nombre parecido.** Ninguna lista de candidatos viene preseleccionada ni ordenada por parecido.
- Un desplegable se escribe `<Select>`, no `<select>`.
- Una grilla de tres columnas lleva breakpoint: `grid-cols-1 sm:grid-cols-3`.
- Un ancho va en un `div` que envuelva al campo, nunca en el `className` del `input` (`.input` declara `width: 100%` fuera de capa y le gana a `w-*`).
- Leer cualquier tabla que pueda crecer con `traerTodo()` de `lib/core/paginado.ts`: PostgREST corta en 1000 filas y no avisa.
- Permiso de las pantallas y rutas nuevas: **admin del núcleo** (`esAdminDelNucleo(rol)` en el cliente, `es_admin_check` en la ruta).
- **Las tareas 5 a 11 están bloqueadas** hasta que el usuario aplique la migración de la tarea 5. Nombrar la columna nueva en un `select()` antes de eso rompe lo que ya andaba.

## Review Focus

Cinco cosas que el diseño implica, que ninguna tarea testearía por su cuenta, y que le van a morder a una persona. Cada una tiene su test agregado a la tarea que es dueña del código:

1. **Odoo caído o sin credenciales**: `/compras/proveedores` tiene que cargar entera, con los enlaces que están guardados y el botón diciendo qué contestó Odoo, sin traducir. → Tarea 2.
2. **Una fila de enlace de una empresa que el padrón ya no tiene activa**: el indicador no puede romper ni inventar una empresa. → Tarea 1.
3. **Un CUIT tipeado con guiones en el buscador de candidatos**: tiene que encontrar igual, que es para lo que existe `dominioPorCuit()`. → Tarea 7.
4. **Dos personas enlazando el mismo partner a dos proveedores**: el segundo recibe 23505 y tiene que leerse como «ya es de X», no como un error crudo. → Tarea 8.
5. **Desenlazar algo que otro ya desenlazó**: el `DELETE` no encuentra fila y no puede escribir una fila de auditoría que diga que cambió algo. → Tarea 8.

---

## Mapa de archivos

| Archivo | Responsabilidad |
|---|---|
| `lib/compras/enlacesDeOdoo.ts` *(nuevo)* | Puro: de las filas de `proveedores_odoo` al estado por proveedor y empresa, y el filtro «sin enlace». |
| `lib/compras/enlaceAMano.ts` *(nuevo)* | Puro: a qué empresas va el enlace, qué frena y qué avisa, si se copia el CUIT, y el evento de auditoría. |
| `app/(app)/compras/proveedores/page.tsx` | Suma la lectura de `proveedores_odoo` y las pasa al cliente. |
| `app/(app)/compras/proveedores/ProveedoresClient.tsx` | Indicador por fila, filtro nuevo, botón del cruce, botón «Enlazar con Odoo». |
| `app/(app)/compras/proveedores/EnlazarConOdoo.tsx` *(nuevo)* | El modal del enlace a mano. Sale del cliente porque es una pantalla entera. |
| `app/api/compras/proveedores/[id]/odoo/route.ts` *(nuevo)* | `GET` candidatos, `POST` enlazar, `DELETE` desenlazar. |
| `app/api/odoo/proveedores/enlazar/route.ts` | Aprende a no pisar lo hecho a mano y a sobrevivir un 23505. |
| `supabase/migrations/<ts>_proveedores_odoo_dice_si_lo_enlazo_una_persona.sql` *(nuevo)* | La columna marca. |
| `scripts/comprobar-enlaces-de-odoo.mts` | Cuarto estado: «hecha a mano». |

---

# FASE A — sin migración, se puede desplegar sola

### Task 1: El estado del enlace, puro

**Files:**
- Create: `lib/compras/enlacesDeOdoo.ts`
- Test: `lib/compras/enlacesDeOdoo.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  ```ts
  export interface FilaDeEnlaceOdoo {
    proveedor_id: string;
    empresa_id: string;
    odoo_partner_id: number;
    cuit: string | null;
  }
  export interface EnlaceDeEmpresa {
    empresaId: string;
    nombre: string;
    odooPartnerId: number;
    cuit: string | null;
  }
  /** proveedor_id → los enlaces que tiene, uno por empresa, en el orden de `empresas`. */
  export function enlacesPorProveedor(
    filas: FilaDeEnlaceOdoo[],
    empresas: { id: string; nombre: string }[]
  ): Record<string, EnlaceDeEmpresa[]>;
  /** «Sin enlace» es cero filas. Nunca «le falta una empresa»: ver el spec. */
  export function sinEnlace(enlaces: EnlaceDeEmpresa[] | undefined): boolean;
  ```

- [ ] **Step 1: Write the failing tests**

```ts
describe("enlacesPorProveedor", () => {
  it("agrupa por proveedor y nombra la empresa", () => { /* 2 filas de 2 proveedores → nombres POLCECAL/POLYSAN */ });
  it("devuelve los dos enlaces del proveedor que está en las dos empresas", () => { /* largo 2 */ });
  it("saltea la fila de una empresa que no está en la lista, sin romper", () => {
    // Review Focus 2: una empresa dada de baja. El proveedor queda con los
    // enlaces que sí se pueden nombrar, y nunca con `nombre: undefined`.
  });
  it("no inventa una entrada para un proveedor sin filas", () => { /* la clave no existe */ });
});
describe("sinEnlace", () => {
  it("es true con undefined y con lista vacía", () => {});
  it("es false con un solo enlace, aunque el proveedor pudiera tener dos", () => {
    // La decisión del spec: con 39 proveedores de una sola fila y sin empresa
    // declarada, el sistema no sabe si está completo. No lo adivina.
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/enlacesDeOdoo.test.ts`
Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Implement the two functions in `lib/compras/enlacesDeOdoo.ts`**

El encabezado del archivo explica por qué «sin enlace» es cero filas y no «le falta una empresa», con el número: 39 de los 130 enlazados tienen una sola fila y ninguno declara empresa.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/enlacesDeOdoo.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/enlacesDeOdoo.ts lib/compras/enlacesDeOdoo.test.ts
git commit -m "feat(compras): el estado del enlace a Odoo de cada proveedor"
```

---

### Task 2: La página lee los enlaces

**Files:**
- Modify: `app/(app)/compras/proveedores/page.tsx`

**Interfaces:**
- Consumes: `enlacesPorProveedor()` de la tarea 1.
- Produces: dos props nuevas de `ProveedoresClient`, y una columna más en una que ya existe:
  ```ts
  enlacesOdoo: Record<string, EnlaceDeEmpresa[]>;
  puedeEnlazar: boolean;   // esAdminDelNucleo(quien?.rol), el mismo que puedeFusionar
  // `empresas` pasa a traer odoo_company_id: sin él el modal de la tarea 9 no
  // puede llamar a frenoDelCandidato(), que razona en ids de `res.company`.
  empresas: { id: string; nombre: string; odoo_company_id: number | null }[];
  ```

- [ ] **Step 1: Leer `proveedores_odoo` con `traerTodo()`**

Se suma al `Promise.all` que ya arma `estadisticas` y `empresas`. Columnas: `proveedor_id, empresa_id, odoo_partner_id, cuit`. Sin embed: la tabla tiene un solo camino a `proveedores`, pero el embed no hace falta y un `select()` que no se necesita es una fuente de 300 que nadie ve.

- [ ] **Step 2: Pasar `enlacesOdoo`, `puedeEnlazar` y la empresa con su `odoo_company_id`**

El `select` de `empresas` suma `odoo_company_id`. `ProveedoresClient` ya recibe `empresas`; se le ensancha el tipo.

`puedeEnlazar` sale del mismo `esAdminDelNucleo(quien?.rol)` que ya alimenta `puedeFusionar`; no se lee el rol dos veces.

- [ ] **Step 3: Verificar que la página no depende de Odoo**

Review Focus 1: esta tarea **no habla con Odoo**. Confirmar leyendo el archivo que no hay ningún import de `lib/odoo/` en `page.tsx`. Un Odoo caído no puede impedir ver los enlaces ya guardados — Odoo recién aparece en la tarea 4, detrás de un botón.

- [ ] **Step 4: Compilar**

Run: `npm run tipos`
Expected: sin errores en los archivos tocados.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/compras/proveedores/page.tsx"
git commit -m "feat(compras): la pantalla de proveedores trae los enlaces a Odoo"
```

---

### Task 3: La fila dice si está enlazado, y se puede filtrar

**Files:**
- Modify: `app/(app)/compras/proveedores/ProveedoresClient.tsx`

**Interfaces:**
- Consumes: `enlacesOdoo`, `puedeEnlazar` (tarea 2); `sinEnlace()` (tarea 1).
- Produces: nada que otra tarea consuma.

- [ ] **Step 1: Indicador en la fila**

Junto al nombre, una marca de dos estados. Enlazado: las empresas que tiene. Sin enlace: «sin Odoo», apagado y sin alarma — son 203 de 333 y un rojo ahí convierte la pantalla en una pared.

- [ ] **Step 2: El detalle en la fila desplegada**

Por empresa: `odoo_partner_id` y el CUIT con el que se enlazó (la columna `cuit` existe justamente para contestar «qué se usó»).

- [ ] **Step 3: El filtro «sin enlace a Odoo»**

Un `<Select>` nuevo al lado de los de empresa y orden, con tres opciones: todos / enlazados / sin enlace. Se aplica dentro del `useMemo` de `filas` que ya existe, después del filtro de empresa.

- [ ] **Step 4: Revisar el responsive**

Run: `node scripts/revisar-responsive.mjs`
Expected: ROMPE 0. Hay un filtro más en esa barra: si quedó en tres columnas, va `grid-cols-1 sm:grid-cols-3`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/compras/proveedores/ProveedoresClient.tsx"
git commit -m "feat(compras): la lista de proveedores muestra y filtra el enlace a Odoo"
```

---

### Task 4: El botón del cruce masivo

**Files:**
- Modify: `app/(app)/compras/proveedores/ProveedoresClient.tsx`

**Interfaces:**
- Consumes: `GET /api/odoo/proveedores/preview` y `POST /api/odoo/proveedores/enlazar`, las dos **sin tocarlas**. Formas de respuesta en el spec.
- Produces: nada.

- [ ] **Step 1: Botón «Buscar enlaces en Odoo», sólo si `puedeEnlazar`**

Abre un `Modal`. Paso 1: llama al `preview` y muestra el ensayo — cuántos enlazarían, cuántos en las dos empresas, cuántos quedarían afuera y por qué motivo (`sin cuit` / `cuit invalido` / `no esta en odoo`), en castellano. **No escribe nada todavía.**

- [ ] **Step 2: Paso 2, «Guardar los enlaces»**

Llama al `POST` y muestra `guardadas`, `proveedoresEnlazados`, `enLasDosEmpresas` y `compartidoPisado`. Al cerrar, `router.refresh()` para que los indicadores de la tarea 3 queden al día.

- [ ] **Step 3: Lo que falle se dice con lo que contestó Odoo**

Review Focus 1: un 503 por credenciales o un 500 con el mensaje de Odoo se muestran **sin traducir**, en el modal, y el resto de la pantalla sigue andando. Un diagnóstico que no se distingue de otro no es un diagnóstico.

- [ ] **Step 4: Verificar**

Run: `npm run tipos && node scripts/revisar-responsive.mjs`
Expected: sin errores, ROMPE 0.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/compras/proveedores/ProveedoresClient.tsx"
git commit -m "feat(compras): el cruce de proveedores con Odoo se puede correr desde la pantalla"
```

**Acá termina la fase A y se puede desplegar.** La comprobación en producción está en el spec: apretar el botón, ver ~63 enlaces nuevos, y que `GARELLI JUAN CARLOS` quede con su fila de POLCECAL.

---

# FASE B — bloqueada hasta que el usuario aplique la migración

### Task 5: La migración que marca el enlace hecho a mano

**Files:**
- Create: `supabase/migrations/<timestamp>_proveedores_odoo_dice_si_lo_enlazo_una_persona.sql` (con `npm run migracion "proveedores odoo dice si lo enlazo una persona"`)

- [ ] **Step 1: Escribir la migración**

```sql
alter table proveedores_odoo
  add column if not exists enlazado_a_mano boolean not null default false;

comment on column proveedores_odoo.enlazado_a_mano is
  'La puso una persona desde /compras/proveedores, no el cruce por CUIT. El cruce no la pisa y comprobar-enlaces-de-odoo.mts la informa aparte en vez de contarla como rota.';
```

El encabezado del archivo explica el porqué medido: el control que distingue «esto se escribió contra otra base» de «alguien lo decidió» clasifica como ES OTRO al CUIT distinto, que es justo lo que el enlace a mano permite. Sin la columna ese control queda en rojo para siempre, y un control siempre rojo no lo mira nadie.

- [ ] **Step 2: Commit y quedar a la espera**

```bash
git add supabase/migrations/<timestamp>_proveedores_odoo_dice_si_lo_enlazo_una_persona.sql
git commit -m "feat(compras): proveedores_odoo dice si el enlace lo hizo una persona"
```

**Decirle al usuario que la corra en el editor SQL de Supabase y esperar.** Un agente no puede correr DDL. Las tareas 6 a 11 no arrancan hasta que esté aplicada.

---

### Task 6: Las decisiones del enlace a mano, puras

**Files:**
- Create: `lib/compras/enlaceAMano.ts`
- Test: `lib/compras/enlaceAMano.test.ts`

**Interfaces:**
- Consumes: `PartnerCandidato` de `lib/odoo/proveedores.ts`; `empresaParaGuardar()` de `lib/compras/altaDeProveedor.ts`; `Evento` de `lib/core/auditoria.ts`.
- Produces:
  ```ts
  export interface CandidatoParaEnlazar extends PartnerCandidato {
    /** El `vat` tal como está en Odoo, o null. Hace falta para comparar a la vista. */
    vat: string | null;
  }
  export type Freno =
    | { tipo: "bloquea"; motivo: string }
    | { tipo: "avisa"; motivo: string }
    | { tipo: "libre" };
  /** Qué pasa si esta persona enlaza este candidato a esta empresa. */
  export function frenoDelCandidato(
    candidato: CandidatoParaEnlazar,
    odooCompanyId: number,
    cuitDelProveedor: string | null
  ): Freno;
  /** A qué empresas va el enlace: lo que declara el proveedor, o lo que eligió la persona. */
  export function empresasDelEnlace(
    proveedor: { empresa_id: string | null; trabaja_con_ambas: boolean },
    elegido: { empresa_id?: unknown; trabaja_con_ambas?: unknown },
    todas: { id: string; odoo_company_id: number | null }[]
  ): { id: string; odooCompanyId: number }[];
  export type DecisionDeCuit =
    | { copiar: true; cuit: string }
    | { copiar: false; motivo: "ya tiene" | "el partner no tiene" | "ya es de otro"; deQuien?: string };
  export function decidirCopiaDeCuit(
    proveedor: { id: string; cuit: string | null },
    candidato: CandidatoParaEnlazar,
    padron: { id: string; nombre: string; cuit: string | null }[]
  ): DecisionDeCuit;
  ```

- [ ] **Step 1: Write the failing tests**

```ts
describe("frenoDelCandidato", () => {
  it("bloquea el partner de la otra empresa", () => {
    // La orden saldría en la empresa equivocada. No es un juicio, es un error.
    expect(frenoDelCandidato({ ...base, empresa: 2 }, 1, "20126968753").tipo).toBe("bloquea");
  });
  it("bloquea el contacto hijo", () => { /* esContactoDeOtro: true → bloquea */ });
  it("deja pasar el partner compartido", () => { /* empresa: null → libre */ });
  it("avisa del archivado", () => { /* activo: false → avisa */ });
  it("avisa cuando el CUIT no coincide, y nombra los dos valores", () => {
    const f = frenoDelCandidato({ ...base, vat: "30111111118" }, 1, "20126968753");
    expect(f.tipo).toBe("avisa");
    expect(f.motivo).toContain("30111111118");
    expect(f.motivo).toContain("20126968753");
  });
  it("avisa cuando el proveedor no tiene CUIT", () => { /* cuitDelProveedor null → avisa */ });
  it("bloquea antes de avisar: la otra empresa gana sobre el CUIT distinto", () => {});
});

describe("empresasDelEnlace", () => {
  it("usa la empresa que declara el proveedor y no mira lo elegido", () => { /* Garelli */ });
  it("usa lo que eligió la persona cuando el proveedor no declara nada", () => {
    // 202 de los 203 sin enlace están así: es el caso normal, no el raro.
  });
  it("devuelve las dos empresas con trabaja_con_ambas", () => { /* largo 2 */ });
  it("devuelve vacío cuando no declara ninguna y la persona no eligió", () => {});
  it("saltea la empresa sin odoo_company_id", () => {});
});

describe("decidirCopiaDeCuit", () => {
  it("copia cuando el proveedor no tiene y el partner sí", () => {});
  it("no copia si el proveedor ya tiene: nunca pisa", () => { /* motivo "ya tiene" */ });
  it("no copia si el partner no tiene vat", () => {});
  it("no copia si ese CUIT ya es de otro proveedor, y dice de quién", () => {
    // Crearía el primer CUIT repetido del padrón, y cruzarProveedores() entonces
    // se niega a enlazar a LOS DOS. Apagaría el camino automático de un
    // proveedor que andaba bien, en silencio.
    expect(d).toEqual({ copiar: false, motivo: "ya es de otro", deQuien: "FARA" });
  });
  it("compara normalizado: el padrón con guiones y Odoo sin ellos son el mismo", () => {});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/enlaceAMano.test.ts`
Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Implement the three functions in `lib/compras/enlaceAMano.ts`**

`empresasDelEnlace` reusa `empresaParaGuardar()` para normalizar lo que eligió la persona, porque las dos columnas son excluyentes por un check de la base. La comparación de CUIT va siempre con `normalizarCuit()` de `lib/core/cuit.ts`. El orden de `frenoDelCandidato` es: empresa, contacto hijo, archivado, CUIT.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/enlaceAMano.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/enlaceAMano.ts lib/compras/enlaceAMano.test.ts
git commit -m "feat(compras): las decisiones del enlace a mano con Odoo"
```

---

### Task 7: La ruta que busca candidatos en Odoo

**Files:**
- Create: `app/api/compras/proveedores/[id]/odoo/route.ts` (sólo el `GET`)

**Interfaces:**
- Consumes: `dominioPorCuit()` de `lib/odoo/partnerDeProveedor.ts`; `buscarLeer()` de `lib/odoo/client.ts`; `CandidatoParaEnlazar` (tarea 6).
- Produces: `GET /api/compras/proveedores/<id>/odoo?q=<texto>` → `{ candidatos: CandidatoParaEnlazar[]; hayMas: boolean }`.

- [ ] **Step 1: Escribir el `GET`**

Cierra con `es_admin_check`. Busca en `res.partner` con `active_test: false` por dos vías en OR: `["name", "ilike", q]` y `dominioPorCuit(q)` cuando `q` tiene once dígitos al normalizarlo. Devuelve `id, name, vat, company_id, active, parent_id, supplier_rank` mapeados a `CandidatoParaEnlazar`.

**No filtra por `supplier_rank > 0`.** Es tentador —es lo que mira el cruce masivo— y está mal: un proveedor real que nadie rankeó quedaría invisible, la pantalla diría «no está en Odoo» y alguien terminaría creando el duplicado que toda esta búsqueda existe para evitar.

- [ ] **Step 2: Los dos frenos del tamaño**

Menos de tres caracteres: `400` con «Escribí al menos tres letras o el CUIT». Tope de 50 resultados con `hayMas: true`, porque la lista no se ordena por parecido y una lista larga sin orden es peor que no tenerla.

- [ ] **Step 3: Probarlo contra Odoo de verdad**

Review Focus 3. Desde local (lee **staging**, que para buscar está bien — lo que no se puede es escribir ids):

Run: con `npm run dev` levantado y una sesión de admin,
`curl -s "http://localhost:3000/api/compras/proveedores/<id-de-garelli>/odoo?q=20-12696875-3"`
Expected: entre los candidatos viene `GARELLI JUAN CARLOS` con `vat` `20126968753`. Si no viene, `dominioPorCuit()` no se está usando y un CUIT tipeado con guiones no encuentra a nadie.

Después, la misma consulta con `q=garelli`: tiene que traer también `garellia`, que tiene `supplier_rank` 0 — si no aparece, quedó el filtro por `supplier_rank` que esta tarea prohíbe.

- [ ] **Step 4: Compilar**

Run: `npm run tipos`
Expected: sin errores.

- [ ] **Step 5: Commit**

```bash
git add "app/api/compras/proveedores/[id]/odoo/route.ts"
git commit -m "feat(compras): buscar en Odoo el partner de un proveedor"
```

---

### Task 8: Enlazar y desenlazar, con auditoría

**Files:**
- Modify: `app/api/compras/proveedores/[id]/odoo/route.ts` (sumar `POST` y `DELETE`)

**Interfaces:**
- Consumes: `empresasDelEnlace()`, `frenoDelCandidato()`, `decidirCopiaDeCuit()` (tarea 6); `auditar()` de `lib/core/auditoria.ts`.
- Produces:
  - `POST` body `{ odoo_partner_id, empresa_id?, trabaja_con_ambas?, confirmar? }` → `201 { enlaces, cuitCopiado, avisos }`.
  - `DELETE` body `{ empresa_id }` → `200 { borrado: true }`.

- [ ] **Step 1: El `POST`**

`es_admin_check`. Resuelve las empresas con `empresasDelEnlace()`; sin empresas, `400` diciendo que falta decir de qué empresa es. Relee el candidato de Odoo —**no se confía en lo que mandó la pantalla**— y le pasa `frenoDelCandidato()`: `bloquea` es `409` siempre; `avisa` es `409` la primera vez y entra con `confirmar: true`, que es el mismo gesto que `confirmar_parecidos` en el alta desde el presupuesto.

- [ ] **Step 2: Escribir, en este orden**

La fila de `proveedores_odoo` con `enlazado_a_mano: true` y `cuit` = el del candidato normalizado, o null si no tiene. Después `decidirCopiaDeCuit()` y, si da `copiar`, el `update` de `proveedores.cuit`. Después la empresa en `proveedores` si estaba vacía, con `empresaParaGuardar()`. **Nunca se pisa un valor que ya esté.**

- [ ] **Step 3: El 23505 se lee, no se muestra crudo**

Review Focus 4: el único `(empresa_id, odoo_partner_id)` quiere decir que ese partner **ya es de otro proveedor del SdG**. Se busca de quién es y se contesta `409` con su nombre, igual que hace `/api/compras/proveedores/con-odoo`. Es la señal de un duplicado, no un error.

- [ ] **Step 4: El `DELETE`**

Lee la fila primero. Review Focus 5: si no está, `404` con «ese enlace ya no existe» y **no se escribe auditoría** — no hubo paso de un valor a otro. Si está, borra y audita.

- [ ] **Step 5: Las dos auditan**

```ts
await auditar(admin, {
  modulo: "compras",
  entidad: "proveedores_odoo",
  entidadId: proveedorId,
  accion: "corregir",
  usuario: { id: user.id, nombre },
  valorAnterior: anterior === null ? null : String(anterior),
  valorNuevo: nuevo === null ? null : String(nuevo),
  contexto: { proveedor, empresa, partnerEnOdoo, cuitCoincidia },
});
```

`corregir` **necesita** el par: sin él el registro dice que alguien corrigió algo y no qué.

- [ ] **Step 6: Compilar y contar las rutas que auditan**

Run: `npm run tipos && grep -rln "auditar(" app lib | wc -l`
Expected: sin errores, y una ruta más que antes. Actualizar el renglón de CLAUDE.md que lleva esa cuenta — está escrito a mano y ya quedó corto una vez.

- [ ] **Step 7: Commit**

```bash
git add "app/api/compras/proveedores/[id]/odoo/route.ts" CLAUDE.md
git commit -m "feat(compras): enlazar y desenlazar un proveedor con Odoo a mano"
```

---

### Task 9: El modal

**Files:**
- Create: `app/(app)/compras/proveedores/EnlazarConOdoo.tsx`
- Modify: `app/(app)/compras/proveedores/ProveedoresClient.tsx`

**Interfaces:**
- Consumes: las tres rutas de las tareas 7 y 8; `frenoDelCandidato()` para pintar (la decisión que vale la vuelve a tomar la ruta).
- Produces: `<EnlazarConOdoo proveedor empresas enlaces onCerrar />`.

- [ ] **Step 1: El botón en la fila desplegada**

«Enlazar con Odoo», sólo si `puedeEnlazar`. Si ya hay enlace para una empresa, al lado va «Desenlazar».

- [ ] **Step 2: La pregunta de la empresa**

Si el proveedor no declara ninguna —**202 de los 203 sin enlace**— un `<Select>` con POLCECAL / POLYSAN / las dos, **sin ninguna preseleccionada**, y un renglón que diga que lo que elija queda guardado en la ficha.

- [ ] **Step 3: La lista de candidatos**

Buscador y resultados en el orden en que vinieron de Odoo, **sin ordenar por parecido y sin preseleccionar**. De cada uno: nombre, `vat`, empresa, activo, si es contacto de otro, y los usos. Arriba, el CUIT del proveedor del SdG, para que la comparación esté a la vista. Los `bloquea` se muestran deshabilitados con su motivo, no se esconden: ver el partner archivado es lo que permite decir «está archivado» en vez de «no existe».

- [ ] **Step 4: La confirmación**

Cuando la ruta contesta `409` de `avisa`, el modal muestra el motivo con los dos CUIT y un botón que reenvía con `confirmar: true`.

- [ ] **Step 5: Verificar**

Run: `npm run tipos && node scripts/revisar-responsive.mjs && npx vitest run`
Expected: sin errores, ROMPE 0, tests en verde.

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/compras/proveedores/EnlazarConOdoo.tsx" "app/(app)/compras/proveedores/ProveedoresClient.tsx"
git commit -m "feat(compras): el modal para enlazar un proveedor con Odoo a mano"
```

---

### Task 10: El cruce masivo aprende dos cosas

**Files:**
- Modify: `app/api/odoo/proveedores/enlazar/route.ts`

**Interfaces:**
- Consumes: la columna `enlazado_a_mano` (tarea 5).
- Produces: dos campos más en la respuesta: `respetadasAMano: number`, `chocaronConOtro: { proveedor: string; partnerId: number }[]`.

**Las reglas de `cruzarProveedores()` y `filasParaGuardar()` no se tocan.** Lo que cambia es qué filas escribe la ruta y cómo sobrevive un choque.

- [ ] **Step 1: No pisar lo hecho a mano**

Antes del upsert, leer las claves `(proveedor_id, empresa_id)` con `enlazado_a_mano = true` y sacarlas de `filas`. Contarlas en `respetadasAMano`. Sin esto, el botón de la fase A reemplaza una decisión humana **sin dejar rastro**, porque el cruce no audita.

- [ ] **Step 2: Que un 23505 no tire el lote de 200**

El único `(empresa_id, odoo_partner_id)` puede chocar ahora que hay enlaces a mano: el partner P es del proveedor A a mano, y el cruce lo quiere para B. Hoy la ruta devuelve `500` y pierde el lote entero. Al recibir `23505`, reintentar ese lote fila por fila y juntar las que chocaron en `chocaronConOtro`, con el nombre del proveedor.

- [ ] **Step 3: Mostrarlo en el botón**

En el modal de la tarea 4, dos renglones más: cuántos enlaces se respetaron por estar hechos a mano y cuáles chocaron.

- [ ] **Step 4: Verificar**

Run: `npm run tipos`
Expected: sin errores.

- [ ] **Step 5: Commit**

```bash
git add "app/api/odoo/proveedores/enlazar/route.ts" "app/(app)/compras/proveedores/ProveedoresClient.tsx"
git commit -m "fix(compras): el cruce masivo no pisa un enlace hecho a mano ni se cae por un choque"
```

---

### Task 11: El control gana un cuarto estado

**Files:**
- Modify: `scripts/comprobar-enlaces-de-odoo.mts`

- [ ] **Step 1: Leer la columna**

El `select` de `proveedores_odoo` suma `enlazado_a_mano`.

- [ ] **Step 2: El cuarto estado**

Hoy son tres: coincide, no existe, **ES OTRO** (el que hace salir con 1). El cuarto es **hecha a mano**: se lista aparte con el proveedor y el partner, y **no hace salir con 1** aunque el CUIT no coincida. Un enlace a mano que *sí* coincide por CUIT sigue contándose en `coinciden`.

Esto es lo único que conserva el valor del control: que **ES OTRO** siga queriendo decir «esto se escribió contra otra base».

- [ ] **Step 3: Correrlo**

Run: `npx tsx scripts/comprobar-enlaces-de-odoo.mts`
Expected: cero ES OTRO, y los enlaces a mano listados aparte. Ojo: desde local esto mide **staging**.

- [ ] **Step 4: Actualizar el encabezado del script**

Dice «los tres estados, que no son dos». Pasa a cuatro, con el porqué.

- [ ] **Step 5: Commit**

```bash
git add scripts/comprobar-enlaces-de-odoo.mts
git commit -m "feat: comprobar-enlaces-de-odoo distingue el enlace hecho a mano"
```

---

### Task 12: Cerrar

- [ ] **Step 1: Los seis controles**

```bash
npm test
npm run tipos
npm run build
node scripts/revisar-arbol-commiteado.mjs
node scripts/revisar-responsive.mjs
node scripts/revisar-exportaciones.mjs
```

Expected: tests en verde, sin errores de tipos, build limpio, árbol completo, ROMPE 0 en responsive. `revisar-exportaciones` da **ROMPE 1** por `lib/mantenimiento/altaDeOS.ts`, que es anterior a esta rama y ajeno a ella: se distingue por el nombre del archivo, no por el número.

Si `tsc` o los tests fallan en archivos que no tocaste, mirar `git status` antes de arreglarlos: puede ser el refactor en curso de otra sesión, y arreglarlo es pisarlo.

- [ ] **Step 2: La comprobación en producción, que es la única que prueba algo**

Casi todo está detrás del login y los ids de Odoo son de la instancia conectada, así que esto no se puede ver desde acá. Desplegado, enlazar a mano uno de los 120 sin CUIT —eligiendo empresa y confirmando que el CUIT no coincidía— y mirar las cuatro consecuencias, que son donde están todas las decisiones de este trabajo:

1. hay una fila en `proveedores_odoo` con `enlazado_a_mano = true`;
2. el proveedor quedó con su CUIT y su empresa en el padrón;
3. hay una fila en `auditoria` con `corregir`, el par de valores y quién fue;
4. `npx tsx scripts/comprobar-enlaces-de-odoo.mts` lo lista como «hecha a mano» y **sale con 0**.

Y la que cierra el círculo: apretar de nuevo el botón de la fase A y verificar que **ese enlace no se movió** y que el resultado lo cuenta en `respetadasAMano`.

- [ ] **Step 3: Documentar**

La sección `## El enlace de un proveedor con Odoo` en [docs/COMPRAS.md](../../COMPRAS.md), con las tres cosas que no se deducen del código: que el cruce masivo existía y no tenía pantalla (63 proveedores sueltos por eso), que 202 de 203 no declaran empresa y por eso el modal la pregunta, y que el CUIT no se copia si ya es de otro porque crearía el primer repetido del padrón y apagaría el cruce de los dos. Y el renglón de Compras en CLAUDE.md.

- [ ] **Step 4: Commit y push**

```bash
git add docs/COMPRAS.md CLAUDE.md
git commit -m "docs(compras): el enlace de un proveedor con Odoo"
git push
```
