# La recepción de Despacho mueve el stock de carbonilla — plan

> **Para quien lo ejecute:** SUB-SKILL REQUERIDA: usar
> `superpowers:subagent-driven-development` o `superpowers:executing-plans`
> para implementarlo tarea por tarea. Los pasos llevan `- [ ]`.

**Objetivo:** que una recepción cerrada que no logró anotar el camión en el
stock de carbonilla deje el motivo escrito y se pueda reintentar desde la
misma pantalla, y que Sosa y Carbonella dejen de ser dos de los diez
proveedores que no llegan.

**Arquitectura:** el camino feliz ya existe y no se toca
(`anotarLaRecepcionEnElStock()`). Se extrae a una función pura el armado de
sus datos desde una fila de `despacho_recepciones` —hoy escrito a mano dentro
de `pushRecepcion`— para que el cierre y el reintento no puedan divergir, se
persiste el resultado en dos columnas nuevas, y se agrega una ruta de reintento
que vuelve a llamar a la misma función.

**Stack:** Next.js 16 · Supabase · vitest · TypeScript.

**Spec:** [docs/superpowers/specs/2026-12-02-despacho-recepcion-al-stock-de-carbonilla-design.md](../specs/2026-12-02-despacho-recepcion-al-stock-de-carbonilla-design.md)

## Restricciones globales

- Todo en **castellano**: nombres, comentarios, mensajes de pantalla y de commit.
- **La migración la corre una persona** en el editor SQL de Supabase. La Tarea 1
  es un portón: nada de lo que sigue se commitea antes de que esté aplicada,
  porque nombrar `stock_error` en un `select()` rompe la ruta que hoy anda.
- El texto del error se guarda **sin traducir**, como `odoo_error`.
- Un desplegable se escribe `<Select>`; una grilla de 3 columnas lleva
  breakpoint; `className="input w-20"` no mide 20. Nada de esto aplica a lo de
  acá salvo el ancho del cartel de error, que va en un contenedor que pueda
  encogerse (343 px de ancho útil).
- **Nunca `git add -A`**: puede haber otra sesión en el árbol. Cada commit
  nombra sus archivos. Y al empezar esta rama **`CLAUDE.md` ya estaba
  modificado por otra sesión**, junto con medio centenar de archivos más: antes
  del `git add CLAUDE.md` de la Tarea 6 hay que mirar `git diff CLAUDE.md` y
  commitear **sólo el renglón nuevo**, con el índice aparte si hace falta.
  Llevarse el trabajo a medio hacer de otra sesión dentro de un commit que
  habla de otra cosa ya pasó.
- El reintento **no se audita**: no es irreversible y no pisa nada.

## Review Focus

Cinco cosas que el diseño implica, que ninguna tarea prueba sola, y que van
como test en la tarea que es dueña del código:

1. **Reintentar una recepción que ya entró al stock** no puede duplicar el
   camión ni devolver un error: el upsert ya trae `ignoreDuplicates`, pero la
   ruta tiene que contestar «ya estaba» y dejar `stock_error` en null. (Tarea 3)
2. **Reintentar una recepción que nunca se cerró** —sin
   `odoo_purchase_order_id`— no puede llegar a Odoo: `datosParaElStock()`
   devuelve `falta` y la ruta contesta 409. (Tarea 2 y 3)
3. **Tara mayor que el bruto** no puede producir un `toneladas` negativo o
   `NaN` que entre al libro: `datosParaElStock()` devuelve `falta` con el texto
   de `netoDeLaRecepcion()`. (Tarea 2)
4. **`cargado_por` y `actualizado_por` los dos en null** es válido y tiene que
   dar `cargadoPor: null`, no romper. (Tarea 2)
5. **Un mensaje de Odoo largo** se guarda entero —no se trunca— y la pantalla
   lo muestra sin empujar la fila fuera de los 343 px. (Tarea 3 y 4)

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/<ts>_despacho_recepciones_dicen_si_el_camion_entro_al_stock.sql` | Las dos columnas |
| `lib/despacho/recepcionAlStock.ts` | **Nuevo.** La función pura que arma los datos, y el envoltorio que anota y recuerda |
| `lib/despacho/recepcionAlStock.test.ts` | **Nuevo.** Los tests de la pura |
| `lib/despacho/pushRecepcion.ts` | Pasa a usar el envoltorio en vez de llamar directo |
| `lib/despacho/types.ts` | Dos campos en `Recepcion` |
| `app/api/despacho/recepciones/[id]/stock/route.ts` | **Nuevo.** El reintento |
| `app/api/despacho/recepciones/[id]/route.ts` | `COLUMNAS` suma las dos |
| `app/(app)/despacho/recepciones/RecepcionesClient.tsx` | El cartel y el botón |
| `lib/calidad/desdeLaRecepcion.ts` | Los dos comentarios que mienten |

---

### Tarea 1: La migración (portón)

**Archivos:**
- Crear: `supabase/migrations/<timestamp>_despacho_recepciones_dicen_si_el_camion_entro_al_stock.sql`

- [ ] **Paso 1: Generar el archivo con marca de tiempo**

```bash
npm run migracion "despacho recepciones dicen si el camion entro al stock"
```

- [ ] **Paso 2: Escribir la migración**

```sql
alter table despacho_recepciones
  add column if not exists stock_error    text,
  add column if not exists stock_error_en timestamptz;

create index if not exists despacho_recepciones_stock_error_idx
  on despacho_recepciones (stock_error_en)
  where stock_error is not null;

notify pgrst, 'reload schema';
```

El encabezado explica, en prosa: que null quiere decir «el camión entró», que
el texto va sin traducir como el de `odoo_error`, y **por qué hace falta** —
que desde el 13/10/2026 `controlarContraOdoo` no inserta, así que un camión que
no entró ya no lo levanta nadie, y que desde el 02/12/2026 la recepción es la
única entrada de esos proveedores, así que la planilla dejó de ser el colchón.
Lleva el índice parcial por la misma razón que el de `sheets_pendiente`.

- [ ] **Paso 3: Commit**

```bash
git add supabase/migrations/<archivo>.sql docs/superpowers/specs/2026-12-02-despacho-recepcion-al-stock-de-carbonilla-design.md docs/superpowers/plans/2026-12-03-despacho-recepcion-al-stock-de-carbonilla.md
git commit -m "docs(despacho): disenio y plan del reintento del stock de carbonilla"
```

- [ ] **Paso 4: PARAR y pedirle al usuario que la corra**

Decirle el nombre exacto del archivo y quedar a la espera. **No seguir con la
Tarea 2 hasta que confirme que está aplicada.**

- [ ] **Paso 5: Comprobar que está**

```bash
npx tsx --env-file=.env.local -e "import {createClient} from '@supabase/supabase-js';const sb=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY);const r=await sb.from('despacho_recepciones').select('id, stock_error, stock_error_en').limit(1);console.log(r.error?.message ?? 'la columna existe')"
```

Esperado: `la columna existe`.

---

### Tarea 2: `datosParaElStock()`, la pura

**Archivos:**
- Crear: `lib/despacho/recepcionAlStock.ts`
- Crear: `lib/despacho/recepcionAlStock.test.ts`
- Modificar: `lib/despacho/pushRecepcion.ts` (la sección `2b. El stock de Calidad`)

**Interfaces:**
- Consume: `netoDeLaRecepcion()` de `lib/despacho/recepcion.ts`;
  `RecepcionParaElStock` de `lib/calidad/desdeLaRecepcion.ts`; `Recepcion` de
  `lib/despacho/types.ts`.
- Produce:

```ts
export type DatosDelStock =
  | { datos: RecepcionParaElStock }
  | { falta: string };

export function datosParaElStock(r: FilaParaElStock): DatosDelStock;

export type FilaParaElStock = Pick<
  Recepcion,
  | "id" | "proveedor_id" | "fecha" | "peso_bruto_kg" | "peso_tara_kg"
  | "odoo_purchase_order_id" | "odoo_purchase_name"
  | "cargado_por" | "actualizado_por"
>;
```

- [ ] **Paso 1: Escribir los tests que fallan**

En `lib/despacho/recepcionAlStock.test.ts`, sobre una fila base con
`peso_bruto_kg: 30_000`, `peso_tara_kg: 12_000`,
`odoo_purchase_order_id: 4231`, `odoo_purchase_name: "P02620"`,
`fecha: "2026-12-03"`:

```ts
describe("datosParaElStock", () => {
  it("arma los datos del camión pesado", () => {
    // toneladas 18, recepcionId y proveedorId los de la fila,
    // odooPurchaseName "P02620"
  });

  it("toma el último que la tocó, y si no el que la cargó", () => {
    // actualizado_por: "u2", cargado_por: "u1"  -> cargadoPor "u2"
    // actualizado_por: null, cargado_por: "u1"  -> cargadoPor "u1"
    // los dos en null                            -> cargadoPor null
  });

  it("sin orden de compra no hay nada que anotar", () => {
    // odoo_purchase_order_id: null -> { falta: <menciona "no está cerrada"> }
  });

  it("con la tara mayor que el bruto devuelve el problema del neto", () => {
    // peso_tara_kg: 31_000 -> { falta: <el texto de netoDeLaRecepcion> }
  });

  it("sin pesaje todavía no hay neto", () => {
    // peso_tara_kg: null -> { falta: ... }
  });
});
```

- [ ] **Paso 2: Correr y ver que falla**

Run: `npx vitest run lib/despacho/recepcionAlStock.test.ts`
Esperado: FAIL, el módulo no existe.

- [ ] **Paso 3: Escribir `datosParaElStock()`**

En `lib/despacho/recepcionAlStock.ts`. Orden de las comprobaciones: primero la
orden de compra, después el neto (`netoDeLaRecepcion` devuelve `problema` y
`toneladas`, y las dos hay que mirarlas). `cargadoPor` es
`r.actualizado_por ?? r.cargado_por`, igual que hoy en `pushRecepcion`.

El docstring dice por qué existe: que el cierre y el reintento tienen que armar
**los mismos** datos, y que armarlos dos veces a mano es como un campo se cuela
del lado equivocado sin que nada lo note — la misma razón que
`repartirRegistroDeOT`.

- [ ] **Paso 4: Correr y ver que pasa**

Run: `npx vitest run lib/despacho/recepcionAlStock.test.ts`
Esperado: PASS.

- [ ] **Paso 5: Que `pushRecepcion` la use**

En la sección `2b`, reemplazar el objeto literal por
`datosParaElStock({ ...r, odoo_purchase_order_id: ordenId, odoo_purchase_name: nombre })`.
Si devuelve `falta`, ése es el aviso y no se llama a Odoo.

- [ ] **Paso 6: Verificar**

Run: `npx vitest run lib/despacho/ && npm run tipos`
Esperado: PASS.

- [ ] **Paso 7: Commit**

```bash
git add lib/despacho/recepcionAlStock.ts lib/despacho/recepcionAlStock.test.ts lib/despacho/pushRecepcion.ts
git commit -m "refactor(despacho): los datos del stock se arman en un solo lugar"
```

---

### Tarea 3: Persistir el motivo y la ruta de reintento

**Archivos:**
- Modificar: `lib/despacho/recepcionAlStock.ts`
- Modificar: `lib/despacho/types.ts` (`Recepcion`)
- Modificar: `lib/despacho/pushRecepcion.ts`
- Modificar: `lib/calidad/desdeLaRecepcion.ts` (los dos comentarios)
- Crear: `app/api/despacho/recepciones/[id]/stock/route.ts`
- Modificar: `app/api/despacho/recepciones/[id]/route.ts` (`COLUMNAS`)

**Interfaces:**
- Consume: `datosParaElStock()` de la Tarea 2;
  `anotarLaRecepcionEnElStock()` de `lib/calidad/desdeLaRecepcion.ts`;
  `puedeEditarDespacho()` de `lib/despacho/auth.ts`.
- Produce:

```ts
export async function anotarYRecordar(
  admin: SupabaseClient,
  r: FilaParaElStock
): Promise<{ aviso: string | null }>;
```

- [ ] **Paso 1: `anotarYRecordar()`**

En `lib/despacho/recepcionAlStock.ts`. Llama a `datosParaElStock()`; si hay
`falta`, ése es el aviso. Si no, llama a `anotarLaRecepcionEnElStock()`. En los
dos casos escribe en `despacho_recepciones`:

- entró → `stock_error: null, stock_error_en: null`
- no entró → `stock_error: <el aviso, sin traducir>, stock_error_en: now()`

**Nunca lanza.** Un fallo al guardar el motivo no puede voltear una recepción
cerrada: se devuelve el aviso igual.

- [ ] **Paso 2: Los dos campos en `Recepcion`**

`stock_error: string | null` y `stock_error_en: string | null`, con el
comentario de que null quiere decir que el camión entró.

- [ ] **Paso 3: `pushRecepcion` llama a `anotarYRecordar`**

Reemplaza la llamada directa. El `stock.aviso` se sigue juntando con
`juntarAvisos` igual que hoy.

- [ ] **Paso 4: Los dos comentarios que mienten**

En `lib/calidad/desdeLaRecepcion.ts`, las frases «el stock puede esperar a la
próxima corrida del cron» y «Lo va a levantar la sincronización» se reemplazan
por lo que pasa de verdad: queda anotado en `despacho_recepciones.stock_error`
y se reintenta desde la pantalla de recepciones. Dejar escrito, en una línea,
que **el cron dejó de insertar el 13/10/2026** (`controlarContraOdoo`), que es
lo que volvió falsa la promesa anterior.

- [ ] **Paso 5: La ruta**

`POST /api/despacho/recepciones/[id]/stock`, modelada sobre el PATCH de
`[id]/route.ts`: sesión, `puedeEditarDespacho`, y **cliente admin** para el
trabajo —por el mismo motivo que cerrar: `proveedores_odoo` sólo la lee un
`admin_sistema`—. Lee la fila con `COLUMNAS`, llama a `anotarYRecordar`, y
devuelve la recepción actualizada más `{ aviso }`. Respuestas:

- sin sesión → 401; sin permiso → 403; no existe → 404
- `datosParaElStock` devuelve `falta` → **409** con ese texto
- entró, o ya estaba → 200 con `aviso: null`

- [ ] **Paso 6: `COLUMNAS` suma las dos**

En `[id]/route.ts` y en el `select()` de `pushRecepcion`. **Esto es lo que no
puede viajar antes de la migración.**

- [ ] **Paso 7: Verificar**

Run: `npm test && npm run tipos`
Esperado: PASS.

- [ ] **Paso 8: Ejercitar la ruta contra la base real**

Con `npx tsx --env-file=.env.local`, sobre una recepción inexistente y sobre
una sin `odoo_purchase_order_id`, comprobar que `anotarYRecordar` devuelve el
`falta` y escribe `stock_error` — sin inventar una recepción de verdad, que
crearía una orden en Odoo. Leer el modelo no alcanza.

- [ ] **Paso 9: Commit**

```bash
git add lib/despacho/recepcionAlStock.ts lib/despacho/types.ts lib/despacho/pushRecepcion.ts lib/calidad/desdeLaRecepcion.ts "app/api/despacho/recepciones/[id]/stock/route.ts" "app/api/despacho/recepciones/[id]/route.ts"
git commit -m "feat(despacho): el camion que no entro al stock deja el motivo y se reintenta"
```

---

### Tarea 4: El cartel y el botón

**Archivos:**
- Modificar: `app/(app)/despacho/recepciones/RecepcionesClient.tsx`

- [ ] **Paso 1: El cartel**

Debajo de la línea `Planilla: {recepcion.sheets_pendiente}`, la misma forma:

```tsx
{recepcion.stock_error && (
  <div className="mt-1 text-xs text-red-700">Stock: {recepcion.stock_error}</div>
)}
```

Va dentro del `div.min-w-0` que ya está, que es lo que lo deja encogerse en un
teléfono de 375 px.

- [ ] **Paso 2: El botón**

Dentro del bloque `{!paso && recepcion.odoo_purchase_order_id && (…)}`, junto a
«Ver orden» y «Descargar», y **sólo si `recepcion.stock_error`**. Clase
`btn-secondary`. Rótulo «Reintentar stock», «Reintentando…» mientras corre.

Esto respeta la regla escrita en esa pantalla —**un solo botón por fila
mientras el camión se pesa**—: una recepción con `stock_error` ya está cerrada,
así que no le quita el lugar a nada.

- [ ] **Paso 3: El handler**

`reintentarStock(id)`, calcado de `cerrar()`: `setOcupado`, `llamar()` sobre
`/api/despacho/recepciones/${id}/stock` con `POST`, `setOcupado(null)`,
`router.refresh()`. Si el JSON trae `aviso`, va a `setAvisos`.

- [ ] **Paso 4: Verificar**

```bash
npm run tipos
node scripts/revisar-responsive.mjs
node scripts/revisar-exportaciones.mjs
```

Esperado: tipos PASS · responsive `ROMPE 0`. En exportaciones, **hoy da
`ROMPE 1 · MIRAR 0`** y el ROMPE es `lib/mantenimiento/altaDeOS.ts`, ajeno a
esto. Si aparece un ROMPE **nuevo** con el nombre de un archivo de esta rama,
hay que declararlo en el registro del script: `anotarYRecordar` llega a una
planilla a través de `exportarMovimiento`, así que la indirección cuenta.

- [ ] **Paso 5: Commit**

```bash
git add "app/(app)/despacho/recepciones/RecepcionesClient.tsx"
git commit -m "feat(despacho): la recepcion dice si el camion no entro al stock, y se reintenta ahi"
```

---

### Tarea 5: Sosa y Carbonella

**Archivos:**
- Crear: `scripts/declarar-carbonilleros-de-recepcion.mts`

Es DML y se aplica por PostgREST, no por migración.

- [ ] **Paso 1: El script, que primero mide**

`npx tsx --env-file=.env.local scripts/declarar-carbonilleros-de-recepcion.mts`
sin argumentos **sólo informa**: para cada fila de
`despacho_recepcion_proveedores`, si llega o no a un carbonillero activo, y por
cuál de las dos puertas. Con `--aplicar` escribe.

Lo que escribe, y nada más:

- **Sosa**: `update calidad_carbonilleros set proveedor_id = 'fd00deef-72ad-4c26-beb5-962abf61692d'`
  sobre la fila con `odoo_partner_id = 1120` y `codigo_planilla = '00008'`.
  Sólo si hoy tiene `proveedor_id` en null.
- **Carbonella**: alta en `calidad_carbonilleros` con
  `proveedor_id = '2af4426c-e619-4217-b7dc-d3e41265e7c8'`,
  `odoo_partner_id = 2625`, `empresa_id` el de Polcecal
  (`4e5899f4-505d-45eb-89ae-5d5f63128591`, el de los otros doce),
  `carbon = 'vegetal'`, `codigo_planilla = '00002'`,
  `nombre_planilla = 'CARBONELLA SRL (POLETTI)'`, `activo = true`.
  Sólo si no existe ya un carbonillero para ese proveedor.

El encabezado deja escrito que **el código y el tipo salen de la planilla, no
se inventan**: `Listado articulos GRAL` tiene `00002 CARBONELLA SRL (POLETTI)
… VEGETAL`, y que `00002` no lo usa ningún otro carbonillero del SdG.

- [ ] **Paso 2: Correr sin `--aplicar` y leer la salida**

Esperado: 8 de 10 llegan; SOSA y CARBONELLA no.

- [ ] **Paso 3: Correr con `--aplicar`**

- [ ] **Paso 4: Volver a correr sin `--aplicar`**

Esperado: **10 de 10 llegan.** Ése es el control, y es el que importa: si da 9,
algo de los dos no quedó.

- [ ] **Paso 5: Commit**

```bash
git add scripts/declarar-carbonilleros-de-recepcion.mts
git commit -m "feat(calidad): Sosa y Carbonella entran al stock por la recepcion"
```

---

### Tarea 6: Lo que hay que poder leer dentro de seis meses

**Archivos:**
- Modificar: `docs/CALIDAD.md`, `docs/DESPACHO.md`, `CLAUDE.md`
- Regenerar: `docs/API-MAPA.generado.md`

- [ ] **Paso 1: `docs/CALIDAD.md` y `docs/DESPACHO.md`**

Una sección `## El camión de la recepción entra al stock` que diga las cuatro
cosas que no se deducen del código: que el circuito existía desde el 16/09 y
**nunca había corrido** (0 recepciones al 02/12/2026); que desde el 13/10 el
cron no inserta, así que **no hay quien levante** un camión que no entró; que
desde el 02/12 la recepción es la **única entrada** de esos proveedores y por
eso la planilla dejó de ser el colchón; y que el código de Carbonella (`00002`)
salió de la planilla y no se inventó.

- [ ] **Paso 2: `CLAUDE.md`**

En la fila de Calidad de la tabla, el enlace al spec y al plan con las dos
trampas de una línea: **el cron no inserta desde el 13/10** y **el
anti-duplicado no cubre a una persona que tipea la fila a mano**.

- [ ] **Paso 3: El mapa de APIs**

```bash
npm run mapa-de-apis
```

Contra el árbol destino, no contra el disco.

- [ ] **Paso 4: Verificar todo**

```bash
npm test
npm run tipos
npm run build
node scripts/revisar-arbol-commiteado.mjs
```

- [ ] **Paso 5: Commit y push**

```bash
git add docs/CALIDAD.md docs/DESPACHO.md CLAUDE.md docs/API-MAPA.generado.md
git commit -m "docs(calidad): el camion de la recepcion entra al stock, y lo que no se deduce"
```
