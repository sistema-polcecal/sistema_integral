# Un pedido a varios proveedores — segundo tiempo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `compras_requerimiento_proveedores` sea el modelo de verdad —
mantenido solo— y que `compras_requerimientos.proveedor_id` pase a ser un
reflejo que nunca miente, en vez de una columna que inventa un proveedor
cuando la compra se repartió.

**Architecture:** La causa está en `asegurarProveedores()`: cuando la planilla
trae `"TORRACO, BOLSAFLEX"` y ese nombre no está en el catálogo, lo **crea**.
Se le pone adelante un partidor: si el texto se parte por coma y **todos** los
pedazos resuelven contra el catálogo, no se crea nada y el pedido obtiene una
fila hija por proveedor. La hija se llena primero y en paralelo con la columna,
así nada se rompe; recién cuando está completa un trigger invierte el dueño.

**Tech Stack:** TypeScript, Next.js 16, Supabase/PostgREST, vitest.

**Spec:** [docs/superpowers/specs/2026-10-19-compras-un-pedido-a-varios-proveedores-design.md](../specs/2026-10-19-compras-un-pedido-a-varios-proveedores-design.md),
en especial la sección `## Lo que cambió en dos meses — medido el 21/12/2026`,
que es la que cambia el orden respecto del diseño original.

## Global Constraints

- Todo en **castellano**: nombres, comentarios, mensajes y commits.
- **Nunca `git add -A`** — hay otras sesiones en el árbol. Archivos por nombre.
- Las migraciones **las aplica una persona** en el editor SQL de Supabase. Un
  agente escribe el archivo y espera; no corre DDL.
- `traerTodo()` de `lib/core/paginado.ts` en cualquier lectura que pueda pasar
  de 1.000 filas. PostgREST corta ahí y no avisa.
- Nada de `.in()` con muchos ids: PostgREST contesta 400 sin explicar. De a
  lotes de 200, o filtrando en memoria.
- La cadena de `.select()` va **literal**, no armada en una variable.
- `claveProveedor()` de `lib/compras/sheets.ts` es el único normalizador de
  nombres de proveedor. No se escribe otro.
- Un `upsert()` en lote lleva **el mismo juego de claves en todas las filas**:
  una clave de más en una fila borra esa columna con NULL en las demás.

## Review Focus

1. **Un pedazo vacío.** `"TORRACO, S.A."` → `claveProveedor("S.A.")` da `""`,
   porque la función saca los sufijos societarios. Un pedazo vacío **no
   resuelve**, así que el nombre no se parte. Sin eso, una razón social se
   partiría en dos y el proveedor real quedaría enlazado a medias.
2. **Un nombre que se parte pero repite proveedor.** `"TORRACO, TORRACO"`
   resuelve dos veces al mismo id; la PK `(requerimiento_id, proveedor_id)`
   lo rechazaría. Se deduplica antes de escribir.
3. **Un RI que deja de estar repartido.** Si la planilla cambia de
   `"TORRACO, BOLSAFLEX"` a `"TORRACO"`, la fila de BOLSAFLEX tiene que
   **desaparecer**. Reconciliar es borrar lo que sobra, no sólo insertar.
4. **Un RI sin proveedor.** Texto vacío o nulo: cero filas hijas, y
   `proveedor_id` en null. No se inventa una fila.
5. **El orden no crea un duplicado.** `"TORRACO, BOLSAGRO"` y
   `"BOLSAGRO, TORRACO"` tienen que dar **el mismo conjunto** de filas hijas,
   que es la mitad del problema que esto viene a resolver.

---

### Task 1: Partir un nombre en varios proveedores

**Files:**
- Create: `lib/compras/proveedoresDeUnPedido.ts`
- Test: `lib/compras/proveedoresDeUnPedido.test.ts`

**Interfaces:**
- Consumes: `claveProveedor` de `lib/compras/sheets.ts`.
- Produces: `partirEnProveedores(texto: string | null | undefined, conocidos: Set<string>): string[] | null`
  — devuelve las **claves normalizadas** de los pedazos cuando el texto se
  parte limpio, y `null` cuando hay que tratarlo como un nombre solo.

- [ ] **Step 1: Write the failing test**

```ts
const CONOCIDOS = new Set(["TORRACO", "BOLSAFLEX", "BOLSAGRO"]);

it("parte un nombre cuyos pedazos resuelven todos", () => {
  expect(partirEnProveedores("TORRACO, BOLSAFLEX", CONOCIDOS))
    .toEqual(["TORRACO", "BOLSAFLEX"]);
});

it("no parte si algún pedazo no resuelve", () => {
  expect(partirEnProveedores("TORRACO, NO EXISTE", CONOCIDOS)).toBeNull();
});

it("no parte una razón social con sufijo societario", () => {
  // claveProveedor("S.A.") da "", y un pedazo vacío no resuelve.
  expect(partirEnProveedores("TORRACO, S.A.", CONOCIDOS)).toBeNull();
});

it("no parte un nombre sin coma", () => {
  expect(partirEnProveedores("TORRACO", CONOCIDOS)).toBeNull();
});

it("da el mismo conjunto cualquiera sea el orden", () => {
  const a = partirEnProveedores("TORRACO, BOLSAGRO", CONOCIDOS);
  const b = partirEnProveedores("BOLSAGRO, TORRACO", CONOCIDOS);
  expect([...a!].sort()).toEqual([...b!].sort());
});

it("deduplica un proveedor repetido", () => {
  expect(partirEnProveedores("TORRACO, TORRACO", CONOCIDOS)).toEqual(["TORRACO"]);
});

it("devuelve null con texto vacío o nulo", () => {
  expect(partirEnProveedores("", CONOCIDOS)).toBeNull();
  expect(partirEnProveedores(null, CONOCIDOS)).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/proveedoresDeUnPedido.test.ts`
Expected: FAIL — no existe el módulo.

- [ ] **Step 3: Implement `partirEnProveedores` in `lib/compras/proveedoresDeUnPedido.ts`**

Parte por coma, normaliza cada pedazo con `claveProveedor`, y devuelve `null`
si no hay coma, si algún pedazo queda vacío, o si alguno no está en
`conocidos`. Deduplica conservando el orden de aparición. El docstring dice
por qué la regla es «todos o ninguno»: enlazar al que se le parece es peor que
dejar en null.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/proveedoresDeUnPedido.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/proveedoresDeUnPedido.ts lib/compras/proveedoresDeUnPedido.test.ts
git commit -m "feat(compras): un nombre con comas se parte en proveedores si todos resuelven"
```

---

### Task 2: Reconciliar las filas hijas de un pedido

**Files:**
- Modify: `lib/compras/proveedoresDeUnPedido.ts`
- Test: `lib/compras/proveedoresDeUnPedido.test.ts`

**Interfaces:**
- Produces: `cambiosDeLasFilasHijas(actuales: string[], deseados: string[]): { aInsertar: string[]; aBorrar: string[] }`
  — función pura sobre ids de proveedor; quien la llama hace el insert y el
  delete.

- [ ] **Step 1: Write the failing test**

```ts
it("inserta lo que falta y borra lo que sobra", () => {
  expect(cambiosDeLasFilasHijas(["a", "b"], ["b", "c"]))
    .toEqual({ aInsertar: ["c"], aBorrar: ["a"] });
});

it("no toca nada cuando ya coinciden, sin importar el orden", () => {
  expect(cambiosDeLasFilasHijas(["a", "b"], ["b", "a"]))
    .toEqual({ aInsertar: [], aBorrar: [] });
});

it("un pedido que deja de estar repartido pierde las filas que sobran", () => {
  expect(cambiosDeLasFilasHijas(["a", "b"], ["a"]))
    .toEqual({ aInsertar: [], aBorrar: ["b"] });
});

it("un pedido sin proveedor queda sin filas", () => {
  expect(cambiosDeLasFilasHijas(["a"], []))
    .toEqual({ aInsertar: [], aBorrar: ["a"] });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/proveedoresDeUnPedido.test.ts`
Expected: FAIL — `cambiosDeLasFilasHijas` no está exportada.

- [ ] **Step 3: Implement `cambiosDeLasFilasHijas` in `lib/compras/proveedoresDeUnPedido.ts`**

Dos diferencias de conjuntos. El docstring dice por qué devuelve también
`aBorrar`: sin el borrado, un pedido que deja de estar repartido conserva para
siempre al proveedor que ya no participa, y el reflejo de la Task 5 lo leería
como «varios» cuando es uno.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/proveedoresDeUnPedido.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/proveedoresDeUnPedido.ts lib/compras/proveedoresDeUnPedido.test.ts
git commit -m "feat(compras): reconciliar las filas hijas es insertar y borrar"
```

---

### Task 3: La sincronización deja de inventar proveedores-lista

**Files:**
- Modify: `lib/compras/sheets.ts` (`asegurarProveedores`, y el upsert del lote)
- Create: `lib/compras/escribirLasFilasHijas.ts`
- Test: `lib/compras/proveedoresDeUnPedido.test.ts` (los casos de `asegurarProveedores` que sean puros)

**Interfaces:**
- Consumes: `partirEnProveedores`, `cambiosDeLasFilasHijas` de la Task 1 y 2.
- Produces: `escribirLasFilasHijas(admin, porPedido: Map<string, string[]>): Promise<void>`
  — recibe los ids de proveedor deseados por requerimiento y deja la tabla
  hija igual a eso, de a lotes de 200.

- [ ] **Step 1: Write the failing test**

```ts
it("no crea un proveedor cuyo nombre se parte limpio", () => {
  const faltan = nombresQueFaltanTrasPartir(
    ["TORRACO, BOLSAFLEX", "NUEVO PROVEEDOR"],
    new Set(["TORRACO", "BOLSAFLEX"])
  );
  expect(faltan).toEqual(["NUEVO PROVEEDOR"]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/proveedoresDeUnPedido.test.ts`
Expected: FAIL — `nombresQueFaltanTrasPartir` no existe.

- [ ] **Step 3: Implement**

`nombresQueFaltanTrasPartir` en `lib/compras/proveedoresDeUnPedido.ts`, y en
`lib/compras/sheets.ts` pasarla por delante de la creación de proveedores.
`escribirLasFilasHijas` en su propio archivo, con `traerTodo()` para leer las
filas actuales y lotes de 200 para escribir.

**En esta tarea `proveedor_id` se sigue escribiendo como hasta ahora** — un
solo id cuando el nombre no se parte, y null cuando sí. Las dos cosas conviven
a propósito: mientras el trigger de la Task 5 no exista, sacar la columna
dejaría a 119 archivos leyendo null.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/` y después `npm run tipos`
Expected: PASS y tipos limpios.

- [ ] **Step 5: Commit**

```bash
git add lib/compras/proveedoresDeUnPedido.ts lib/compras/proveedoresDeUnPedido.test.ts lib/compras/escribirLasFilasHijas.ts lib/compras/sheets.ts
git commit -m "feat(compras): la sincronización llena la tabla hija en vez de inventar un proveedor-lista"
```

---

### Task 4: Las otras dos puntas también llenan la hija

**Files:**
- Modify: `lib/compras/rellenoDeLoEditado.ts`
- Modify: `app/api/compras/requerimientos/[id]/route.ts`

**Interfaces:**
- Consumes: `escribirLasFilasHijas` de la Task 3.

- [ ] **Step 1: Write the failing test**

El relleno es puro: un test en `lib/compras/rellenoDeLaPlanilla.test.ts` (o el
que ya cubra `rellenoDeLoEditado`) que afirme que el parche lleva los
proveedores deseados además de `proveedor_id`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/`
Expected: FAIL

- [ ] **Step 3: Implement**

Las dos puntas calculan los ids deseados y llaman a `escribirLasFilasHijas`.
En la ruta, elegir una cotización deja **una** fila hija: el proveedor elegido.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/` y `npm run tipos`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/rellenoDeLoEditado.ts "app/api/compras/requerimientos/[id]/route.ts" lib/compras/rellenoDeLaPlanilla.test.ts
git commit -m "feat(compras): el relleno y la comparativa también escriben la tabla hija"
```

---

### Task 5: Poner al día los 358 pedidos que la foto de octubre no tomó

**Files:**
- Create: `scripts/filas-hijas-al-dia.mts`

- [ ] **Step 1: Escribir el script, en seco por defecto**

Lee todos los requerimientos con `proveedor_id` no nulo (`traerTodo`), lee la
tabla hija entera, y para cada RI sin fila crea la suya. Para los que apuntan a
un proveedor-lista, parte el nombre con `partirEnProveedores` y crea una fila
por pedazo. Imprime el resumen y **no escribe** sin `--aplicar`.

- [ ] **Step 2: Correr en seco**

Run: `npx tsx scripts/filas-hijas-al-dia.mts`
Expected: **358 pedidos sin fila**, de los cuales **2** con proveedor-lista.
Si los números no son ésos, algo se movió: mirar antes de aplicar.

- [ ] **Step 3: Aplicar**

Run: `npx tsx scripts/filas-hijas-al-dia.mts --aplicar`
Expected: 358 pedidos puestos al día.

- [ ] **Step 4: Verificar**

Run: `npx tsx scripts/filas-hijas-al-dia.mts`
Expected: **0 pedidos sin fila**.

- [ ] **Step 5: Commit**

```bash
git add scripts/filas-hijas-al-dia.mts
git commit -m "feat(compras): poner al día las filas hijas que la foto de octubre no tomó"
```

---

### Task 6: Invertir el dueño — `proveedor_id` pasa a ser un reflejo

**Files:**
- Create: `supabase/migrations/<timestamp>_compras_proveedor_id_es_un_reflejo.sql`

**No se aplica sola: la corre el usuario.** Antes de escribirla, la Task 5
tiene que haber dejado 0 pedidos sin fila; si no, el reflejo le borra el
proveedor a los que falten.

- [ ] **Step 1: Escribir la migración**

Con `npm run migracion "compras proveedor id es un reflejo"`. Contiene:

1. Una función `public.compras_reflejar_proveedor(p_requerimiento uuid)` que
   escribe `proveedor_id` = el único proveedor si hay una fila hija, y `null`
   si hay varias o ninguna.
2. Un trigger `after insert or delete or update` sobre
   `compras_requerimiento_proveedores` que la llama.
3. Un trigger `before update` sobre `compras_requerimientos` que, cuando el
   pedido tiene filas hijas, **fuerza** `proveedor_id` al reflejo. Es lo que
   vuelve reflejo a la columna de verdad: un reflejo que se puede escribir a
   mano no es un reflejo, y hoy la escriben tres lugares.
4. El backfill: recalcular `proveedor_id` para todos los que tengan filas
   hijas.
5. Dar de baja (`activo = false`) los 22 proveedores-lista —los que tienen
   coma en el nombre y ninguna fila hija apuntándoles—, para que la gente deje
   de elegirlos en los desplegables.

El encabezado explica el porqué medido, con los números de la sección del
21/12 del spec.

- [ ] **Step 2: Decirle al usuario que la aplique y esperar**

No hay forma de correr DDL desde acá. Se le pasa el SQL y se espera su «ya la
apliqué».

- [ ] **Step 3: Verificar contra la base**

Que los 23 RI repartidos tengan `proveedor_id` en null, que los 1.940 de un
solo proveedor lo conserven, y que los 22 proveedores-lista estén inactivos.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/<archivo>.sql
git commit -m "feat(compras): proveedor_id pasa a ser un reflejo de la tabla hija"
```

---

### Task 7: Las pantallas dicen «varios proveedores»

**Files:**
- Modify: `app/(app)/compras/requerimientos/RequerimientosClient.tsx`
- Modify: `app/(app)/compras/requerimientos/[id]/` (la ficha del pedido)
- Create: `lib/compras/comoSeLlamaElProveedor.ts`
- Test: `lib/compras/comoSeLlamaElProveedor.test.ts`

**Interfaces:**
- Produces: `comoSeLlamaElProveedor(nombres: string[]): string` — `""` con
  cero, el nombre con uno, y `"4 proveedores"` con varios.

- [ ] **Step 1: Write the failing test**

```ts
it("con uno dice su nombre", () => {
  expect(comoSeLlamaElProveedor(["TORRACO"])).toBe("TORRACO");
});
it("con varios dice cuántos", () => {
  expect(comoSeLlamaElProveedor(["TORRACO", "BOLSAFLEX"])).toBe("2 proveedores");
});
it("con ninguno no dice nada", () => {
  expect(comoSeLlamaElProveedor([])).toBe("");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run lib/compras/comoSeLlamaElProveedor.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement y usarlo en las dos pantallas**

El listado y la ficha leen la tabla hija. **El embed va con el FK explícito**
(`proveedores!compras_requerimiento_proveedores_proveedor_id_fkey(...)`):
`compras_requerimientos` y `proveedores` tienen dos caminos justamente por esta
tabla, y sin el FK PostgREST contesta 300 PGRST201 — ya pasó el 24/11/2026 y
dejó sin poder generar ninguna orden de compra.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run lib/compras/` y `npm run tipos` y `node scripts/revisar-responsive.mjs`
Expected: PASS, tipos limpios, responsive sin ROMPE.

- [ ] **Step 5: Commit**

```bash
git add lib/compras/comoSeLlamaElProveedor.ts lib/compras/comoSeLlamaElProveedor.test.ts "app/(app)/compras/requerimientos/RequerimientosClient.tsx"
git commit -m "feat(compras): un pedido repartido dice cuántos proveedores tiene"
```

---

### Task 8: Sacar la escritura directa de `proveedor_id`

**Files:**
- Modify: `lib/compras/sheets.ts`
- Modify: `lib/compras/rellenoDeLoEditado.ts`
- Modify: `app/api/compras/requerimientos/[id]/route.ts`

Va **última** a propósito: hasta que el trigger de la Task 6 esté aplicado en
producción, sacar la escritura deja la columna en null para todo pedido nuevo.

- [ ] **Step 1: Sacar `proveedor_id` de los tres escritores**

Y de `fusionDeLaPlanilla.ts` si pasa por ahí. La columna queda escrita sólo
por el trigger.

- [ ] **Step 2: Correr la suite entera**

Run: `npx vitest run`
Expected: todo verde. Los tests que afirmaban que la fusión escribe
`proveedor_id` se cambian para afirmar que **no** lo escribe, con el porqué en
el nombre del test.

- [ ] **Step 3: Commit**

```bash
git add lib/compras/sheets.ts lib/compras/rellenoDeLoEditado.ts "app/api/compras/requerimientos/[id]/route.ts"
git commit -m "fix(compras): nadie escribe proveedor_id a mano, lo escribe el reflejo"
```
