# La fecha del problema en los avisos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un aviso guarde y muestre **cuándo empezó la falla**, aparte de
cuándo se avisó (`fecha`) y de cuándo entró el registro (`created_at`).

**Architecture:** La columna `M` de la pestaña `AVISOS` —ya creada, un
`IMPORTRANGE` de la `Y` del libro de respuestas— se suma al mapa de columnas de
`lib/mantenimiento/avisos.ts`. De ahí la sincronización la trae sola, porque
hace `upsert` del objeto entero. Dos defensas puras nuevas protegen una lectura
que es por posición. Las dos altas de la app la pueden cargar.

**Tech Stack:** Next.js 16 App Router, Supabase (PostgREST), Google Sheets API,
vitest. Todo en castellano.

**Spec:** [docs/superpowers/specs/2026-12-11-mantenimiento-fecha-del-problema-design.md](../specs/2026-12-11-mantenimiento-fecha-del-problema-design.md)

## Global Constraints

- La columna de la base se llama **`fecha_del_problema`** (`date`, nullable).
  Nunca `fecha_aviso`: ese nombre se confunde con `fecha`.
- El encabezado de la planilla es exactamente **`FECHA DEL PROBLEMA`**, en la
  columna **`M`** de `AVISOS` (índice **12**, contando A = 0).
- **Las fechas se escriben a la planilla como serial**, con `serialDelDia()` de
  `lib/core/fechaDeSheets.ts`. Nunca como texto `d/m/aaaa`.
- **Ausente quiere decir `null`, nunca hoy.**
- **No hay tope hacia atrás.** Sólo se rechazan lo ilegible y lo futuro.
- **Nada de lo que hoy se calcula cambia**: el MTBF, el historial del equipo y
  el orden de la lista siguen saliendo de `fecha`.
- Castellano en nombres, comentarios, mensajes de pantalla y de commit.
  Conventional commits; el cuerpo explica **por qué**.
- **Nunca `git add -A`**: se agregan por nombre sólo los archivos tocados.

## Review Focus

Cinco cosas que el spec implica y que ningún paso obvio ejercitaría. Cada una
tiene su test en la tarea que es dueña del código:

1. **Un serial con hora en la `M`.** La `B` ya llega así (`46035.3655…`), y la
   `M` va a llegar igual. Tiene que resolver al mismo día. → Tarea 1.
2. **Una fila de menos de trece celdas.** Google recorta las vacías de la
   derecha: la lectura no puede explotar ni inventar, y el chequeo de
   encabezados con doce tiene que decir que falta la `M`. → Tareas 1 y 2.
3. **Un encabezado tipeado distinto** —`fecha del problema`, con un espacio de
   más—. Lo tipea una persona: la comparación normalizada tiene que aceptarlo.
   → Tarea 2.
4. **Una fecha del problema posterior a la del aviso.** Es absurda pero no
   futura. Se acepta: inventar una regla que nadie pidió frenaría cargas
   legítimas. El test lo fija para que sea decisión y no accidente. → Tarea 5.
5. **Un valor que no es texto en el cuerpo** (un número, un objeto). Tiene que
   dar `no-sirve` con su motivo, no colarse ni romper. → Tarea 5.

---

### Task 1: La columna `M` en `avisos.ts`, y las fechas como serial

**Files:**
- Modify: `lib/mantenimiento/avisos.ts`
- Test: `lib/mantenimiento/avisos.test.ts`

**Interfaces:**
- Consumes: `fechaDeSheets` (ya importado desde `@/lib/mantenimiento/planilla`),
  `serialDelDia` de `@/lib/core/fechaDeSheets` (nuevo import).
- Produces: `COL.fechaDelProblema = 12`;
  `AvisoLeido.fecha_del_problema: string | null`;
  `filaParaLaPlanilla(...): (string | number)[]` — cambia el tipo de retorno,
  porque ahora hay números. `agregarFila` ya acepta `(string | number | null)[]`.

- [ ] **Step 1: Escribir los tests que fallan** en `avisos.test.ts`

En el `describe("filaDeAviso")`, agregar a la constante `FILA` una celda trece
con un serial, y estos tests:

```ts
it("lee la fecha del problema de la columna M", () => {
  expect(filaDeAviso([...FILA, 46210], 139)!.fecha_del_problema).toBe("2026-07-07");
});

it("un serial con hora resuelve al mismo día", () => {
  // La columna FECHA ya llega así desde el formulario: 46035.3655…
  expect(filaDeAviso([...FILA, 46210.3655], 139)!.fecha_del_problema).toBe("2026-07-07");
});

it("sin esa celda la fecha del problema es null, no un error", () => {
  // Google recorta las celdas vacías de la derecha: la fila llega más corta.
  expect(filaDeAviso(FILA, 139)!.fecha_del_problema).toBeNull();
});
```

En el `describe("filaParaLaPlanilla")`:

```ts
it("las dos fechas van como serial y no como texto", () => {
  const f = filaParaLaPlanilla({ ...aviso, fecha_del_problema: "2026-07-07" });
  expect(f[1]).toBe(46260);   // 2026-08-26
  expect(f[12]).toBe(46210);  // 2026-07-07
});

it("sin fecha del problema la M queda vacía", () => {
  expect(filaParaLaPlanilla(aviso)[12]).toBe("");
});

it("la L sigue siendo las observaciones", () => {
  // La fila crece; no se corre.
  expect(filaParaLaPlanilla(aviso)[11]).toBe("se escuchó un ruido");
});
```

Los seriales se escriben como número literal —no como `serialDelDia(...)`— para
que el test no repita la implementación que está probando. Comprobados contra el
que ya está fijado en `lib/core/fechaDeSheets.test.ts`
(`serialDelDia("2026-09-10") === 46275`): **46210 = 2026-07-07** y
**46260 = 2026-08-26**.

- [ ] **Step 2: Correr y ver que fallan**

Run: `npx vitest run lib/mantenimiento/avisos.test.ts`
Expected: FAIL — `fecha_del_problema` no existe, y `f[1]` es `"26/08/2026"`.

- [ ] **Step 3: Implementar en `lib/mantenimiento/avisos.ts`**

- `COL.fechaDelProblema: 12`.
- `AvisoLeido.fecha_del_problema: string | null`, leído con
  `fechaDeSheets(fila[COL.fechaDelProblema])`.
- `filaParaLaPlanilla` acepta `fecha_del_problema?: string | null`, la fila
  crece hasta `COL.fechaDelProblema + 1`, y **las dos fechas** se escriben con
  `serialDelDia(...)`; si devuelve `null`, la celda queda `""`.
- **Borrar `fechaAR`**, que queda sin uso. En su lugar, un comentario que diga
  por qué el serial y no el texto, apuntando al encabezado de
  `lib/core/fechaDeSheets.ts` — que ya nombra el `es_MX` de esta misma planilla.
- Actualizar el docstring de arriba del archivo, que enumera las columnas: hoy
  termina en «L las observaciones» y ahora hay una `M`.

- [ ] **Step 4: Correr los tests**

Run: `npx vitest run lib/mantenimiento/avisos.test.ts`
Expected: PASS, incluidos los que ya estaban.

- [ ] **Step 5: Commit**

```bash
git add lib/mantenimiento/avisos.ts lib/mantenimiento/avisos.test.ts
git commit -m "feat(mantenimiento): el aviso lee la fecha del problema de la columna M"
```

---

### Task 2: Las dos defensas de una lectura por posición

**Files:**
- Modify: `lib/mantenimiento/avisos.ts`
- Test: `lib/mantenimiento/avisos.test.ts`

**Interfaces:**
- Consumes: `normalizar` de `@/lib/mantenimiento/planilla`, `COL` de la Tarea 1.
- Produces:
  - `ENCABEZADOS: readonly string[]` — los trece, en orden.
  - `porQueNoEsLaPlanillaQueEsperamos(encabezados: readonly unknown[]): string | null`
  - `filaConErrorEnLaFechaDelProblema(filas: readonly unknown[][]): number | null`
    — el número de fila (1-based, como lo ve quien abre la planilla) de la
    primera celda de la `M` con error de fórmula, o `null`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("porQueNoEsLaPlanillaQueEsperamos", () => {
  it("los trece en orden pasan", () => {
    expect(porQueNoEsLaPlanillaQueEsperamos([...ENCABEZADOS])).toBeNull();
  });

  it("acepta mayúsculas, acentos y espacios distintos", () => {
    const tipeado = [...ENCABEZADOS];
    tipeado[12] = "  fecha del  problema ";
    expect(porQueNoEsLaPlanillaQueEsperamos(tipeado)).toBeNull();
  });

  it("dice CUÁL columna no coincide, no sólo que algo falla", () => {
    const otro = [...ENCABEZADOS];
    otro[12] = "FECHA DE LA FALLA";
    const motivo = porQueNoEsLaPlanillaQueEsperamos(otro)!;
    expect(motivo).toContain("M");
    expect(motivo).toContain("FECHA DEL PROBLEMA");
    expect(motivo).toContain("FECHA DE LA FALLA");
  });

  it("una fila de encabezados más corta dice que falta la M", () => {
    expect(porQueNoEsLaPlanillaQueEsperamos(ENCABEZADOS.slice(0, 12))).toContain("M");
  });

  it("las columnas corridas un lugar se detectan en la primera", () => {
    expect(porQueNoEsLaPlanillaQueEsperamos(["", ...ENCABEZADOS])).toContain("A");
  });
});

describe("filaConErrorEnLaFechaDelProblema", () => {
  it("sin errores da null", () => {
    expect(filaConErrorEnLaFechaDelProblema([[...ENCABEZADOS], ["A1", 1, "", "", "", "", "", "", "", "", "", "", 46210]])).toBeNull();
  });

  it("una celda vacía NO es un error", () => {
    expect(filaConErrorEnLaFechaDelProblema([[...ENCABEZADOS], ["A1"]])).toBeNull();
  });

  it("un #REF! da el número de fila que se ve en la planilla", () => {
    const filas = [[...ENCABEZADOS], ["A1"], ["A2", "", "", "", "", "", "", "", "", "", "", "", "#REF!"]];
    expect(filaConErrorEnLaFechaDelProblema(filas)).toBe(3);
  });

  it("un #N/A también cuenta", () => {
    const filas = [[...ENCABEZADOS], ["A1", "", "", "", "", "", "", "", "", "", "", "", "#N/A"]];
    expect(filaConErrorEnLaFechaDelProblema(filas)).toBe(2);
  });
});
```

- [ ] **Step 2: Correr y ver que fallan**

Run: `npx vitest run lib/mantenimiento/avisos.test.ts`
Expected: FAIL — ninguna de las tres cosas está exportada.

- [ ] **Step 3: Implementar las tres en `lib/mantenimiento/avisos.ts`**

- `ENCABEZADOS` sale de la planilla real, verbatim:
  `N° OA · FECHA · SECTOR · EQUIPO · DESCRIPCIÓN · URGENCIA · QUIÉN AVISÓ ·
  Column 10 · Column 11 · OT ASIGNADA · Imagen · Observaciones ·
  FECHA DEL PROBLEMA`.
- `porQueNoEsLaPlanillaQueEsperamos` compara con `normalizar` y devuelve el
  mensaje de la **primera** que no coincide, nombrando la letra con
  `letraDeColumna` de `lib/core/sheets.ts` —que es **0-based**, así que el
  índice entra tal cual—, lo esperado y lo encontrado.
- `filaConErrorEnLaFechaDelProblema` recorre desde la fila 2 y usa el mismo
  patrón de error de fórmula que `texto()` en `planilla.ts`
  (`/^#(REF|N\/A|VALUE|NAME|DIV\/0|NULL|NUM)/i`). Ese patrón se **extrae a una
  constante o función compartida** en `planilla.ts` en vez de copiarse: dos
  copias es cómo una se queda sin el arreglo de la otra.
- Las tres llevan su comentario del porqué: la pestaña se lee por posición, y la
  única señal de que una columna se corrió es el encabezado — salvo el `#REF!`,
  que deja `M1` intacto y rompe `M3`.

- [ ] **Step 4: Correr los tests**

Run: `npx vitest run lib/mantenimiento/avisos.test.ts lib/mantenimiento/planilla.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/mantenimiento/avisos.ts lib/mantenimiento/avisos.test.ts lib/mantenimiento/planilla.ts
git commit -m "feat(mantenimiento): dos defensas para una planilla que se lee por posicion"
```

---

### Task 3: La migración — y parar

**Files:**
- Create: `supabase/migrations/<timestamp>_avisos_fecha_del_problema.sql`

- [ ] **Step 1: Crear el archivo**

Run: `npm run migracion "avisos fecha del problema"`
(marca de tiempo y no contador, porque dos sesiones toman el mismo número libre)

- [ ] **Step 2: Escribir la migración**

```sql
alter table public.avisos add column fecha_del_problema date;
```

Con el encabezado que explique por qué son tres fechas y no una: `created_at` es
cuándo entró el registro, `fecha` cuándo se avisó, `fecha_del_problema` cuándo
empezó a fallar la máquina. Y por qué el nombre largo: `fecha_aviso` al lado de
`fecha` es el mismo par que `fecha_tomado`/`fecha_descanso` en los francos.

- [ ] **Step 3: Commitear la migración sola**

```bash
git add supabase/migrations/<archivo>.sql
git commit -m "feat(mantenimiento): columna fecha_del_problema en avisos"
```

- [ ] **Step 4: PARAR y pedirle al usuario que la corra**

**Ningún código que nombre `fecha_del_problema` se pushea antes de esto.** El
deploy sale solo con el push y el SQL lo corre una persona: entre las dos cosas,
nombrar la columna rompe el `select("*")` de las pantallas y el `upsert` de la
sincronización, que hoy andan. Una migración aplicada no se edita: si hay que
corregirla, va otra.

Esperar la confirmación del usuario antes de la Tarea 4.

---

### Task 4: La sincronización trae el campo, con las dos defensas puestas

**Files:**
- Modify: `lib/mantenimiento/sincronizar.ts` (dentro de `sincronizarAvisos`)

**Interfaces:**
- Consumes: `ENCABEZADOS`, `porQueNoEsLaPlanillaQueEsperamos`,
  `filaConErrorEnLaFechaDelProblema` de la Tarea 2; `filaDeAviso` de la Tarea 1.
- Produces: nada que otra tarea use.

Esta tarea no agrega tests propios: `sincronizar.ts` habla con Google y con la
base, y todo lo que decide ya está probado en las Tareas 1 y 2. Se verifica
corriendo la sincronización de verdad.

- [ ] **Step 1: El chequeo de encabezados, antes de leer las filas**

Después del `if (filas.length < 2)`, pasar `filas[0]` por
`porQueNoEsLaPlanillaQueEsperamos`. Si devuelve algo: `registrarSincronizacion`
con `ok: false` y ese motivo, y `return falla(502, motivo)`. **No se importa
nada.**

El comentario tiene que decir por qué se frena en vez de seguir: la causa más
probable de que un encabezado cambie es que alguien corrió las columnas, y
entonces `FECHA`, `DESCRIPCIÓN` y `OT ASIGNADA` también se están leyendo de
donde no son. Como el `upsert` escribe el objeto entero y la planilla manda,
seguir es el único camino que detecta el problema y lo deja hacer daño igual.

- [ ] **Step 2: El `#REF!` no borra lo guardado**

Antes de armar el `upsert`, pasar `filas` por
`filaConErrorEnLaFechaDelProblema`. Si devuelve una fila, sacar
`fecha_del_problema` de **todos** los registros —el lote va con las mismas
claves para todas las filas, así que es la corrida entera o ninguna— y anotar la
corrida con el motivo, sin frenarla: el resto de los datos está bien.

El comentario tiene que decir por qué: `texto()` convierte `#REF!` en `null` sin
ruido, así que un `IMPORTRANGE` caído pondría el campo en null en los 313 avisos
y nada lo distinguiría de «todavía nadie la cargó». El chequeo de encabezados no
ve este caso: `M1` es un literal que sigue intacto mientras `M3` se rompe.

- [ ] **Step 3: Verificar contra la planilla y la base reales**

Run: `npx tsx` con un script de scratchpad que llame a `sincronizarAvisos()`
con `.env.local` cargado.
Expected: `ok: true`; y en la base, `fecha_del_problema` en `null` en todos
—la columna de la planilla está vacía hasta la primera respuesta del
formulario— y **ningún otro campo cambiado**.

- [ ] **Step 4: Verificar que las defensas frenan**

Con el mismo script, llamar a `porQueNoEsLaPlanillaQueEsperamos` con los
encabezados reales leídos de la planilla.
Expected: `null` — o sea que lo que el código espera y lo que la planilla tiene
coinciden de verdad, no sólo en el test.

- [ ] **Step 5: Commit**

```bash
git add lib/mantenimiento/sincronizar.ts
git commit -m "feat(mantenimiento): la sincronizacion trae la fecha del problema"
```

---

### Task 5: La ruta de alta acepta la fecha del problema

**Files:**
- Modify: `lib/mantenimiento/avisos.ts` (la función pura)
- Modify: `app/api/mantenimiento/avisos/route.ts`
- Test: `lib/mantenimiento/avisos.test.ts`

**Interfaces:**
- Consumes: `fechaDeTexto` y `comoSeLee` de `@/lib/core/fechas` (los mismos que
  usa `fechaDeLaCarga`), `porQueNoEsLaPlanillaQueEsperamos` de la Tarea 2.
- Produces:
  ```ts
  export type FechaDelProblema =
    | { estado: "ausente" }
    | { estado: "sirve"; fecha: string }
    | { estado: "no-sirve"; motivo: string };

  export function fechaDelProblemaDeLaCarga(valor: unknown, hoy: string): FechaDelProblema;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("fechaDelProblemaDeLaCarga", () => {
  it("sin valor es ausente, que el llamador guarda como null y nunca como hoy", () => {
    for (const v of [undefined, null, ""]) {
      expect(fechaDelProblemaDeLaCarga(v, "2026-12-17")).toEqual({ estado: "ausente" });
    }
  });

  it("una fecha vieja SIRVE: no hay tope hacia atrás", () => {
    // El tope de doce meses de `fechaDeLaCarga` es contra el reloj de un
    // teléfono sin pila. Acá la elige una persona, y este campo existe
    // justamente para decir "esto viene fallando desde hace rato".
    expect(fechaDelProblemaDeLaCarga("2023-04-10", "2026-12-17"))
      .toEqual({ estado: "sirve", fecha: "2023-04-10" });
  });

  it("una fecha futura no sirve, y el motivo nombra el valor", () => {
    const r = fechaDelProblemaDeLaCarga("2027-01-05", "2026-12-17");
    expect(r.estado).toBe("no-sirve");
    expect((r as { motivo: string }).motivo).toContain("05/01/2027");
  });

  it("hoy sirve", () => {
    expect(fechaDelProblemaDeLaCarga("2026-12-17", "2026-12-17"))
      .toEqual({ estado: "sirve", fecha: "2026-12-17" });
  });

  it("lee d/m y nunca m/d", () => {
    expect(fechaDelProblemaDeLaCarga("05/10/2026", "2026-12-17"))
      .toEqual({ estado: "sirve", fecha: "2026-10-05" });
  });

  it("lo ilegible y lo imposible no sirven", () => {
    expect(fechaDelProblemaDeLaCarga("el viernes", "2026-12-17").estado).toBe("no-sirve");
    expect(fechaDelProblemaDeLaCarga("2026-02-31", "2026-12-17").estado).toBe("no-sirve");
  });

  it("algo que no es texto no sirve, y no se cuela como ausente", () => {
    expect(fechaDelProblemaDeLaCarga(46150, "2026-12-17").estado).toBe("no-sirve");
    expect(fechaDelProblemaDeLaCarga({}, "2026-12-17").estado).toBe("no-sirve");
  });

  it("posterior a la fecha del aviso SIRVE: es absurda, no inválida", () => {
    // Decisión, no descuido: inventar una regla que nadie pidió frenaría
    // cargas legítimas, y un 400 para la cola sin señal es definitivo.
    expect(fechaDelProblemaDeLaCarga("2026-12-16", "2026-12-17").estado).toBe("sirve");
  });
});
```

- [ ] **Step 2: Correr y ver que fallan**

Run: `npx vitest run lib/mantenimiento/avisos.test.ts -t "fechaDelProblemaDeLaCarga"`
Expected: FAIL — la función no existe.

- [ ] **Step 3: Implementar la función pura**

En `avisos.ts`, al lado de `fechaDeLaCarga`, con un docstring que diga **en qué
se diferencia de ella y por qué**: ausente es `null` y no hoy, y no hay piso.
`hoy` se recibe en vez de calcularse, como en toda la familia, para poder
probarla.

- [ ] **Step 4: Correr los tests**

Run: `npx vitest run lib/mantenimiento/avisos.test.ts`
Expected: PASS

- [ ] **Step 5: Usarla en la ruta**

En `app/api/mantenimiento/avisos/route.ts`:

- Al lado de `const laFecha = fechaDeLaCarga(...)`, el mismo trato para
  `b?.fecha_del_problema` con `fechaDelProblemaDeLaCarga`. `no-sirve` → 400 con
  el motivo, pasando por `avisarDeLaCarga` como ya hace la de arriba.
- El campo entra al objeto `aviso` —así viaja a `filaParaLaPlanilla` **y** al
  `insert`— como `laFechaDelProblema.estado === "sirve" ? …fecha : null`.
- **El chequeo de encabezados antes de escribir la fila**: la ruta ya tiene
  `filas` para calcular el próximo N° OA, así que `filas[0]` está en la mano.
  Si `porQueNoEsLaPlanillaQueEsperamos` devuelve algo → **502** con el motivo, y
  **soltar la clave** antes de contestar, igual que hace el `catch` de
  `leerValores`: acá tampoco se escribió nada, y dejarla reservada haría que el
  reintento cayera en `en-duda` con un texto que manda a mirar una planilla
  donde no hay nada que mirar.
  El comentario: hoy la ruta escribe por posición y a ciegas sobre la planilla
  de producción, y con una columna corrida la fecha iría encima de
  `Observaciones` sin que nada chille.

- [ ] **Step 6: Verificar la ruta de punta a punta**

Run: `npm run tipos`
Expected: 0 errores.

Y, con la app levantada, un alta real con `fecha_del_problema` puesta: que la
fila de la planilla la traiga en la `M` y que la base la guarde. **Es la
primera escritura de la app a esa planilla, así que es también la primera
comprobación de que el serial se ve como fecha y no como `46035`.**

- [ ] **Step 7: Commit**

```bash
git add lib/mantenimiento/avisos.ts lib/mantenimiento/avisos.test.ts app/api/mantenimiento/avisos/route.ts
git commit -m "feat(mantenimiento): el alta de un aviso acepta la fecha del problema"
```

---

### Task 6: Los dos formularios

**Files:**
- Modify: `app/(app)/mantenimiento/avisos/NuevoAvisoModal.tsx`
- Modify: `app/cargar/FormularioAvisoOffline.tsx`

**Interfaces:**
- Consumes: la ruta de la Tarea 5. El cuerpo viaja por `mandarOEncolar("aviso", …)`,
  que **no se toca**: su trato especial es sólo para `fecha`.

- [ ] **Step 1: El campo en `NuevoAvisoModal`**

- `fecha_del_problema: ""` en el `useState` de `campos`.
- Un `<input type="date">` en la grilla de dos columnas —`grid-cols-1
  sm:grid-cols-3` o el que ya tenga esa grilla; **tres columnas sin breakpoint
  no entran en 343 px**—, opcional, con `max` en el día de hoy
  (`hoyEnArgentina()` de `@/lib/core/fechas`).
- El rótulo y la ayuda los decide quien lo escriba, con una condición: tienen
  que dejar claro que **no** es la fecha de hoy ni la del aviso, y que se deja
  vacío si no se sabe.
- El ancho **no** va como `w-*` al lado del `.input` si usa esa clase: `.input`
  declara `width: 100%` fuera de capa y le gana a cualquier utilidad. Si hace
  falta un ancho, va en un `div` que lo envuelva.

- [ ] **Step 2: El mismo campo en `FormularioAvisoOffline`**

Igual, y además en la constante `VACIO` —si no, el borrador no lo conserva—.

- [ ] **Step 3: Por qué el `max`, en un comentario**

`mandarOEncolar` marca `fechaDelReloj: true` cada vez que nadie tipeó `fecha`, y
con eso el cartel de `app/cargar/envio.tsx` le diría «corregí la hora del
aparato» a alguien cuyo problema es otro campo, que él mismo puede arreglar.
Haciendo inalcanzable el 400 desde el formulario, ese consejo equivocado no
llega a aparecer.

- [ ] **Step 4: Verificar**

Run: `npm run tipos`
Run: `node scripts/revisar-responsive.mjs`
Expected: 0 errores; `ROMPE 0 · APRETADO 0`.

Y a ojo, con la app levantada: cargar un aviso con la fecha puesta y otro sin
ella desde los dos formularios, y que el segundo guarde `null`.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/mantenimiento/avisos/NuevoAvisoModal.tsx" app/cargar/FormularioAvisoOffline.tsx
git commit -m "feat(mantenimiento): los dos formularios de aviso piden la fecha del problema"
```

---

### Task 7: Las dos pantallas

**Files:**
- Modify: `lib/mantenimiento/types.ts` (la interfaz `Aviso`)
- Modify: `app/(app)/mantenimiento/avisos/AvisosClient.tsx`
- Modify: `app/(app)/mis-avisos/MisAvisosClient.tsx`

**Interfaces:**
- Consumes: `fecha()` de `@/lib/compras/constants`, que es con la que las dos
  pantallas ya formatean `a.fecha`.

- [ ] **Step 1: El campo en el tipo**

`fecha_del_problema: string | null` en `Aviso`. Las dos pantallas leen con
`select("*")`, así que el dato ya les llega.

- [ ] **Step 2: Mostrarla, sólo cuando aporta**

- `AvisosClient`: en la tarjeta, junto al `· {fecha(a.fecha)}` de la línea de
  datos; y en la tabla, en la celda que hoy muestra `fecha(a.fecha)`.
- `MisAvisosClient`: junto al `{fecha(a.fecha)}` de la línea equivalente.
- **Sólo si existe y es distinta de `a.fecha`.** Con 313 avisos que la van a
  tener vacía, una columna de blancos es ruido que se deja de mirar. El
  comentario lo dice.
- **No se agrega una columna nueva a la tabla** ni se cambia el orden de la
  lista: el orden sigue saliendo de `fecha`.

- [ ] **Step 3: Verificar**

Run: `npm run tipos`
Run: `node scripts/revisar-responsive.mjs`
Expected: 0 errores; `ROMPE 0`.

- [ ] **Step 4: Commit**

```bash
git add lib/mantenimiento/types.ts "app/(app)/mantenimiento/avisos/AvisosClient.tsx" "app/(app)/mis-avisos/MisAvisosClient.tsx"
git commit -m "feat(mantenimiento): las dos pantallas muestran la fecha del problema cuando aporta"
```

---

### Task 8: La documentación, incluida una frase que hoy es falsa

**Files:**
- Modify: `lib/mantenimiento/planillaDelAviso.ts` (el docstring de
  `escribirEnLaFilaDelAviso`)
- Modify: `docs/MANTENIMIENTO-INTEGRACION.md`
- Modify: `CLAUDE.md` (la fila de Mantenimiento de la tabla de documentos)

- [ ] **Step 1: Corregir la frase falsa**

`planillaDelAviso.ts` dice que esa planilla *«es la hoja de respuestas del
formulario, no un master armado con `IMPORTRANGE` que se reordena»*. **No lo
es**: `AVISOS` es un derivado que trae todo con `QUERY(IMPORTRANGE(…))` desde
`1ov0…/Respuestas de formulario`. La conclusión que de ahí colgaba —que
`sheets_row` es confiable porque las filas no se corren— **sigue siendo cierta
por otro motivo** (las fórmulas derraman en orden y nadie ordena la pestaña), y
hay que decirlo así en vez de borrarla: una conclusión correcta sostenida por un
hecho falso es lo que hace que el próximo lector confíe en el hecho.

- [ ] **Step 2: La sección en `MANTENIMIENTO-INTEGRACION.md`**

Una sección `## La fecha del problema` con lo que no se deduce del código:

- las **tres** fechas de un aviso y qué contesta cada una;
- que `AVISOS` es un derivado del libro de respuestas y que **todo se referencia
  por posición**, con la tabla de fórmulas del spec;
- que por eso la sincronización **frena** ante un encabezado distinto, y por qué
  frenar es mejor que seguir;
- que un `#REF!` saca el campo de la corrida entera en vez de ponerlo en `null`,
  y por qué el chequeo de encabezados no ve ese caso;
- que **no hay tope hacia atrás**, a diferencia de `fecha`, y el porqué;
- que la comprobación de alineación de la `M` —que cada aviso traiga **su**
  fecha y no la del de al lado— **sólo se puede hacer con la primera respuesta
  real**, y que es lo primero que hay que mirar cuando aparezca.

- [ ] **Step 3: El renglón de `CLAUDE.md`**

En la fila de Mantenimiento, el enlace al spec y al plan con las tres cosas que
no se deducen del código, en el formato que ya usan las demás entradas.

- [ ] **Step 4: Verificar**

Run: `node scripts/revisar-exportaciones.mjs`
Expected: **`ROMPE 1 · MIRAR 0`**, y el ROMPE tiene que seguir siendo
`lib/mantenimiento/altaDeOS.ts` — el que ya estaba antes de esta rama. Si
aparece otro archivo, es de esta tarea.

- [ ] **Step 5: Commit**

```bash
git add lib/mantenimiento/planillaDelAviso.ts docs/MANTENIMIENTO-INTEGRACION.md CLAUDE.md
git commit -m "docs(mantenimiento): la fecha del problema, y la planilla de avisos no es la hoja de respuestas"
```

---

## Antes de pushear

El push despliega a producción solo, así que los comandos que son la puerta se
corren **acá** y **sobre el árbol exacto que viaja** —o sea después de cualquier
rebase, no antes—:

```bash
npm run tipos
npm test
npm run build
node scripts/revisar-arbol-commiteado.mjs HEAD
node scripts/revisar-exportaciones.mjs
node scripts/revisar-responsive.mjs
```

`npm test` y `npm run build` van en invocaciones separadas: encadenarlos deja
cientos de archivos en FAIL con cero tests fallados, que es contención de
memoria y se parece demasiado al refactor en curso de otra sesión.

Y lo único que queda abierto después del push, anotado para que no se pierda:
**mirar la `M` cuando entre la primera respuesta del formulario**, y comprobar
que cada aviso trae su propia fecha.
