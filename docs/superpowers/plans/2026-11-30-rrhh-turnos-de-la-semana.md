# Los turnos de la semana — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una pantalla donde se carga, semana por semana, en qué turno y en qué
puesto va cada empleado, con la gente del taller de sólo lectura y quién no
viene pintado al lado.

**Architecture:** Una tabla nueva (`rrhh_turnos_semana`, una fila por persona y
semana), toda la lógica en funciones puras bajo `lib/rrhh/turnosDeLaSemana/`,
cuatro rutas bajo `app/api/rrhh/turnos-semanales/` que leen con el cliente
admin y ponen el permiso ellas mismas, y una pantalla transversal en
`app/(app)/turnos-semanales/` — afuera de `/rrhh`, porque ese layout echa a
quien no tenga el módulo.

**Tech Stack:** Next.js 16 (App Router, Server Components), Supabase
(PostgREST + RLS), TypeScript, Vitest, Tailwind v4.

**Spec:** [docs/superpowers/specs/2026-11-30-rrhh-turnos-de-la-semana-design.md](../specs/2026-11-30-rrhh-turnos-de-la-semana-design.md)

## Global Constraints

- **Todo en castellano**: nombres, comentarios, mensajes de pantalla y de
  commit. Conventional commits: `feat(rrhh): …`, `fix(rrhh): …`, y el cuerpo
  explica **por qué**, qué se probó y qué riesgo queda.
- **Nunca `git add -A`.** Hay otra sesión en el mismo árbol: se agregan por
  nombre sólo los archivos de la tarea. Si `tsc` o los tests fallan en archivos
  que no tocaste, mirá `git status` antes de arreglarlos.
- **Las migraciones las corre una persona** en el editor SQL de Supabase. Un
  agente las escribe y nada más. **Hasta que la Tarea 1 esté aplicada, ninguna
  `select()` puede nombrar `rrhh_turnos_semana`**: el deploy es automático y
  eso rompería lo que ya anda.
- **Las policies llaman a su función envuelta**: `using ((select tiene_acceso_rrhh()))`,
  nunca pelada.
- **`unique` de verdad, no un índice parcial**, porque es el destino de un
  `on conflict`.
- **PostgREST corta en 1000 filas sin avisar**: toda lectura que pueda crecer va
  con `traerTodo()` de `lib/core/paginado.ts`. `rrhh_turnos_semana` crece ~69
  filas por semana.
- **El `select()` va literal**, nunca armado en una variable.
- **Desplegables con `<Select>`** de `components/Select.tsx`, nunca `<select>`.
- **Grillas con breakpoint**: `grid-cols-1 sm:grid-cols-N`. Ancho útil del
  teléfono: 343 px. Tablas adentro de un contenedor con scroll.
- **Ningún `w-*` suelto al lado de `.input`**: el ancho va en un `div` que lo
  envuelve.
- **Nada de planilla de Google y nada de `auditar()`** — el porqué de las dos
  está en el spec.
- Verificación de cada tarea: `npm test`, `npx tsc --noEmit`. Al final además
  `npm run build`, `node scripts/revisar-arbol-commiteado.mjs` y
  `node scripts/revisar-responsive.mjs`.

## Review Focus

Cinco cosas que el spec implica y que ninguna tarea probaría si no se dijera
acá. Cada una tiene su test asignado a la tarea que es dueña del código.

1. **Un empleado del taller cuya vigencia venció** (`mant_personal_taller.hasta`
   anterior a la semana) **no puede seguir bloqueado**: quedaría con un turno
   calculado y sin poder cargársele el suyo, para siempre. → Tarea 3.
2. **Una semana sin referencia del taller** (`laQueRige()` devuelve `null`, que
   es el caso real de cualquier semana si alguna vez se borra la única fila que
   hay) **no puede romper la pantalla**: los del taller salen sin turno y se
   dice. → Tarea 3.
3. **Un `sector_id` guardado que hoy está inactivo** no puede desaparecer del
   desplegable en silencio: si el `<Select>` sólo lista activos, reguardar ese
   renglón por otra cosa le borraría el puesto. → Tarea 6 (viaja en el JSON) y
   Tarea 10 (se muestra).
4. **Un `?lunes=` que no es lunes, o mal formado**, tiene que dar 400 en
   castellano y no un 500 ni una grilla vacía que parece «no hay nada cargado».
   → Tarea 6.
5. **Un `empleado_id` o `jornada_id` que no existe** en el POST tiene que dar
   400 en castellano y no el `23503` crudo de Postgres como 500. → Tarea 7.

---

## Estructura de archivos

| Archivo | De qué es dueño |
|---|---|
| `supabase/migrations/<ts>_turnos_de_la_semana.sql` | La tabla, sus comentarios y sus policies |
| `lib/rrhh/turnosDeLaSemana/permisos.ts` | Quién ve y quién carga |
| `lib/rrhh/turnosDeLaSemana/taller.ts` | El turno calculado de la gente de Mantenimiento |
| `lib/rrhh/turnosDeLaSemana/armar.ts` | La semana entera: un renglón por empleado, con ausencias y contador |
| `lib/rrhh/turnosDeLaSemana/proyeccion.ts` | Qué de eso cruza el cable según quién pregunta |
| `lib/rrhh/turnosDeLaSemana/lecturas.ts` | Las consultas a la base (sin tests, como el resto del repo) |
| `app/api/rrhh/turnos-semanales/route.ts` | GET de la semana, POST y DELETE de un renglón |
| `app/api/rrhh/turnos-semanales/copiar/route.ts` | Copiar la semana anterior |
| `app/api/rrhh/jornadas/[id]/route.ts` | *(modificar)* 409 al borrar una jornada en uso |
| `app/(app)/turnos-semanales/page.tsx` | Server component: sesión, permiso, primer render |
| `app/(app)/turnos-semanales/TurnosSemanalesClient.tsx` | La grilla, los filtros y el guardado por renglón |
| `lib/core/nav.ts` | *(modificar)* la entrada del menú |
| `app/(app)/rrhh/DashboardClient.tsx`, `app/(app)/produccion/page.tsx` | *(modificar)* los dos accesos y el relabel de «Turnos» |

---

### Task 1: La migración

**Files:**
- Create: `supabase/migrations/<timestamp>_turnos_de_la_semana.sql` (el nombre
  lo genera `npm run migracion "turnos de la semana"`)

**Interfaces:**
- Consumes: nada.
- Produces: la tabla `rrhh_turnos_semana` con las columnas del spec, y el
  nombre del archivo, que la Tarea 12 cita en la documentación.

**Esta tarea no tiene tests**: es DDL, y el repo no tiene forma de correrlo.
Termina pidiéndole al usuario que la aplique, y **ninguna tarea posterior se
puede probar contra la base hasta que eso pase**.

- [ ] **Step 1: Generar el archivo**

Run: `npm run migracion "turnos de la semana"`
Expected: imprime la ruta del archivo nuevo, con marca de tiempo y no un
contador.

- [ ] **Step 2: Escribir la migración**

El encabezado explica **qué problema resuelve** y **qué se decidió**, con el
estilo de `20261026105634_el_dia_que_el_franco_se_descansa.sql`: hoy nadie
tiene turno asignado y el motor lo adivina; la planilla de Producción está
vacía desde abril; el `SECTOR` de la planilla es el puesto de esa semana y no
la ficha del empleado.

El DDL es exactamente el del spec (sección «Los datos»), más:

- `comment on table` y `comment on column` para `lunes` (siempre lunes, por el
  `check`), `sector_id` (el puesto de esa semana, null = no se dijo) y
  `jornada_id` (apunta al catálogo, no se copia la hora).
- `alter table rrhh_turnos_semana enable row level security;`
- Una policy `for all to authenticated` con
  `using ((select tiene_acceso_rrhh()))` y el mismo `with check`, precedida de
  su `drop policy if exists`, igual que las tres de
  `20261023105615_programacion_del_taller.sql`.
- Un comentario arriba de la policy diciendo que **el permiso de verdad lo pone
  la ruta**, porque acá entra gente de Producción y `tiene_acceso_rrhh()` no
  los incluye: esta policy es el piso para que nadie lea la tabla de refilón
  con la sesión.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/<el archivo>
git commit -m "feat(rrhh): la tabla de los turnos de la semana"
```

- [ ] **Step 4: Pedirle al usuario que la aplique**

Decirle la ruta del archivo y que hay que correrlo en el editor SQL de
Supabase. **Esperar la confirmación antes de la Tarea 6**: las Tareas 2 a 5 son
funciones puras y no nombran la tabla, así que pueden avanzar mientras tanto.

---

### Task 2: Quién puede ver y quién puede cargar

**Files:**
- Create: `lib/rrhh/turnosDeLaSemana/permisos.ts`
- Test: `lib/rrhh/turnosDeLaSemana/permisos.test.ts`

**Interfaces:**
- Consumes: `nivelEnModulo(rol, grants, modulo)` de `lib/core/access.ts`; los
  tipos `Rol` y `UsuarioModulo` de `lib/core/types.ts`.
- Produces:
  ```ts
  export function puedeVerLosTurnos(rol: Rol, grants: UsuarioModulo[]): boolean;
  export function puedeCargarLosTurnos(rol: Rol, grants: UsuarioModulo[]): boolean;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

En `permisos.test.ts`, con un helper `grant(modulo, nivel)`:

```ts
describe("puedeVerLosTurnos", () => {
  it("deja entrar con cualquier nivel de rrhh", …)        // lectura → true
  it("deja entrar con cualquier nivel de produccion", …)  // lectura → true
  it("no deja entrar sin ninguno de los dos", …)          // sólo compras → false
  it("deja entrar a admin_sistema sin ningún grant", …)   // true
});

describe("puedeCargarLosTurnos", () => {
  it("pide edicion o admin, no alcanza lectura", …)       // rrhh lectura → false
  it("acepta edicion en produccion", …)                   // true
  it("acepta admin en rrhh", …)                           // true
  it("deja cargar a admin_sistema sin ningún grant", …)   // true
});
```

El caso de `rrhh = lectura` **falso** para cargar es el que importa: es el
nivel que tienen hoy dos personas reales.

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/permisos.test.ts`
Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Implementar las dos funciones**

En el encabezado del archivo, por qué esto no usa `tiene_acceso_check` de
RR.HH.: la medición del 30/11/2026 (ningún usuario con `rrhh = edicion`, cinco
de Producción sin ningún permiso de RR.HH.) y que `tiene_acceso_rrhh()` abre
también el valor hora. Y la advertencia de que `nivelEnModulo()` le da `admin`
a todo `admin_sistema`, que acá está bien y en el reclamo de Compras no.

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/permisos.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/rrhh/turnosDeLaSemana/permisos.ts lib/rrhh/turnosDeLaSemana/permisos.test.ts
git commit -m "feat(rrhh): la llave de los turnos de la semana no es la de RRHH"
```

---

### Task 3: El turno calculado del taller

**Files:**
- Create: `lib/rrhh/turnosDeLaSemana/taller.ts`
- Test: `lib/rrhh/turnosDeLaSemana/taller.test.ts`

**Interfaces:**
- Consumes: `laQueRige()`, `comoReferencia()`, `turnoDeLaPersona()` y el tipo
  `FilaDeReferencia` de `lib/mantenimiento/referenciaDelTaller.ts`;
  `estaVigente()` y el tipo `PersonaDelTaller` de
  `lib/mantenimiento/disponibilidad.ts`; el tipo `Turno` de
  `lib/mantenimiento/programacion.ts`.
- Produces:
  ```ts
  export interface JornadaCruda { id: string; nombre: string; hora_inicio: string; hora_fin: string }

  export interface TurnoDelTaller {
    empleadoId: string;
    turno: Turno | null;      // "4-12" | "8-16" | "12-20", como lo da el ciclo
    etiqueta: string | null;  // el nombre de la jornada, o el turno crudo si no hay
  }
  export function turnosDelTaller(
    padron: PersonaDelTaller[],
    referencias: FilaDeReferencia[],
    lunes: string,
    jornadas: JornadaCruda[],
  ): TurnoDelTaller[];

  export function jornadaDelTurnoDelTaller(
    turno: Turno,
    jornadas: JornadaCruda[],
  ): JornadaCruda | null;
  ```

`turnosDelTaller` devuelve **sólo a los vigentes** esa semana. La vigencia se
mide contra el lunes.

`jornadaDelTurnoDelTaller` cruza **por hora de inicio y fin**, nunca por
nombre: `"4-12"` → la jornada 04:00-12:00, `"8-16"` → 08:00-16:00, `"12-20"` →
12:00-20:00. Sin coincidencia devuelve null, y entonces `etiqueta` queda con el
turno crudo: mostrar `"4-12"` es mejor que no mostrar nada.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("turnosDelTaller", () => {
  it("le da a cada persona el turno de su ciclo esa semana", …)
  it("deja fuera a quien ya no está vigente esa semana", …)   // hasta = el viernes anterior
  it("incluye a quien empieza justo ese lunes", …)            // desde = el lunes
  it("sin ninguna referencia devuelve a todos con turno null", …)  // laQueRige() → null
  it("un electricista que no es ninguno de los tres queda con turno null", …)
});

describe("jornadaDelTurnoDelTaller", () => {
  it("cruza 4-12 con la jornada de 04:00 a 12:00, no por nombre", …)
  it("distingue 08:00-16:00 de 08:00-12:00", …)   // Oficina vs Pasantes
  it("devuelve null si no hay ninguna jornada con esas horas", …)
  it("sin jornada que cruce, la etiqueta queda con el turno crudo", …)
});
```

Los dos tests de vigencia y el de «sin referencia» son los puntos 1 y 2 de
**Review Focus**.

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/taller.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar las dos funciones**

`turnosDelTaller` filtra el padrón con `estaVigente(persona, lunes)`, resuelve
la referencia con `laQueRige(referencias, lunes)` —si es `null`, todos salen
con `turno: null`— y para cada uno llama `turnoDeLaPersona(comoReferencia(ref),
lunes, persona)`.

Para `jornadaDelTurnoDelTaller`, el turno llega como `"4-12"`: comparar contra
`hora_inicio`/`hora_fin` normalizando a `HH:MM` con cero adelante.

En el encabezado: que la ruta de Mantenimiento no sirve porque exige admin de
ese módulo, y que las pisadas por día **no se traen** porque acá la unidad es
la semana.

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/taller.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/rrhh/turnosDeLaSemana/taller.ts lib/rrhh/turnosDeLaSemana/taller.test.ts
git commit -m "feat(rrhh): el turno del taller se calcula, no se carga dos veces"
```

---

### Task 4: Armar la semana

**Files:**
- Create: `lib/rrhh/turnosDeLaSemana/armar.ts`
- Test: `lib/rrhh/turnosDeLaSemana/armar.test.ts`

**Interfaces:**
- Consumes: `TurnoDelTaller` de la Tarea 3; `estaDeFranco()` y los tipos
  `AusenciaCruda` y `FrancoCrudo` de `lib/mantenimiento/disponibilidad.ts`;
  `semanaDe()` de `lib/core/fechas.ts`.
- Produces:
  ```ts
  export interface EmpleadoCrudo {
    id: string; nombre: string; apellido: string;
    legajo: string | null; activo: boolean;
    sector_id: string | null; sector_nombre: string | null;
  }
  export interface FilaDeTurno {
    empleado_id: string; jornada_id: string;
    sector_id: string | null; observaciones: string | null;
  }
  export interface VacacionCruda { empleado_id: string; fecha_desde: string; fecha_hasta: string }

  export interface NoVieneEseDia { dia: string; motivo: string | null }
  export interface RenglonDeLaSemana {
    empleadoId: string; nombre: string; legajo: string | null;
    sectorDeLaFicha: string | null;
    jornadaId: string | null;
    turnoDelTaller: string | null;   // la `etiqueta` de la Tarea 3
    bloqueado: boolean;              // true ⇒ viene de Mantenimiento
    sectorId: string | null;
    observaciones: string | null;
    noViene: NoVieneEseDia[];
  }

  export function armarLaSemana(entrada: {
    lunes: string;
    empleados: EmpleadoCrudo[];
    cargadas: FilaDeTurno[];
    taller: TurnoDelTaller[];
    ausencias: AusenciaCruda[];
    vacaciones: VacacionCruda[];
    francos: FrancoCrudo[];
  }): RenglonDeLaSemana[];

  export function contarCargados(renglones: RenglonDeLaSemana[]): { cargados: number; total: number };
  ```

`contarCargados` **excluye los bloqueados del denominador**. El filtrado por
sector/turno/persona lo hace la pantalla, y el contador se calcula sobre lo que
quedó.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("armarLaSemana", () => {
  it("un empleado sin fila cargada sale igual, con jornadaId null", …)
  it("ordena por sector de la ficha y después por apellido", …)
  it("un empleado del taller sale bloqueado con su turno calculado", …)
  it("si además tiene una fila cargada a mano, gana el taller y sigue bloqueado", …)
  it("un empleado inactivo no aparece", …)
  it("un empleado inactivo con fila cargada esa semana sí aparece", …)
  it("una vacación sin ausencia marca los días igual", …)      // los 20 huérfanos
  it("una ausencia marca sus días con el motivo", …)
  it("una TARDANZA no marca ningún día", …)
  it("un franco con fecha_descanso dentro de la semana marca ese día", …)
  it("un franco sin fecha_descanso no marca nada", …)
  it("un franco PENDIENTE no marca nada", …)
  it("una ausencia que empieza antes del lunes marca sólo los días de la semana", …)
  it("tira si lunes no es lunes", …)
});

describe("contarCargados", () => {
  it("no cuenta los bloqueados del taller en el denominador", …)
  it("cuenta como cargado al que tiene jornadaId", …)
});
```

El test del franco por `fecha_descanso` y el del franco sin ella son los que
evitan la trampa que ya mordió una vez; el de la vacación huérfana es el que
evita que 23 períodos reales sean invisibles.

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/armar.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `armarLaSemana` y `contarCargados`**

Los siete días salen de `semanaDe(lunes)`. Para cada día y cada empleado:
ausencia que solape y no sea `TARDANZA` (motivo = su tipo), vacación que
solape (motivo = `"VACACIONES"`), y `estaDeFranco(francos, id, dia)` (motivo =
`"FRANCO"`). Se reutiliza `estaDeFranco()` en vez de rehacer la comparación,
que es donde vive la decisión de `fecha_descanso`.

Un empleado está en la lista si `activo` **o** tiene una fila en `cargadas`.
Un empleado que figura en `taller` sale con `bloqueado: true`, su `jornadaId`
en null y `turnoDelTaller` = la `etiqueta` de la Tarea 3, aunque tenga fila
cargada a mano.

En el encabezado del archivo: por qué se leen las tres tablas y no dos —la
divergencia con Mantenimiento en las dos direcciones—, y qué queda divergiendo
igual (las vacaciones huérfanas se ven acá y no allá).

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/armar.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/rrhh/turnosDeLaSemana/armar.ts lib/rrhh/turnosDeLaSemana/armar.test.ts
git commit -m "feat(rrhh): armar la semana de turnos con quién no viene al lado"
```

---

### Task 5: Lo que cruza el cable

**Files:**
- Create: `lib/rrhh/turnosDeLaSemana/proyeccion.ts`
- Test: `lib/rrhh/turnosDeLaSemana/proyeccion.test.ts`

**Interfaces:**
- Consumes: `RenglonDeLaSemana` de la Tarea 4.
- Produces:
  ```ts
  export interface RenglonParaElCliente {
    empleadoId: string; nombre: string; legajo: string | null;
    sectorDeLaFicha: string | null;
    jornadaId: string | null;
    turnoDelTaller: string | null;
    bloqueado: boolean;
    sectorId: string | null;
    observaciones: string | null;
    noViene: { dia: string; motivo: string | null }[];
  }
  export function proyectarLaSemana(
    renglones: RenglonDeLaSemana[],
    opciones: { veElMotivo: boolean },
  ): RenglonParaElCliente[];
  ```

Con `veElMotivo: false`, **todo `motivo` sale en null** y los días siguen
marcados. La proyección se arma **campo por campo**, no con un `delete` sobre
el objeto: es lo mismo que hace Disponibilidad, y es lo que hace que un campo
nuevo no se filtre solo.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("proyectarLaSemana", () => {
  it("con veElMotivo deja pasar el motivo", …)
  it("sin veElMotivo deja el día y pone el motivo en null", …)
  it("ningún motivo de la entrada aparece en el JSON serializado", () => {
    // Los motivos salen de los datos de entrada, no de una lista escrita a
    // mano: un valor nuevo del enum queda cubierto solo.
    const json = JSON.stringify(proyectarLaSemana(renglones, { veElMotivo: false }));
    for (const motivo of motivosDeLaEntrada) expect(json).not.toContain(motivo);
  });
  it("no arrastra campos que no estén en RenglonParaElCliente", …)
});
```

El tercero se pregunta **sobre el JSON serializado**, que es lo único que llega
del otro lado — igual que `scripts/probar-rutas-de-disponibilidad.mts`.

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/proyeccion.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `proyectarLaSemana`**

En el encabezado: que esto no es cosmético y por qué el recorte va en el
servidor y no en la pantalla —enfermedad, ART y suspensión son dato médico y
disciplinario, y quien entra por Producción no tiene RR.HH.

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/proyeccion.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/rrhh/turnosDeLaSemana/proyeccion.ts lib/rrhh/turnosDeLaSemana/proyeccion.test.ts
git commit -m "feat(rrhh): el motivo de una ausencia no cruza hacia Producción"
```

---

### Task 6: Las lecturas y el GET de la semana

**Requiere la Tarea 1 aplicada.**

**Files:**
- Create: `lib/rrhh/turnosDeLaSemana/lecturas.ts`
- Create: `app/api/rrhh/turnos-semanales/route.ts`
- Test: `lib/rrhh/turnosDeLaSemana/lunes.test.ts` (sobre el ayudante del día)

**Interfaces:**
- Consumes: todo lo de las Tareas 2 a 5; `createAdminClient()` de
  `lib/supabase/admin.ts`; `createClient()` de `lib/supabase/server.ts`;
  `traerTodo()` de `lib/core/paginado.ts`; `semanaDe()` y `esFechaIso()` de
  `lib/core/fechas.ts`.
- Produces:
  ```ts
  // lecturas.ts
  export async function leerLaSemana(db: SupabaseClient, lunes: string): Promise<{
    empleados: EmpleadoCrudo[]; cargadas: FilaDeTurno[];
    padron: PersonaDelTaller[]; referencias: FilaDeReferencia[];
    ausencias: AusenciaCruda[]; vacaciones: VacacionCruda[]; francos: FrancoCrudo[];
    jornadas: JornadaCruda[]; sectores: { id: string; nombre: string; activo: boolean }[];
  }>;
  export function lunesPedido(valor: string | null): { lunes: string } | { error: string };
  ```

`lunesPedido` acepta sólo `AAAA-MM-DD` **que además sea lunes**; sin valor
devuelve el lunes de hoy (`semanaDe(hoyEnArgentina())[0]`).

El JSON del GET:
```jsonc
{ "lunes": "2026-12-01", "dias": ["2026-12-01", …],
  "renglones": [ …RenglonParaElCliente… ],
  "cuenta": { "cargados": 38, "total": 41 },
  "jornadas": [...], "sectores": [...],
  "puedeCargar": true, "veElMotivo": false }
```

`sectores` lleva **los activos más los que estén referenciados por alguna fila
cargada de esa semana**, con una marca `activo`. Es el punto 3 de **Review
Focus**: si sólo viajaran los activos, un puesto guardado con un sector que se
dio de baja desaparecería del desplegable y se perdería al reguardar.

- [ ] **Step 1: Escribir el test que falla**

```ts
describe("lunesPedido", () => {
  it("acepta un lunes", …)                        // 2026-12-01 → ok
  it("rechaza un martes con un mensaje en castellano", …)
  it("rechaza algo que no es una fecha", …)       // "ayer", "2026-13-01"
  it("sin valor devuelve el lunes de la semana de hoy", …)
});
```

Es el punto 4 de **Review Focus**.

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/lunes.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `lunesPedido` y `leerLaSemana` en `lecturas.ts`**

Las ocho consultas van en un solo `Promise.all`. Las de `rrhh_turnos_semana`,
`empleados`, `ausencias`, `vacaciones` y `francos` con `traerTodo()`. Las de
ausencias/vacaciones/francos acotadas a la semana con `.lte`/`.gte`, nunca con
un `.in()` de 69 ids. Cada `select()` literal.

- [ ] **Step 4: Correr el test y ver que pasa**

Run: `npx vitest run lib/rrhh/turnosDeLaSemana/lunes.test.ts`
Expected: PASS

- [ ] **Step 5: Implementar `GET` en `app/api/rrhh/turnos-semanales/route.ts`**

Sesión con `createClient()`, lee `usuarios.rol` y `usuario_modulos`, aplica
`puedeVerLosTurnos` → 403 si no. Después `createAdminClient()`,
`lunesPedido` → 400 si está mal, `leerLaSemana`, `turnosDelTaller`,
`armarLaSemana`, `contarCargados`, `proyectarLaSemana` con
`veElMotivo = tiene algún nivel de rrhh`.

En el encabezado, las tres cosas que no se deducen: por qué lee con el cliente
admin (RLS devolvería menos filas a quien entra por Producción), por qué el
permiso lo pone la ruta, y que `veElMotivo` **no** es lo mismo que
`puedeCargar`.

- [ ] **Step 6: Ejercitarlo contra la base**

Run: `npx tsx` sobre un script de un solo uso que llame a `leerLaSemana` y
`armarLaSemana` con el `SUPABASE_SERVICE_ROLE_KEY` de `.env.local`, para el
lunes de esta semana.
Expected: imprime 69 renglones, 9 bloqueados, y los días marcados coinciden con
lo que muestra `/disponibilidad` para esa semana. El script **no se commitea**.

- [ ] **Step 7: Commit**

```bash
git add lib/rrhh/turnosDeLaSemana/lecturas.ts lib/rrhh/turnosDeLaSemana/lunes.test.ts app/api/rrhh/turnos-semanales/route.ts
git commit -m "feat(rrhh): la semana de turnos, leída y armada"
```

---

### Task 7: Guardar y borrar un renglón

**Files:**
- Modify: `app/api/rrhh/turnos-semanales/route.ts` (agregar `POST` y `DELETE`)

**Interfaces:**
- Consumes: `puedeCargarLosTurnos` (Tarea 2), `lunesPedido` (Tarea 6),
  `validar()` y `errorDeValidacion()` de `lib/core/validar.ts`, `cuerpoJson()`
  de `lib/core/cuerpo.ts`.
- Produces: nada que otra tarea importe.

- [ ] **Step 1: Implementar `POST`**

Esquema zod: `lunes` (string, el formato lo revalida `lunesPedido`),
`empleado_id` (uuid), `jornada_id` (uuid), `sector_id` (uuid, opcional,
nullable), `observaciones` (string opcional, nullable).

`upsert` sobre `(lunes, empleado_id)` con `cargado_por_id` = el usuario de la
sesión.

**Antes del upsert**, comprobar que el empleado y la jornada existen: dos
consultas y un 400 en castellano —«Ese empleado no existe», «Esa jornada no
existe»— en vez de dejar que Postgres conteste `23503` y salga un 500. Es el
punto 5 de **Review Focus**.

Y rechazar con 409 un `empleado_id` que esté en el padrón vigente del taller
esa semana: su turno lo manda Mantenimiento, y aceptarlo en silencio crearía
justo las dos puntas que el spec prohíbe.

- [ ] **Step 2: Implementar `DELETE`**

`?lunes=&empleado_id=`, mismo permiso, `delete().eq().eq()`, 204. Si no
borró nada, 404 con «Ese renglón ya no está».

- [ ] **Step 3: Ejercitarlo contra la base**

Un script de un solo uso que haga: upsert de un renglón, upsert del mismo con
otra jornada (tiene que corregir, no duplicar), delete, y los tres casos malos
(empleado inexistente, jornada inexistente, alguien del taller).
Expected: 200, 200, 204, 400, 400, 409. Verificar en la tabla que quedó una
sola fila por `(lunes, empleado_id)`. El script **no se commitea**.

- [ ] **Step 4: `npx tsc --noEmit`**

Expected: sin errores nuevos. Si hay errores en archivos que no tocaste,
mirá `git status` antes de arreglarlos.

- [ ] **Step 5: Commit**

```bash
git add app/api/rrhh/turnos-semanales/route.ts
git commit -m "feat(rrhh): cargar y sacar el turno de una persona en una semana"
```

---

### Task 8: Copiar la semana anterior

**Files:**
- Create: `app/api/rrhh/turnos-semanales/copiar/route.ts`

**Interfaces:**
- Consumes: `puedeCargarLosTurnos`, `lunesPedido`.
- Produces: nada que otra tarea importe.

- [ ] **Step 1: Implementar `POST`**

Cuerpo `{ hacia }`. El origen es `sumarDias(hacia, -7)`. Lee las filas del
origen, arma las del destino **copiando jornada y puesto** —el puesto cambia
menos que el turno— y las inserta con `on conflict (lunes, empleado_id) do
nothing`, que es por lo que el unique no puede ser un índice parcial.

Nunca pisa. La respuesta dice las tres cantidades:
`{ copiadas: 31, yaEstaban: 7, enElOrigen: 38 }`.

**Si el origen está vacío, contesta 200 con `copiadas: 0`**, no un error: una
semana anterior sin cargar es un estado normal y un error ahí se lee como que
el botón está roto.

- [ ] **Step 2: Ejercitarlo contra la base**

Script de un solo uso: copiar sobre una semana vacía, volver a copiar (tiene
que dar `copiadas: 0, yaEstaban: N`), y copiar desde una semana vacía.
Expected: las tres cuentas cierran y ninguna fila existente cambió de jornada.
No se commitea.

- [ ] **Step 3: Commit**

```bash
git add app/api/rrhh/turnos-semanales/copiar/route.ts
git commit -m "feat(rrhh): copiar la semana anterior sin pisar lo ya cargado"
```

---

### Task 9: La jornada que no se puede borrar

**Files:**
- Modify: `app/api/rrhh/jornadas/[id]/route.ts` (el `DELETE`)

**Interfaces:**
- Consumes: nada nuevo.
- Produces: nada.

Esta tarea existe porque **la migración de la Tarea 1 crea el problema**: con
`on delete restrict`, borrar una jornada en uso contestaba un `23503` crudo
como 500.

- [ ] **Step 1: Contar antes de borrar**

Antes del `delete`, `select("id", { count: "exact", head: true })` sobre
`rrhh_turnos_semana` con `.eq("jornada_id", id)`. Si hay alguna, **409** con
«No se puede borrar: esta jornada está usada en N semanas cargadas. Desactivala
en vez de borrarla.»

- [ ] **Step 2: Probarlo a mano**

Con una jornada usada por un renglón, llamar al DELETE.
Expected: 409 con ese mensaje, y la jornada sigue existiendo. Con una jornada
sin usar: 204.

- [ ] **Step 3: Commit**

```bash
git add app/api/rrhh/jornadas/[id]/route.ts
git commit -m "fix(rrhh): borrar una jornada en uso dice por qué no, en vez de un 500"
```

---

### Task 10: La pantalla

**Files:**
- Create: `app/(app)/turnos-semanales/page.tsx`
- Create: `app/(app)/turnos-semanales/TurnosSemanalesClient.tsx`

**Interfaces:**
- Consumes: el JSON del GET (Tarea 6) y las rutas de las Tareas 7 y 8;
  `Select` de `components/Select.tsx`; `useCargar` de `lib/core/useCargar.ts`;
  `ConfirmProvider` de `components/ConfirmProvider.tsx`; `comoSeLee()` de
  `lib/core/fechas.ts`.
- Produces: nada que otra tarea importe.

**No hay tests**: las pantallas no los tienen en este repo. Lo que la defiende
es que toda la lógica ya está probada en las Tareas 2 a 6.

- [ ] **Step 1: El server component**

`page.tsx` pide sesión y aplica `puedeVerLosTurnos`; si no, `redirect("/")`.
Monta `ConfirmProvider` —no lo hereda, porque está afuera de `/rrhh`— y le pasa
al cliente el lunes inicial (el de hoy) y si puede cargar.

En el encabezado: por qué vive acá y no en `/rrhh` —`app/(app)/rrhh/layout.tsx`
echa a quien no tenga el módulo, y cinco personas de Producción lo tienen
habilitado por la ruta pero no por el layout—, con el precedente de
`/disponibilidad`.

- [ ] **Step 2: El cliente: la semana y la grilla**

- Selector de semana con `<input type="date">` que al cambiar **salta al lunes**
  de la fecha elegida, más flechas ← →, y el rótulo
  «Semana del 1/12 al 7/12» con `comoSeLee()`.
- Los datos se traen con `useCargar`, con el lunes como dependencia.
- Una fila por renglón: nombre y legajo, sector de la ficha, `<Select>` de
  jornada, `<Select>` de puesto, los días marcados, y las notas.
- Un renglón con `bloqueado` muestra el turno del taller como texto con un
  candado y el rótulo «viene de Mantenimiento»; los dos `<Select>` no se
  dibujan.
- Un `sector_id` inactivo que llegó en `sectores` se muestra con «(inactivo)»
  en la opción, para que se vea y se pueda cambiar en vez de perderse. Punto 3
  de **Review Focus**.
- Cada cambio dispara el POST de su renglón y vuelve a pedir la semana. No hay
  «Guardar todo».

- [ ] **Step 3: Los filtros y el contador**

Puesto, turno, persona (texto) y «sólo los que faltan». El contador se calcula
**sobre lo filtrado y sin los bloqueados**: «38 de 41 cargados».

- [ ] **Step 4: Copiar la semana anterior**

Un botón que confirma antes y después muestra el resultado con las tres
cantidades. Deshabilitado si no puede cargar.

- [ ] **Step 5: Revisar el teléfono**

Run: `node scripts/revisar-responsive.mjs`
Expected: ROMPE 0 · APRETADO 0 · MIRAR 0. La tabla va en un contenedor con
scroll; en `sm:` abajo probablemente convenga una tarjeta por persona.

- [ ] **Step 6: `npx tsc --noEmit` y `npm test`**

Expected: sin errores nuevos, suite en verde.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/turnos-semanales/page.tsx" "app/(app)/turnos-semanales/TurnosSemanalesClient.tsx"
git commit -m "feat(rrhh): la pantalla de los turnos de la semana"
```

---

### Task 11: Las tres entradas

**Files:**
- Modify: `lib/core/nav.ts` (la entrada del menú, sin `modulo`)
- Modify: `app/(app)/rrhh/DashboardClient.tsx`
- Modify: `app/(app)/produccion/page.tsx`

**Interfaces:**
- Consumes: la ruta `/turnos-semanales`.
- Produces: nada.

Sin esta tarea, las cinco personas de Producción que el permiso habilitó **no
encuentran la pantalla**, que es el mismo agujero por otra puerta.

- [ ] **Step 1: El menú**

En `lib/core/nav.ts`, `{ label: "Turnos de la semana", href: "/turnos-semanales" }`
**sin `modulo`**, al lado de «Disponibilidad», con un comentario que diga por
qué no lo lleva: la llave son dos módulos y no uno.

- [ ] **Step 2: Los dos tableros**

Un `<Acceso href="/turnos-semanales" label="Turnos de la semana" />` en el
bloque «Más» de RR.HH. y en el de Producción.

- [ ] **Step 3: El relabel**

En `app/(app)/rrhh/DashboardClient.tsx`, el `<Acceso href="/rrhh/turnos" …>`
pasa de `label="Turnos"` a `label="Catálogo de jornadas"`. **La ruta no se
toca.**

- [ ] **Step 4: `npx tsc --noEmit` y `npm run build`**

Expected: sin errores. Parar `npm run dev` antes del build.

- [ ] **Step 5: Commit**

```bash
git add lib/core/nav.ts "app/(app)/rrhh/DashboardClient.tsx" "app/(app)/produccion/page.tsx"
git commit -m "feat(rrhh): los turnos de la semana se encuentran desde los dos tableros"
```

---

### Task 12: La documentación y la verificación de punta a punta

**Files:**
- Modify: `docs/RRHH-ACTUALIZACION.md` (sección nueva)
- Modify: `CLAUDE.md` (la fila de RRHH de la tabla de documentos)

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: nada.

- [ ] **Step 1: La sección en `docs/RRHH-ACTUALIZACION.md`**

`## Los turnos de la semana (30/11/2026)`, con lo que no se deduce del código:

- La llave **no es la de RR.HH.** y por qué, con la medición.
- **El motivo no cruza hacia Producción**, y el recorte va en el servidor.
- **«Esa semana» lee tres tablas** y la divergencia que queda con Mantenimiento.
- **El taller es de sólo lectura** y el mapeo turno→jornada va por hora.
- **El contador cuenta lo filtrado**, y por qué no hay un estado «no lleva
  turno».
- **Una persona, un turno por semana**: el 82% medido y las 37 semanas que se
  pierden.
- **No toca la liquidación** y **no escribe ninguna planilla**.

- [ ] **Step 2: La fila de `CLAUDE.md`**

Agregar el enlace al spec, al plan y a la sección nueva en la fila de RRHH,
**partiendo de la copia de `main`** y no de la del árbol, para no pisar lo que
otra sesión haya escrito en las otras filas.

- [ ] **Step 3: Las cinco verificaciones**

```bash
npm test
npx tsc --noEmit
npm run build
node scripts/revisar-arbol-commiteado.mjs
node scripts/revisar-responsive.mjs
```

Expected: suite en verde, sin errores de tipos, build limpio, árbol completo,
responsive en 0. Correr también `node scripts/revisar-exportaciones.mjs`:
**tiene que seguir dando ROMPE 1 en `lib/mantenimiento/altaDeOS.ts` y nada
más** — ése es de otra sesión y es anterior a esto.

- [ ] **Step 4: Commit**

```bash
git add docs/RRHH-ACTUALIZACION.md CLAUDE.md
git commit -m "docs(rrhh): lo que los turnos de la semana dejan escrito"
```
