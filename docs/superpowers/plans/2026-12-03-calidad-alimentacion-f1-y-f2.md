# Alimentación F1 y F2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el laboratorio cargue en el SdG la granulometría de lo que entra a
los molinos Filler 1 y Filler 2, que el sistema calcule los seis números que
mira gerencia —piedra, binder y arena por molino— y que redibuje la planilla de
Google en vez de que alguien le tipee una columna por ensayo.

**Architecture:** Dos tablas propias en Calidad (`calidad_alimentacion_ensayos`
y `…_retenidos`), la cuenta entera en funciones puras bajo
`lib/calidad/alimentacion/`, y una escritura a Sheets que **deriva el layout
leyendo la planilla** y redibuja los dos bloques completos como valores, sin
fórmulas. Un freno impide escribir si la planilla tiene una fecha que el sistema
no tiene.

**Tech Stack:** Next.js 16 (App Router), Supabase/PostgREST, vitest, la capa de
Sheets de `lib/core/sheets.ts`.

**Spec:** [docs/superpowers/specs/2026-12-02-calidad-alimentacion-f1-y-f2-design.md](../specs/2026-12-02-calidad-alimentacion-f1-y-f2-design.md)

## Global Constraints

- **Todo en castellano**: nombres, comentarios, mensajes de pantalla y de commit.
- **Nunca `git add -A`**: puede haber otra sesión en el mismo árbol. Se agrega
  por nombre.
- **Los doce tamices son el único dato de la planilla que se escribe en código.**
  Anchos de bloque, posiciones de columna y cantidad de fechas se derivan al
  leer. Ver «Nada de la planilla se escribe en el código» en el spec.
- **Un `select()` va literal en la cadena**, nunca armado en una variable.
- **`traerTodo()`** de `lib/core/paginado.ts` en toda lectura que pueda pasar
  las 1.000 filas. `calidad_alimentacion_retenidos` crece a 12 filas por ensayo:
  a ~38 ensayos por año son ~456 filas/año, así que pasa las mil en el tercer
  año.
- **Las policies van envueltas**: `using ((select tiene_acceso_calidad()))`.
- **Un desplegable es `<Select>`**, un modal es `<Modal>`, una grilla lleva
  breakpoint (`grid-cols-1 sm:grid-cols-N`), y ningún ancho suelto al lado de un
  `.input`.
- **Al escribir en Sheets**: `USER_ENTERED`, números como número, fechas con
  `serialDelDia()`, prosa con `textoParaLaCelda()`.
- **Las migraciones las corre una persona.** Este plan escribe el archivo y
  **no lo aplica**.
- **Verificación**: `npm test`, `npm run tipos`,
  `NODE_OPTIONS=--max-old-space-size=8192 npm run build`,
  `node scripts/revisar-arbol-commiteado.mjs`, `node scripts/revisar-responsive.mjs`,
  `node scripts/revisar-exportaciones.mjs`, `node scripts/revisar-modales.mjs`.
  Hay hallazgos preexistentes que **no son de este trabajo**:
  `revisar-exportaciones` ROMPE 1 (`lib/mantenimiento/altaDeOS.ts`),
  `revisar-modales` ROMPE 1 (`NuevoProveedorModal.tsx`), `revisar-responsive`
  MIRAR 1 (`ensayos/reporte/ReporteClient.tsx`).

## Review Focus

Lo que el spec implica, ningún test de abajo ejercitaría solo, y le mordería a
una persona. Cada línea tiene su test asignado a la tarea que lo cubre.

1. **`muestra_inicial_g` en cero.** El `check` de la base lo frena, pero
   `reparto.ts` es puro y lo puede recibir igual: dividir por cero da `Infinity`
   y la pantalla mostraría `∞ %` sin fallar. → Task 1.
2. **Un ensayo con los doce retenidos en null.** Σ = 0, pasante 100 %, y los
   seis números dirían «todo arena» sobre un ensayo que no se pesó. → Task 1.
3. **La planilla leída mientras recalcula.** `leerValores()` corta solo, pero si
   alguien arma la lectura a mano el renglón de fechas vuelve vacío, el freno ve
   cero fechas y la escritura se niega con un mensaje sin sentido. → Task 4.
4. **Una celda del renglón de fechas que no es una fecha** (texto, un número
   suelto). Deriva un ancho de bloque equivocado **en silencio**, que es el
   defecto que este trabajo existe para matar. → Task 4.
5. **Dos ensayos del mismo molino y la misma fecha.** El `unique` tira `23505` y
   sin traducir le llega a quien carga como `duplicate key value violates…`.
   → Task 7.

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `lib/calidad/alimentacion/tamices.ts` | Los doce: rótulo, abertura en mm, balde. La única definición |
| `lib/calidad/alimentacion/reparto.ts` | De un ensayo a sus `%`, su pasante y sus tres baldes |
| `lib/calidad/alimentacion/promedios.ts` | De varios ensayos al promedio simple, al ponderado y a los seis |
| `lib/calidad/alimentacion/tipos.ts` | `Ensayo`, `Retenido`, `Molino` — sin lógica |
| `lib/calidad/alimentacion/cuerpo.ts` | Validar el cuerpo que llega a la ruta |
| `lib/calidad/alimentacion/consultas.ts` | Leer los ensayos con sus retenidos |
| `lib/calidad/alimentacion/planilla/leer.ts` | Derivar el layout de la grilla cruda, y el freno |
| `lib/calidad/alimentacion/planilla/dibujar.ts` | De los ensayos a los tres rectángulos |
| `lib/calidad/alimentacion/planilla/escribir.ts` | La E/S: leer, frenar, `asegurarColumnas`, `escribirBloque` |
| `app/api/calidad/alimentacion/ensayos/route.ts` | `GET` y `POST` |
| `app/api/calidad/alimentacion/ensayos/[id]/route.ts` | `PATCH` y `DELETE` |
| `app/(app)/calidad/ensayos/alimentacion/page.tsx` | Server component: lee y arma |
| `app/(app)/calidad/ensayos/alimentacion/AlimentacionClient.tsx` | Los seis arriba, las dos tablas abajo |
| `app/(app)/calidad/ensayos/alimentacion/FormularioDeEnsayo.tsx` | El `<Modal>` de carga y edición |
| `scripts/importar-alimentacion.mts` | La importación de una sola vez |

---

### Task 1: Los tamices y el reparto de un ensayo

Funciones puras, sin base y sin red. Es donde vive la definición de qué es
piedra, binder y arena.

**Files:**
- Create: `lib/calidad/alimentacion/tipos.ts`
- Create: `lib/calidad/alimentacion/tamices.ts`
- Create: `lib/calidad/alimentacion/reparto.ts`
- Test: `lib/calidad/alimentacion/reparto.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `type Molino = "Filler 1" | "Filler 2"`
  - `interface Retenido { abertura_mm: number; retenido_g: number | null }`
  - `interface Ensayo { id: string; molino: Molino; fecha: string; muestra_inicial_g: number; observaciones: string | null; retenidos: Retenido[] }`
  - `type Balde = "piedra" | "binder" | "arena"`
  - `interface Tamiz { rotulo: string; abertura_mm: number; balde: Balde }`
  - `const TAMICES: readonly Tamiz[]` — los doce, de mayor a menor abertura.
  - `function repartoDe(ensayo: Ensayo): Reparto`
  - `interface Reparto { porTamiz: { abertura_mm: number; porcentaje: number | null }[]; pasante: number; piedra: number; binder: number; arena: number; problema?: string }`

- [ ] **Step 1: Escribir el test que falla**

```ts
// lib/calidad/alimentacion/reparto.test.ts
import { describe, expect, it } from "vitest";
import { TAMICES } from "./tamices";
import { repartoDe } from "./reparto";

describe("TAMICES", () => {
  it("son doce, de mayor a menor abertura", () => {
    expect(TAMICES).toHaveLength(12);
    const aberturas = TAMICES.map((t) => t.abertura_mm);
    expect(aberturas).toEqual([...aberturas].sort((a, b) => b - a));
  });

  it("los cinco gruesos son pulgadas y son piedra salvo el 3/8\", que es binder", () => {
    expect(TAMICES.slice(0, 4).map((t) => t.balde)).toEqual(["piedra", "piedra", "piedra", "piedra"]);
    expect(TAMICES[4]).toMatchObject({ rotulo: '3/8"', abertura_mm: 9.51, balde: "binder" });
    expect(TAMICES.slice(5).every((t) => t.balde === "arena")).toBe(true);
  });

  it("el rótulo de los finos lleva almohadilla y el de los gruesos comillas", () => {
    expect(TAMICES[0]).toMatchObject({ rotulo: '1"', abertura_mm: 25.4 });
    expect(TAMICES[5]).toMatchObject({ rotulo: "#4", abertura_mm: 4.76 });
    expect(TAMICES[11]).toMatchObject({ rotulo: "#325", abertura_mm: 0.044 });
  });
});

/** Un ensayo con los gramos que se le pasen, en el orden de TAMICES. */
const ensayoCon = (inicial: number, gramos: (number | null)[]) => ({
  id: "x",
  molino: "Filler 1" as const,
  fecha: "2026-11-25",
  muestra_inicial_g: inicial,
  observaciones: null,
  retenidos: TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: gramos[i] ?? null })),
});

describe("repartoDe", () => {
  it("el porcentaje de un tamiz es sus gramos sobre la muestra inicial", () => {
    const r = repartoDe(ensayoCon(200, [50, ...Array(11).fill(0)]));
    expect(r.porTamiz[0].porcentaje).toBeCloseTo(25, 6);
  });

  it("los tres baldes y el pasante suman cien", () => {
    const r = repartoDe(ensayoCon(100, [10, 10, 10, 10, 20, 10, 5, 0, 0, 0, 0, 0]));
    expect(r.piedra + r.binder + r.arena).toBeCloseTo(100, 6);
  });

  it("el pasante es lo que falta para cien y va dentro de la arena", () => {
    // 40 de piedra, 20 de binder, 15 de arena pesada ⇒ 25 de pasante.
    const r = repartoDe(ensayoCon(100, [10, 10, 10, 10, 20, 15, 0, 0, 0, 0, 0, 0]));
    expect(r.pasante).toBeCloseTo(25, 6);
    expect(r.arena).toBeCloseTo(40, 6);
  });

  it("un pasante negativo se devuelve negativo y se señala", () => {
    // Medido en producción: 2 de 29 ensayos pesan más retenido que la muestra.
    // Recortarlo a cero escondería justo lo que hay que corregir.
    const r = repartoDe(ensayoCon(100, [60, 30, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(r.pasante).toBeCloseTo(-10, 6);
    expect(r.problema).toMatch(/pesa más|más que la muestra/i);
  });

  it("un tamiz sin pesar no es un cero: su porcentaje es null y la suma lo trata como cero", () => {
    // Las diez celdas vacías de la planilla caen en mallas de Arena, igual que
    // el pasante que las absorbe, así que el balde no se mueve.
    const r = repartoDe(ensayoCon(100, [10, 10, 10, 10, 20, 15, null, null, null, null, null, null]));
    expect(r.porTamiz[6].porcentaje).toBeNull();
    expect(r.arena).toBeCloseTo(40, 6);
  });

  it("una muestra inicial en cero no da infinito: da null y lo dice", () => {
    const r = repartoDe(ensayoCon(0, [10, ...Array(11).fill(0)]));
    expect(r.porTamiz.every((p) => p.porcentaje === null)).toBe(true);
    expect(r.piedra).toBe(0);
    expect(r.problema).toMatch(/muestra inicial/i);
  });

  it("un ensayo sin ningún retenido no dice «todo arena»: lo señala", () => {
    const r = repartoDe(ensayoCon(300, Array(12).fill(null)));
    expect(r.problema).toMatch(/no se pesó|ningún tamiz/i);
  });
});
```

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/calidad/alimentacion/reparto.test.ts`
Expected: FAIL — no existe `./tamices`.

- [ ] **Step 3: Escribir `lib/calidad/alimentacion/tipos.ts` y `tamices.ts`**

`TAMICES` lleva los doce en este orden exacto, con el balde de la tabla del
spec:

| rótulo | abertura_mm | balde |
|---|---|---|
| `1"` | 25.4 | piedra |
| `7/8"` | 22.6 | piedra |
| `5/8"` | 16 | piedra |
| `1/2"` | 12.7 | piedra |
| `3/8"` | 9.51 | binder |
| `#4` | 4.76 | arena |
| `#12` | 1.68 | arena |
| `#20` | 0.841 | arena |
| `#50` | 0.297 | arena |
| `#100` | 0.149 | arena |
| `#200` | 0.074 | arena |
| `#325` | 0.044 | arena |

El docstring del archivo dice por qué las aberturas van en milímetros y no como
número de malla: los cinco gruesos son pulgadas y un `1` como número de malla
querría decir otra cosa.

- [ ] **Step 4: Implementar `repartoDe(ensayo: Ensayo): Reparto` en `reparto.ts`**

El pasante es `100 − Σ porcentajes`, y entra en `arena`. `problema` acumula el
primero que aplique, en este orden: muestra inicial no positiva, ningún tamiz
pesado, pasante negativo.

- [ ] **Step 5: Correr el test y ver que pasa**

Run: `npx vitest run lib/calidad/alimentacion/reparto.test.ts`
Expected: PASS.

- [ ] **Step 6: Commitear**

```bash
git add lib/calidad/alimentacion/tipos.ts lib/calidad/alimentacion/tamices.ts lib/calidad/alimentacion/reparto.ts lib/calidad/alimentacion/reparto.test.ts
git commit -m "feat(calidad): el reparto de un ensayo de alimentación en piedra, binder y arena"
```

---

### Task 2: Los promedios y los seis números, contra la planilla real

El aserto que ata toda la cuenta. **El fixture se congela y trae los seis
números que la planilla mostraba**, leídos de sus celdas y no calculados: si el
esperado saliera de nuestra propia cuenta, el test no probaría nada.

**Files:**
- Modify: `scripts/medir-la-planilla-de-alimentacion.mts` (agregarle `--json`)
- Create: `lib/calidad/alimentacion/fixtures/ensayos-2026-12-03.json`
- Create: `lib/calidad/alimentacion/promedios.ts`
- Test: `lib/calidad/alimentacion/promedios.test.ts`

**Interfaces:**
- Consumes: `TAMICES`, `repartoDe`, `Ensayo` de Task 1.
- Produces:
  - `function promedioSimple(ensayos: Ensayo[]): PromedioPorTamiz[]`
  - `function promedioPonderado(ensayos: Ensayo[]): PromedioPorTamiz[]`
  - `interface PromedioPorTamiz { abertura_mm: number; porcentaje: number }`
  - `function losSeis(ensayos: Ensayo[]): { piedra: number; binder: number; arena: number; cuantos: number }`

- [ ] **Step 1: Agregarle `--json` al medidor y congelar el fixture**

`--json` imprime `{ "leidoEl": "YYYY-MM-DD", "ensayos": [...], "seisDeLaPlanilla": { "Filler 1": {piedra, binder, arena}, "Filler 2": {...} } }`.
Los seis salen de **leer la tablita de la planilla**, encontrándola por el
rótulo `Tamaño aproximado` en la columna que sea — nunca por una letra fija.

```bash
npx tsx scripts/medir-la-planilla-de-alimentacion.mts --json > lib/calidad/alimentacion/fixtures/ensayos-2026-12-03.json
```

- [ ] **Step 2: Escribir el test que falla**

```ts
// lib/calidad/alimentacion/promedios.test.ts
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ensayos-2026-12-03.json";
import { losSeis, promedioSimple, promedioPonderado } from "./promedios";
import type { Ensayo, Molino } from "./tipos";

const ensayos = fixture.ensayos as Ensayo[];
const de = (m: Molino) => ensayos.filter((e) => e.molino === m);

describe("los seis números, contra lo que la planilla mostraba", () => {
  // El esperado NO se calcula acá: viene de las celdas de la planilla, leídas
  // el mismo día que los gramos. Si saliera de nuestra cuenta, el test sería
  // circular. La tolerancia es 0,05 porque la planilla redondea a uno o dos
  // decimales según el molino.
  for (const molino of ["Filler 1", "Filler 2"] as Molino[]) {
    it(`reproduce los de ${molino}`, () => {
      const esperado = fixture.seisDeLaPlanilla[molino];
      const dio = losSeis(de(molino));
      expect(dio.piedra).toBeCloseTo(esperado.piedra, 1);
      expect(dio.binder).toBeCloseTo(esperado.binder, 1);
      expect(dio.arena).toBeCloseTo(esperado.arena, 1);
    });
  }

  it("dice sobre cuántos ensayos está hecho", () => {
    expect(losSeis(de("Filler 1")).cuantos).toBe(de("Filler 1").length);
  });

  it("sin ensayos no explota: devuelve ceros y cuantos en cero", () => {
    expect(losSeis([])).toEqual({ piedra: 0, binder: 0, arena: 0, cuantos: 0 });
  });
});

describe("los dos promedios", () => {
  it("el simple promedia los porcentajes de cada fecha", () => {
    expect(promedioSimple(de("Filler 1"))).toHaveLength(12);
  });

  it("el ponderado usa TODAS las fechas, que es lo que la planilla no hacía", () => {
    // A la fórmula de la planilla le falta una fecha en los dos bloques.
    // Acá el denominador es la suma de todas las muestras iniciales.
    const unos = promedioPonderado(de("Filler 2"));
    const total = de("Filler 2").reduce((a, e) => a + e.muestra_inicial_g, 0);
    const gramos = de("Filler 2").reduce(
      (a, e) => a + (e.retenidos.find((r) => r.abertura_mm === 25.4)?.retenido_g ?? 0),
      0
    );
    expect(unos.find((p) => p.abertura_mm === 25.4)!.porcentaje).toBeCloseTo((gramos / total) * 100, 6);
  });

  it("los dos promedios no son el mismo número", () => {
    expect(promedioSimple(de("Filler 1"))[0].porcentaje).not.toBeCloseTo(
      promedioPonderado(de("Filler 1"))[0].porcentaje,
      6
    );
  });
});
```

- [ ] **Step 3: Correr el test y ver que falla**

Run: `npx vitest run lib/calidad/alimentacion/promedios.test.ts`
Expected: FAIL — no existe `./promedios`.

- [ ] **Step 4: Implementar `promedios.ts`**

`losSeis` promedia por tamiz con `promedioSimple` y suma por balde, incluyendo
el pasante en arena — es lo que hace la planilla y reproducirlo es un anti-goal
del spec.

- [ ] **Step 5: Correr el test y ver que pasa**

Run: `npx vitest run lib/calidad/alimentacion/promedios.test.ts`
Expected: PASS, y los seis a menos de 0,05 de los de la planilla.

- [ ] **Step 6: Commitear**

```bash
git add lib/calidad/alimentacion/promedios.ts lib/calidad/alimentacion/promedios.test.ts lib/calidad/alimentacion/fixtures/ensayos-2026-12-03.json scripts/medir-la-planilla-de-alimentacion.mts
git commit -m "feat(calidad): los seis números de alimentación, atados a lo que la planilla mostraba"
```

---

### Task 3: La migración y la validación del cuerpo

**Files:**
- Create: `supabase/migrations/<generado>_calidad_alimentacion.sql`
- Create: `lib/calidad/alimentacion/cuerpo.ts`
- Test: `lib/calidad/alimentacion/cuerpo.test.ts`

**Interfaces:**
- Consumes: `TAMICES`, `Molino` de Task 1.
- Produces:
  - `interface EnsayoQueLlega { molino?: string; fecha?: string; muestra_inicial_g?: unknown; observaciones?: string | null; retenidos?: { abertura_mm?: unknown; retenido_g?: unknown }[] }`
  - `function validarEnsayo(cuerpo: EnsayoQueLlega): { ensayo: EnsayoValidado; retenidos: RetenidoValidado[] } | { problema: string }`

- [ ] **Step 1: Generar el archivo de migración**

```bash
npm run migracion "calidad alimentacion"
```

- [ ] **Step 2: Escribir la migración**

Las dos tablas tal como las fija el spec en «El modelo», más
`sheets_pendiente boolean not null default false` en `ensayos`. Las cuatro
policies: leer con `using ((select tiene_acceso_calidad()))`, escribir con
`using ((select puede_editar_calidad())) with check ((select puede_editar_calidad()))`.
Índice por `(molino, fecha)` — que ya lo da el `unique` — y uno por
`ensayo_id` en retenidos.

El encabezado del archivo dice por qué `molino` es texto con `check` y no una FK
a `produccion_molinos`: ese catálogo está cerrado con `tiene_acceso_produccion()`
y daría cero molinos sin error a quien tenga Calidad y no Producción.

- [ ] **Step 3: Escribir el test que falla**

```ts
// lib/calidad/alimentacion/cuerpo.test.ts
import { describe, expect, it } from "vitest";
import { validarEnsayo } from "./cuerpo";

const bueno = {
  molino: "Filler 1",
  fecha: "2026-11-25",
  muestra_inicial_g: 377.45,
  retenidos: [{ abertura_mm: 25.4, retenido_g: 170.16 }],
};

describe("validarEnsayo", () => {
  it("acepta un ensayo mínimo", () => {
    const r = validarEnsayo(bueno);
    expect("problema" in r).toBe(false);
  });

  it("pide el molino, y sólo acepta los dos que existen", () => {
    expect(validarEnsayo({ ...bueno, molino: undefined })).toMatchObject({ problema: expect.stringMatching(/molino/i) });
    expect(validarEnsayo({ ...bueno, molino: "Filler 3" })).toMatchObject({ problema: expect.stringMatching(/molino/i) });
  });

  it("pide la fecha en formato ISO", () => {
    expect(validarEnsayo({ ...bueno, fecha: "25/11/2026" })).toMatchObject({ problema: expect.stringMatching(/fecha/i) });
  });

  it("pide una muestra inicial positiva", () => {
    expect(validarEnsayo({ ...bueno, muestra_inicial_g: 0 })).toMatchObject({ problema: expect.stringMatching(/muestra inicial/i) });
    expect(validarEnsayo({ ...bueno, muestra_inicial_g: -3 })).toMatchObject({ problema: expect.stringMatching(/muestra inicial/i) });
  });

  it("rechaza una abertura que no es de los doce tamices", () => {
    const r = validarEnsayo({ ...bueno, retenidos: [{ abertura_mm: 9.9, retenido_g: 1 }] });
    expect(r).toMatchObject({ problema: expect.stringMatching(/tamiz|abertura/i) });
  });

  it("vacío y cero son dos cosas distintas y las conserva", () => {
    const r = validarEnsayo({
      ...bueno,
      retenidos: [
        { abertura_mm: 25.4, retenido_g: 0 },
        { abertura_mm: 22.6, retenido_g: null },
      ],
    });
    if ("problema" in r) throw new Error(r.problema);
    expect(r.retenidos.find((x) => x.abertura_mm === 25.4)!.retenido_g).toBe(0);
    expect(r.retenidos.find((x) => x.abertura_mm === 22.6)!.retenido_g).toBeNull();
  });

  it("completa los doce tamices: los que no vinieron entran en null", () => {
    const r = validarEnsayo(bueno);
    if ("problema" in r) throw new Error(r.problema);
    expect(r.retenidos).toHaveLength(12);
  });

  it("rechaza un retenido negativo", () => {
    expect(
      validarEnsayo({ ...bueno, retenidos: [{ abertura_mm: 25.4, retenido_g: -1 }] })
    ).toMatchObject({ problema: expect.stringMatching(/negativ/i) });
  });
});
```

- [ ] **Step 4: Correr el test y ver que falla**

Run: `npx vitest run lib/calidad/alimentacion/cuerpo.test.ts`
Expected: FAIL — no existe `./cuerpo`.

- [ ] **Step 5: Implementar `cuerpo.ts`**

Mensajes en castellano, del estilo de los de `cuerpoDeLaMuestra.ts` («Falta la
fecha del ensayo.», «La muestra inicial tiene que ser mayor que cero.»).

- [ ] **Step 6: Correr el test y ver que pasa**

Run: `npx vitest run lib/calidad/alimentacion/cuerpo.test.ts`
Expected: PASS.

- [ ] **Step 7: Commitear**

```bash
git add supabase/migrations lib/calidad/alimentacion/cuerpo.ts lib/calidad/alimentacion/cuerpo.test.ts
git commit -m "feat(calidad): el modelo de alimentación y la validación del cuerpo"
```

---

### Task 4: Derivar el layout de la planilla, y el freno

De la grilla cruda a dónde está cada cosa. **Ninguna posición se escribe en
código**, que es la regla del spec. Es puro: recibe `unknown[][]`.

**Files:**
- Create: `lib/calidad/alimentacion/planilla/leer.ts`
- Test: `lib/calidad/alimentacion/planilla/leer.test.ts`

**Interfaces:**
- Consumes: `TAMICES`, `Molino` de Task 1; `fechaDeSheets` de `lib/core/fechaDeSheets.ts`.
- Produces:
  - `interface BloqueLeido { molino: Molino; filaFecha: number; filaPrimerTamiz: number; fechas: { iso: string; columna: number }[]; columnaResumen: number }`

**Las filas van en base 1 y las columnas en base 0**, que es lo que esperan
`escribirBloque()` y `letraDeColumna()`. No es un detalle: `letraDeColumna` es
0-based y el 21/10/2026 un script le pasó un `6` creyendo que era la F, escribió
en la G y dejó seis OT diciendo «EQUIPO: Planta filler 1». El docstring del
archivo lo dice.
  - `function leerElLayout(grilla: unknown[][]): { bloques: BloqueLeido[] } | { problema: string }`
  - `function ensayosDeLaGrilla(grilla: unknown[][], bloques: BloqueLeido[]): Ensayo[]`
  - `function loQueLaPlanillaTieneDeMas(bloques: BloqueLeido[], ensayos: Ensayo[]): { molino: Molino; fecha: string }[]`

- [ ] **Step 1: Escribir el test que falla**

```ts
// lib/calidad/alimentacion/planilla/leer.test.ts
import { describe, expect, it } from "vitest";
import { leerElLayout, loQueLaPlanillaTieneDeMas } from "./leer";
import type { Ensayo } from "../tipos";

/** Una grilla mínima con los dos bloques y dos fechas en el primero. */
const grilla = (): unknown[][] => {
  const g: unknown[][] = Array.from({ length: 40 }, () => []);
  g[2] = ["Filler 1"];
  g[3] = ["Fecha:", "8/7/2026", "", "25/11/2026", "", "Promedio"];
  g[4] = ["Muestra inicial (g)", 200.41, "", 377.45];
  g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)"];
  g[20] = ["Filler 2"];
  g[21] = ["Fecha:", "8/7/2026", "", "Promedio"];
  g[22] = ["Muestra inicial (g)", 205.97];
  g[23] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Malla (mm)"];
  return g;
};

describe("leerElLayout", () => {
  it("encuentra los dos bloques por el nombre del molino en la columna A", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques.map((b) => b.molino)).toEqual(["Filler 1", "Filler 2"]);
    expect(r.bloques[0].filaFecha).toBe(4);
    expect(r.bloques[1].filaFecha).toBe(22);
  });

  it("deriva el ancho: cuenta fechas hasta la primera columna que no lo es", () => {
    // Es el defecto que este trabajo existe para matar: el 26/11/2026 el
    // medidor tenía el ancho escrito a mano y el 02/12 se salteó el ensayo
    // nuevo sin decir nada.
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toEqual([
      { iso: "2026-07-08", columna: 1 },
      { iso: "2026-11-25", columna: 3 },
    ]);
    expect(r.bloques[1].fechas).toHaveLength(1);
  });

  it("el resumen arranca en la primera columna que no es una fecha", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].columnaResumen).toBe(5);
  });

  it("lee las fechas en d/m y no en m/d", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas[0].iso).toBe("2026-07-08");
  });

  it("una celda del renglón de fechas que no es fecha corta el bloque, no lo adivina", () => {
    const g = grilla();
    g[3] = ["Fecha:", "8/7/2026", "", "basura", "", "25/11/2026"];
    const r = leerElLayout(g);
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toHaveLength(1);
  });

  it("una grilla sin ninguna fecha es un problema, no un bloque vacío", () => {
    // Es lo que devuelve una planilla que está recalculando.
    const g = grilla();
    g[3] = ["Fecha:"];
    g[21] = ["Fecha:"];
    expect(leerElLayout(g)).toMatchObject({ problema: expect.stringMatching(/recalculando|sin fechas|no trajo/i) });
  });

  it("una grilla sin los dos molinos es un problema", () => {
    expect(leerElLayout([[]])).toMatchObject({ problema: expect.stringMatching(/molino|bloque/i) });
  });
});

describe("loQueLaPlanillaTieneDeMas", () => {
  const unEnsayo = (molino: Ensayo["molino"], fecha: string) =>
    ({ id: "x", molino, fecha, muestra_inicial_g: 1, observaciones: null, retenidos: [] }) as Ensayo;

  it("nombra las fechas que están en la planilla y no en el sistema", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(loQueLaPlanillaTieneDeMas(r.bloques, [unEnsayo("Filler 1", "2026-07-08")])).toEqual([
      { molino: "Filler 1", fecha: "2026-11-25" },
      { molino: "Filler 2", fecha: "2026-07-08" },
    ]);
  });

  it("con el sistema al día no sobra nada", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(
      loQueLaPlanillaTieneDeMas(r.bloques, [
        unEnsayo("Filler 1", "2026-07-08"),
        unEnsayo("Filler 1", "2026-11-25"),
        unEnsayo("Filler 2", "2026-07-08"),
      ])
    ).toEqual([]);
  });

  it("que el sistema tenga una fecha de más no sobra: eso es un ensayo nuevo", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    const todos = [
      unEnsayo("Filler 1", "2026-07-08"),
      unEnsayo("Filler 1", "2026-11-25"),
      unEnsayo("Filler 2", "2026-07-08"),
      unEnsayo("Filler 2", "2026-12-01"),
    ];
    expect(loQueLaPlanillaTieneDeMas(r.bloques, todos)).toEqual([]);
  });
});
```

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/calidad/alimentacion/planilla/leer.test.ts`
Expected: FAIL — no existe `./leer`.

- [ ] **Step 3: Implementar `leer.ts`**

El bloque se encuentra por la celda de la columna A que dice el nombre del
molino; `filaFecha` es la siguiente, `filaPrimerTamiz` es `filaFecha + 3`. Las
fechas se leen de a dos columnas con `fechaDeSheets()`. `ensayosDeLaGrilla` lee
los doce gramos de cada columna de fecha, dejando `null` donde la celda está
vacía.

- [ ] **Step 4: Correr el test y ver que pasa**

Run: `npx vitest run lib/calidad/alimentacion/planilla/leer.test.ts`
Expected: PASS.

- [ ] **Step 5: Comprobarlo contra la planilla de verdad**

Run: `npx tsx scripts/medir-la-planilla-de-alimentacion.mts`
Expected: 15 fechas en Filler 1 y 14 en Filler 2 al 03/12/2026 — **o más, si
alguien cargó: el número no es el aserto, lo es que coincida con lo que el
medidor informa el mismo día.**

- [ ] **Step 6: Commitear**

```bash
git add lib/calidad/alimentacion/planilla/leer.ts lib/calidad/alimentacion/planilla/leer.test.ts
git commit -m "feat(calidad): derivar el layout de la planilla de alimentación en vez de escribirlo"
```

---

### Task 5: Dibujar los tres rectángulos

Puro: de los ensayos a las celdas. No toca la red.

**Files:**
- Create: `lib/calidad/alimentacion/planilla/dibujar.ts`
- Test: `lib/calidad/alimentacion/planilla/dibujar.test.ts`

**Interfaces:**
- Consumes: Task 1 entero, `promedioSimple` / `promedioPonderado` / `losSeis` de Task 2, `BloqueLeido` de Task 4.
- Produces:
  - `interface Rectangulo { columnaInicial: number; filaInicial: number; filas: (string | number)[][] }`
  - `function dibujarLaPlanilla(ensayos: Ensayo[], bloques: BloqueLeido[]): Rectangulo[]`

- [ ] **Step 1: Escribir el test que falla**

```ts
// lib/calidad/alimentacion/planilla/dibujar.test.ts
```

Casos, con sus asertos:

- `los dos resúmenes arrancan en la misma columna` — con 15 ensayos en un molino
  y 14 en el otro, los dos rectángulos de resumen tienen el mismo
  `columnaInicial`, y es `1 + 2 × 15 + 2`.
- `el molino más corto queda con un par de columnas en blanco antes del resumen`
  — las dos celdas anteriores a su resumen son `""`.
- `las fechas van en orden y como serial, no como texto` — la primera celda del
  renglón de fechas es `serialDelDia("2026-07-08")`, un número.
- `un tamiz sin pesar va vacío y un cero va cero` — `""` contra `0`.
- `el porcentaje se escribe calculado, nunca una fórmula` — ninguna celda
  empieza con `=`.
- `rellena hasta el ancho anterior cuando el bloque se achica` — con un bloque
  que antes tenía 3 fechas y ahora tiene 2, el rectángulo llega hasta la columna
  vieja y las últimas celdas son `""`.
- `la tablita lleva los seis y los rótulos viejos de la planilla` — dice
  `Arena (0 a 6mm)`, `Binder (6 a 10mm)` y `Piedra (mayor a 12)`, que es la
  decisión del usuario del 02/12/2026, y los valores son los de `losSeis`.
- `sin ensayos de un molino no dibuja ese bloque` — devuelve los rectángulos del
  otro.

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/calidad/alimentacion/planilla/dibujar.test.ts`
Expected: FAIL — no existe `./dibujar`.

- [ ] **Step 3: Implementar `dibujar.ts`**

La columna de los dos resúmenes es `1 + 2 × max(fechas de los dos bloques) + 2`.

- [ ] **Step 4: Correr el test y ver que pasa**

Run: `npx vitest run lib/calidad/alimentacion/planilla/dibujar.test.ts`
Expected: PASS.

- [ ] **Step 5: Commitear**

```bash
git add lib/calidad/alimentacion/planilla/dibujar.ts lib/calidad/alimentacion/planilla/dibujar.test.ts
git commit -m "feat(calidad): dibujar los bloques de alimentación como valores, sin fórmulas"
```

---

### Task 6: La escritura a Sheets

La única parte con E/S. Orquesta: leer → frenar → `asegurarColumnas` →
`escribirBloque` ×3.

**Files:**
- Create: `lib/calidad/alimentacion/planilla/escribir.ts`
- Modify: `scripts/revisar-exportaciones.mjs` (declarar el archivo nuevo)
- Modify: `docs/VARIABLES-VERCEL.md` (la variable nueva)

**Interfaces:**
- Consumes: Tasks 4 y 5; `leerValores`, `estaCalculando`, `asegurarColumnas`, `escribirBloque` de `lib/core/sheets.ts`.
- Produces:
  - `async function redibujarLaPlanilla(ensayos: Ensayo[], opciones?: { confirmarEncogimiento?: boolean }): Promise<{ ok: true } | { ok: false; error: string; fechasQueSobran?: { molino: Molino; fecha: string }[] }>`

- [ ] **Step 1: Implementar `escribir.ts`**

El id de la planilla sale de `process.env.GOOGLE_SHEETS_ALIMENTACION_ID ?? ""`,
como el resto de los módulos. El orden es:

1. `leerValores` de la pestaña entera. Si `estaCalculando()`, devolver
   `{ ok: false, error: … }` con el texto de `errorDeCalculo()`. **No escribir.**
2. `leerElLayout`. Si da problema, devolverlo.
3. `loQueLaPlanillaTieneDeMas`. Si trae algo y no vino
   `confirmarEncogimiento`, devolver `ok: false` **nombrando las fechas**, con
   un mensaje que diga que hay que importarlas o sacarlas de la planilla — no
   «reintentar», porque reintentar no lo arregla nunca.
4. `dibujarLaPlanilla`, `asegurarColumnas` hasta la columna más a la derecha que
   se vaya a escribir, y `escribirBloque` por cada rectángulo.
5. Un fallo de Google se devuelve **con su texto sin traducir**.

El docstring del archivo explica por qué un fallo se cura solo —el dibujo es
completo, así que la próxima escritura que salga bien se lleva lo anterior— y
por qué una negativa del freno **no**.

- [ ] **Step 2: Declararlo en `revisar-exportaciones`**

Entrada nueva con estrategia **`cola`** y el argumento escrito: el pendiente
vive en `calidad_alimentacion_ensayos.sheets_pendiente` y el dibujo es completo,
así que ninguna escritura posterior pierde lo anterior.

- [ ] **Step 3: Correrlo y ver que no agrega hallazgos**

Run: `node scripts/revisar-exportaciones.mjs`
Expected: ROMPE 1 — sólo el preexistente `lib/mantenimiento/altaDeOS.ts`.

- [ ] **Step 4: Anotar `GOOGLE_SHEETS_ALIMENTACION_ID` en `docs/VARIABLES-VERCEL.md`**

Con el id de la planilla (`1T2e4oWDKBUPwx46YGKhjFAIfB_1aknS79v9vWGFLZyk`) y la
nota de que sin ella la primera escritura falla del lado de Google.

- [ ] **Step 5: Commitear**

```bash
git add lib/calidad/alimentacion/planilla/escribir.ts scripts/revisar-exportaciones.mjs docs/VARIABLES-VERCEL.md
git commit -m "feat(calidad): redibujar la planilla de alimentación, con el freno que no la deja vaciar"
```

---

### Task 7: Las rutas

**Files:**
- Create: `lib/calidad/alimentacion/consultas.ts`
- Create: `app/api/calidad/alimentacion/ensayos/route.ts` — **`POST` solamente**
- Create: `app/api/calidad/alimentacion/ensayos/[id]/route.ts` — `PATCH` y `DELETE`
- Create: `app/api/calidad/alimentacion/planilla/route.ts` — `POST`, el reintento
- Test: `lib/calidad/alimentacion/rutaDeEnsayos.test.ts`

**No hay `GET`**: la pantalla es un server component y lee con `traerEnsayos`
directamente; después de guardar se refresca con `router.refresh()`. Una ruta de
lectura que nadie llama es código muerto que igual hay que mantener.

**`planilla/route.ts` es el reintento** y no hace nada más: vuelve a llamar a
`redibujarLaPlanilla` con todos los ensayos y apaga `sheets_pendiente` si sale
bien. **Nunca levanta el freno** — el único que lo levanta es el `DELETE`.

**Interfaces:**
- Consumes: Tasks 3 y 6; `puedeEditarCalidad` / `tieneAccesoCalidad` de `lib/calidad/auth.ts`; `auditar` y `nombreParaAuditoria` de `lib/core/auditoria.ts`; `traerTodo` de `lib/core/paginado.ts`; `supabaseDeMentira` de `lib/core/supabaseDeMentira.ts`.
- Produces:
  - `async function traerEnsayos(supabase, molino?: Molino): Promise<Ensayo[]>`

- [ ] **Step 1: Escribir el test de ruta que falla**

Es un test de **cableado**, que es lo único que justifica un test de ruta en
este repo: lo de abajo no se puede sacar a `lib/`.

```ts
// lib/calidad/alimentacion/rutaDeEnsayos.test.ts
```

Casos, con sus asertos:

- `sin permiso de edición no inserta nada y contesta 403`.
- `un cuerpo que la validación rechaza no inserta, no escribe la planilla y contesta 400`.
- `si fallan los retenidos borra el ensayo recién creado` — la misma lección que
  `app/api/calidad/ensayos/muestras/route.ts`: un ensayo sin retenidos se lee
  como una granulometría que dio cero.
- `dos ensayos del mismo molino y la misma fecha contestan un mensaje en castellano, no el 23505 de Postgres` — el texto nombra el molino y la fecha.
- `una planilla que no se deja escribir no voltea lo ya guardado: prende sheets_pendiente y lo dice con el texto de Google`.
- `una negativa del freno nombra las fechas y no ofrece reintentar`.
- `el DELETE audita antes de borrar` — si `auditar` falla, no se borra nada.
- `el DELETE audita con el verbo borrar, el módulo calidad y el id del ensayo`.
- `el reintento de la planilla no levanta el freno` — con una fecha de más en la
  planilla, `POST /planilla` vuelve a negarse y no escribe.

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/calidad/alimentacion/rutaDeEnsayos.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `consultas.ts` y las dos rutas**

`traerEnsayos` lee con `traerTodo()` y la cadena de `select` **literal**:
`"id, molino, fecha, muestra_inicial_g, observaciones, sheets_pendiente"`, y los
retenidos en una segunda consulta por `ensayo_id` — `calidad_alimentacion_retenidos`
no tiene otra relación hacia `ensayos`, así que no hay embed ambiguo, pero son
dos consultas y no 2N.

`DELETE` llama a `auditar()` **antes** del borrado, con
`{ modulo: "calidad", entidad: "calidad_alimentacion_ensayos", entidadId: id, accion: "borrar", usuario, contexto: { molino, fecha, muestra_inicial_g } }`,
y si no entra, no borra. Después redibuja con `confirmarEncogimiento: true`.

- [ ] **Step 4: Correr el test y ver que pasa**

Run: `npx vitest run lib/calidad/alimentacion/rutaDeEnsayos.test.ts`
Expected: PASS.

- [ ] **Step 5: Commitear**

```bash
git add lib/calidad/alimentacion/consultas.ts lib/calidad/alimentacion/rutaDeEnsayos.test.ts app/api/calidad/alimentacion
git commit -m "feat(calidad): las rutas de los ensayos de alimentación, con el borrado auditado"
```

---

### Task 8: Las pantallas y el menú

**Files:**
- Create: `app/(app)/calidad/ensayos/alimentacion/page.tsx`
- Create: `app/(app)/calidad/ensayos/alimentacion/AlimentacionClient.tsx`
- Create: `app/(app)/calidad/ensayos/alimentacion/FormularioDeEnsayo.tsx`
- Modify: `lib/core/nav.ts` (el ítem nuevo y el comentario que queda falso)

**Interfaces:**
- Consumes: Tasks 1, 2 y 7.
- Produces: nada que otra tarea use.

- [ ] **Step 1: Escribir las tres pantallas**

- `page.tsx` es server component: `traerEnsayos`, `losSeis` por molino,
  `promedioSimple` y `promedioPonderado`, y se lo pasa al cliente.
- `AlimentacionClient.tsx` dibuja, en este orden: la tablita de los seis —con
  **los tamices nombrados** (`Arena (#4 y más fino)`, `Binder (3/8")`,
  `Piedra (1/2" y arriba)`) y cuántos ensayos la forman—, y después una tabla
  por molino, **cada una en su contenedor con `overflow-x-auto`**. El molino se
  nombra con `nombreDelMolino()` de `lib/produccion/molinos/formato.ts`, o con
  la misma regla: «molino Filler 1», nunca «Filler 1» pelado.
  Los seis van con **dos decimales en los dos molinos**.
  Un ensayo con `problema` se señala al lado de su columna.
  **Y arriba de todo, cuando hay algún ensayo con `sheets_pendiente`**, una
  franja que dice qué pasó con la planilla. Son dos mensajes distintos y
  confundirlos es ofrecer un botón que no puede funcionar: un **fallo** de
  Google lleva su texto sin traducir y un botón «Reintentar»; una **negativa
  del freno** nombra las fechas que la planilla tiene de más y dice que hay que
  importarlas o sacarlas de la planilla, **sin** botón de reintentar.
- `FormularioDeEnsayo.tsx` es un `<Modal>` con `useBorrador` y `tocado`, molino
  en `<Select>`, y los doce campos de gramos en
  `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`. Ningún ancho suelto al lado de un
  `.input`: el que haga falta va en un `div` que lo envuelva.

- [ ] **Step 2: Agregar el ítem al menú y arreglar el comentario que queda falso**

En `lib/core/nav.ts`, dentro de los `children` de Ensayos, después de
«Cargar muestra»: `{ label: "Alimentación F1 y F2", href: "/calidad/ensayos/alimentacion", modulo: "calidad" }`.

**Y corregir el comentario de ese subgrupo**, que hoy dice que Ensayos es «el
único sin planilla: acá el SdG es el único lugar». Deja de ser cierto con esta
pantalla, y un comentario que promete lo contrario de lo que pasa es peor que no
tenerlo. Lo mismo en `docs/CALIDAD-ENSAYOS.md` y en el renglón de Calidad de
`CLAUDE.md` — eso va en la Task 10.

- [ ] **Step 3: Correr los chequeos de pantalla**

Run: `node scripts/revisar-responsive.mjs`
Expected: ROMPE 0 · APRETADO 0 · MIRAR 1 — sólo el preexistente de
`ensayos/reporte/ReporteClient.tsx`.

Run: `node scripts/revisar-modales.mjs`
Expected: ROMPE 1 — sólo el preexistente `NuevoProveedorModal.tsx`.

- [ ] **Step 4: Commitear**

```bash
git add app/\(app\)/calidad/ensayos/alimentacion lib/core/nav.ts
git commit -m "feat(calidad): la pantalla de Alimentación F1 y F2"
```

---

### Task 9: La importación de una sola vez

**Files:**
- Create: `scripts/importar-alimentacion.mts`

**Interfaces:**
- Consumes: Tasks 2, 4 y 7.
- Produces: nada.

- [ ] **Step 1: Escribir el script**

Lee la pestaña, deriva el layout con `leerElLayout`, saca los ensayos con
`ensayosDeLaGrilla` y los inserta. Es **idempotente** por
`unique (molino, fecha)`: usa `upsert` con `onConflict: "molino,fecha"` e
`ignoreDuplicates: true`, así que correrlo dos veces no duplica.

Al terminar **imprime los seis calculados al lado de los seis que la planilla
trae en ese momento**, leídos de su tablita. Si difieren en más de 0,05, sale
con código 1 y dice «algo se leyó mal: no sigas».

Nunca escribe la planilla.

- [ ] **Step 2: Correrlo en seco**

Run: `npx tsx scripts/importar-alimentacion.mts --simular`
Expected: imprime cuántos ensayos entraría a insertar y la comparación de los
seis, sin tocar la base.

- [ ] **Step 3: Commitear**

```bash
git add scripts/importar-alimentacion.mts
git commit -m "feat(calidad): importar de una sola vez los ensayos de alimentación de la planilla"
```

---

### Task 10: La documentación y la verificación final

**Files:**
- Modify: `docs/CALIDAD-ENSAYOS.md`
- Modify: `CLAUDE.md` (el renglón de Calidad)

- [ ] **Step 1: Escribir la sección en `docs/CALIDAD-ENSAYOS.md`**

`## Alimentación F1 y F2`, con lo que no se deduce del código: que el juego de
tamices son pulgadas y mallas y por eso no entra al catálogo de productos; que
vacío y cero son distintos y las diez celdas vacías caen todas en Arena, así que
hoy no mueven ningún número; que el layout se deriva y nada se escribe en
código, con la historia de los seis días; que el freno cubre los dos peligros; y
los tres ensayos que no cierran.

**Y corregir lo que esta pantalla vuelve falso:** el documento dice que en
Ensayos «no hay planilla ninguna» y que «no existen `sheets_fila` ni
`sheets_pendiente`».

- [ ] **Step 2: Corregir el renglón de Calidad de `CLAUDE.md`**

Agregar Alimentación con sus enlaces al spec y al plan, y **corregir la frase
que dice que en Ensayos no hay planilla**. Mismo motivo: ese archivo ya se
corrigió tres veces por decir un número que el código desmentía.

- [ ] **Step 3: Correr la verificación entera**

```bash
npm test
npm run tipos
NODE_OPTIONS=--max-old-space-size=8192 npm run build
node scripts/revisar-arbol-commiteado.mjs
```

Expected: tests en verde, `tipos` sin salida, build completo, y
`revisar-arbol-commiteado` sin faltantes.

- [ ] **Step 4: Commitear**

```bash
git add docs/CALIDAD-ENSAYOS.md CLAUDE.md
git commit -m "docs(calidad): Alimentación F1 y F2, y lo que deja de ser cierto de Ensayos"
```

---

## Después del plan: lo que hace una persona

No es código y por eso no es una tarea. En este orden, y está en el spec:

0. Avisarle a quien carga que deje de tipear en la planilla.
1. Sacar una copia de la pestaña.
2. Cargar `GOOGLE_SHEETS_ALIMENTACION_ID` en Vercel y en los `.env.local`.
3. Correr la migración a mano en el editor SQL de Supabase.
4. Correr `scripts/importar-alimentacion.mts` y verificar que los seis den.
5. Recién entonces dejar que el SdG escriba.
