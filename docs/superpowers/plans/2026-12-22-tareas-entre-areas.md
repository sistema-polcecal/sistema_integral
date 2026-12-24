# Tareas entre áreas — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un tablero de tarjetas para el trabajo que cruza áreas, dentro de la Agenda, con responsable, fecha, pasos y conversación.

**Architecture:** Dos tablas nuevas (`tareas`, `tareas_pasos`) con RLS propia, cuatro rutas de API, una pantalla en `/agenda/tareas`, y tres enganches a mecanismos que ya existen: la mensajería interna para la conversación, `lib/core/correo` para el aviso al asignar, y `lib/home/avisos.ts` para la campana. No toca `agenda_eventos` ni ninguna planilla de Google.

**Tech Stack:** Next.js 16 (App Router), Supabase/PostgREST, TypeScript, vitest, Tailwind v4.

**Spec:** [docs/superpowers/specs/2026-12-22-tareas-entre-areas-design.md](../specs/2026-12-22-tareas-entre-areas-design.md)

## Global Constraints

- **Todo en castellano**: tablas, columnas, funciones, variables, textos de pantalla y mensajes de commit.
- **Nunca `git add -A`**: se agregan por nombre sólo los archivos de la tarea. Puede haber otra sesión en el mismo árbol.
- **La migración la corre una persona** en el editor SQL de Supabase. Ningún agente corre DDL. **El código que nombre `tareas` no se commitea antes de que la Tarea 1 esté aplicada** — qué queda bloqueado y qué no está en el paso 6 de esa tarea.
- **Toda policy nueva llama a su función envuelta**: `using ((select tiene_acceso_x()))`, nunca pelada.
- **Toda lectura que pueda crecer usa `traerTodo()`** de `lib/core/paginado.ts`: PostgREST corta en 1.000 filas sin avisar.
- **Un `.in()` va de a lotes de 200** como mucho, y los ids se validan antes: un id mal formado rechaza la consulta entera con `22P02`.
- **Un `select()` va literal en la cadena**, nunca armado en una variable: pierde la inferencia de tipos.
- **Un desplegable se escribe `<Select>`**, no `<select>`. **Un modal se escribe `<Modal>`**, no `fixed inset-0`.
- **Un ancho al lado de `.input` no se aplica** (`.input`, `.card`, `.btn-*` y `.badge` están fuera de capa y le ganan a las utilidades de Tailwind). El ancho va en un `div` que envuelva al campo; para forzar un tamaño o color puntual va el `!` de Tailwind.
- **Una grilla de tres o más columnas lleva breakpoint.** El ancho útil es **343 px**.
- **Lo que entra se valida con `validar()` / `errorDeValidacion()`** de `lib/core/validar.ts`.
- Verificación de cada tarea: `npm test` y `npm run tipos` (nunca `tsc` pelado: muere por heap).

## Review Focus

Lo que la spec implica, ninguna tarea ejercitaría sola, y le va a morder a quien lo use. Cada línea tiene su test puesto en la tarea que es dueña del código.

1. **Una tarjeta sin `vence` no está vencida y va al fondo de su columna.** `vence` es nullable y `null < hoy` no es falso en todos los lenguajes: si se cuela, toda tarjeta sin fecha aparece en rojo arriba de todo y en el aviso de vencidas. → Tarea 2.
2. **«Vencida» se decide en fecha de Argentina, no en UTC.** Una tarjeta que vence hoy se vería vencida desde las 21:00 hora local, que es medianoche UTC. → Tarea 2.
3. **Asignarse una tarjeta a uno mismo no manda correo.** Quien la crea para sí ya sabe que existe; el correo sería ruido en la bandeja de quien más usa el tablero. → Tarea 3.
4. **Un correo que falla no voltea la tarjeta.** La tarjeta se crea igual y la pantalla dice qué contestó el servidor, sin traducir. → Tarea 4.
5. **Reabrir una cerrada limpia `cerrada_el`.** Pasar de `HECHA` a `EN_CURSO` y dejar la fecha de cierre puesta deja una tarjeta abierta que afirma haberse cerrado. → Tarea 4.

---

## Estructura de archivos

| Archivo | De qué es dueño |
|---|---|
| `supabase/migrations/<ts>_tareas_entre_areas.sql` | Las dos tablas, sus policies y el `check` ensanchado de `mensajes` |
| `lib/core/migracionDeTareas.test.ts` | Lee el SQL y fija sus invariantes |
| `lib/tareas/tarea.ts` | Estados, columnas, vencida, el orden de una columna |
| `lib/tareas/avisoDeAsignacion.ts` | A quién avisar y qué dice el correo |
| `lib/tareas/rutaDeTareas.test.ts` | El cableado de las rutas (correo, cierre, motivo) |
| `app/api/tareas/route.ts` | `GET` el tablero · `POST` una tarjeta nueva |
| `app/api/tareas/[id]/route.ts` | `PATCH` una tarjeta · `DELETE` |
| `app/api/tareas/[id]/pasos/route.ts` | `POST` un paso |
| `app/api/tareas/[id]/pasos/[pasoId]/route.ts` | `PATCH` tildar · `DELETE` |
| `app/(app)/agenda/tareas/page.tsx` | El server component que lee y arma |
| `app/(app)/agenda/tareas/TableroClient.tsx` | Las cuatro columnas |
| `app/(app)/agenda/tareas/FichaDeTarea.tsx` | El modal: campos, pasos, conversación |

---

### Task 1: La migración

**Files:**
- Create: `supabase/migrations/<timestamp>_tareas_entre_areas.sql` (el nombre lo genera `npm run migracion "tareas entre areas"`)
- Create: `lib/core/migracionDeTareas.test.ts`

**Interfaces:**
- Produces: las tablas `tareas` y `tareas_pasos`; el `check` de `mensajes.entidad_tipo` ensanchado con `'tarea'`.

- [ ] **Step 1: Escribir el test que lee la migración**

Es un test de texto, como `lib/core/safariEnElTelefono.test.ts` y `botonesDeshabilitados.test.ts`: acá no se puede correr DDL, así que lo que se fija son los invariantes que el repo paga caro cuando faltan.

```ts
describe("la migración de tareas", () => {
  it("envuelve cada llamada a una función en un select", () => {
    // Ninguna línea de policy llama a una función del esquema pelada:
    // ni `using (auth.uid()` ni `using (es_admin()`.
  });
  it("ensancha el check de entidad_tipo de mensajes con 'tarea'", () => {
    // El sql contiene un `check (entidad_tipo in (...))` con los cuatro tipos.
  });
  it("no deja a mensajes sin su check", () => {
    // Hay un `drop constraint`/`add constraint` y no un `drop` suelto.
  });
  it("borra los pasos con su tarea y no al revés", () => {
    // `tarea_id ... on delete cascade`; `responsable_id ... on delete set null`.
  });
});
```

- [ ] **Step 2: Correr el test y verlo fallar**

Run: `npx vitest run lib/core/migracionDeTareas.test.ts`
Expected: FAIL, el archivo de migración no existe.

- [ ] **Step 3: Escribir la migración**

Las columnas y sus restricciones son las de la spec («El modelo»), con sus `comment on column` donde la razón no se deduce. Lo que la spec fija y el SQL tiene que respetar:

- `estado` es `text` con `check` de los cinco valores, **no un enum** (un valor de enum nuevo tiene que viajar solo en su propio archivo: `55P04`).
- `area` es `text` con `check` de los catorce de `MODULOS_ORDEN`.
- `numero` es `generated by default as identity`.
- `responsable_id` y `creado_por` van `on delete set null`; `tareas_pasos.tarea_id` va `on delete cascade`.
- Un índice sobre `(estado, vence)`, que es el orden del tablero.
- Policies: `select` e `insert`/`update` a `authenticated` con `using (true)`; `delete` sólo para `creado_por = (select auth.uid())`.
- Y al final, el `check` de `mensajes.entidad_tipo` ensanchado a los cuatro tipos (`drop constraint` + `add constraint`), con un comentario que diga que sin esto todo mensaje sobre una tarjeta falla.

- [ ] **Step 4: Correr el test y verlo pasar**

Run: `npx vitest run lib/core/migracionDeTareas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/<timestamp>_tareas_entre_areas.sql lib/core/migracionDeTareas.test.ts
git commit -m "feat(tareas): la migración de las tarjetas entre áreas"
```

- [ ] **Step 6: Decirle al usuario que la corra, y esperar**

El agente no corre DDL. Hay que decirle al usuario, con el camino exacto del archivo, que lo pegue en el editor SQL de Supabase.

**Qué queda bloqueado y qué no, que no es lo mismo para todas las tareas:**

- **Las Tareas 2 y 3 siguen sin esperar nada.** Son TypeScript puro y no nombran ninguna tabla, así que se commitean y se despliegan sin riesgo.
- **De la Tarea 4 en adelante hay que esperar la confirmación**, porque el deploy es automático y un `select()` que nombre `tareas` rompe la pantalla antes de que la tabla exista.
- **La Tarea 6 es la que muerde más fuerte y menos se ve**: sin el `check` ensanchado, todo mensaje sobre una tarjeta falla — y eso recién se nota cuando alguien escribe el primero.
- **La Tarea 7 es la excepción**: su conteo tolera que la tabla no exista a propósito, con el patrón de `mantenimiento_divergencias`. Si se desplegara antes, el aviso calla en vez de voltear la campana de los catorce.

---

### Task 2: Las reglas de una tarea

**Files:**
- Create: `lib/tareas/tarea.ts`
- Create: `lib/tareas/tarea.test.ts`

**Interfaces:**
- Consumes: `hoyEnArgentina(instante?: Date): string` de `lib/core/fechas.ts` — **ya existe, no se escribe otra**.
- Produces:
  - `ESTADOS: readonly Estado[]` y `type Estado = "PARA_HACER" | "EN_CURSO" | "ESPERANDO" | "HECHA" | "CANCELADA"`
  - `COLUMNAS: readonly Estado[]` — los cuatro que el tablero dibuja, sin `CANCELADA`
  - `CERRADAS: readonly Estado[]` — `HECHA` y `CANCELADA`
  - `estaVencida(t: { vence: string | null; estado: Estado }, hoy: string): boolean`
  - `elOrdenDeLaColumna<T extends { vence: string | null; estado: Estado; numero: number }>(tareas: T[], hoy: string): T[]`

- [ ] **Step 1: Escribir los tests**

```ts
describe("estaVencida", () => {
  it("una con vence anterior a hoy y abierta está vencida", () => {
    expect(estaVencida({ vence: "2026-12-21", estado: "EN_CURSO" }, "2026-12-22")).toBe(true);
  });
  it("una que vence hoy no está vencida", () => {
    expect(estaVencida({ vence: "2026-12-22", estado: "EN_CURSO" }, "2026-12-22")).toBe(false);
  });
  // Review Focus 1
  it("una sin fecha nunca está vencida", () => {
    expect(estaVencida({ vence: null, estado: "PARA_HACER" }, "2026-12-22")).toBe(false);
  });
  it("una cerrada no está vencida aunque la fecha haya pasado", () => {
    expect(estaVencida({ vence: "2026-01-01", estado: "HECHA" }, "2026-12-22")).toBe(false);
    expect(estaVencida({ vence: "2026-01-01", estado: "CANCELADA" }, "2026-12-22")).toBe(false);
  });
});

// Review Focus 2
describe("hoyEnArgentina decide el corte", () => {
  it("a las 23:00 UTC del 22 todavía es el 22 en Argentina", () => {
    expect(hoyEnArgentina(new Date("2026-12-22T23:00:00Z"))).toBe("2026-12-22");
    expect(estaVencida({ vence: "2026-12-22", estado: "EN_CURSO" },
      hoyEnArgentina(new Date("2026-12-22T23:00:00Z")))).toBe(false);
  });
});

describe("elOrdenDeLaColumna", () => {
  it("las vencidas arriba, después por fecha, y las sin fecha al fondo", () => {
    // Entrada desordenada con: sin fecha, vence lejos, vencida, vence pronto.
    // Salida esperada: vencida, vence pronto, vence lejos, sin fecha.
  });
  it("empata por número de tarea, para que dos personas vean lo mismo", () => {
    // Dos con el mismo `vence` salen por `numero` ascendente.
  });
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/tareas/tarea.test.ts`
Expected: FAIL, `lib/tareas/tarea.ts` no existe.

- [ ] **Step 3: Implementar `lib/tareas/tarea.ts`**

Las firmas están arriba. `estaVencida` descarta primero por estado (`CERRADAS`) y después por `vence == null`; nunca compara con `null`.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/tareas/tarea.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/tareas/tarea.ts lib/tareas/tarea.test.ts
git commit -m "feat(tareas): cuándo una tarjeta está vencida y cómo se ordena su columna"
```

---

### Task 3: El correo al asignar

**Files:**
- Create: `lib/tareas/avisoDeAsignacion.ts`
- Create: `lib/tareas/avisoDeAsignacion.test.ts`

**Interfaces:**
- Consumes: `nombreCompleto(u)` de `lib/mensajes/avisos.ts`.
- Produces:
  - `aQuienAvisarDeLaAsignacion(args: { responsableId: string | null; quienAsigna: string; responsableAnterior?: string | null }): string | null` — el id a quien hay que avisar, o `null` si no hay a quién.
  - `correoDeAsignacion(args: { tarea: { numero: number; titulo: string; vence: string | null }; quienAsigna: string; url: string }): { asunto: string; cuerpo: string }`

- [ ] **Step 1: Escribir los tests**

```ts
describe("aQuienAvisarDeLaAsignacion", () => {
  it("avisa al responsable nuevo", () => { /* → "ana" */ });
  // Review Focus 3
  it("no avisa a quien se la asignó a sí mismo", () => {
    expect(aQuienAvisarDeLaAsignacion({ responsableId: "ana", quienAsigna: "ana" })).toBeNull();
  });
  it("no avisa si el responsable no cambió", () => {
    expect(aQuienAvisarDeLaAsignacion({
      responsableId: "ana", quienAsigna: "beto", responsableAnterior: "ana",
    })).toBeNull();
  });
  it("no avisa si la tarjeta quedó sin responsable", () => {
    expect(aQuienAvisarDeLaAsignacion({ responsableId: null, quienAsigna: "beto" })).toBeNull();
  });
});

describe("correoDeAsignacion", () => {
  it("nombra la tarea por su número y dice para cuándo", () => {
    // El asunto lleva «N° 12»; el cuerpo lleva el título, quién la asignó y la fecha.
  });
  it("una sin fecha no inventa una", () => {
    // Con `vence: null` el cuerpo no dice «vence» en ningún lado.
  });
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/tareas/avisoDeAsignacion.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `lib/tareas/avisoDeAsignacion.ts`**

`aQuienAvisarDeLaAsignacion` devuelve `responsableId` sólo si no es `null`, no es igual a `quienAsigna`, y no es igual a `responsableAnterior`. El texto sigue el tono de los correos de `app/api/mensajes/route.ts`: nombra el registro, dice quién, y lleva el enlace.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/tareas/avisoDeAsignacion.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/tareas/avisoDeAsignacion.ts lib/tareas/avisoDeAsignacion.test.ts
git commit -m "feat(tareas): a quién le llega el correo cuando le asignan una tarjeta"
```

---

### Task 4: Las rutas de una tarjeta

**Files:**
- Create: `app/api/tareas/route.ts`, `app/api/tareas/[id]/route.ts`
- Create: `lib/tareas/rutaDeTareas.test.ts`

**Interfaces:**
- Consumes: `ESTADOS`, `CERRADAS` (Tarea 2); `aQuienAvisarDeLaAsignacion`, `correoDeAsignacion` (Tarea 3); `validar`, `errorDeValidacion`; `enviarCorreo`, `estaConfigurado` de `lib/core/correo`; `supabaseDeMentira` de `lib/core/supabaseDeMentira.ts` para los tests.
- Produces: `GET /api/tareas` (las tarjetas con sus pasos), `POST /api/tareas`, `PATCH /api/tareas/[id]`, `DELETE /api/tareas/[id]`.

- [ ] **Step 1: Escribir los tests de cableado**

Son tests de ruta porque lo que prueban es la unión, que no se puede sacar a `lib/`: que el correo salga, que el cierre se limpie, que el motivo se exija. Van con `supabaseDeMentira`, igual que `lib/compras/rutaDeConsultas.test.ts`.

```ts
describe("POST /api/tareas", () => {
  it("manda el correo al responsable", () => { /* el espía de enviarCorreo recibió una llamada con su email */ });
  // Review Focus 3
  it("no manda correo si se la asignó a sí mismo", () => { /* cero llamadas */ });
  // Review Focus 4
  it("si el correo falla, la tarjeta igual queda creada y la respuesta lo dice", () => {
    // `enviarCorreo` devuelve un fallo → 201, la fila está, y el cuerpo trae
    // el detalle sin traducir.
  });
});

describe("PATCH /api/tareas/[id]", () => {
  it("cancelar sin motivo se rechaza con 400", () => { /* y la fila no cambió */ });
  it("cancelar con motivo guarda el motivo y la fecha de cierre", () => {});
  // Review Focus 5
  it("reabrir una cerrada limpia cerrada_el y el motivo", () => {
    // HECHA → EN_CURSO deja `cerrada_el` y `motivo_cancelacion` en null.
  });
  it("cambiarle el responsable manda el correo al nuevo", () => {});
  it("cambiarle el título no manda ningún correo", () => {});
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/tareas/rutaDeTareas.test.ts`
Expected: FAIL, las rutas no existen.

- [ ] **Step 3: Implementar las dos rutas**

El `GET` lee con `traerTodo()` y embebe los pasos. El `POST` y el `PATCH` validan con `validar()`. El correo sale en un `after()`, como el de la mensajería: la respuesta no espera al Apps Script, y lo que ese `after()` consiga se anota en la respuesta sólo cuando falló antes de salir.

Dos reglas que los tests fijan y conviene tener a la vista al escribir: **`CANCELADA` exige `motivo_cancelacion`** y **salir de un estado de `CERRADAS` limpia `cerrada_el` y `motivo_cancelacion`**.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/tareas/rutaDeTareas.test.ts`
Expected: PASS

- [ ] **Step 5: Correr toda la suite y los tipos**

Run: `npm test && npm run tipos`
Expected: verde las dos.

- [ ] **Step 6: Commit**

```bash
git add app/api/tareas/route.ts "app/api/tareas/[id]/route.ts" lib/tareas/rutaDeTareas.test.ts
git commit -m "feat(tareas): alta, edición y baja de una tarjeta"
```

---

### Task 5: Los pasos

**Files:**
- Create: `app/api/tareas/[id]/pasos/route.ts`, `app/api/tareas/[id]/pasos/[pasoId]/route.ts`
- Modify: `lib/tareas/rutaDeTareas.test.ts` (creado en la Tarea 4)

**Interfaces:**
- Produces: `POST /api/tareas/[id]/pasos` (texto → paso nuevo al final), `PATCH …/[pasoId]` (tildar), `DELETE …/[pasoId]`.

- [ ] **Step 1: Escribir el test**

```ts
describe("los pasos de una tarea", () => {
  it("un paso nuevo va al final", () => { /* `orden` = el máximo + 1 */ });
  it("tildar un paso no toca los otros", () => {});
  it("un paso de otra tarea no se puede tocar desde esta ruta", () => { /* 404 */ });
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/tareas/rutaDeTareas.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar las dos rutas**

El `PATCH` y el `DELETE` filtran **por `tarea_id` además de por `pasoId`**: sin eso, un id de otra tarjeta se tilda igual.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/tareas/rutaDeTareas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add "app/api/tareas/[id]/pasos" lib/tareas/rutaDeTareas.test.ts
git commit -m "feat(tareas): los pasos de una tarjeta"
```

---

### Task 6: La conversación

**Files:**
- Modify: `lib/core/mensajes.ts` (el tipo `TipoDeEntidad`)
- Modify: `lib/mensajes/entidades.ts` (una entrada en `ENTIDADES`)
- Modify: `lib/mensajes/entidades.test.ts`

**Interfaces:**
- Consumes: la interfaz `Entidad` de `lib/mensajes/entidades.ts`.
- Produces: `ENTIDADES.tarea`, que deja montar `<HiloDeMensajes entidadTipo="tarea" …>` en la Tarea 8.

- [ ] **Step 1: Escribir el test**

```ts
describe("la entidad tarea", () => {
  it("la ve cualquiera con sesión, como el requerimiento", async () => {
    expect(await ENTIDADES.tarea.puedeVerlo(sb, "quien-sea")).toBe(true);
  });
  it("lleva a la ficha abierta", () => {
    expect(ENTIDADES.tarea.ruta("abc")).toBe("/agenda/tareas?tarea=abc");
  });
  it("trae el número de cada tarea", async () => {});
  it("TIPOS_DE_ENTIDAD tiene los cuatro", () => {
    expect(TIPOS_DE_ENTIDAD).toHaveLength(4);
  });
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/mensajes`
Expected: FAIL, `ENTIDADES.tarea` no existe.

- [ ] **Step 3: Agregar `"tarea"` al tipo y la entrada a `ENTIDADES`**

La entrada: `tabla: "tareas"`, `comoSeLlama: "la tarea"`, `puedeVerlo: async () => true` con un comentario que diga por qué no es un hueco (el registro lo ven los catorce, igual que el requerimiento), `ruta: (id) => \`/agenda/tareas?tarea=${id}\``, y `numeros` con `numerosDe(ids, "numero", …)`.

**La policy de `mensajes` no se toca**: su `else true` ya alcanza a `tarea`, y lo que impide que llegue un tipo inesperado es el `check` que ensanchó la Tarea 1. Las dos cosas se sostienen juntas.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/mensajes && npm run tipos`
Expected: PASS y tipos limpios. El `Record<TipoDeEntidad, Entidad>` hace que olvidarse la entrada sea un error de tipos.

- [ ] **Step 5: Commit**

```bash
git add lib/core/mensajes.ts lib/mensajes/entidades.ts lib/mensajes/entidades.test.ts
git commit -m "feat(tareas): una tarjeta tiene conversación, como una OT"
```

---

### Task 7: El aviso de la campana

**Files:**
- Modify: `lib/home/avisos.ts` (`ConteosParaAvisos`, `AVISOS`, `ES_POR_PERSONA`)
- Modify: `lib/home/avisosDeUsuario.ts` (el conteo)
- Modify: `lib/home/avisos.test.ts`

**Interfaces:**
- Consumes: `CERRADAS` (Tarea 2) y `hoyEnArgentina()` de `lib/core/fechas.ts`.
- Produces: el aviso `tareas-mias-vencidas`.

**El conteo NO llama a `estaVencida`**, y conviene saber por qué antes de intentarlo: es un `count` con `head: true`, o sea filtros de PostgREST, y no hay dónde correr una función de TypeScript. El filtro es `.eq("responsable_id", usuarioId).lt("vence", hoy).not("estado", "in", …)`. **Lo que lo mantiene en línea con la pantalla es que la lista de estados sale de `CERRADAS`**, la misma constante: así, agregar un estado cerrado mueve las dos puntas a la vez. Dos listas escritas a mano serían dos definiciones de «vencida» derivando en silencio.

- [ ] **Step 1: Escribir el test**

```ts
describe("tareas-mias-vencidas", () => {
  it("es por persona", () => {
    expect(ES_POR_PERSONA.has("tareas-mias-vencidas")).toBe(true);
  });
  it("con cero no avisa", () => {
    expect(avisosDeConteos({ tareasMiasVencidas: 0 })).toEqual([]);
  });
  it("lleva al tablero", () => {
    // href: "/agenda/tareas"
  });
});
```

Y el test que ya existe (`lib/home/moduloDelAviso.test.ts`) exige que todo `modulo: null` esté en `ES_POR_PERSONA` o en `DE_UNA_LISTA`: éste va en la primera y por eso pasa solo.

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/home`
Expected: FAIL

- [ ] **Step 3: Agregar la clave, la entrada y el conteo**

La entrada de `AVISOS`: `{ clave: "tareasMiasVencidas", id: "tareas-mias-vencidas", titulo: "Tareas tuyas vencidas", modulo: null, href: "/agenda/tareas" }`, con el comentario que explique por qué va en `ES_POR_PERSONA` y qué consecuencia tiene (campana y push de los lunes, **no** el diario).

El conteo en `avisosDeUsuario.ts` va atrás de `opciones.usuarioId`, como el de menciones, y **tolera que la tabla no exista** con el mismo patrón que `mantenimiento_divergencias` y `agenda_casillas_sin_buzon`: PostgREST devuelve el error en el resultado, `count` llega en `null`, y eso da 0 — sin aviso y sin romper la campana de los catorce mientras la migración no esté.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/home && npm run tipos`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/home/avisos.ts lib/home/avisosDeUsuario.ts lib/home/avisos.test.ts
git commit -m "feat(tareas): la campana cuenta las tarjetas propias vencidas"
```

---

### Task 8: El tablero

**Files:**
- Create: `app/(app)/agenda/tareas/page.tsx`, `app/(app)/agenda/tareas/TableroClient.tsx`
- Create: `lib/tareas/tablero.test.ts`
- Modify: la barra de `/agenda` para que lleve a la pestaña

**Interfaces:**
- Consumes: `elOrdenDeLaColumna`, `estaVencida`, `COLUMNAS` (Tarea 2); `GET /api/tareas` (Tarea 4).

- [ ] **Step 1: Escribir el test**

```ts
describe("el tablero", () => {
  it("reparte cada tarjeta en la columna de su estado", () => {});
  it("no dibuja las canceladas salvo que se las pida", () => {});
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/tareas`
Expected: FAIL

- [ ] **Step 3: Implementar la pantalla**

Las cuatro columnas de `COLUMNAS`, cada una ordenada con `elOrdenDeLaColumna`. Una tarjeta muestra su número, el título, el responsable, el vencimiento (en rojo si venció), el área y `3/7` si tiene pasos.

**Mover una tarjeta de columna tiene que poder hacerse sin arrastrar.** Arrastrar en un teléfono de 343 px con scroll horizontal pelea con el propio scroll, así que el camino que siempre funciona es el estado en la ficha o un `<Select>` en la tarjeta; arrastrar, si se implementa, es el atajo de la computadora y nunca el único camino.

**Las canceladas no se dibujan**, y una casilla «ver canceladas» las trae. No van a «Hecho»: esa columna dice que el trabajo se hizo.

**En el teléfono las cuatro no entran en 343 px**: el contenedor va `overflow-x-auto` con ancho fijo por columna, **no `grid-cols-4`**, que `revisar-responsive.mjs` marca y que además dejaría cada columna en 85 px.

- [ ] **Step 4: Correr y ver pasar, y revisar lo que el CI no mira**

Run: `npx vitest run lib/tareas; node scripts/revisar-responsive.mjs; node scripts/revisar-modales.mjs`

**Van con `;` y no con `&&`, a propósito**: `revisar-modales` sale con código **1 ya en el piso**, porque el ROMPE que arrastra `main` es un ROMPE. Encadenarlos con `&&` corta la cadena siempre y manda a perseguir un defecto ajeno. Lo que se compara es el **texto** de la salida contra el piso de abajo, no el código de salida.
Expected: PASS, y los dos scripts sin un ROMPE nuevo. **El piso, medido en este árbol el 22/12/2026**: responsive **ROMPE 0 · APRETADO 0 · MIRAR 1** (`calidad/ensayos/reporte/ReporteClient.tsx:110`) y modales **ROMPE 1 · MIRAR 0** (`compras/requerimientos/[id]/NuevoProveedorModal.tsx:168`), los dos ya en `main`. Lo que importa es que no aparezca nada más.

El `CLAUDE.md` dice que modales da ROMPE 2 y nombra además `ReponerClient.tsx:401`: **eso ya no es cierto**, se arregló en `main` después de que se escribiera esa línea. Si el script dice 2, algo volvió atrás.

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/agenda/tareas" lib/tareas/tablero.test.ts
git commit -m "feat(tareas): el tablero, con lo vencido arriba de cada columna"
```

---

### Task 9: La ficha

**Files:**
- Create: `app/(app)/agenda/tareas/FichaDeTarea.tsx`
- Create: `lib/tareas/ficha.test.ts`

**Interfaces:**
- Consumes: `<Modal>`, `useBorrador(clave, inicial)`, `claveDelBorrador(formulario, origen?)`, `<Select>`, `<HiloDeMensajes>`; las rutas de las Tareas 4 y 5.

- [ ] **Step 1: Escribir el test**

```ts
describe("la ficha", () => {
  it("no deja guardar sin responsable", () => {});
  it("pide el motivo al cancelar", () => {});
  it("se abre sola con ?tarea=<id>", () => {});
});
```

- [ ] **Step 2: Correr y ver fallar**

Run: `npx vitest run lib/tareas`
Expected: FAIL

- [ ] **Step 3: Implementar la ficha**

En un `<Modal>` con `alSalir` y `tocado` del `useBorrador`: el fondo, la X y Escape salen conservando, y sólo «Cancelar» tira. El responsable va en un `<Select>` sobre los activos.

El `?tarea=<id>` la abre al cargar — es a donde lleva el correo de la mención, y la ruta que declaró la Tarea 6. Si ese id ya no está, lo dice, en vez de mostrar el tablero como si nada.

- [ ] **Step 4: Correr y ver pasar**

Run: `npx vitest run lib/tareas && npm test && npm run tipos`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/agenda/tareas/FichaDeTarea.tsx" lib/tareas/ficha.test.ts
git commit -m "feat(tareas): la ficha de una tarjeta, con sus pasos y su conversación"
```

---

### Task 10: La documentación

**Files:**
- Create: `docs/TAREAS.md`
- Modify: `CLAUDE.md` (una fila en la tabla de documentos)
- Modify: `docs/INFOTIPS.md` (las filas de los `(i)` que se hayan puesto)

- [ ] **Step 1: Escribir `docs/TAREAS.md`**

Lo que no se deduce del código, que es la vara de este repo: por qué no cuelga de `agenda_eventos` (31 consultas, `fin not null`), por qué `area` es una columna (9 de 17 tienen dos o más módulos), por qué un paso no tiene dueño y cuál es el síntoma si eso llega a molestar, y por qué el correo al asignar no pasa por `avisarAQuienDecide()`.

- [ ] **Step 2: Agregar la fila a `CLAUDE.md`**

En la tabla de «Antes de retomar un módulo, leer su documento», apuntando al documento, al spec y a este plan. Decir que es **transversal y no un módulo**, como la Agenda y la mensajería: no está en `MODULOS_ORDEN`.

- [ ] **Step 3: Correr todo**

Run: `npm test && npm run tipos && node scripts/revisar-arbol-commiteado.mjs HEAD`
Expected: los tres verdes.

- [ ] **Step 4: Commit**

```bash
git add docs/TAREAS.md CLAUDE.md docs/INFOTIPS.md
git commit -m "docs(tareas): qué no se deduce del código del tablero"
```
