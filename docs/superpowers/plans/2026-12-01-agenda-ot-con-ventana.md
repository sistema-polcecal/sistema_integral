# La OT que dura varios días (Agenda) — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el evento de una OT con `fecha_fin` posterior a su inicio aparezca 1:30 todos los días de la ventana menos los domingos, en `/agenda` y en los cinco calendarios de Google.

**Architecture:** Un evento recurrente: la fila de `agenda_eventos` sigue siendo una (su `ot_id` es `unique`) y gana una columna `repite_hasta date`. Una función pura calcula la ventana y los días de aparición; de ahí salen el `COUNT` de la `RRULE` que recibe Google, los cupos que el apilado reserva y los pedazos que la grilla dibuja.

**Tech Stack:** TypeScript, Next.js 16 (App Router), Supabase/PostgREST, Google Calendar API v3, vitest.

**Spec:** [docs/superpowers/specs/2026-11-30-agenda-ot-con-ventana-design.md](../specs/2026-11-30-agenda-ot-con-ventana-design.md)

## Global Constraints

- Todo en castellano: nombres, comentarios, mensajes de pantalla y de commit.
- Las fechas `AAAA-MM-DD` **se comparan como texto**. La única aritmética permitida es contar días, con ``Date.parse(`${iso}T00:00:00Z`)``.
- Las horas de pared se arman con aritmética sobre minutos y **sin `Date`**.
- `agenda_eventos.ot_id` es `unique` y no cambia: una OT, un evento.
- Un evento que divergió en Google no se pisa.
- `recurrence` y `reminders` omitidos en un `PATCH` son «no los toques» y en un `PUT` son «no hay». `escribirEnGoogle` llega al `PUT` por `restaurar` y por `crear` cuando Google contesta 409.
- **La migración de la Tarea 1 la corre una persona a mano y va ANTES de que se despliegue cualquier `select` que nombre `repite_hasta`.** El deploy es automático y el SQL no: nombrar la columna antes rompe lo que ya andaba.
- `npm run tipos` (no `tsc` pelado) y `NODE_OPTIONS=--max-old-space-size=8192 npm run build`.
- Nunca `git add -A`: sólo los archivos de la tarea, por nombre.

## Review Focus

Cinco entradas que el diseño implica y que ninguna tarea probaría sola:

1. **La ventana empieza un domingo.** Ese día igual aparece (el diseño, punto 3): mover el arranque al lunes sería correr la fecha de la OT desde el calendario. → Tarea 1.
2. **Ningún hueco libre en todos los días de la ventana.** Tiene que topear a las 20:00 y avisar con `AVISO_DE_TOPE`, no quedarse sin horario. → Tarea 2.
3. **`repite_hasta` guardado anterior al `desde` nuevo**, que es lo que deja una postergación (el diseño, punto 12). Tiene que valer «un día» y no producir cero pedazos ni un rango invertido. → Tareas 1 y 6.
4. **Una ventana de exactamente 90 días y otra de 91.** El corte es `<= DIAS_DE_VENTANA_CREIBLE`. → Tarea 1.
5. **Un evento con ventana y sin turno del taller.** Hoy no ocupa ningún cupo a propósito; con ventana no puede romper el conteo por día ni reclamar N cupos. → Tarea 4.

---

### Tarea 1: La migración y la ventana pura

**Files:**
- Create: `supabase/migrations/<timestamp>_agenda_evento_repite_hasta.sql` (con `npm run migracion "agenda evento repite hasta"`)
- Modify: `lib/agenda/evento.ts`
- Test: `lib/agenda/evento.test.ts`

**Interfaces:**
- Consumes: `laFechaQueMandaEnElEvento(o)` y `esFechaDelDia(texto)` de `evento.ts`; `diaDeLaSemana(iso)` y `sumarDias(iso, n)` de `lib/core/fechas.ts`.
- Produces:
  ```ts
  export const DIAS_DE_VENTANA_CREIBLE = 90;

  export type Ventana =
    | { tipo: "un-dia"; desde: string }
    | { tipo: "se-repite"; desde: string; hasta: string; apariciones: number }
    | { tipo: "no-creible"; desde: string; hasta: string; dias: number };

  export function ventanaDelEvento(o: {
    fecha_ejecucion: string | null;
    fecha_ejecucion_pendiente?: string | null;
    fecha_fin?: string | null;
    fecha_cierre?: string | null;
    estado?: string | null;
  }): Ventana | null;

  export function diasDeAparicion(desde: string, hasta: string): string[];

  export function reglaDeRepeticion(apariciones: number): string[] | null;
  ```
  `ventanaDelEvento` devuelve `null` cuando no hay un `desde` usable (la orden no tiene fecha, o la que tiene no es un día del calendario).

- [ ] **Step 1: Escribir la migración**

Una sola sentencia idempotente:

```sql
alter table public.agenda_eventos
  add column if not exists repite_hasta date;
```

El encabezado del archivo explica, en castellano: que `null` quiere decir «no se repite» y que por eso las 101 filas de hoy no necesitan backfill; que guarda **el último día en que el evento aparece**; y que es una fecha y no una cuenta de apariciones porque los dos filtros de la Tarea 5 son SQL y necesitan algo comparable contra hoy.

- [ ] **Step 2: Escribir los tests que fallan**

En `lib/agenda/evento.test.ts`, un `describe("la ventana de un evento")`:

```ts
const ORDEN = { fecha_ejecucion: "2026-12-02", fecha_cierre: null, estado: "POR_HACER" };

it("sin fecha_fin dura un día", () =>
  expect(ventanaDelEvento(ORDEN)).toEqual({ tipo: "un-dia", desde: "2026-12-02" }));

it("con fecha_fin igual al inicio dura un día", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_fin: "2026-12-02" }))
    .toEqual({ tipo: "un-dia", desde: "2026-12-02" }));

it("con fecha_fin anterior al inicio dura un día: es dato sucio", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_fin: "2026-11-20" }))
    .toEqual({ tipo: "un-dia", desde: "2026-12-02" }));

// La OT 3071: miércoles 2 a sábado 5 de diciembre, sin domingos en el medio.
it("la 3071 son cuatro apariciones", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_fin: "2026-12-05" }))
    .toEqual({ tipo: "se-repite", desde: "2026-12-02", hasta: "2026-12-05", apariciones: 4 }));

// La OT 3108: 22 días del 9 al 30 de noviembre, con tres domingos.
it("la 3108 son 22 días y 19 apariciones", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_ejecucion: "2026-11-09", fecha_fin: "2026-11-30" })!)
    .toMatchObject({ tipo: "se-repite", apariciones: 19 }));

it("90 días todavía es creíble", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_fin: sumarDias("2026-12-02", 90) })!)
    .toMatchObject({ tipo: "se-repite" }));

it("91 días no", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_fin: sumarDias("2026-12-02", 91) })!)
    .toMatchObject({ tipo: "no-creible", dias: 91 }));

it("la fecha pendiente le gana a la de la planilla", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_ejecucion_pendiente: "2026-12-03", fecha_fin: "2026-12-05" })!)
    .toMatchObject({ desde: "2026-12-03", apariciones: 3 }));

it("un cierre adelantado mueve el desde, y la ventana se mide desde ahí", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_cierre: "2026-11-30", fecha_fin: "2026-12-05" })!)
    .toMatchObject({ desde: "2026-11-30" }));

it("sin fecha de ejecución no hay ventana", () =>
  expect(ventanaDelEvento({ ...ORDEN, fecha_ejecucion: null })).toBeNull());
```

Un `describe("los días en que aparece")`:

```ts
it("saltea los domingos del medio", () =>
  expect(diasDeAparicion("2026-12-04", "2026-12-08"))
    .toEqual(["2026-12-04", "2026-12-05", "2026-12-07", "2026-12-08"]));

// Review Focus 1.
it("si el primer día es domingo, ese día igual aparece", () =>
  expect(diasDeAparicion("2026-12-06", "2026-12-08"))
    .toEqual(["2026-12-06", "2026-12-07", "2026-12-08"]));

it("un solo domingo es un solo día", () =>
  expect(diasDeAparicion("2026-12-06", "2026-12-06")).toEqual(["2026-12-06"]));

// Review Focus 3: lo que deja una postergación.
it("un hasta anterior al desde es un solo día y nunca una lista vacía", () =>
  expect(diasDeAparicion("2026-12-02", "2026-11-20")).toEqual(["2026-12-02"]));
```

Y un `describe("la regla de repetición")`:

```ts
it("una sola aparición no lleva regla", () =>
  expect(reglaDeRepeticion(1)).toBeNull());

it("cuatro apariciones salen sin domingos", () =>
  expect(reglaDeRepeticion(4))
    .toEqual(["RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=4"]));
```

- [ ] **Step 3: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/evento.test.ts`
Expected: FAIL, `ventanaDelEvento is not a function`.

- [ ] **Step 4: Implementar las tres funciones y la constante en `lib/agenda/evento.ts`**

Van debajo de `laFechaQueMandaEnElEvento`, que es de donde sale el `desde`. El `hasta` es `fecha_fin` cuando es posterior al `desde` y, si no, el `desde` mismo — **la regla de `vencimientoDe` en `lib/mantenimiento/alertas.ts`**, que ya declara que un fin anterior al inicio es dato sucio. `apariciones` es `diasDeAparicion(desde, hasta).length`, y `dias` del caso no creíble es la cuenta de días del rango, no de apariciones.

El docstring de `ventanaDelEvento` dice por qué 90 (la ventana real más larga son 21 días y 90 es el horizonte que ya usa `postergar`, para que el sistema no tenga dos) y por qué el domingo se saltea (el cron `mantenimiento-recordatorios` sale de lunes a sábado porque el domingo no hay quien lo lea).

- [ ] **Step 5: Correr los tests y ver que pasan**

Run: `npx vitest run lib/agenda/evento.test.ts`
Expected: PASS, y los tests que ya estaban en ese archivo siguen verdes.

- [ ] **Step 6: Escribir el test que ata las dos definiciones**

En `lib/agenda/evento.test.ts`, importando `estaAtrasada` no —lo que hace falta es el vencimiento—: como `vencimientoDe` es privada en `alertas.ts`, el test se escribe contra lo observable. Si no hay nada observable, **exportar `vencimientoDe`** desde `alertas.ts` y atar así:

```ts
it("el hasta de la Agenda es el vencimiento de alertas: una sola regla", () => {
  for (const fin of [null, "2026-12-02", "2026-11-20", "2026-12-05"]) {
    const o = { ...ORDEN, fecha_fin: fin };
    const v = ventanaDelEvento(o)!;
    expect(v.tipo === "se-repite" ? v.hasta : v.desde).toBe(vencimientoDe(o));
  }
});
```

- [ ] **Step 7: Correr el test, verlo fallar si hace falta exportar, exportar, y verlo pasar**

Run: `npx vitest run lib/agenda/evento.test.ts lib/mantenimiento/alertas.test.ts`
Expected: PASS las dos.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/<timestamp>_agenda_evento_repite_hasta.sql lib/agenda/evento.ts lib/agenda/evento.test.ts lib/mantenimiento/alertas.ts
git commit -m "feat(agenda): la ventana de una OT, y la columna donde vive"
```

---

### Tarea 2: El apilado mira todos los días de la ventana

**Files:**
- Modify: `lib/agenda/apilado.ts`
- Test: `lib/agenda/apilado.test.ts`

**Interfaces:**
- Consumes: `HORA_DE_ARRANQUE`, `TOPE_DE_ARRANQUE`, `DURACION_OT_MINUTOS`, `horarioApilado(fecha, ocupados, arranqueDelDia)`.
- Produces:
  ```ts
  export function horarioDeLaVentana(
    dias: readonly string[],
    ocupadosPorDia: (dia: string) => number,
    arranqueDelDia?: string
  ): { inicio: string; fin: string; topeado: boolean } | null;
  ```
  Devuelve el horario del **primer día** (`dias[0]`), elegido con el primer índice de hueco libre en **todos** los días. `null` con la lista vacía o con un día mal formado.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("con un solo día es lo mismo que horarioApilado", () =>
  expect(horarioDeLaVentana(["2026-12-02"], () => 2))
    .toEqual(horarioApilado("2026-12-02", 2)));

// La 3071 (mié 2 a sáb 5) contra la 3081 (jue 3 y vie 4), las dos MECÁNICO.
it("elige el hueco libre en TODOS los días, no en el primero", () => {
  const ocupados = (d: string) => (d === "2026-12-03" || d === "2026-12-04" ? 1 : 0);
  const r = horarioDeLaVentana(["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"], ocupados);
  expect(r).toMatchObject({ inicio: "2026-12-02T09:30:00", topeado: false });
});

it("el hueco de un día del medio no se pisa aunque el primero esté libre", () => {
  const r = horarioDeLaVentana(["2026-12-02", "2026-12-03"], (d) => (d === "2026-12-03" ? 3 : 0));
  expect(r!.inicio).toBe("2026-12-02T12:30:00");
});

// Review Focus 2.
it("sin ningún hueco libre en todos los días, topea a las 20:00 y lo dice", () => {
  const r = horarioDeLaVentana(["2026-12-02", "2026-12-03"], () => 9);
  expect(r).toMatchObject({ inicio: "2026-12-02T20:00:00", topeado: true });
});

it("la lista vacía no tiene horario", () =>
  expect(horarioDeLaVentana([], () => 0)).toBeNull());
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/apilado.test.ts`
Expected: FAIL, `horarioDeLaVentana is not a function`.

- [ ] **Step 3: Implementar `horarioDeLaVentana` en `lib/agenda/apilado.ts`**

El índice elegido es el **máximo** de los ocupados de cada día: es el primer lugar libre en todos a la vez. Con eso, el horario sale de `horarioApilado(dias[0], indice, arranqueDelDia)`, que ya resuelve el tope y el formato.

El docstring explica por qué el máximo y no el del primer día: una repetición no puede cambiar de hora según el día, así que elegir mirando sólo el lunes pone dos órdenes encima el miércoles, sin error y sin aviso. Y nombra el caso que ya existe en la base: la 3071 y la 3081.

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/agenda/apilado.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/agenda/apilado.ts lib/agenda/apilado.test.ts
git commit -m "feat(agenda): el hueco de una ventana tiene que estar libre todos los dias"
```

---

### Tarea 3: Google sabe repetir, y callar el recordatorio

**Files:**
- Modify: `lib/core/calendar.ts`
- Modify: `lib/agenda/escribirEnGoogle.ts`
- Test: `lib/agenda/escribirEnGoogle.test.ts`

**Interfaces:**
- Consumes: `reglaDeRepeticion(apariciones)` de la Tarea 1.
- Produces: dos campos nuevos en `EventoParaGoogle`:
  ```ts
  /** La RRULE, o null para «no se repite». Ver la asimetría PATCH/PUT de `invitados`. */
  repeticion?: string[] | null;
  /** false apaga el recordatorio propio del calendario. Ver `invitados`. */
  recordatorioPropio?: boolean;
  ```
  y en `FilaParaGoogle`, `repite_hasta: string | null`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("una ventana manda su RRULE a Google", () => {
  // con el doble de Google que ya usa este archivo
  expect(cuerpoEnviado.recurrence).toEqual(["RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=4"]);
});

it("un evento repetido va sin el recordatorio del día", () =>
  expect(cuerpoEnviado.reminders).toEqual({ useDefault: false }));

it("un evento de OT que no se repite conserva su recordatorio", () =>
  expect(cuerpoEnviado.reminders).toBeUndefined());

it("el PUT lleva la repetición: un reintento no se la puede comer", () => {
  // restaurar / crear-con-409
  expect(cuerpoEnviado.recurrence).toHaveLength(1);
});
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/escribirEnGoogle.test.ts`
Expected: FAIL, `recurrence` ausente del cuerpo.

- [ ] **Step 3: Agregar los dos campos a `cuerpoDeEvento` en `lib/core/calendar.ts`**

Con el mismo patrón `!== undefined` que ya tienen los otros seis: `recurrence` desde `repeticion` (y `null` se manda como `[]`, que es como Google borra una recurrencia) y `reminders: { useDefault: evento.recordatorioPropio }`.

El docstring de los dos campos remite al de `invitados`: **omitir en un PATCH es «no lo toques» y en un PUT es «no hay»**, y `escribirEnGoogle` llega al PUT por `restaurar` y por `crear` con 409, así que quien escriba por ahí tiene que mandarlos.

- [ ] **Step 4: Hacer que `escribirEnGoogle` los complete desde la fila**

`repeticion` sale de `reglaDeRepeticion` sobre la ventana de la fila; `recordatorioPropio` es `false` sólo cuando hay repetición y la fila tiene `ot_id`. Un evento sin `ot_id` —los que carga una persona— no los recibe nunca.

- [ ] **Step 5: Correr los tests y ver que pasan**

Run: `npx vitest run lib/agenda/escribirEnGoogle.test.ts lib/core/`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/core/calendar.ts lib/agenda/escribirEnGoogle.ts lib/agenda/escribirEnGoogle.test.ts
git commit -m "feat(agenda): Google repite el evento de una OT y no avisa cada dia"
```

---

### Tarea 4: La sincronización decide y escribe la ventana

**Files:**
- Modify: `lib/agenda/elEventoSigueALaOT.ts`
- Test: `lib/agenda/elEventoSigueALaOT.test.ts`

**Interfaces:**
- Consumes: `ventanaDelEvento`, `diasDeAparicion` (Tarea 1); `horarioDeLaVentana`, `claveDelHueco` (Tarea 2).
- Produces: `FilaDeEventoDeOT` gana `repite_hasta: string | null` y su `orden` gana `fecha_fin: string | null`; `Plan` gana `repiteHasta: string | null | undefined` (`undefined` no toca la columna).

- [ ] **Step 1: Escribir los tests que fallan**

En un `describe("una OT con ventana")`:

```ts
it("un evento que ya está en su día pero sin ventana guardada pasa a repetirse", () => {
  const p = planDelEvento(FILA({ fecha_fin: "2026-12-05", repite_hasta: null }));
  expect(p).toMatchObject({ tipo: "mover", repiteHasta: "2026-12-05" });
});

it("la segunda corrida no escribe nada: es idempotente", () =>
  expect(planDelEvento(FILA({ fecha_fin: "2026-12-05", repite_hasta: "2026-12-05" })).tipo)
    .toBe("nada"));

it("una ventana que se acorta mueve la columna", () =>
  expect(planDelEvento(FILA({ fecha_fin: "2026-12-04", repite_hasta: "2026-12-05" })).repiteHasta)
    .toBe("2026-12-04"));

it("una OT cerrada no se convierte en repetida", () =>
  expect(planDelEvento(FILA({ fecha_fin: "2026-12-05", fecha_cierre: "2026-12-03", repite_hasta: null })).tipo)
    .toBe("nada"));

it("una que se cierra a mitad de la ventana la recorta al día del cierre", () => {
  // cerrada el 3, ventana hasta el 5
  const p = planDelEvento(FILA({ fecha_fin: "2026-12-05", fecha_cierre: "2026-12-03", repite_hasta: "2026-12-05" }));
  expect(p.repiteHasta).toBe("2026-12-03");
});

it("una ventana no creíble avisa y no repite", () => {
  const p = planDelEvento(FILA({ fecha_fin: "2027-06-01", repite_hasta: null }));
  expect(p.tipo).toBe("avisar");
  expect(p.repiteHasta).toBeFalsy();
});

it("un evento divergido no se convierte", () =>
  expect(planDelEvento(FILA({ fecha_fin: "2026-12-05", repite_hasta: null, divergencia: "movido" })).tipo)
    .not.toBe("mover"));
```

Y, con `clienteFalso`, dos de integración sobre `seguirALasOT`:

```ts
it("dos OT mecánicas con ventanas que se cruzan no comparten horario", async () => {
  // la 3071 (2 al 5/12) y la 3081 (3 y 4/12), las dos MECÁNICO y turno 8-16
  // las dos quedan con horarios distintos
});

// Review Focus 5.
it("una OT con ventana y sin turno del taller no reclama cupos ni rompe el conteo", async () => { /* … */ });
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/elEventoSigueALaOT.test.ts`
Expected: FAIL.

- [ ] **Step 3: Hacer que `cuposDeLasFilas` cuente por día de aparición**

Cada fila toma un cupo en **cada** día de `diasDeAparicion(desde, hasta)` de su propia ventana, con la misma `claveDelHueco` por día. Una fila sin turno del taller sigue sin tomar ninguno, como hoy.

`ocupadosEn` pasa a responder por un día; quien decide el horario le pregunta por cada día de su ventana y se lo pasa a `horarioDeLaVentana`.

- [ ] **Step 4: Abrir la punta nueva en `planDelEvento`**

Después de la guarda de cerrada, el disparador deja de ser sólo «cambió el día»: también **la ventana de la fila no es la de la orden** (`fila.repite_hasta` contra el `hasta` calculado). Los dos casos terminan en el mismo `mover`, y el `Plan` lleva `repiteHasta`.

Una ventana `no-creible` avisa, con un texto que nombre las dos fechas y los días, y no toca la columna; su comparación con `fila.aviso` lo deja idempotente, igual que los otros avisos de esta función. El aviso de un borrado fallido (`AVISO_DE_BORRADO`) le gana, como a todos.

El comentario al lado explica que una ventana nueva **puede obligar a mover la hora aunque el día no cambie**, porque el hueco tiene que estar libre en todos los días: es lo único de esta rama que mueve un evento sin que su fecha se haya tocado.

- [ ] **Step 5: Sumar las dos columnas al `select` de `seguirALasOT`**

`repite_hasta` de la fila y `fecha_fin` dentro del embed `ordenes_trabajo!ot_id(…)`, que ya existe y ya lleva el FK explícito.

- [ ] **Step 6: Hacer que `moverElEvento` escriba `repite_hasta` en el MISMO update que el horario**

Es la regla que ya tiene esta función para `google_pendiente`: una muerte entre los dos updates dejaría la fila diciendo una ventana y Google otra, sin que nada lo note.

- [ ] **Step 7: Correr los tests y ver que pasan**

Run: `npx vitest run lib/agenda/`
Expected: PASS, incluidos los que ya estaban.

- [ ] **Step 8: Commit**

```bash
git add lib/agenda/elEventoSigueALaOT.ts lib/agenda/elEventoSigueALaOT.test.ts
git commit -m "feat(agenda): la sincronizacion reparte la ventana en los dias que aparece"
```

---

### Tarea 5: Las dos lecturas que lo harían desaparecer desde el día 2

**Files:**
- Modify: `lib/agenda/listar.ts`
- Modify: `lib/agenda/canales.ts`
- Modify: `lib/agenda/vista.ts`
- Test: `lib/agenda/listar.test.ts`, `lib/agenda/canales.test.ts`, `lib/agenda/vista.test.ts`

**Interfaces:**
- Produces: `EventoVista` gana `repiteHasta: string | null`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// listar.ts
it("un evento repetido sigue en la lista después de su primer día", () => {
  // la fila tiene fin el 2/12 y repite_hasta el 5/12; con desde = 2026-12-04 viene igual
});

it("el filtro nombra repite_hasta", () =>
  expect(filtroArmado).toContain("repite_hasta.gte."));

// canales.ts
it("un evento repetido se sigue revisando contra Google después de su primer día", () => { /* … */ });

// vista.ts
it("aEventoVista trae repiteHasta", () =>
  expect(aEventoVista({ ...FILA, repite_hasta: "2026-12-05" }, DIRECTORIO).repiteHasta)
    .toBe("2026-12-05"));
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/listar.test.ts lib/agenda/canales.test.ts lib/agenda/vista.test.ts`
Expected: FAIL.

- [ ] **Step 3: Agregar `repite_hasta` a los dos filtros y a la proyección**

En `traerEventos`, la rama nueva entra en el `or` que ya existe, comparada contra el día de Argentina (`hoyEnArgentina()`), no contra un instante. En `revisarLaCasilla`, el `.gte("fin", ahora)` pasa a aceptar también las filas cuyo `repite_hasta` no quedó atrás.

El comentario de los dos dice lo mismo y es la razón de que esta tarea exista: **el `fin` de la fila es el del primer día**, así que sin esto un evento de veintidós días se caía de la pantalla y dejaba de vigilarse al día siguiente, vivo en cinco calendarios.

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/agenda/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/agenda/listar.ts lib/agenda/canales.ts lib/agenda/vista.ts lib/agenda/listar.test.ts lib/agenda/canales.test.ts lib/agenda/vista.test.ts
git commit -m "fix(agenda): un evento repetido no se cae de la pantalla al dia siguiente"
```

---

### Tarea 6: La grilla repite

**Files:**
- Modify: `lib/agenda/grilla.ts`
- Modify: `app/(app)/agenda/Grilla.tsx`
- Test: `lib/agenda/grilla.test.ts`

**Interfaces:**
- Consumes: `diasDeAparicion` (Tarea 1); `EventoVista.repiteHasta` (Tarea 5).
- Produces: `PedazoDelDia` gana `repeticion: { numero: number; de: number } | null`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("un evento de cuatro apariciones da cuatro pedazos enteros", () => {
  const p = partirPorDia([EVENTO({ inicio: "2026-12-02T12:00", fin: "2026-12-02T13:30", repiteHasta: "2026-12-05" })],
    ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  expect(p).toHaveLength(4);
  expect(p.every((x) => x.desdeMin === 720 && x.hastaMin === 810)).toBe(true);
});

it("cada pedazo sabe cuál de los N es", () =>
  expect(partirPorDia([…], […])[2].repeticion).toEqual({ numero: 3, de: 4 }));

it("no dibuja el domingo", () => { /* del 4 al 8/12, el 6 no sale */ });

it("un evento sin repiteHasta se parte como siempre", () => { /* los tests de hoy */ });

// Review Focus 3.
it("un repiteHasta anterior al día del evento da un solo pedazo", () => { /* … */ });
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/grilla.test.ts`
Expected: FAIL.

- [ ] **Step 3: Hacer que `partirPorDia` emita una repetición por día de aparición**

La repetición y el partido por medianoche **conviven y son cosas distintas**: un evento repetido produce un pedazo entero por día, no un pedazo recortado. El docstring lo dice, y dice también que el partido por medianoche nunca corrió con datos reales —hoy ningún evento cruza la medianoche en hora de Argentina— así que esta rama estrena el vecino.

- [ ] **Step 4: Mostrar «día 3 de 5» en `app/(app)/agenda/Grilla.tsx`**

Sin `grid-cols-N` sin breakpoint y sin `<select>` nativo; el ancho útil del teléfono son 343 px.

- [ ] **Step 5: Correr los tests y las dos revisiones**

Run: `npx vitest run lib/agenda/grilla.test.ts && node scripts/revisar-responsive.mjs`
Expected: PASS, y `revisar-responsive` sin ROMPE nuevos (hoy da ROMPE 0 · MIRAR 1, el de `calidad/ensayos/reporte`).

- [ ] **Step 6: Commit**

```bash
git add lib/agenda/grilla.ts lib/agenda/grilla.test.ts "app/(app)/agenda/Grilla.tsx"
git commit -m "feat(agenda): la grilla dibuja la OT cada dia de su ventana"
```

---

### Tarea 7: El evento nace con su ventana

**Files:**
- Modify: `lib/agenda/alNacerLaOT.ts`
- Modify: `lib/agenda/mandarLaOT.ts`
- Test: `lib/agenda/alNacerLaOT.test.ts`, `lib/agenda/mandarLaOT.test.ts`

**Interfaces:**
- Consumes: `ventanaDelEvento`, `diasDeAparicion` (Tarea 1); `horarioDeLaVentana` (Tarea 2).

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("una OT que nace con ventana escribe repite_hasta", () => { /* … */ });
it("su horario se elige mirando todos los días de la ventana", () => { /* … */ });
it("una OT sin fecha_fin nace igual que hoy, con repite_hasta en null", () => { /* … */ });
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/agenda/alNacerLaOT.test.ts lib/agenda/mandarLaOT.test.ts`
Expected: FAIL.

- [ ] **Step 3: Hacer que los dos caminos de nacimiento calculen la ventana y escriban la columna**

`huecosOcupados` pasa a poder responder por varios días, y el horario sale de `horarioDeLaVentana`. El freno de `esCandidataAlCalendario` no se toca.

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/agenda/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/agenda/alNacerLaOT.ts lib/agenda/mandarLaOT.ts lib/agenda/alNacerLaOT.test.ts lib/agenda/mandarLaOT.test.ts
git commit -m "feat(agenda): una OT con ventana nace repitiendose"
```

---

### Tarea 8: Qué va a pasar la primera vez, y dónde queda escrito

**Files:**
- Create: `scripts/que-eventos-se-repetirian.mts`
- Modify: `docs/AGENDA.md`
- Modify: `CLAUDE.md`

- [ ] **Step 1: Escribir el script de sólo lectura**

Copia el bloque `ENV_PATH` de `scripts/que-eventos-se-moverian.mts` —sin él no arranca desde un worktree— y pagina `agenda_eventos` con `Range` y `order=id`. Reusa `ventanaDelEvento` y `diasDeAparicion`: no escribe una segunda cuenta.

Imprime, por evento: la OT, la ventana, las apariciones y el `repite_hasta` que quedaría. Y al final **el invariante, que es la señal y no el número**: toda orden listada está abierta, tiene `fecha_fin` posterior a su inicio efectivo y una ventana de 90 días o menos.

- [ ] **Step 2: Correrlo contra producción**

Run: `ENV_PATH=.env.local npx tsx scripts/que-eventos-se-repetirian.mts`
Expected: lista la **3071** (2 al 5/12, 4 apariciones) y la **3081** (3 y 4/12, 2 apariciones), dice «Invariante … OK», y no lista ninguna orden cerrada.

- [ ] **Step 3: Escribir la sección de `docs/AGENDA.md`**

`## La OT que dura varios días`, con: las nueve órdenes con ventana y que sólo dos cambian al desplegar; el domingo y por qué; el `COUNT` y no `UNTIL`; que el hueco se elige mirando todos los días; que el recordatorio se apaga sólo en los repetidos; los dos filtros; que una cerrada no se convierte y una que se cierra a mitad se recorta; y los dos riesgos asumidos —que Google puede borrar o arrastrar **una** ocurrencia sin que el detector se entere, y que `postergar` no mueve `fecha_fin`—.

Y una subsección **«Lo que sólo se puede comprobar en la primera corrida real»**, con lo único que no se puede probar desde acá sin escribir en los calendarios de producción: **que Google conserve el primer día cuando cae domingo y el `BYDAY` lo excluye**. El RFC dice que el `DTSTART` es siempre la primera ocurrencia, pero las implementaciones varían, y hoy ninguna de las cuatro órdenes abiertas con ventana empieza en domingo, así que el caso es latente. Si no se conservara, el plan B está en el spec: arrancar la regla el primer día hábil y dejar el domingo como un día suelto, nunca perderlo.

- [ ] **Step 4: Agregar el renglón de `CLAUDE.md`**

En la fila de Agenda, enlazando el spec y este plan.

- [ ] **Step 5: Correr todo**

```bash
npm run tipos
npm test
NODE_OPTIONS=--max-old-space-size=8192 npm run build
node scripts/revisar-arbol-commiteado.mjs HEAD
node scripts/revisar-exportaciones.mjs
```
Expected: verde; `revisar-exportaciones` sigue dando **ROMPE 1** por `lib/mantenimiento/altaDeOS.ts`, que viene de `main` y no es de esta rama.

- [ ] **Step 6: Commit**

```bash
git add scripts/que-eventos-se-repetirian.mts docs/AGENDA.md CLAUDE.md
git commit -m "docs(agenda): la OT que dura varios dias"
```
