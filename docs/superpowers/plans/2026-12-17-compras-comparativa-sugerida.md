# Compras — la comparativa se enlaza sola Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un pedido que entra a comparativa quede enlazado solo al libro de Drive donde viven sus presupuestos, aprendiendo de los enlaces que ya existen y de las correcciones que haga una persona.

**Architecture:** Un predictor puro en `lib/compras/` arma un índice (IDF + tokens) desde los enlaces ya confirmados y las correcciones, y devuelve el libro más parecido a la descripción del pedido. Dos enganches lo llaman —el PATCH del requerimiento y la sincronización—, y una columna `comparativa_origen` marca de dónde salió cada enlace: mientras diga `sugerida` las cuatro rutas que escriben en el libro de Google se niegan, y confirmarlo o cambiarlo es lo que lo promueve a material de aprendizaje.

**Tech Stack:** Next.js 16, Supabase/PostgREST, vitest, TypeScript.

**Spec:** [docs/superpowers/specs/2026-12-17-compras-comparativa-sugerida-design.md](../specs/2026-12-17-compras-comparativa-sugerida-design.md)

## Global Constraints

- Todo en **castellano**: nombres, comentarios, mensajes de pantalla y de commit.
- **La migración la corre el usuario a mano** en el editor SQL de Supabase. Ningún código que nombre las columnas nuevas se despliega antes de que la aplique. La Task 1 es un bloqueo real.
- **Nunca `git add -A`.** Cada commit nombra sus archivos.
- `traerTodo()` de `lib/core/paginado.ts` para cualquier tabla que pueda pasar de 1000 filas — `compras_requerimientos` tiene 2.511.
- Un `select()` va **literal**, nunca armado en una variable.
- Una policy nueva llama a su función envuelta: `using ((select public.tiene_acceso_compras()))`.
- **El predictor no llama a Google.** Ni lee ni escribe planillas.
- **Nunca escribir `comparativa_url` ni `comparativa_nombre`** desde el predictor: la primera dispara `compras_marcar_editado_en_app` y se exporta a la celda; la segunda haría que la vinculación en tanda dé el archivo por leído y nunca traiga los presupuestos.
- Umbral de las correcciones: **0,50**, constante nombrada en un solo lugar.
- Sin piso para la historia: **gana el mejor candidato con puntaje > 0**, cualquiera sea.

## Review Focus

1. **Descripción vacía o sólo palabras vacías** (`"de la"`, `""`, null) — no hay tokens, así que no hay candidato: no enlaza y no explota. Task 2.
2. **Historia vacía** (base nueva, o todos los enlaces son `sugerida`) — el índice no tiene de dónde aprender: devuelve null en vez de dividir por cero en el IDF. Task 2.
3. **Una corrección que apunta a un libro que ya no está en la historia** — sigue ganando: la corrección es la lección, no el libro. Task 2.
4. **Un RI que la sincronización trae ya en `EN_COMPARATIVA` con link en la celda** — gana la celda, `origen = 'planilla'`, el predictor no corre. Task 4 y Task 6.
5. **La corrida que supera el tope del freno** — no enlaza **ninguno** y lo informa; no enlaza los primeros N y corta. Task 2 (el predicado, con test) y Task 6 (el uso).

---

## Task 1: La migración

**Files:**
- Create: `supabase/migrations/<timestamp>_compras_comparativa_sugerida.sql` (el nombre lo genera `npm run migracion "compras comparativa sugerida"`)
- Modify: `lib/compras/types.ts` (agregar `comparativa_origen: string | null` junto a `comparativa_nombre`, línea ~138)

**Interfaces:**
- Produces: la columna `compras_requerimientos.comparativa_origen` y la tabla `compras_comparativa_correcciones`, que todas las tareas siguientes usan.

- [ ] **Step 1: Generar el archivo**

```bash
npm run migracion "compras comparativa sugerida"
```

- [ ] **Step 2: Escribir la migración**

Encabezado con el porqué, como el resto del repo: de dónde salió cada enlace y por qué el relleno va a `planilla` (mezcla celda y persona a propósito — lo único que decide es que **ninguno es una suposición**).

```sql
alter table public.compras_requerimientos
  add column if not exists comparativa_origen text
    check (comparativa_origen in ('planilla', 'persona', 'sugerida'));

update public.compras_requerimientos
   set comparativa_origen = 'planilla'
 where comparativa_drive_id is not null
   and comparativa_origen is null;

create table if not exists public.compras_comparativa_correcciones (
  id uuid primary key default gen_random_uuid(),
  requerimiento_id uuid not null
    references public.compras_requerimientos(id) on delete cascade,
  descripcion text not null,
  drive_id_anterior text,
  drive_id_nuevo text not null,
  corregido_por uuid references public.usuarios(id),
  created_at timestamptz not null default now()
);

create index if not exists compras_comparativa_correcciones_fecha_idx
  on public.compras_comparativa_correcciones (created_at desc);

alter table public.compras_comparativa_correcciones enable row level security;

create policy "compras_correcciones_select" on public.compras_comparativa_correcciones
  for select to authenticated using ((select public.tiene_acceso_compras()));
```

Sin policy de insert/update/delete: las escribe el cliente admin desde la ruta.

- [ ] **Step 3: Agregar la columna al tipo**

En `lib/compras/types.ts`, junto a `comparativa_nombre`:
`comparativa_origen: "planilla" | "persona" | "sugerida" | null;`

- [ ] **Step 4: Verificar que el árbol compila**

Run: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/<timestamp>_compras_comparativa_sugerida.sql lib/compras/types.ts
git commit -m "feat(compras): la columna que dice de dónde salió el enlace de comparativa"
```

- [ ] **Step 6: PEDIRLE AL USUARIO QUE LA APLIQUE y esperar**

Nada de lo que sigue se despliega hasta que conteste. Se puede seguir escribiendo código; no se puede pushear.

---

## Task 2: El predictor (función pura)

**Files:**
- Create: `lib/compras/sugerirComparativa.ts`
- Test: `lib/compras/sugerirComparativa.test.ts`

**Interfaces:**
- Consumes: `norm` de `@/lib/core/texto`.
- Produces:

```ts
export const UMBRAL_CORRECCION = 0.5;
export const TOPE_DE_SUGERENCIAS_POR_CORRIDA = 25;

export interface PedidoYaEnlazado { descripcion: string | null; driveId: string }
export interface CorreccionAprendida {
  descripcion: string; driveId: string; fecha: string;
}
export interface IndiceDeComparativas {
  idf: Map<string, number>;
  historia: { tokens: string[]; driveId: string }[];
  correcciones: { tokens: string[]; driveId: string; fecha: string }[];
}
export interface Sugerencia {
  driveId: string; puntaje: number; desde: "correccion" | "historia";
}

export function tokensDeDescripcion(texto: string | null | undefined): string[];
export function armarIndice(
  historia: PedidoYaEnlazado[], correcciones: CorreccionAprendida[]
): IndiceDeComparativas;
export function sugerirComparativa(
  descripcion: string | null | undefined, indice: IndiceDeComparativas
): Sugerencia | null;
export function cabenLasSugerencias(cuantas: number): boolean;
```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("tokensDeDescripcion", () => {
  it("conserva los números, que es lo único que separa dos artículos", () => {
    expect(tokensDeDescripcion("LAMPARA LED 100 W")).toContain("100");
  });
  it("saca las palabras vacías", () => {
    expect(tokensDeDescripcion("CAJA DE RODAMIENTOS")).toEqual(["caja", "rodamientos"]);
  });
  it("de un texto vacío o sólo palabras vacías no salen tokens", () => {
    expect(tokensDeDescripcion("de la")).toEqual([]);
    expect(tokensDeDescripcion(null)).toEqual([]);
  });
});

describe("sugerirComparativa", () => {
  it("elige el libro del pedido que más se parece", () => {
    const i = armarIndice([
      { descripcion: "CAJA DE RODAMIENTOS 6204", driveId: "rod" },
      { descripcion: "CORREA TRAPEZOIDAL B-50", driveId: "cor" },
    ], []);
    expect(sugerirComparativa("CAJA DE RODAMIENTOS 6208", i)?.driveId).toBe("rod");
  });

  it("enlaza aunque el parecido sea flojo: no hay piso", () => {
    const i = armarIndice([{ descripcion: "CORREA TRAPEZOIDAL B-50", driveId: "cor" }], []);
    const s = sugerirComparativa("CORREA DENTADA", i);
    expect(s?.driveId).toBe("cor");
    expect(s!.puntaje).toBeLessThan(0.5);
  });

  it("sin ningún token en común no sugiere nada", () => {
    const i = armarIndice([{ descripcion: "CORREA TRAPEZOIDAL", driveId: "cor" }], []);
    expect(sugerirComparativa("GUANTES DE NITRILO", i)).toBeNull();
  });

  it("sin descripción no sugiere nada", () => {
    const i = armarIndice([{ descripcion: "CORREA", driveId: "cor" }], []);
    expect(sugerirComparativa("", i)).toBeNull();
    expect(sugerirComparativa(null, i)).toBeNull();
  });

  it("con la historia vacía no sugiere nada y no explota", () => {
    expect(sugerirComparativa("CORREA", armarIndice([], []))).toBeNull();
  });

  it("una corrección le gana a toda la historia", () => {
    // El caso medido: seis pedidos dicen BOLSONES y la corrección dice BOLSAS 25KG.
    const historia = Array.from({ length: 6 }, () => ({
      descripcion: "Bolsas de cal Güemes", driveId: "bolsones",
    }));
    const i = armarIndice(historia, [
      { descripcion: "Bolsas de cal Güemes", driveId: "bolsas25", fecha: "2026-12-17" },
    ]);
    const s = sugerirComparativa("Bolsas de cal Güemes", i);
    expect(s?.driveId).toBe("bolsas25");
    expect(s?.desde).toBe("correccion");
  });

  it("una corrección vale aunque su libro no esté en la historia", () => {
    const i = armarIndice([{ descripcion: "LAMPARA LED 30 W", driveId: "lampara" }], [
      { descripcion: "LAMPARA LED 30 W", driveId: "luminaria", fecha: "2026-12-17" },
    ]);
    expect(sugerirComparativa("LAMPARA LED 30 W", i)?.driveId).toBe("luminaria");
  });

  it("entre dos correcciones que se contradicen gana la más reciente", () => {
    const i = armarIndice([], [
      { descripcion: "LAMPARA LED 30 W", driveId: "lampara", fecha: "2026-11-01" },
      { descripcion: "LAMPARA LED 30 W", driveId: "luminaria", fecha: "2026-12-01" },
    ]);
    expect(sugerirComparativa("LAMPARA LED 30 W", i)?.driveId).toBe("luminaria");
  });

  it("una corrección que no se parece lo suficiente no gana", () => {
    const i = armarIndice([{ descripcion: "CORREA TRAPEZOIDAL B-50", driveId: "cor" }], [
      { descripcion: "GUANTES DE NITRILO TALLE 9", driveId: "guantes", fecha: "2026-12-17" },
    ]);
    expect(sugerirComparativa("CORREA TRAPEZOIDAL B-52", i)?.driveId).toBe("cor");
  });
});

describe("cabenLasSugerencias", () => {
  it("una corrida normal entra", () => expect(cabenLasSugerencias(3)).toBe(true));
  it("una pegada masiva no", () => expect(cabenLasSugerencias(200)).toBe(false));
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/compras/sugerirComparativa.test.ts`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Implementar `lib/compras/sugerirComparativa.ts`**

Encabezado con los números medidos: 71,6 % top-1, techo de 95 % que **no es del algoritmo** —el mismo artículo en dos libros—, y por qué la corrección manda.

El cálculo, que los tests no determinan:
- `tokensDeDescripcion`: `norm()`, cortar por `/[^a-z0-9/".-]+/`, descartar vacíos y las palabras vacías (`de del la el los las para con por un una y o en a`).
- IDF: `Math.log(N / (1 + docFreq))` sobre todas las descripciones del índice (historia + correcciones); los pesos ≤ 0 no entran.
- Parecido: Jaccard pesado por IDF — `Σ idf(t) de la intersección / Σ idf(t) de la unión`; unión 0 ⇒ 0.
- Puntaje de un libro: el **máximo** entre sus pedidos, no la suma. Un libro con muchos pedidos no gana por volumen.
- Correcciones primero: la de mayor puntaje ≥ `UMBRAL_CORRECCION`; empate de puntaje, gana la de `fecha` más nueva.
- `cabenLasSugerencias(n)` ⇒ `n <= TOPE_DE_SUGERENCIAS_POR_CORRIDA`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `npx vitest run lib/compras/sugerirComparativa.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/sugerirComparativa.ts lib/compras/sugerirComparativa.test.ts
git commit -m "feat(compras): el predictor que elige la comparativa por parecido"
```

---

## Task 3: El índice sale de la base

**Files:**
- Create: `lib/compras/historiaDeComparativas.ts`

**Interfaces:**
- Consumes: `armarIndice`, `IndiceDeComparativas` de Task 2; `traerTodo` de `@/lib/core/paginado`.
- Produces:

```ts
export async function leerIndiceDeComparativas(
  admin: SupabaseClient
): Promise<IndiceDeComparativas>;
```

- [ ] **Step 1: Implementar**

Dos lecturas, una vez por corrida:

1. Los enlaces **confirmados**: `compras_requerimientos` con `comparativa_drive_id` no nulo y `comparativa_origen` **distinto de `'sugerida'`** — con `.neq("comparativa_origen", "sugerida")` no alcanza, porque `neq` descarta los null; va `.or("comparativa_origen.is.null,comparativa_origen.neq.sugerida")`. Un `select()` literal, con `traerTodo`.
2. Las correcciones: `compras_comparativa_correcciones`, `descripcion`, `drive_id_nuevo`, `created_at`.

Comentario de por qué el filtro de `sugerida` es el anti-goal 1: sin él, el sistema se entrena con su propia salida y una corrección queda en minoría contra sus propias conjeturas.

- [ ] **Step 2: Comprobar contra la base real**

Un `.mts` en el scratchpad que llame a `leerIndiceDeComparativas` y imprima cuántos pedidos y cuántas correcciones trajo.
Expected: ~1.720 pedidos y 0 correcciones.

- [ ] **Step 3: Commit**

```bash
git add lib/compras/historiaDeComparativas.ts
git commit -m "feat(compras): el índice de comparativas sale de los enlaces confirmados"
```

---

## Task 4: La fusión decide también el origen

**Files:**
- Modify: `lib/compras/fusionDeLaPlanilla.ts`
- Test: `lib/compras/fusionDeLaPlanilla.test.ts`

**Interfaces:**
- Produces: `LoQueYaHabia` y `Fusionado` con `comparativa_origen: string | null`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("si la celda trae un link, el origen es la planilla", () => {
  const f = fusionarConLoQueYaHabia(
    { ...vacio, comparativa_drive_id: "nuevo" },
    { ...previo, comparativa_drive_id: null, comparativa_origen: null }
  );
  expect(f.comparativa_drive_id).toBe("nuevo");
  expect(f.comparativa_origen).toBe("planilla");
});

it("la celda le gana a una suposición, y se lleva el origen", () => {
  const f = fusionarConLoQueYaHabia(
    { ...vacio, comparativa_drive_id: "de-la-celda" },
    { ...previo, comparativa_drive_id: "sugerido", comparativa_origen: "sugerida" }
  );
  expect(f.comparativa_origen).toBe("planilla");
});

it("si la celda no dice nada, el origen no se toca", () => {
  const f = fusionarConLoQueYaHabia(
    { ...vacio, comparativa_drive_id: null },
    { ...previo, comparativa_drive_id: "x", comparativa_origen: "persona" }
  );
  expect(f.comparativa_origen).toBe("persona");
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/compras/fusionDeLaPlanilla.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

Agregar `comparativa_origen` a `LoQueYaHabia` y al return:
`comparativa_origen: dePlanilla.comparativa_drive_id ? "planilla" : previo?.comparativa_origen ?? null`

Comentario al lado: **el origen sigue al `drive_id`**; si no lo siguiera, un enlace que puso la celda quedaría etiquetado `sugerida` para siempre, la ficha mentiría y la escritura al libro quedaría trabada sin motivo.

En `lib/compras/sheets.ts`, agregar `comparativa_origen` al `select()` literal y al tipo de `existentes` (línea ~748 y ~761). Viaja solo en el upsert, porque el spread de `...fusion` ya lo lleva.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `npx vitest run lib/compras/fusionDeLaPlanilla.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/fusionDeLaPlanilla.ts lib/compras/fusionDeLaPlanilla.test.ts lib/compras/sheets.ts
git commit -m "feat(compras): el origen del enlace de comparativa sigue al drive_id"
```

---

## Task 5: El enganche de la app

**Files:**
- Create: `lib/compras/enlazarSugerida.ts`
- Modify: `app/api/compras/requerimientos/[id]/route.ts`

**Interfaces:**
- Consumes: `leerIndiceDeComparativas` (Task 3), `sugerirComparativa` (Task 2).
- Produces:

```ts
/** Entra a comparativa y todavía no tiene libro. */
export function entraAComparativaSinLibro(
  antes: { estado_compra: string; comparativa_drive_id: string | null } | null,
  despues: { estado_compra: string; comparativa_drive_id: string | null }
): boolean;

/** Escribe la sugerencia. Devuelve el driveId puesto, o null. */
export async function enlazarSugerida(
  admin: SupabaseClient,
  pedido: { id: string; descripcion: string | null },
  indice: IndiceDeComparativas
): Promise<string | null>;
```

- [ ] **Step 1: Escribir el test de `entraAComparativaSinLibro`**

Test: `lib/compras/enlazarSugerida.test.ts`

```ts
it("entra a comparativa desde otro estado y sin libro: sí", () => {
  expect(entraAComparativaSinLibro(
    { estado_compra: "SIN_INICIAR", comparativa_drive_id: null },
    { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null }
  )).toBe(true);
});
it("ya estaba en comparativa: no — eso es el atraso, no una entrada", () => {
  expect(entraAComparativaSinLibro(
    { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null },
    { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null }
  )).toBe(false);
});
it("entra con libro puesto por la celda: no se pisa", () => {
  expect(entraAComparativaSinLibro(
    { estado_compra: "SIN_INICIAR", comparativa_drive_id: null },
    { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: "x" }
  )).toBe(false);
});
it("un pedido nuevo que nace en comparativa: sí", () => {
  expect(entraAComparativaSinLibro(
    null, { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null }
  )).toBe(true);
});
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npx vitest run lib/compras/enlazarSugerida.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar el módulo**

`enlazarSugerida` escribe **sólo** `comparativa_drive_id` y `comparativa_origen: 'sugerida'`, con `.eq("id", …).is("comparativa_drive_id", null)` para no pisar una carrera. Comentario: `comparativa_url` dispara el trigger y se exporta; `comparativa_nombre` haría que la tanda dé el archivo por leído y nunca traiga los presupuestos.

- [ ] **Step 4: Enganchar en el PATCH**

En `app/api/compras/requerimientos/[id]/route.ts`, después del update que ya existe: si `entraAComparativaSinLibro(actual, {...actual, ...cambios})`, leer el índice y llamar a `enlazarSugerida`. Un fallo acá **no voltea el PATCH** —el pedido se movió igual— y se informa en la respuesta.

- [ ] **Step 5: Correr los tests y los tipos**

Run: `npx vitest run lib/compras/enlazarSugerida.test.ts && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add lib/compras/enlazarSugerida.ts lib/compras/enlazarSugerida.test.ts "app/api/compras/requerimientos/[id]/route.ts"
git commit -m "feat(compras): mover un pedido a comparativa le enlaza el libro"
```

---

## Task 6: El enganche de la sincronización, con freno

**Files:**
- Modify: `lib/compras/sheets.ts`

**Interfaces:**
- Consumes: `entraAComparativaSinLibro`, `cabenLasSugerencias`, `leerIndiceDeComparativas`, `sugerirComparativa`.

- [ ] **Step 1: Juntar los candidatos en el bucle**

En el `for (const registro of registros)`, cuando `entraAComparativaSinLibro(yaHabia ?? null, fusion)`, anotar `{ nro_ri, descripcion }` en una lista.

- [ ] **Step 2: Aplicar después del upsert**

Después de los lotes del upsert (línea ~869), si la lista no está vacía:
- `cabenLasSugerencias(lista.length)` falso ⇒ **no enlazar ninguno** y dejarlo dicho en el resumen de la corrida. Comentario: el cron no levanta su propio freno; una pegada de 200 filas no se convierte en 200 suposiciones de madrugada.
- Si entra: leer el índice **una vez**, resolver los ids de los `nro_ri` y escribir.

- [ ] **Step 3: Sumar el número al resumen de la corrida**

Junto a `comparativas:` (línea ~1038): cuántas se sugirieron, o que el freno cortó.

- [ ] **Step 4: Verificar**

Run: `npm test && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/sheets.ts
git commit -m "feat(compras): la sincronizacion tambien enlaza la comparativa, con freno"
```

---

## Task 7: Una suposición no escribe en el libro

**Files:**
- Create: `lib/compras/escrituraEnElLibro.ts`
- Test: `lib/compras/escrituraEnElLibro.test.ts`
- Create: `app/api/compras/requerimientos/[id]/comparativa/confirmar/route.ts`
- Modify: `app/api/compras/requerimientos/[id]/cotizaciones/route.ts`
- Modify: `app/api/compras/requerimientos/[id]/comparativa/subir/route.ts`
- Modify: `app/api/compras/cotizaciones/[id]/elegir/route.ts`
- Modify: `app/api/compras/cotizaciones/[id]/route.ts`

**Interfaces:**
- Produces:

```ts
export const AVISO_SIN_CONFIRMAR: string;
export function hayQueConfirmarLaComparativa(origen: string | null): boolean;
```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("una suposición hay que confirmarla", () =>
  expect(hayQueConfirmarLaComparativa("sugerida")).toBe(true));
it("lo que puso la planilla o una persona, no", () => {
  expect(hayQueConfirmarLaComparativa("planilla")).toBe(false);
  expect(hayQueConfirmarLaComparativa("persona")).toBe(false);
});
it("los enlaces viejos sin origen tampoco: ninguno es una suposición", () =>
  expect(hayQueConfirmarLaComparativa(null)).toBe(false));
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `npx vitest run lib/compras/escrituraEnElLibro.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar el predicado**

`AVISO_SIN_CONFIRMAR` dice **qué** confirmar y por qué: que el libro lo eligió el sistema por parecido, que se equivoca cerca de 1 de cada 3,5 veces, y que escribir ahí sin confirmarlo le metería filas al libro de otro artículo.

- [ ] **Step 4: Poner el portón en las cuatro rutas**

Cada una, antes de su primera escritura a Google: si `hayQueConfirmarLaComparativa(ri.comparativa_origen)` ⇒ `409` con `AVISO_SIN_CONFIRMAR`. Las dos de `cotizaciones/[id]` llegan al RI por la cotización.

- [ ] **Step 5: La ruta de confirmar**

`POST .../comparativa/confirmar`: mismo guard de permiso que el POST de `comparativa` (`puedeEditarCompras`), pone `comparativa_origen: 'persona'` y nada más. No llama a Google. 409 si el enlace no era `sugerida`.

- [ ] **Step 6: Verificar**

Run: `npx vitest run lib/compras/escrituraEnElLibro.test.ts && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add lib/compras/escrituraEnElLibro.ts lib/compras/escrituraEnElLibro.test.ts "app/api/compras/requerimientos/[id]/comparativa/confirmar/route.ts" "app/api/compras/requerimientos/[id]/cotizaciones/route.ts" "app/api/compras/requerimientos/[id]/comparativa/subir/route.ts" "app/api/compras/cotizaciones/[id]/elegir/route.ts" "app/api/compras/cotizaciones/[id]/route.ts"
git commit -m "feat(compras): una comparativa sugerida no escribe en el libro hasta confirmarse"
```

---

## Task 8: La corrección se graba y enseña

**Files:**
- Modify: `app/api/compras/requerimientos/[id]/comparativa/route.ts`
- Modify: `app/api/compras/comparativas/vincular/route.ts`
- Modify: `app/api/compras/presupuestos/route.ts`

- [ ] **Step 1: Grabar la corrección**

En el POST de `comparativa`, antes del update del RI: si `ri.comparativa_drive_id` no es null **y** es distinto del nuevo, insertar en `compras_comparativa_correcciones` con `descripcion: ri.descripcion` —copia del texto de **ese momento**—, `drive_id_anterior`, `drive_id_nuevo`, `corregido_por: user.id`.

Comentario: elegir donde no había nada **no es una corrección**, es una decisión original, y ya entra al aprendizaje por `origen = 'persona'`. Una corrección es alguien diciendo «eso que había, no».

Hay que agregar `descripcion, comparativa_drive_id` al `select()` literal del RI (línea ~53).

- [ ] **Step 2: El origen en los tres escritores**

- POST de `comparativa`: `comparativa_origen: "persona"` en el update que ya existe.
- `comparativas/vincular`: `comparativa_origen: "planilla"` (viene del link de la celda).
- `presupuestos`: `comparativa_origen: "persona"` donde escribe el `drive_id` con `.is(..., null)`.

- [ ] **Step 3: Verificar**

Run: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit && node scripts/revisar-exportaciones.mjs`
Expected: tipos PASS; exportaciones **ROMPE 1** (`altaDeOS.ts`, que ya venía así y es ajeno a esto).

- [ ] **Step 4: Commit**

```bash
git add "app/api/compras/requerimientos/[id]/comparativa/route.ts" app/api/compras/comparativas/vincular/route.ts app/api/compras/presupuestos/route.ts
git commit -m "feat(compras): corregir la comparativa a mano le enseña al sistema"
```

---

## Task 9: La pantalla

**Files:**
- Modify: `app/(app)/compras/requerimientos/[id]/Comparativa.tsx`

- [ ] **Step 1: Decirlo y ofrecer las dos salidas**

Con `comparativa_origen === "sugerida"`, el bloque del enlace dice que **lo eligió el sistema por parecido con pedidos anteriores** y ofrece, en el mismo lugar: **«Es ésta»** (POST a `confirmar`) y el botón de cambiar, que ya existe.

Arreglar además el texto que hoy sale con `comparativa_nombre` en null: decía *«la que enlaza la planilla»*, y ahora eso sale de `origen`, no del nombre.

Y el caso sin candidato: un pedido en comparativa sin ningún libro parecido queda sin enlace, y la ficha lo dice —«no se encontró ninguna comparativa parecida»— en vez de callarse, que es indistinguible de que el sistema no haya corrido.

Grillas con breakpoint (`grid-cols-1 sm:grid-cols-N`) y nada de `className="input w-N"` suelto: el ancho va en un `div` que envuelva al campo.

- [ ] **Step 2: Verificar**

Run: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit && node scripts/revisar-responsive.mjs`
Expected: tipos PASS; responsive **ROMPE 0 · APRETADO 0 · MIRAR 0**

- [ ] **Step 3: Commit**

```bash
git add "app/(app)/compras/requerimientos/[id]/Comparativa.tsx"
git commit -m "feat(compras): la ficha dice cuando el libro lo eligió el sistema"
```

---

## Task 10: El script que remide

**Files:**
- Create: `scripts/medir-sugerencia-de-comparativa.mts`

- [ ] **Step 1: Escribirlo**

El backtest temporal: para cada RI con planilla, predecir con **sólo los de número anterior**. Reutiliza `armarIndice`/`sugerirComparativa` de Task 2 — no reimplementa el parecido, que es lo que haría que el script y el código se separaran sin avisar.

Imprime top-1, top-3, top-5 y lleva **escritos adentro** los números del 17/12/2026: **71,6 % · 79,8 % · 81,7 %** sobre 1.703 casos. Si alguien lo corre y da muy distinto, algo cambió.

Carga `.env.local` leyendo el archivo (`ENV_PATH`), nunca por el shell.

- [ ] **Step 2: Correrlo**

Run: `ENV_PATH="…/.env.local" npx tsx scripts/medir-sugerencia-de-comparativa.mts`
Expected: 71,6 % / 79,8 % / 81,7 %

- [ ] **Step 3: Commit**

```bash
git add scripts/medir-sugerencia-de-comparativa.mts
git commit -m "test(compras): el backtest de la sugerencia de comparativa, con sus números"
```

---

## Cierre

- [ ] `npm test`
- [ ] `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`
- [ ] `npm run build` (con el dev server parado)
- [ ] `node scripts/revisar-arbol-commiteado.mjs`
- [ ] `node scripts/revisar-responsive.mjs`
- [ ] `node scripts/revisar-exportaciones.mjs` — se espera ROMPE 1 por `altaDeOS.ts`, que es anterior y ajeno
- [ ] Confirmar que el usuario aplicó la migración **antes** de pushear
