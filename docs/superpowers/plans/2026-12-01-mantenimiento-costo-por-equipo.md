# Costo de mantenimiento por máquina y por mes — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el SdG diga cuánto costó mantener cada máquina, mes por mes,
leyendo la imputación analítica de Odoo y discriminando por cuenta contable.

**Architecture:** Odoo es la fuente del costo comprado. Un lector impuro trae
las líneas de factura de las seis cuentas elegidas, paginando; dos módulos puros
—uno que reparte una línea entre máquinas y otro que arma la grilla y la
conciliación— hacen toda la lógica, y son los que tienen tests. La pantalla
`/mantenimiento/costos` es un Server Component que recibe el período por
`searchParams`. La ficha del equipo cambia sólo su pata `materiales`.

**Tech Stack:** Next.js 16 (App Router, Server Components), TypeScript, Odoo 17
por JSON-RPC (`lib/odoo/client.ts`), Supabase, vitest.

**Spec:** [docs/superpowers/specs/2026-12-01-mantenimiento-costo-por-equipo-design.md](../specs/2026-12-01-mantenimiento-costo-por-equipo-design.md)

## Global Constraints

- Todo en **castellano**: nombres, comentarios, textos de pantalla y de commit.
- Las seis cuentas, por código: `5.2.1.01.220` Repuestos, `601401000000`
  Combustibles y lubricantes, `114001000000` Materiales e insumos,
  `601608000000` Mantenimiento y reparaciones, `5.1.1.01.011` Fletes y Acarreos,
  `606010100000` Herramientas.
- El monto es **`price_subtotal`** (neto), **negado cuando el comprobante es
  `in_refund`**. Nunca `balance`: está en moneda de la empresa y hay facturas en
  otra moneda.
- El mes lo define **`date`** (fecha contable), nunca `invoice_date`.
- Las **dos empresas se suman**. Un equipo tiene una analítica por empresa.
- Un equipo que no resuelve a una analítica **no vale 0**: va a la lista «no se
  pueden medir» con su motivo.
- La ficha del equipo muestra `materiales` **desde 2025-01-01**; antes, nada,
  con el motivo.
- Odoo se **lee** y nunca se escribe: sólo `search_read`, `search_count`,
  `read_group`.
- `npm test`, `npx tsc --noEmit`, `npm run build` y
  `node scripts/revisar-arbol-commiteado.mjs` tienen que pasar antes de dar por
  buena cualquier tarea. **Nunca `git add -A`**: los archivos van por nombre.
- Una grilla de tres o más columnas lleva breakpoint, y un `<table>` va dentro
  de un contenedor con scroll (343 px útiles en el teléfono).
- `className="input w-20"` no mide 20: el ancho va en un `div` que envuelva al
  campo.

## Review Focus

Cinco cosas que el diseño implica, que ninguna tarea ejercita por su cuenta, y
que son las que más probablemente muerdan a quien use esto. Cada una tiene su
test agregado a la tarea que es dueña del código.

1. **Un id de analítica que ya no existe en Odoo** sigue escrito en
   `analytic_distribution` de una línea vieja. No tiene que contarse ni romper
   la grilla. → Tarea 2.
2. **Una distribución que no suma 100 %** (imputación parcial: `{"148": 60}`).
   El 40 % restante no pertenece a ninguna máquina y tiene que caer en la
   conciliación, no repartirse. → Tarea 5.
3. **Un mes sin ninguna línea** dentro del período elegido: la columna existe y
   vale $0, no desaparece ni queda `NaN`. → Tarea 5.
4. **Odoo sin credenciales o caído**: la pantalla y la ficha lo dicen; no
   muestran ceros ni caen de vuelta al número viejo de RI. → Tareas 6 y 8.
5. **Un período inválido por `searchParams`** (`?desde=hola`, mes 13, `desde`
   posterior a `hasta`): se cae al período por defecto en vez de mandarle a Odoo
   un dominio sin sentido. → Tarea 7.

---

### Task 1: La coincidencia exacta le gana a la de prefijo

Hoy `C1` es ambiguo porque existen `C1` (plan CANTERA) y `C1 - COMPRESOR 1`
(plan COMPRESORES). Con la exacta ganando, se resuelve. Medido: pasa de 241 a
244 equipos medibles. `PO-A1` **sigue** siendo ambiguo, porque no existe una
analítica que se llame exactamente `PO-A1`: sus 46 candidatas son todas
`PO-A1-NN`.

**Files:**
- Modify: `lib/facturacion/analiticaDelEquipo.ts`
- Test: `lib/facturacion/analiticaDelEquipo.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `analiticaDelEquipo()` con la misma firma de hoy —
  `(codigoDelEquipo: string | null | undefined, analiticas: AnaliticaDeOdoo[], companyId: number) => EleccionDeAnalitica`.
  No cambia el tipo; cambia a quién elige.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("la coincidencia exacta le gana a la de prefijo", () => {
  const c1Cantera = { id: 99, nombre: "C1", empresa: 1 };
  const c1Compresor = { id: 161, nombre: "C1 - COMPRESOR 1", empresa: 1 };

  it("elige la que se llama exactamente como el código", () => {
    const r = analiticaDelEquipo("C1", [c1Cantera, c1Compresor], 1);
    expect(r.analitica?.id).toBe(99);
    expect(r.motivo).toBeNull();
  });

  it("PO-A1 sigue ambiguo: ninguna se llama exactamente así", () => {
    const hijas = [
      { id: 361, nombre: "PO-A1-02 - ROMPEDORA DE MANDIBULAS", empresa: 1 },
      { id: 359, nombre: "PO-A1-03 - CINTA TRANSPORTADORA 0", empresa: 1 },
    ];
    const r = analiticaDelEquipo("PO-A1", hijas, 1);
    expect(r.analitica).toBeNull();
    expect(r.candidatas).toHaveLength(2);
  });

  it("dos exactas en la misma empresa siguen siendo ambiguas", () => {
    const r = analiticaDelEquipo("C1", [c1Cantera, { id: 251, nombre: "C1", empresa: 1 }], 1);
    expect(r.analitica).toBeNull();
  });

  it("EM1 no se lleva a EM10", () => {
    const r = analiticaDelEquipo("EM1", [{ id: 7, nombre: "EM10 - PALA", empresa: 1 }], 1);
    expect(r.analitica).toBeNull();
  });
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/facturacion/analiticaDelEquipo.test.ts`
Expected: FAIL — el primero elige null o la equivocada.

- [ ] **Step 3: Implementar la preferencia por la exacta**

En `analiticaDelEquipo()`, después de calcular `elegibles` y antes del
`elegibles.length === 1`: si hay exactamente una cuyo nombre normalizado es
igual al código, devolverla. Si hay más de una exacta, seguir de largo hacia el
camino ambiguo que ya existe.

Actualizar el docstring del archivo: hoy dice «236 de 239 resuelven, ninguno se
queda sin analítica, 3 ambiguos». Lo medido el 01/12/2026 es **269 equipos
activos, 244 resuelven, 10 ambiguos y 15 sin ninguna analítica**, y los 10
ambiguos son los códigos que son prefijo-con-guión de otro: `PO-A1`, `PO-A2`,
`PO-A3`, `PO-B1`, `PO-C1`, `PO-D1`, `PY-A2`, `PY-B2`, `PY-C1`, `PY-D1`.

- [ ] **Step 4: Correr los tests del archivo entero**

Run: `npx vitest run lib/facturacion/analiticaDelEquipo.test.ts`
Expected: PASS, los nuevos y los que ya estaban.

- [ ] **Step 5: Commit**

```bash
git add lib/facturacion/analiticaDelEquipo.ts lib/facturacion/analiticaDelEquipo.test.ts
git commit -F <archivo UTF-8 con el mensaje>
```

Mensaje: `fix(facturacion): la analitica exacta le gana a la que empieza igual`,
con el porqué medido (C1/C2/C3, 241 → 244) en el cuerpo.

---

### Task 2: Repartir una línea entre máquinas, con signo

El núcleo puro que comparten Mantenimiento y Cantera. Dos cosas que hoy están
mal en el repo: la nota de crédito suma en vez de restar, y una clave con coma
da `NaN`.

**Files:**
- Create: `lib/odoo/repartoAnalitico.ts`
- Test: `lib/odoo/repartoAnalitico.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  ```ts
  export interface LineaImputable {
    price_subtotal: number;
    analytic_distribution: Record<string, number> | false | null;
    /** El tipo del comprobante: `"in_invoice"` o `"in_refund"`. */
    tipoDeComprobante: string;
  }
  export interface ParteDeLinea { codigo: string; monto: number; }

  export function montoConSigno(linea: LineaImputable): number;
  export function repartirEntreMaquinas(
    linea: LineaImputable,
    codigoPorAnalyticId: Map<number, string>
  ): ParteDeLinea[];
  /** Lo de la línea que NO cayó en ninguna máquina: imputado a otra analítica, o sin imputar. */
  export function loQueNoEsDeMaquina(
    linea: LineaImputable,
    codigoPorAnalyticId: Map<number, string>
  ): { aOtraAnalitica: number; sinAnalitica: number };
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
const mapa = new Map([[148, "EM3"], [302, "EM3"], [500, "PY-A1-05"], [501, "PY-C1-03"]]);
const factura = (dist: Record<string, number> | false, monto = 1000) =>
  ({ price_subtotal: monto, analytic_distribution: dist, tipoDeComprobante: "in_invoice" });

it("una nota de credito resta", () => {
  expect(montoConSigno({ ...factura({ "148": 100 }), tipoDeComprobante: "in_refund" })).toBe(-1000);
});

it("una factura suma", () => {
  expect(montoConSigno(factura({ "148": 100 }))).toBe(1000);
});

it("reparte segun el porcentaje", () => {
  expect(repartirEntreMaquinas(factura({ "148": 60 }), mapa)).toEqual([{ codigo: "EM3", monto: 600 }]);
});

it("una clave con coma que nombra DOS maquinas se parte en dos", () => {
  // Medido: PY-A1-05 + PY-C1-03 al 50 % de $98.622. Dar el porcentaje entero a
  // cada una contaria la linea dos veces.
  const r = repartirEntreMaquinas(factura({ "500,501": 50 }, 1000), mapa);
  expect(r).toEqual([{ codigo: "PY-A1-05", monto: 250 }, { codigo: "PY-C1-03", monto: 250 }]);
});

it("una clave con coma donde solo una es maquina le da el porcentaje entero", () => {
  // TALLER ELECTRICO + PY-B1-06: el taller no es maquina, no divide.
  const r = repartirEntreMaquinas(factura({ "900,148": 100 }, 1000), mapa);
  expect(r).toEqual([{ codigo: "EM3", monto: 1000 }]);
});

it("dos ids de la misma maquina en una clave no la cuentan dos veces", () => {
  expect(repartirEntreMaquinas(factura({ "148,302": 100 }, 1000), mapa))
    .toEqual([{ codigo: "EM3", monto: 1000 }]);
});

it("un id que ya no existe en Odoo no cuenta ni rompe", () => {
  expect(repartirEntreMaquinas(factura({ "99999": 100 }), mapa)).toEqual([]);
});

it("sin distribucion analitica no reparte nada", () => {
  expect(repartirEntreMaquinas(factura(false), mapa)).toEqual([]);
});

it("separa lo que no es de maquina", () => {
  expect(loQueNoEsDeMaquina(factura({ "148": 60, "900": 40 }), mapa))
    .toEqual({ aOtraAnalitica: 400, sinAnalitica: 0 });
});

it("una linea sin analitica va entera a sinAnalitica", () => {
  expect(loQueNoEsDeMaquina(factura(false), mapa)).toEqual({ aOtraAnalitica: 0, sinAnalitica: 1000 });
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/odoo/repartoAnalitico.test.ts`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Implementar `lib/odoo/repartoAnalitico.ts`**

La clave de `analytic_distribution` se parte por coma; cada parte es un id. Los
ids que resuelven a máquina se deduplican **por código** antes de dividir, y el
monto de esa clave se reparte en partes iguales entre los códigos distintos.

El docstring del archivo tiene que dejar escritas las tres cosas medidas el
01/12/2026, porque ninguna se deduce del código: la nota de crédito viene con
`price_subtotal` **positivo** (59 líneas, $22,4 M a máquinas, y el error es el
doble porque la factura original también está); las claves con coma son **4 de
10.296** y **una nombra dos máquinas**; y repartir en partes iguales es una
decisión, no la semántica de Odoo —Odoo trata los planes como dimensiones
independientes— tomada para que la grilla sume lo mismo que la conciliación.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/odoo/repartoAnalitico.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/odoo/repartoAnalitico.ts lib/odoo/repartoAnalitico.test.ts
git commit -F <archivo UTF-8 con el mensaje>
```

---

### Task 3: Leer de Odoo sin techo, y corregir el docstring que miente

`buscarLeer` con `limite: 3000` sobre 4.059 filas **devuelve 3.000 y no avisa**
— comprobado contra Odoo el 01/12/2026. El docstring de `llamar()` dice hoy lo
contrario.

**Files:**
- Modify: `lib/odoo/client.ts`
- Test: `lib/odoo/paginado.test.ts` (nuevo)

**Interfaces:**
- Consumes: `buscarLeer()`, `OpcionesDeLectura`.
- Produces:
  ```ts
  /** Trae TODO lo que cumple el dominio, de a páginas, sin tope silencioso. */
  export async function buscarLeerTodo<T = Registro>(
    modelo: string, dominio: Dominio, campos: string[],
    opciones?: Omit<OpcionesDeLectura, "limite" | "desplazamiento"> & { tamanioDePagina?: number }
  ): Promise<T[]>;
  ```

- [ ] **Step 1: Escribir el test de la paginación**

La lógica de paginar se extrae a una función pura que recibe el lector, para
poder probarla sin Odoo:

```ts
// en lib/odoo/paginado.ts, probada en lib/odoo/paginado.test.ts
export async function traerPaginando<T>(
  leerPagina: (desplazamiento: number, limite: number) => Promise<T[]>,
  tamanioDePagina: number
): Promise<T[]>;

it("pide otra pagina mientras la anterior venga llena", async () => {
  const todo = Array.from({ length: 250 }, (_, i) => i);
  const pedidos: number[] = [];
  const r = await traerPaginando(async (d, l) => { pedidos.push(d); return todo.slice(d, d + l); }, 100);
  expect(r).toHaveLength(250);
  expect(pedidos).toEqual([0, 100, 200]);
});

it("una pagina a medio llenar corta", async () => {
  const pedidos: number[] = [];
  const r = await traerPaginando(async (d) => { pedidos.push(d); return d === 0 ? [1, 2] : []; }, 100);
  expect(r).toEqual([1, 2]);
  expect(pedidos).toEqual([0]);
});

it("exactamente un multiplo del tamanio pide una pagina mas y se detiene", async () => {
  const pedidos: number[] = [];
  await traerPaginando(async (d, l) => { pedidos.push(d); return d === 0 ? Array(l).fill(0) : []; }, 100);
  expect(pedidos).toEqual([0, 100]);
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/odoo/paginado.test.ts`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Implementar `traerPaginando` y `buscarLeerTodo`**

`traerPaginando` en `lib/odoo/paginado.ts`; `buscarLeerTodo` en
`lib/odoo/client.ts`, que la usa pasándole `buscarLeer` con
`desplazamiento`/`limite`. Tamaño de página por defecto: 2000.

Y corregir el comentario de `llamar()`: donde dice «un `limit` que no alcanza se
nota», que diga que **no se nota** —medido: 3.000 pedidos sobre 4.059 devuelven
3.000 sin error— y que por eso existe `buscarLeerTodo`.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/odoo/paginado.test.ts && npx tsc --noEmit`
Expected: PASS y sin errores de tipos.

- [ ] **Step 5: Commit**

```bash
git add lib/odoo/paginado.ts lib/odoo/paginado.test.ts lib/odoo/client.ts
git commit -F <archivo UTF-8 con el mensaje>
```

---

### Task 4: Arreglar el costo de Destape, que hoy está inflado

`gastoAnaliticoDeEquipos()` suma las notas de crédito en vez de restarlas y
pierde las claves con coma. Es el mismo bug, vivo, en el $/h de Cantera. Se
arregla acá, antes de construir encima.

**Files:**
- Modify: `lib/odoo/costoDelEquipoMovil.ts`
- Test: `lib/odoo/costoDelEquipoMovil.test.ts` (nuevo)

**Interfaces:**
- Consumes: `repartirEntreMaquinas`, `montoConSigno` (Tarea 2); `buscarLeerTodo`
  (Tarea 3).
- Produces: `gastoAnaliticoDeEquipos()` con la misma firma y el mismo tipo
  `GastoDelEquipo`. **No cambia su alcance de cuentas**: sigue leyendo todo lo
  imputado al equipo, que es lo que Destape necesita.

- [ ] **Step 1: Escribir el test de la parte pura**

Extraer a una función pura, en el mismo archivo, el paso de líneas a gasto:

```ts
export function sumarGastoPorEquipo(
  lineas: LineaImputable[],
  codigoPorAnalyticId: Map<number, string>
): Record<string, number>;

it("una nota de credito resta del gasto del equipo", () => {
  const mapa = new Map([[148, "EM3"]]);
  const r = sumarGastoPorEquipo([
    { price_subtotal: 1000, analytic_distribution: { "148": 100 }, tipoDeComprobante: "in_invoice" },
    { price_subtotal: 300, analytic_distribution: { "148": 100 }, tipoDeComprobante: "in_refund" },
  ], mapa);
  expect(r.EM3).toBe(700);
});
```

- [ ] **Step 2: Correrlo y ver que falla**

Run: `npx vitest run lib/odoo/costoDelEquipoMovil.test.ts`
Expected: FAIL — `sumarGastoPorEquipo` no existe.

- [ ] **Step 3: Reescribir el cuerpo de `gastoAnaliticoDeEquipos`**

Pedir `move_id` además de los campos de hoy, resolver el `move_type` de cada
comprobante, armar `LineaImputable` y delegar en `sumarGastoPorEquipo`. Cambiar
`buscarLeer(..., { limite: 3000 })` por `buscarLeerTodo`.

Agregar al docstring del archivo que el número que esto devolvía **estaba
inflado hasta el 01/12/2026**: con las seis cuentas de mantenimiento como
muestra, las notas de crédito valían $22,4 M de $419 M, y el error era el doble.

- [ ] **Step 4: Correr los tests y los de Cantera**

Run: `npx vitest run lib/odoo lib/cantera && npx tsc --noEmit`
Expected: PASS. Si algún test de Cantera fija el número viejo, se corrige el
test y se dice por qué en el commit.

- [ ] **Step 5: Commit**

```bash
git add lib/odoo/costoDelEquipoMovil.ts lib/odoo/costoDelEquipoMovil.test.ts
git commit -F <archivo UTF-8 con el mensaje>
```

Mensaje: `fix(odoo): la nota de credito resta del gasto del equipo`.

---

### Task 5: La grilla y la conciliación, puras

**Files:**
- Create: `lib/mantenimiento/costoPorMaquina.ts`
- Test: `lib/mantenimiento/costoPorMaquina.test.ts`

**Interfaces:**
- Consumes: `LineaImputable`, `repartirEntreMaquinas`, `loQueNoEsDeMaquina`
  (Tarea 2).
- Produces:
  ```ts
  export interface CuentaDeMantenimiento { codigo: string; nombre: string; }
  export const CUENTAS_DE_MANTENIMIENTO: CuentaDeMantenimiento[]; // las seis, en el orden del spec

  export interface LineaConCuentaYFecha extends LineaImputable {
    codigoDeCuenta: string;
    fecha: string; // "2026-10-14"
  }

  export interface FilaDeCosto {
    codigoDeEquipo: string;
    nombreDelEquipo: string;
    porMes: Record<string, number>;   // "2026-10" -> monto
    porCuenta: Record<string, number>; // codigo de cuenta -> monto
    total: number;
  }
  export interface Conciliacion {
    facturado: number; aMaquina: number; aOtraAnalitica: number; sinAnalitica: number;
  }
  export interface Grilla {
    meses: string[];           // "2026-10", en orden, TODOS los del periodo
    filas: FilaDeCosto[];      // ordenadas por total descendente
    conciliacion: Conciliacion;
  }

  export function mesesDelPeriodo(desde: string, hasta: string): string[];
  export function armarGrilla(
    lineas: LineaConCuentaYFecha[],
    codigoPorAnalyticId: Map<number, string>,
    nombrePorCodigo: Map<string, string>,
    meses: string[]
  ): Grilla;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("un mes sin ninguna linea existe igual y vale 0", () => {
  const g = armarGrilla([linea("2026-09", 1000)], mapa, nombres, ["2026-09", "2026-10"]);
  expect(g.meses).toEqual(["2026-09", "2026-10"]);
  expect(g.filas[0].porMes["2026-10"]).toBe(0);
});

it("ordena las filas por total descendente", () => { /* dos equipos, el mayor primero */ });

it("suma las dos empresas en la misma fila", () => {
  // dos analiticas distintas, mismo codigo de equipo
});

it("separa por cuenta contable", () => {
  const g = armarGrilla([linea("2026-09", 1000, "5.2.1.01.220"), linea("2026-09", 400, "601401000000")], mapa, nombres, ["2026-09"]);
  expect(g.filas[0].porCuenta["5.2.1.01.220"]).toBe(1000);
  expect(g.filas[0].total).toBe(1400);
});

it("una distribucion que no suma 100 deja el resto en la conciliacion", () => {
  const g = armarGrilla([linea("2026-09", 1000, "5.2.1.01.220", { "148": 60 })], mapa, nombres, ["2026-09"]);
  expect(g.conciliacion.aMaquina).toBe(600);
  expect(g.conciliacion.aOtraAnalitica).toBe(400);
  expect(g.conciliacion.facturado).toBe(1000);
});

it("la conciliacion cierra: aMaquina + aOtraAnalitica + sinAnalitica = facturado", () => {
  // con una mezcla de las tres situaciones
});

it("una maquina sin nada en el periodo no aparece como fila", () => { /* 0 filas */ });

it("mesesDelPeriodo devuelve los meses calendario entre las dos fechas", () => {
  expect(mesesDelPeriodo("2026-09-15", "2026-11-02")).toEqual(["2026-09", "2026-10", "2026-11"]);
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/mantenimiento/costoPorMaquina.test.ts`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Implementar `lib/mantenimiento/costoPorMaquina.ts`**

El docstring del archivo deja escritas las tres cosas medidas que no se deducen
del código: **sólo el 15 % de lo facturado en esas seis cuentas llega a una
máquina** —por eso existe la conciliación y no es un adorno—; **Fletes y
Acarreos es una columna de ceros a propósito** ($1.833 M facturados, $7,0 M a
máquina, porque es flete de producto); y la densidad real medida, **117 máquinas
y 403 de 1.521 celdas con plata (26 %), con 68 de las 117 en uno o dos meses**,
para que los huecos no se lean como un bug.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/mantenimiento/costoPorMaquina.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/mantenimiento/costoPorMaquina.ts lib/mantenimiento/costoPorMaquina.test.ts
git commit -F <archivo UTF-8 con el mensaje>
```

---

### Task 6: El lector de Odoo

**Files:**
- Create: `lib/mantenimiento/gastoDeMantenimiento.ts`

**Interfaces:**
- Consumes: `buscarLeerTodo` (3), `empresasDeOdoo`, `leerCuentasAnaliticas`,
  `analiticaDelEquipo` (1), `CUENTAS_DE_MANTENIMIENTO` y `LineaConCuentaYFecha`
  (5).
- Produces:
  ```ts
  export interface EquipoAMedir { codigo: string; nombre: string; }
  export interface EquipoNoMedible { codigo: string; nombre: string; motivo: string; }
  export interface LecturaDeMantenimiento {
    lineas: LineaConCuentaYFecha[];
    codigoPorAnalyticId: Map<number, string>;
    noMedibles: EquipoNoMedible[];
    /** Alguna de las seis que no resolvió en alguna empresa. Se avisa, no se calla. */
    cuentasQueFaltan: string[];
  }
  export async function leerGastoDeMantenimiento(
    equipos: EquipoAMedir[], desde: string, hasta: string
  ): Promise<LecturaDeMantenimiento>;
  ```

- [ ] **Step 1: Implementar el lector**

Cuatro pasos, en este orden: resolver las doce cuentas por código con
`buscarLeerTodo("account.account", [["code", "in", CODIGOS]], ["id", "code", "company_id"])`
y anotar en `cuentasQueFaltan` las que no aparezcan en alguna empresa; leer las
analíticas de cada empresa y resolver cada equipo con `analiticaDelEquipo()`,
juntando los que no resuelven en `noMedibles` con su motivo; traer las líneas
con `buscarLeerTodo` sobre `account.move.line` con el dominio del spec, pidiendo
`price_subtotal`, `analytic_distribution`, `date`, `account_id` y `move_id`; y
resolver el `move_type` de los comprobantes de esas líneas con una sola consulta
a `account.move` para poder marcar las de `in_refund`.

**No** se filtra por `analytic_distribution != false`: la conciliación necesita
las líneas sin analítica.

No lleva tests propios: es impuro y es la frontera con Odoo, que es lo que este
repo no testea. Toda su lógica está en las tareas 2 y 5.

- [ ] **Step 2: Comprobarlo contra la copia de staging**

Correr un script de una sola vez en el scratchpad que llame a
`leerGastoDeMantenimiento()` con los equipos activos y la ventana de doce meses,
y comparar contra lo medido el 01/12/2026: **$419.056.097 a máquina sobre 117
máquinas**, `noMedibles` con **25 equipos** (10 ambiguos + 15 sin analítica) y
`cuentasQueFaltan` vacío. Si el total da $465,7 M sobre 66 máquinas, el
emparejamiento volvió a la regla suelta.

- [ ] **Step 3: `tsc` y commit**

```bash
npx tsc --noEmit
git add lib/mantenimiento/gastoDeMantenimiento.ts
git commit -F <archivo UTF-8 con el mensaje>
```

---

### Task 7: La pantalla `/mantenimiento/costos`

**Files:**
- Create: `app/(app)/mantenimiento/costos/page.tsx`
- Create: `app/(app)/mantenimiento/costos/CostosClient.tsx`
- Create: `lib/mantenimiento/periodoDeCostos.ts`
- Test: `lib/mantenimiento/periodoDeCostos.test.ts`
- Modify: `lib/core/nav.ts`

**Interfaces:**
- Consumes: `leerGastoDeMantenimiento` (6), `armarGrilla`, `mesesDelPeriodo`,
  `CUENTAS_DE_MANTENIMIENTO` (5).
- Produces:
  ```ts
  export interface Periodo { desde: string; hasta: string; }
  /** El período pedido, o los últimos doce meses calendario si lo pedido no sirve. */
  export function periodoDeCostos(
    pedido: { desde?: string; hasta?: string }, hoy: string
  ): Periodo;
  ```

- [ ] **Step 1: Escribir los tests del período**

```ts
it("sin nada pedido, los ultimos doce meses calendario", () => {
  expect(periodoDeCostos({}, "2026-11-30")).toEqual({ desde: "2025-12-01", hasta: "2026-11-30" });
});
it("un texto que no es fecha cae al periodo por defecto", () => {
  expect(periodoDeCostos({ desde: "hola" }, "2026-11-30").desde).toBe("2025-12-01");
});
it("un mes 13 cae al periodo por defecto", () => {
  expect(periodoDeCostos({ desde: "2026-13-01" }, "2026-11-30").desde).toBe("2025-12-01");
});
it("desde posterior a hasta cae al periodo por defecto", () => {
  expect(periodoDeCostos({ desde: "2026-11-01", hasta: "2026-01-01" }, "2026-11-30").desde).toBe("2025-12-01");
});
it("un periodo valido se respeta", () => {
  expect(periodoDeCostos({ desde: "2026-01-01", hasta: "2026-03-31" }, "2026-11-30"))
    .toEqual({ desde: "2026-01-01", hasta: "2026-03-31" });
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/mantenimiento/periodoDeCostos.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar el período y la página**

`page.tsx` es Server Component: lee **todos** los equipos de Supabase con
`traerTodo()` —**sin filtrar por `is_active`**, porque una máquina dada de baja
en marzo igual costó plata en febrero y filtrarla deja ese gasto sin contar en
ningún lado; es el mismo criterio que Disponibilidad—, resuelve el período con
`periodoDeCostos()` sobre `searchParams` y `hoyEnArgentina()`, llama a
`leerGastoDeMantenimiento()` y a `armarGrilla()`, y le pasa la grilla a
`CostosClient`. Sigue el patrón de `app/(app)/mantenimiento/mtbf/page.tsx`.

La lectura de Odoo se envuelve en una función cacheada **por período**, no con
ISR a nivel de ruta: la página está detrás de cookie y en el repo no hay un solo
`revalidate` ni `unstable_cache`. Medido, la consulta tarda 851 ms para doce
meses, así que el caché es comodidad y no un requisito: si complica, se deja la
lectura directa y se anota por qué.

**Si Odoo falla**, la página muestra el mensaje de error de Odoo tal cual —sin
traducir, como manda el repo— en vez de una grilla vacía. `hayCredencialesOdoo()`
y `avisoDeCredencialesFaltantes()` de `lib/odoo/client.ts` cubren el caso de las
variables que faltan.

`CostosClient` muestra, en este orden: el selector de período, la grilla
máquina × mes con el total por fila, el desglose por cuenta al abrir una fila,
el bloque de conciliación y la lista de «no se pueden medir» con el motivo. La
tabla va dentro de un contenedor con scroll horizontal.

- [ ] **Step 4: Agregar la entrada al menú**

En `lib/core/nav.ts`, dentro de `children` de Mantenimiento, después de
`MTBF` — que es el otro número que se mira por máquina:
`{ label: "Costos", href: "/mantenimiento/costos", modulo: "mantenimiento" }`.

- [ ] **Step 5: Verificar**

Run: `npx vitest run lib/mantenimiento && npx tsc --noEmit && npm run build`
Run: `node scripts/revisar-responsive.mjs`
Expected: todo en verde, y `revisar-responsive` sin ROMPE nuevos.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/mantenimiento/costos/page.tsx app/\(app\)/mantenimiento/costos/CostosClient.tsx lib/mantenimiento/periodoDeCostos.ts lib/mantenimiento/periodoDeCostos.test.ts lib/core/nav.ts
git commit -F <archivo UTF-8 con el mensaje>
```

---

### Task 8: La ficha del equipo pasa a leer `materiales` de Odoo

**Files:**
- Modify: `lib/mantenimiento/costoEquipo.ts`
- Modify: `app/(app)/mantenimiento/equipos/[id]/page.tsx:105-150`
- Modify: `app/(app)/mantenimiento/equipos/[id]/CostoDelEquipo.tsx`
- Test: `lib/mantenimiento/costoEquipo.test.ts`

**Interfaces:**
- Consumes: `leerGastoDeMantenimiento` (6), `CUENTAS_DE_MANTENIMIENTO` (5).
- Produces: `costoDelEquipo()` cambia su primer parámetro: en vez de
  `requerimientos: RequerimientoDeMaquina[]` recibe
  `materialesPorAnio: Record<string, number> | null` (año → monto neto, ya de
  Odoo; **`null` quiere decir «Odoo no contestó»**, que no es lo mismo que `{}`,
  «Odoo contestó y no hay nada»).
  `CostoDelEquipo` suma un campo
  `materialesDesde: string` (`"2025"`), para que la pantalla pueda decir por qué
  no hay años anteriores. El hueco `riSinCosto` desaparece y en su lugar queda
  `odooNoContesto: boolean`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("materiales sale de lo que le pasan, no de los RI", () => {
  const c = costoDelEquipo({ "2026": 1000, "2025": 500 }, [], [], []);
  expect(c.materiales).toBe(1500);
  expect(c.anios.find((a) => a.anio === "2026")?.materiales).toBe(1000);
});

it("no inventa años anteriores a 2025", () => {
  const c = costoDelEquipo({ "2026": 1000 }, [{ costo: 300, fecha: "2024-05-01" }], [], []);
  expect(c.anios.find((a) => a.anio === "2024")?.materiales).toBe(0);
  expect(c.materialesDesde).toBe("2025");
});

it("si Odoo no contesto, se dice y no se cuenta como cero", () => {
  const c = costoDelEquipo(null, [], [], []);
  expect(c.huecos.odooNoContesto).toBe(true);
  expect(c.materiales).toBe(0);
});

it("Odoo contesto y no hay nada NO es lo mismo que Odoo caido", () => {
  const c = costoDelEquipo({}, [], [], []);
  expect(c.huecos.odooNoContesto).toBe(false);
  expect(c.materiales).toBe(0);
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/mantenimiento/costoEquipo.test.ts`
Expected: FAIL.

- [ ] **Step 3: Cambiar `costoDelEquipo()` y la página**

En `page.tsx`, `costoDeLaMaquina()` deja de leer `compras_requerimientos` para
el costo —la lista «Ver sus compras» y `ultimos` se mantienen, que son otra
cosa— y llama a `leerGastoDeMantenimiento()` con ese solo equipo, desde
`2025-01-01` hasta hoy, dentro de un `try` que deje `null` si Odoo no contesta.

En `CostoDelEquipo.tsx`: la fila de materiales muestra el desglose por las seis
cuentas; debajo de la tabla, una línea dice que la imputación por máquina existe
en la contabilidad **desde 2025** y que antes de eso no hay dato; y si
`odooNoContesto`, la tarjeta lo dice en vez de mostrar $0.

El `Total` de la ficha se sigue sumando: las tres patas quedan en neto, porque
`ordenes_servicio.costo` se carga sin IVA. Agregar eso al docstring de
`costoEquipo.ts`, junto con que el número nuevo **no** es comparable con el
`costo_iva` de un RI.

- [ ] **Step 4: Verificar**

Run: `npx vitest run lib/mantenimiento && npx tsc --noEmit && npm run build`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/mantenimiento/costoEquipo.ts lib/mantenimiento/costoEquipo.test.ts app/\(app\)/mantenimiento/equipos/\[id\]/page.tsx app/\(app\)/mantenimiento/equipos/\[id\]/CostoDelEquipo.tsx
git commit -F <archivo UTF-8 con el mensaje>
```

---

### Task 9: Cerrar — documentación y verificación entera

**Files:**
- Modify: `CLAUDE.md` (la fila de Mantenimiento)
- Modify: `docs/MANTENIMIENTO-INTEGRACION.md`
- Modify: `docs/ODOO-INTEGRACION.md`

- [ ] **Step 1: Escribir la sección `## El costo de una máquina sale de Odoo`**

En `docs/MANTENIMIENTO-INTEGRACION.md`, con lo que no se deduce del código: por
qué la fuente es Odoo y no Compras (9,5 % contra 85 %); que se **reemplaza** la
pata de materiales y no se suma, porque un RI que llega a orden de compra
termina siendo esa misma factura; que Fletes es una columna de ceros a
propósito; que el combustible se imputa al sector; y que `PO-A1` matchea 46
analíticas, por lo que diez máquinas no se pueden medir y eso se dice en vez de
mostrar $0.

- [ ] **Step 2: Agregar la fila a `CLAUDE.md` y la nota a `docs/ODOO-INTEGRACION.md`**

En `CLAUDE.md`, en la fila de Mantenimiento, el enlace al spec y al plan con las
tres cosas que no se deducen del código. **Commitear `CLAUDE.md` con índice
aparte** si otra sesión tiene el archivo tocado.

En `docs/ODOO-INTEGRACION.md`, las dos trampas nuevas: la nota de crédito con
`price_subtotal` positivo y el techo que corta sin avisar.

- [ ] **Step 3: La verificación entera**

```bash
npm test
npx tsc --noEmit
npm run build
node scripts/revisar-arbol-commiteado.mjs
node scripts/revisar-responsive.mjs
node scripts/revisar-exportaciones.mjs
```

`revisar-exportaciones` da hoy **ROMPE 1** en `lib/mantenimiento/altaDeOS.ts`,
que es de otra sesión y es anterior a esta rama: si sigue dando exactamente ese,
no lo rompió esta tarea. Nada de este plan escribe en una planilla.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/MANTENIMIENTO-INTEGRACION.md docs/ODOO-INTEGRACION.md
git commit -F <archivo UTF-8 con el mensaje>
```
