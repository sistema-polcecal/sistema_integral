# No conformidades de Calidad — plan de implementación

> **Para quien ejecute esto:** SUB-SKILL REQUERIDA: usar
> superpowers:subagent-driven-development (recomendada) o
> superpowers:executing-plans para implementar tarea por tarea. Los pasos usan
> casillas (`- [ ]`) para seguirlos.

**Objetivo:** que toda muestra que supera un límite quede registrada con qué se
hizo y cuándo se cerró, que una queja de un cliente entre por el mismo lugar, y
que desde una queja se vean los ensayos de ese producto por esos días.

**Arquitectura:** una tabla `calidad_no_conformidades` con dos orígenes
(`interna` anclada a una muestra, `externa` anclada a una carga). La interna la
crea sola la ruta de muestras cuando `evaluarMuestra` devuelve
`hayFueraDeLimite`; la externa la carga una persona. La lógica pura vive en
`lib/calidad/noConformidades/` y las pantallas en
`app/(app)/calidad/no-conformidades/`.

**Stack:** Next.js 16 (App Router), Supabase/PostgREST, zod, vitest,
Tailwind v4.

**Spec:** [docs/superpowers/specs/2026-12-24-calidad-no-conformidades-design.md](../specs/2026-12-24-calidad-no-conformidades-design.md)

## Global Constraints

- **Todo en castellano**: nombres, comentarios, mensajes de pantalla y de
  commit. Conventional commits: `feat(calidad): …`.
- **Nunca `git add -A`.** Agregar por nombre los archivos de la tarea.
- **Las lecturas que pueden crecer usan `traerTodo()`** de
  `lib/core/paginado.ts`. PostgREST corta en 1000 filas y no avisa.
- **Las cadenas de `select()` van literales**, nunca armadas en una variable.
- **Las policies llaman a su función envuelta**: `(select tiene_acceso_calidad())`.
- **No hace falta ningún valor de enum nuevo**: el módulo `calidad` ya existe,
  y los verbos `cerrar`, `corregir` y `borrar` ya están en `ACCIONES`. Si
  alguien agrega uno, viaja solo en su propio archivo (`55P04`).
- **Un desplegable se escribe `<Select>`** (`components/Select.tsx`), nunca
  `<select>` nativo.
- **Una grilla de tres columnas lleva breakpoint**: `grid-cols-1 sm:grid-cols-3`.
  El ancho útil del teléfono es 343 px.
- **El ancho de un campo va en un `div` que lo envuelva**, nunca como `w-*` al
  lado de `.input`: `.input` está fuera de capa y su `width: 100%` gana.
- **Ventana del cruce: ±3 días.** Valor de la medición 5 del spec.
- **El hilo de mensajería no se monta en esta vuelta.** El spec lo dejaba
  abierto; queda para la siguiente, porque montarlo obliga a agregar una
  entrada a `ENTIDADES` cuyo `puedeVerlo` tiene que espejar la policy de SELECT
  de la tabla nueva —un contrato entre dos archivos que nada comprueba— y eso
  se revisa mejor solo que mezclado con el alta.
- Verificación de cada tarea: `npx vitest run <archivo>`. Al cerrar:
  `npm test`, `npm run tipos`, `npm run build`,
  `node scripts/revisar-arbol-commiteado.mjs HEAD`,
  `node scripts/revisar-responsive.mjs`.

## Review Focus

Cinco cosas que el spec implica, que ninguna tarea probaría por su cuenta y que
muerden a quien use esto. Cada una tiene su test agregado en la tarea que posee
el código.

1. **Una muestra fuera de límite que se corrige y queda adentro.** El registro
   **no** se borra —pasó— pero tampoco se duplica al volver a guardar. El
   `ON CONFLICT` sobre `muestra_id` es lo que lo sostiene. → Tarea 7.
2. **Cerrar sin decir qué se hizo.** Tiene que fallar con 400: un cierre vacío
   afirma que se intervino. Es el anti-goal del spec. → Tarea 4.
3. **Una queja sin producto elegido.** El cruce no puede correr; la pantalla
   dice «elegí un producto para ver los ensayos» en vez de una lista vacía, que
   se lee como «no hay ensayos». → Tarea 3.
4. **Borrar una muestra que tiene no conformidad.** `on delete restrict` hace
   fallar el DELETE; la ruta tiene que contestar un mensaje en castellano y no
   un 500 de Postgres. → Tarea 7.
5. **Una no conformidad interna cuyo producto no tiene ningún límite.** No
   puede existir —sin límite no hay fuera de límite—, pero el listado sí tiene
   que decir cuántos productos no tienen ninguno, porque «0 no conformidades» y
   «nadie cargó un límite» no se parecen en nada. → Tarea 8.

---

## Estructura de archivos

| Archivo | De qué se ocupa |
|---|---|
| `supabase/migrations/<ts>_calidad_no_conformidades.sql` | la tabla, sus índices, RLS |
| `lib/calidad/noConformidades/types.ts` | `NoConformidad` y sus dos uniones |
| `lib/calidad/noConformidades/desvio.ts` | de una `MuestraEvaluada` a «qué se fue y de cuánto» |
| `lib/calidad/noConformidades/muestrasCercanas.ts` | la ventana de ±3 días |
| `lib/calidad/noConformidades/cuerpoDeLaNoConformidad.ts` | validación de lo que llega |
| `lib/calidad/noConformidades/consultas.ts` | las lecturas |
| `lib/calidad/noConformidades/correoDeLaNoConformidad.ts` | el texto del correo |
| `app/api/calidad/no-conformidades/route.ts` | listar y crear |
| `app/api/calidad/no-conformidades/[id]/route.ts` | corregir, cerrar, reabrir, borrar |
| `app/api/calidad/no-conformidades/[id]/compartir/route.ts` | el botón de correo |
| `app/(app)/calidad/no-conformidades/page.tsx` + `NoConformidadesClient.tsx` | el listado |
| `app/(app)/calidad/no-conformidades/[id]/page.tsx` + `FichaClient.tsx` | la ficha |
| `app/(app)/calidad/no-conformidades/nueva/page.tsx` + `QuejaClient.tsx` | cargar una queja |

---

### Tarea 1: La migración

**Files:**
- Create: `supabase/migrations/<timestamp>_calidad_no_conformidades.sql`
  (el nombre lo genera `npm run migracion "calidad no conformidades"`)

**Interfaces:**
- Produces: la tabla `public.calidad_no_conformidades` con las columnas de la
  sección «El modelo» del spec.

- [ ] **Step 1: Generar el archivo**

Run: `npm run migracion "calidad no conformidades"`

Lleva marca de tiempo y no un contador, porque dos sesiones toman el mismo
«próximo número libre».

- [ ] **Step 2: Escribir el encabezado**

Un comentario que explique, con las palabras del spec: que una no conformidad
es siempre superar un límite; que el desvío estándar es otra cosa; que una
muestra es una y no una por tamiz; y por qué `cliente`, `remito` y
`fecha_carga` son texto suelto (Despacho dejó de cargarse el 01/10/2026,
`odoo_picking_name` está en 1 de 1.998, `cliente_raw` tiene 487 formas).

- [ ] **Step 3: Escribir la tabla**

Columnas según la tabla del spec. Cuatro cosas que no son negociables:

- `numero int generated by default as identity` con `unique`.
- `unique (muestra_id)` **común y no parcial**: los null de las externas no
  chocan, y un índice parcial no sirve como destino de `ON CONFLICT`
  (README de migraciones, trampa #2).
- `muestra_id ... on delete restrict`.
- Dos `check`: `origen <> 'interna' or muestra_id is not null`, y
  `origen <> 'externa' or cliente is not null`.
- Un `check` que ate el cierre a la intervención:
  `estado <> 'cerrada' or (que_se_hizo is not null and cerrada_el is not null)`.

- [ ] **Step 4: Escribir RLS**

`select` con `(select tiene_acceso_calidad())`; `insert`/`update` con
`(select puede_editar_calidad())`. Calcadas de `20260916090409_calidad_schema.sql`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/<timestamp>_calidad_no_conformidades.sql
git commit -m "feat(calidad): la tabla de no conformidades"
```

- [ ] **Step 6: Decirle al usuario que la corra y esperar**

Un agente no puede correr DDL. **Las tareas 5 en adelante no se pueden
verificar contra la base hasta que esto esté aplicado**; las tareas 2 a 4 son
puras y siguen igual.

---

### Tarea 2: Tipos y el resumen del desvío

**Files:**
- Create: `lib/calidad/noConformidades/types.ts`
- Create: `lib/calidad/noConformidades/desvio.ts`
- Test: `lib/calidad/noConformidades/desvio.test.ts`

**Interfaces:**
- Consumes: `MuestraEvaluada`, `ValorEvaluado`, `FilaDeGranulometria`,
  `Limite`, `LadoDelDesvio` de `lib/calidad/ensayos/`; `limiteDe()` de
  `lib/calidad/ensayos/limites.ts`.
- Produces:
  ```ts
  export type OrigenDeNoConformidad = "interna" | "externa";
  export type EstadoDeNoConformidad = "abierta" | "cerrada";
  export interface NoConformidad { /* las columnas del spec */ }

  export interface DeterminacionFuera {
    etiqueta: string;          // "Acumulado #200"
    valor: number;
    limite: string;            // "máx 37"
    lado: LadoDelDesvio;
  }
  export function determinacionesFuera(
    evaluada: MuestraEvaluada,
    limitesDelProducto: Limite[]
  ): DeterminacionFuera[];
  export function resumenDelDesvio(fuera: DeterminacionFuera[]): string;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("determinacionesFuera", () => {
  it("junta humedad, peso volumétrico y cal útil cuando se fueron");
  it("recorre las dos columnas de cada malla, retenido y acumulado");
  it("nombra la malla en la etiqueta: 'Acumulado #200'");
  it("dice el límite del lado que se violó: máximo alto, mínimo bajo");
  // Un null no es un desvío, es un dato que falta: lo fija fueraDeLimite y
  // esto no lo puede deshacer.
  it("una determinación sin valor no entra");
  it("una muestra adentro de todo devuelve lista vacía");
});

describe("resumenDelDesvio", () => {
  it("con una sola dice la determinación, el valor y el límite", () => {
    expect(resumenDelDesvio([{ etiqueta: "Acumulado #200", valor: 38.2, limite: "máx 37", lado: "alto" }]))
      .toBe("Acumulado #200: 38,2 (máx 37)");
  });
  // Una muestra es UNA no conformidad aunque se vayan tres tamices.
  it("con varias las lista separadas por ' · ' en una sola línea");
  it("sin ninguna devuelve cadena vacía");
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/calidad/noConformidades/desvio.test.ts`
Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Escribir `types.ts` y `desvio.ts`**

`determinacionesFuera` recorre `evaluada.humedad`, `evaluada.pesoVolumetrico`,
`evaluada.calUtilVial` y, por cada `evaluada.granulometria.filas[i]`, su
`retenido` y su `acumulado`; se queda con los que traen `fuera` y busca su
`Limite` con `limiteDe(limitesDelProducto, determinacion, malla)`. Los números
se formatean con coma decimal, como el resto del módulo.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `npx vitest run lib/calidad/noConformidades/desvio.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/calidad/noConformidades/types.ts lib/calidad/noConformidades/desvio.ts lib/calidad/noConformidades/desvio.test.ts
git commit -m "feat(calidad): de una muestra evaluada a qué se fue de límite"
```

---

### Tarea 3: La ventana de muestras cercanas

**Files:**
- Create: `lib/calidad/noConformidades/muestrasCercanas.ts`
- Test: `lib/calidad/noConformidades/muestrasCercanas.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const DIAS_DE_LA_VENTANA = 3;
  export interface VentanaDeMuestras {
    desde: string;             // ISO
    hasta: string;
    dias: number;
  }
  export function ventanaDe(fecha: string, dias?: number): VentanaDeMuestras;
  export function textoDeLaVentana(v: VentanaDeMuestras): string;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("ventanaDe", () => {
  it("abre tres días para cada lado", () => {
    expect(ventanaDe("2026-11-10")).toEqual({ desde: "2026-11-07", hasta: "2026-11-13", dias: 3 });
  });
  it("cruza el fin de mes sin romperse", () => {
    expect(ventanaDe("2026-12-01").desde).toBe("2026-11-28");
  });
  it("acepta otra cantidad de días");
  // Con el día exacto, una de cada tres quejas no encuentra nada: ver la
  // medición 5 del spec. Cero días tiene que seguir siendo expresable.
  it("con cero días la ventana es el día solo");
});

describe("textoDeLaVentana", () => {
  // Un listado que no nombra su ventana invita a leerlo como "todas las
  // muestras del producto". Es el Review Focus 3.
  it("dice el rango en castellano: 'del 07/11/2026 al 13/11/2026'");
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/calidad/noConformidades/muestrasCercanas.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar las dos funciones**

Las fechas se manejan como `YYYY-MM-DD` sin zona: construir con `Date.UTC` para
que no se corran un día. `comoSeLee()` de `lib/core/fechas.ts` da el `dd/mm/aaaa`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `npx vitest run lib/calidad/noConformidades/muestrasCercanas.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/calidad/noConformidades/muestrasCercanas.ts lib/calidad/noConformidades/muestrasCercanas.test.ts
git commit -m "feat(calidad): la ventana de muestras alrededor de una queja"
```

---

### Tarea 4: La validación de lo que llega

**Files:**
- Create: `lib/calidad/noConformidades/cuerpoDeLaNoConformidad.ts`
- Test: `lib/calidad/noConformidades/cuerpoDeLaNoConformidad.test.ts`

**Interfaces:**
- Consumes: `validar()` y `errorDeValidacion()` de `lib/core/validar.ts`.
- Produces:
  ```ts
  export function validarQueja(cuerpo: unknown):
    | { ok: true; queja: QuejaQueLlega }
    | { ok: false; errores: string[] };
  export function validarCierre(cuerpo: unknown):
    | { ok: true; cierre: { que_se_hizo: string } }
    | { ok: false; errores: string[] };
  export function validarCorreccion(cuerpo: unknown): …;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("validarQueja", () => {
  it("acepta cliente, descripción y producto");
  it("informa todos los problemas juntos y en castellano");
  it("sin cliente no pasa: una queja externa se ancla en quién reclamó");
  it("sin descripción no pasa");
  // Los tres campos del despacho son texto suelto a propósito (spec,
  // mediciones 2 a 4): no se valida formato de remito ni se cruza nada.
  it("acepta remito y fecha de carga vacíos");
  it("recorta los espacios de cliente y remito");
});

describe("validarCierre", () => {
  // Review Focus 2: un cierre vacío afirma que se intervino.
  it("sin que_se_hizo no pasa", () => {
    expect(validarCierre({})).toEqual({ ok: false, errores: ["Falta decir qué se hizo."] });
  });
  it("con que_se_hizo en blanco tampoco pasa");
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/calidad/noConformidades/cuerpoDeLaNoConformidad.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar con zod**

Usar `validar()`/`errorDeValidacion()`, que informan **todos** los problemas
juntos y no de a uno.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `npx vitest run lib/calidad/noConformidades/cuerpoDeLaNoConformidad.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/calidad/noConformidades/cuerpoDeLaNoConformidad.ts lib/calidad/noConformidades/cuerpoDeLaNoConformidad.test.ts
git commit -m "feat(calidad): validacion del cuerpo de una no conformidad"
```

---

### Tarea 5: Las consultas

**Files:**
- Create: `lib/calidad/noConformidades/consultas.ts`

**Interfaces:**
- Consumes: `traerTodo()` de `lib/core/paginado.ts`; `ventanaDe()` de la Tarea 3.
- Produces:
  ```ts
  export async function traerNoConformidades(supabase: SupabaseClient): Promise<NoConformidad[]>;
  export async function traerNoConformidad(supabase: SupabaseClient, id: string): Promise<NoConformidad | null>;
  export async function muestrasDeLaVentana(
    supabase: SupabaseClient, productoId: string, fecha: string
  ): Promise<Muestra[]>;
  export async function muestrasFueraSinRegistro(
    supabase: SupabaseClient
  ): Promise<{ muestra: Muestra; resumen: string }[]>;
  ```

- [ ] **Step 1: Escribir las lecturas**

Las cadenas de `select()` van **literales**. `traerNoConformidades` usa
`traerTodo()`. `muestrasDeLaVentana` filtra por `producto_id` y por el rango de
`ventanaDe(fecha)`.

`muestrasFueraSinRegistro` cruza las muestras evaluadas con los `muestra_id`
que ya tienen fila: es lo que alimenta el «N muestras fuera de límite sin
registro» de la Tarea 8, y existe porque **no se hace backfill**.

- [ ] **Step 2: Verificar contra la base real**

Un script temporal en `scripts/` que lea con el `SUPABASE_SERVICE_ROLE_KEY` de
`.env.local` e imprima los conteos. **Borrarlo antes de commitear.**
Expected: `traerNoConformidades` devuelve `[]` y no un error — si da error, la
migración de la Tarea 1 no está aplicada.

- [ ] **Step 3: Commit**

```bash
git add lib/calidad/noConformidades/consultas.ts
git commit -m "feat(calidad): las lecturas de no conformidades"
```

---

### Tarea 6: Las rutas

**Files:**
- Create: `app/api/calidad/no-conformidades/route.ts`
- Create: `app/api/calidad/no-conformidades/[id]/route.ts`

**Interfaces:**
- Consumes: Tareas 4 y 5; `nivelCalidadDe()` de `lib/calidad/auth.ts`;
  `auditar()` y `nombreParaAuditoria()` de `lib/core/auditoria.ts`.

- [ ] **Step 1: `POST /api/calidad/no-conformidades`**

Crea una **externa**. Cualquier nivel de Calidad puede —lo carga laboratorio—.
`origen: "externa"`, `estado: "abierta"`.

- [ ] **Step 2: `PATCH /api/calidad/no-conformidades/[id]`**

Tres acciones según el cuerpo: corregir campos, **cerrar** (exige
`que_se_hizo`, escribe `cerrada_el`/`cerrada_por`) y **reabrir**. Las tres
piden `edicion`.

`respondida_el` entra por «corregir campos» y **sólo tiene sentido en una
externa**: es la marca de que alguien le contestó al cliente. El SdG **no
manda ese correo** —lo manda una persona desde su casilla—, así que la ruta no
dispara nada: escribe la fecha y nada más.

- [ ] **Step 3: Auditar cerrar, reabrir y borrar**

`auditar()` con módulo `calidad`, entidad `calidad_no_conformidades`. Cerrar y
reabrir van con el verbo `corregir` y **llevan `valorAnterior` y `valorNuevo`**
—sin el par el registro dice que alguien corrigió algo y no qué—. Borrar va con
`borrar` y lleva en el contexto lo que la fila decía: acá no hay archivo de
origen en ningún bucket.

El registro se escribe **antes** del borrado: si no entra, no se borra.

- [ ] **Step 4: `DELETE /api/calidad/no-conformidades/[id]`**

Sólo `admin`.

- [ ] **Step 5: Ejercitar las cuatro contra la base real**

Crear una queja, corregirla, cerrarla sin `que_se_hizo` (tiene que dar 400),
cerrarla bien, reabrirla y borrarla. Comprobar que `auditoria` tiene las filas.
Leer el modelo no alcanza: hay que correr la operación que va a correr el
usuario.

- [ ] **Step 6: Commit**

```bash
git add "app/api/calidad/no-conformidades/route.ts" "app/api/calidad/no-conformidades/[id]/route.ts"
git commit -m "feat(calidad): alta, correccion, cierre y borrado de una no conformidad"
```

---

### Tarea 7: La detección automática

**Files:**
- Modify: `app/api/calidad/ensayos/muestras/route.ts` (el POST)
- Modify: `app/api/calidad/ensayos/muestras/[id]/route.ts` (el PATCH y el DELETE)
- Create: `lib/calidad/noConformidades/registrarElDesvio.ts`
- Test: `lib/calidad/noConformidades/registrarElDesvio.test.ts`

**Interfaces:**
- Consumes: `evaluarMuestra()` de `lib/calidad/ensayos/limites.ts`;
  `determinacionesFuera()` y `resumenDelDesvio()` de la Tarea 2.
- Produces:
  ```ts
  export function loQueHayQueRegistrar(
    muestra: Muestra, retenidos: Retenido[], limites: Limite[]
  ): { descripcion: string; detectada_el: string } | null;
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("loQueHayQueRegistrar", () => {
  it("devuelve null cuando la muestra está adentro de todo");
  it("devuelve null cuando el producto no tiene ningún límite cargado");
  it("arma la descripción con resumenDelDesvio");
  it("detectada_el es la fecha de la muestra y no la de hoy");
  // Review Focus 5: sin límite no hay fuera de límite, nunca.
  it("un valor altísimo sin límite cargado no registra nada");
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/calidad/noConformidades/registrarElDesvio.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar la función pura**

Nada se recalcula: sale de `evaluarMuestra`.

- [ ] **Step 4: Enganchar en el POST y en el PATCH de muestras**

Después de guardar la muestra y sus retenidos, `upsert` con
`onConflict: "muestra_id"` e `ignoreDuplicates: true`.

**`ignoreDuplicates` es la mitad que importa** (Review Focus 1): corregir una
muestra que ya tenía registro **no lo pisa** —se perdería el `que_se_hizo` que
alguien escribió— y tampoco abre uno segundo. Y una muestra que se corrige y
queda adentro **conserva su registro**: pasó.

Un fallo acá no revienta el alta de la muestra, pero **se devuelve en la
respuesta** como aviso, igual que los fallos de escritura a planilla. Un fallo
que no se distingue de un éxito no es un registro.

- [ ] **Step 5: Que el DELETE de una muestra conteste en castellano**

`on delete restrict` hace fallar el borrado con un error de Postgres. La ruta
lo traduce: «No se puede borrar: esta muestra tiene una no conformidad
registrada (N° 12)». Es el Review Focus 4.

- [ ] **Step 6: Probar las tres puntas contra la base real**

Cargar una muestra fuera de límite y ver que aparece la fila; corregirla y ver
que no se duplica ni se pisa; intentar borrarla y ver el mensaje.

- [ ] **Step 7: Commit**

```bash
git add lib/calidad/noConformidades/registrarElDesvio.ts lib/calidad/noConformidades/registrarElDesvio.test.ts "app/api/calidad/ensayos/muestras/route.ts" "app/api/calidad/ensayos/muestras/[id]/route.ts"
git commit -m "feat(calidad): una muestra fuera de limite abre su no conformidad sola"
```

---

### Tarea 8: El listado, la ficha y la carga de una queja

**Files:**
- Create: `app/(app)/calidad/no-conformidades/page.tsx` + `NoConformidadesClient.tsx`
- Create: `app/(app)/calidad/no-conformidades/[id]/page.tsx` + `FichaClient.tsx`
- Create: `app/(app)/calidad/no-conformidades/nueva/page.tsx` + `QuejaClient.tsx`
- Modify: `lib/core/nav.ts`

- [ ] **Step 1: El listado**

Una fila por no conformidad: N°, origen, producto, qué pasó, estado. Filtros
por estado y por producto.

El encabezado dice **dos** números y no uno: cuántas abiertas, y **cuántos
productos no tienen ningún límite cargado** (Review Focus 5). Es la misma
frase que ya tiene el listado de ensayos.

Debajo, el bloque **«N muestras fuera de límite sin registro»** con un botón
por fila, que es lo que reemplaza al backfill.

- [ ] **Step 2: La ficha**

Los datos, la caja de `que_se_hizo`, y los botones de cerrar y reabrir.

Para una **externa**: el cruce. Las muestras del producto dentro de la ventana,
**con el rango escrito** (`textoDeLaVentana`). Sin producto elegido dice «elegí
un producto para ver los ensayos de esos días» y **no** una lista vacía
(Review Focus 3).

- [ ] **Step 3: La carga de una queja**

Cliente, remito, fecha de carga, producto (`<Select>`), descripción. Los tres
primeros son texto libre y la pantalla **lo dice**: «se guardan como
referencia; hoy no se cruzan con Despacho».

- [ ] **Step 4: Las dos puntas del nav**

En `lib/core/nav.ts`, como hijo de Calidad. **El acceso del tablero no
alcanza**: sin el ítem del nav la pantalla es invisible y nada avisa.

- [ ] **Step 5: Verificar en el navegador**

Ruta temporal bajo `/auth` —lo único que el middleware deja pasar sin sesión—
con el cliente admin, dev server en un puerto libre. Comprobar a 375 px.
**Borrar la ruta temporal, el `AGENTS.md` que genera `next dev` y revertir
`next-env.d.ts`.**

- [ ] **Step 6: `node scripts/revisar-responsive.mjs`**

Expected: ROMPE 0 · APRETADO 0. El MIRAR de `ReporteClient.tsx:109` es
preexistente.

- [ ] **Step 7: Commit**

```bash
git add "app/(app)/calidad/no-conformidades" lib/core/nav.ts
git commit -m "feat(calidad): las pantallas de no conformidades"
```

---

### Tarea 9: Compartir por correo

**Files:**
- Create: `lib/calidad/noConformidades/correoDeLaNoConformidad.ts`
- Test: `lib/calidad/noConformidades/correoDeLaNoConformidad.test.ts`
- Create: `app/api/calidad/no-conformidades/[id]/compartir/route.ts`
- Modify: `app/(app)/calidad/no-conformidades/[id]/FichaClient.tsx`

**Interfaces:**
- Consumes: `enviarCorreo()` y `estaConfigurado()` de `lib/core/correo.ts`.
- Produces:
  ```ts
  export function correoDeLaNoConformidad(
    nc: NoConformidad, producto: string | null
  ): { asunto: string; cuerpo: string };
  ```

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("correoDeLaNoConformidad", () => {
  it("el asunto lleva el número y el producto");
  it("una interna nombra la muestra y qué se fue de límite");
  it("una externa nombra al cliente y el remito si lo hay");
  it("sin remito no deja el renglón vacío: lo omite");
  it("dice si está abierta o cerrada, y con qué se hizo si lo tiene");
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx vitest run lib/calidad/noConformidades/correoDeLaNoConformidad.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar el armado del texto**

- [ ] **Step 4: La ruta y el botón**

El botón abre un diálogo que **muestra el texto tal cual va a salir** y deja
elegir destinatarios, como `/rrhh/correo-novedades`. No se manda nada solo:
**ningún push, ningún correo automático** — el criterio de
`lib/core/avisoAlInstante.ts` no se cumple acá y el spec lo deja escrito.

Si `estaConfigurado()` da false, el botón lo dice en vez de fallar.

- [ ] **Step 5: Correr y verificar que pasan**

Run: `npx vitest run lib/calidad/noConformidades/correoDeLaNoConformidad.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add lib/calidad/noConformidades/correoDeLaNoConformidad.ts lib/calidad/noConformidades/correoDeLaNoConformidad.test.ts "app/api/calidad/no-conformidades/[id]/compartir/route.ts" "app/(app)/calidad/no-conformidades/[id]/FichaClient.tsx"
git commit -m "feat(calidad): compartir una no conformidad por correo, a pedido"
```

---

### Tarea 10: Documentación y cierre

**Files:**
- Create: `docs/CALIDAD-NO-CONFORMIDADES.md`
- Modify: `CLAUDE.md` (la fila de Calidad de la tabla de documentos)

- [ ] **Step 1: Escribir el documento**

Las decisiones que no se deducen del código, con sus mediciones: que el desvío
estándar no es un desvío; que una muestra es una no conformidad y no una por
tamiz; que Despacho dejó de cargarse el 01/10/2026 y por eso los tres campos
son texto suelto; que la ventana es de ±3 días porque con el día exacto una de
cada tres quejas no encuentra nada; que no hay backfill y por qué; que no hay
aviso automático y cuál de las tres condiciones no se cumple.

- [ ] **Step 2: Agregar el renglón a `CLAUDE.md`**

**Sólo la fila de Calidad.** Hay otras sesiones en el árbol: nunca `git add -A`.

- [ ] **Step 3: La batería completa**

```bash
npm test
npm run tipos
npm run build
node scripts/revisar-arbol-commiteado.mjs HEAD
node scripts/revisar-responsive.mjs
node scripts/revisar-exportaciones.mjs
```

Expected: tests y tipos limpios; build exit 0; todos los imports resuelven;
responsive ROMPE 0; exportaciones **ROMPE 1 · MIRAR 0**, que es el preexistente
y documentado de `lib/mantenimiento/altaDeOS.ts` — si el ROMPE nombra otro
archivo, es nuevo.

- [ ] **Step 4: Borrar los scripts temporales**

`ls scripts/_tmp-*` tiene que no devolver nada.

- [ ] **Step 5: Commit y push**

```bash
git add docs/CALIDAD-NO-CONFORMIDADES.md CLAUDE.md
git commit -m "docs(calidad): el documento de no conformidades"
git fetch origin && git rebase origin/main
git push origin HEAD:main
```

Rebase antes de pushear: otra sesión pushea seguido.
