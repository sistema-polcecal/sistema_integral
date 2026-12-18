# Filtro por estado de compra en Mis pedidos, y el reporte de lo trabado — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que en `/mis-pedidos` se pueda acotar la lista por el estado de compra de los pedidos que esperan a Compras, y bajar de ahí un `.xlsx` con resumen y detalle de lo que se está mirando.

**Architecture:** La regla de filtrado sale del componente a `lib/compras/filtroDeMisPedidos.ts`, sobre la interfaz estructural `Filtrable` que el componente ya se había inventado; la pantalla y la ruta nueva de exportación arman la consulta con esas mismas funciones. El armado de las dos hojas del Excel vive aparte, puro, en `lib/compras/reporteDeTrabados.ts`.

**Tech Stack:** Next.js 16 (App Router), Supabase (PostgREST desde el cliente y desde la ruta), `exceljs` vía `lib/core/xlsxExport.ts`, vitest.

**Spec:** [docs/superpowers/specs/2026-12-01-compras-filtro-por-estado-y-reporte-de-trabados-design.md](../specs/2026-12-01-compras-filtro-por-estado-y-reporte-de-trabados-design.md)

## Global Constraints

- Todo en **castellano**: nombres, comentarios, etiquetas de pantalla, encabezados del Excel y mensajes de commit.
- El conjunto lleva **siempre** `estado_compra in ("SIN_INICIAR","EN_COMPARATIVA","PARA_COMPRAR","APROBADO")` **y** `estado_aprobacion <> "DENEGADA"`. Sin el segundo, `SIN_INICIAR` cuenta 41 donde la franja cuenta 14.
- `EN_ESPERA`, `PEDIDO`, `RECIBIDO` y `DENEGADO` no entran nunca al filtro ni al reporte.
- Las etiquetas de estado salen de `COMPRA_LABELS` de `lib/compras/constants.ts`. No se escriben literales nuevos.
- Los cortes del semáforo son `DIAS_VERDE = 30` y `DIAS_AMARILLO = 90`, de `lib/compras/semaforo.ts`. No se redefinen.
- La ruta usa el **cliente de sesión** (`createClient` de `lib/supabase/server`), nunca el admin, y resuelve las áreas de la persona desde su sesión.
- PostgREST corta en 1000 filas sin avisar: la ruta lee con `traerTodo` de `lib/core/paginado.ts`.
- Ancho útil del teléfono: **343 px**. Los chips envuelven; nada de `grid-cols-N` sin breakpoint.
- Un `select()` va con la cadena **literal**, y los embeds ambiguos con su FK: `empresas!empresa_id(nombre)`, `proveedores!proveedor_id(nombre)`.
- El archivo se llama `pedidos-trabados.xlsx`.

## Review Focus

Cinco cosas que el diseño implica y que ningún paso exigiría por sí solo. Cada una tiene su test en la tarea que es dueña del código:

1. **Un `estado` inventado en la querystring** (alguien edita la URL, o un enlace viejo). Tiene que caer al conjunto de los cuatro, no colarse en un `.in()` ni tirar la ruta. → Tarea 1, `esEstadoQueEspera`; la ruta lo usa en la Tarea 3.
2. **`alcance=mios` de alguien sin áreas asignadas.** Son seis personas hoy. La respuesta correcta es un reporte vacío, no una consulta con un `.in()` de lista vacía cuyo comportamiento en PostgREST no está comprobado. → Tarea 3, corte antes de consultar.
3. **Una búsqueda con `%`, `,`, `(` o `)`.** El componente ya los reemplaza por espacio antes del `.or()`; la ruta reimplementaría el filtro y es justo donde se pierde esa limpieza. → Tarea 1, test sobre `conAlcanceYBusqueda`.
4. **Un pedido con la fecha adelantada**, que los hay: `diasEsperando` da negativo. Tiene que contarse en «hasta 30 días» y no quedar fuera de la grilla. → Tarea 2, test sobre `grillaDelResumen`.
5. **Cero filas.** La ruta es alcanzable por URL aunque el botón esté escondido: el libro tiene que salir con su encabezado y la grilla en cero, no romperse ni salir sin hojas. → Tarea 2, test sobre las dos hojas.

---

### Task 1: La regla del filtro, fuera del componente

**Files:**
- Create: `lib/compras/filtroDeMisPedidos.ts`
- Test: `lib/compras/filtroDeMisPedidos.test.ts`

**Interfaces:**
- Consumes: `ColorDelPedido`, `ESPERAN_A_COMPRAS`, `rangoDeColor` de `lib/compras/semaforo.ts`.
- Produces:
  ```ts
  export interface Filtrable { /* idéntica a la del componente, líneas 34-44 */ }
  export type EstadoQueEspera = "SIN_INICIAR" | "EN_COMPARATIVA" | "PARA_COMPRAR" | "APROBADO";
  export const ESTADOS_QUE_ESPERAN: readonly EstadoQueEspera[];
  export interface RecorteDeMisPedidos {
    alcance: "mios" | "todos";
    misAreas: string[];
    busqueda: string;
    color: ColorDelPedido | null;
    estado: EstadoQueEspera | null;
  }
  export function esEstadoQueEspera(v: string | null | undefined): v is EstadoQueEspera;
  export function conAlcanceYBusqueda(q: Filtrable, r: RecorteDeMisPedidos): Filtrable;
  export function conLoQueEspera(q: Filtrable, estado: EstadoQueEspera | null): Filtrable;
  export function conColor(q: Filtrable, color: ColorDelPedido, hoy: Date): Filtrable;
  export function conLoTrabado(q: Filtrable, r: RecorteDeMisPedidos, hoy: Date): Filtrable;
  export function conElRecorte(q: Filtrable, r: RecorteDeMisPedidos, hoy: Date): Filtrable;
  ```

**Qué cambia respecto del componente, y es lo único que cambia:** hoy `conColor` aplica el `.in()`, el `.neq()` **y** el rango de fechas, los tres juntos. Acá se parte en dos —`conLoQueEspera` pone el conjunto, `conColor` sólo el rango— porque el estado y el color tienen que poder aplicarse por separado para los conteos cruzados. `conLoTrabado` es alcance + búsqueda + conjunto + color; `conElRecorte` es lo que usa la lista de la pantalla: igual a `conLoTrabado` cuando hay color o estado, y sólo alcance + búsqueda cuando no hay ninguno.

- [ ] **Step 1: Escribir el test que falla**

El doble de `Filtrable` registra las llamadas y se devuelve a sí mismo, que es lo único que hace falta para afirmar qué filtro se armó:

```ts
function espia() {
  const llamadas: [string, unknown][] = [];
  const q = {
    in: (c: string, v: readonly (string | number)[]) => (llamadas.push(["in", [c, v]]), q),
    eq: (c: string, v: string | number) => (llamadas.push(["eq", [c, v]]), q),
    neq: (c: string, v: string | number) => (llamadas.push(["neq", [c, v]]), q),
    or: (f: string) => (llamadas.push(["or", f]), q),
    gte: (c: string, v: string) => (llamadas.push(["gte", [c, v]]), q),
    lt: (c: string, v: string) => (llamadas.push(["lt", [c, v]]), q),
    order: () => q, range: () => Promise.resolve({ data: [], count: 0, error: null }),
    then: undefined as never,
  } as unknown as Filtrable & { llamadas: typeof llamadas };
  return Object.assign(q, { llamadas });
}
```

Tests, con sus aserciones:

- `esEstadoQueEspera` acepta los cuatro y rechaza `"PEDIDO"`, `"EN_ESPERA"`, `"RECIBIDO"`, `"DENEGADO"`, `""`, `null`, `undefined` y `"sin_iniciar"` en minúscula.
- `conLoQueEspera(q, null)` emite `in("estado_compra", ESTADOS_QUE_ESPERAN)` y `neq("estado_aprobacion", "DENEGADA")`.
- `conLoQueEspera(q, "EN_COMPARATIVA")` emite `in("estado_compra", ["EN_COMPARATIVA"])` **y el mismo `neq`** — el `neq` no se pierde al elegir un estado.
- `conAlcanceYBusqueda` con `alcance: "todos"` no emite `in("area_id", …)`.
- `conAlcanceYBusqueda` con `alcance: "mios"` y `misAreas: ["a","b"]` emite `in("area_id", ["a","b"])`.
- `conAlcanceYBusqueda` con `busqueda: "123"` emite `eq("nro_ri", 123)` y ningún `or`.
- **(Review Focus 3)** `conAlcanceYBusqueda` con `busqueda: "bulon 50%, (x)"` emite un `or` cuyo texto **no contiene** `%`, `,`, `(` ni `)` fuera del `%` de los comodines — comprobado como: el texto empieza con `descripcion.ilike.%` y los caracteres del medio son los limpiados. Afirmar el string exacto que produce hoy el componente.
- `conColor(q, "rojo", hoy)` emite sólo `lt("fecha", …)` y ningún `in` ni `neq`.
- `conElRecorte` sin color ni estado **no** emite `in("estado_compra", …)`; con estado sí.

- [ ] **Step 2: Correr y verificar que falla**

Run: `npx vitest run lib/compras/filtroDeMisPedidos.test.ts`
Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Implementar `lib/compras/filtroDeMisPedidos.ts`**

Los cuerpos de `conAlcanceYBusqueda` y del rango de fechas se **mueven tal cual** desde `app/(app)/mis-pedidos/MisPedidosClient.tsx:213-248`, con sus comentarios: el `.lt()` en vez de `.lte()` y el porqué del `.in()` de nueve áreas ya están explicados ahí y no se reescriben. `ESTADOS_QUE_ESPERAN` se deriva de `ESPERAN_A_COMPRAS` y no se copia a mano.

- [ ] **Step 4: Correr y verificar que pasa**

Run: `npx vitest run lib/compras/filtroDeMisPedidos.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/filtroDeMisPedidos.ts lib/compras/filtroDeMisPedidos.test.ts
git commit -m "refactor(compras): la regla del filtro de Mis pedidos sale del componente"
```

---

### Task 2: Las dos hojas del reporte

**Files:**
- Create: `lib/compras/reporteDeTrabados.ts`
- Test: `lib/compras/reporteDeTrabados.test.ts`

**Interfaces:**
- Consumes: `EstadoQueEspera`, `ESTADOS_QUE_ESPERAN`, `RecorteDeMisPedidos` de la Tarea 1; `ColorDelPedido`, `colorDelPedido`, `diasEsperando` de `lib/compras/semaforo.ts`; `COMPRA_LABELS` de `lib/compras/constants.ts`.
- Produces:
  ```ts
  export interface FilaDeTrabado {
    nro_ri: number;
    fecha: string;
    estado_compra: EstadoQueEspera;
    descripcion: string | null;
    codigo: string | null;
    cantidad: number | null;
    solicitante_nombre: string | null;
    compras_areas: { nombre: string } | null;
    proveedores: { nombre: string } | null;
    empresas: { nombre: string } | null;
    /** ISO del último mensaje del hilo, o null. */
    ultimoMensaje: string | null;
  }
  export function grillaDelResumen(
    filas: FilaDeTrabado[], hoy: Date
  ): Record<EstadoQueEspera, Record<ColorDelPedido, number>>;
  export function hojaDelResumen(
    filas: FilaDeTrabado[], recorte: RecorteDeMisPedidos, nombreDeMisAreas: string, hoy: Date
  ): unknown[][];
  export function hojaDelDetalle(filas: FilaDeTrabado[], hoy: Date): unknown[][];
  ```

- [ ] **Step 1: Escribir los tests que fallan**

- `grillaDelResumen` con una fila por estado y una antigüedad conocida pone cada una en su celda, y todas las demás celdas en 0.
- **(Review Focus 4)** una fila con `fecha` un día **adelantada** —`diasEsperando` da −1— cuenta en `verde`, no se pierde: la suma de las doce celdas es igual a `filas.length`.
- **(Review Focus 5)** `grillaDelResumen([], hoy)` devuelve las doce celdas en 0; `hojaDelResumen([], …)` devuelve el encabezado y la grilla con sus totales en 0; `hojaDelDetalle([], hoy)` devuelve **sólo** la fila de encabezados.
- `hojaDelResumen` arranca con el título, y trae una línea por cada uno de: `Alcance`, `Búsqueda`, `Color`, `Estado`, `Generado`. Con `alcance: "mios"` la línea de alcance nombra `nombreDeMisAreas`; con `busqueda: ""`, `color: null` y `estado: null` esas tres líneas dicen `—`.
- `hojaDelResumen` mantiene la forma: **cuatro filas de estado y tres columnas de color** aunque el recorte deje una sola celda con número, más la fila y la columna de totales.
- La fila de totales de `hojaDelResumen` es la suma de su columna, y la columna `Total` la suma de su fila.
- `hojaDelDetalle` devuelve el encabezado exacto, en este orden: `N° RI`, `Fecha del pedido`, `Días esperando`, `Color`, `Estado`, `Área`, `Descripción`, `Código`, `Cantidad`, `Quién pidió`, `Proveedor`, `Empresa`, `Último mensaje`.
- `hojaDelDetalle` escribe la fecha en `d/m/aaaa`, el estado con la etiqueta de `COMPRA_LABELS` —`APROBADO` sale como `Compra aprobada`, no como `Aprobado`— y deja la celda vacía (`""`) donde el dato es null, incluido `Último mensaje`.
- `hojaDelDetalle` ordena de más viejo a más nuevo, y desempata por `nro_ri` descendente.

- [ ] **Step 2: Correr y verificar que falla**

Run: `npx vitest run lib/compras/reporteDeTrabados.test.ts`
Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Implementar `lib/compras/reporteDeTrabados.ts`**

Las tres son puras y no leen la base. El color de cada fila sale de `colorDelPedido(fila.fecha, hoy)` y los días de `diasEsperando(fila.fecha, hoy)` — los mismos que pintan el punto en la pantalla, no una cuenta nueva.

- [ ] **Step 4: Correr y verificar que pasa**

Run: `npx vitest run lib/compras/reporteDeTrabados.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/compras/reporteDeTrabados.ts lib/compras/reporteDeTrabados.test.ts
git commit -m "feat(compras): las dos hojas del reporte de pedidos trabados"
```

---

### Task 3: La ruta que baja el `.xlsx`

**Files:**
- Create: `app/api/compras/mis-pedidos/reporte/route.ts`

**Interfaces:**
- Consumes: todo lo de las Tareas 1 y 2; `xlsxMultiSheetResponse` de `lib/core/xlsxExport.ts`; `traerTodo` de `lib/core/paginado.ts`; `createClient` de `lib/supabase/server`.
- Produces: `GET /api/compras/mis-pedidos/reporte?alcance=&busqueda=&color=&estado=` → `.xlsx` de dos hojas, `Resumen` y `Detalle`.

- [ ] **Step 1: Implementar la ruta**

Sin test propio: es I/O contra PostgREST, que es lo que este repo no testea. Todo lo que decide ya está probado en las Tareas 1 y 2. Lo que la ruta hace, en orden:

1. Sesión: sin usuario, `redirect`/401 como el resto de las rutas del módulo.
2. Lee `alcance`, `busqueda`, `color`, `estado` de la querystring. **(Review Focus 1)** `estado` pasa por `esEstadoQueEspera`; cualquier otra cosa es `null`. `color` sólo vale `verde`/`amarillo`/`rojo`.
3. Resuelve `misAreas` leyendo `usuario_areas_compras` por el `user.id` de la sesión — **nunca de la querystring**.
4. **(Review Focus 2)** Si `alcance === "mios"` y `misAreas` quedó vacío: **no consulta**, y arma el libro con `filas = []`. Un `.in()` de lista vacía no está comprobado contra PostgREST y no es el lugar para averiguarlo.
5. Arma la consulta con `conLoTrabado(…, new Date())` —siempre `conLoTrabado` y nunca `conElRecorte`: el reporte es de trabados aunque la pantalla no tenga filtro puesto— sobre el `select()` **literal**:
   `"nro_ri, fecha, estado_compra, descripcion, codigo, cantidad, solicitante_nombre, compras_areas(nombre), empresas!empresa_id(nombre), proveedores!proveedor_id(nombre)"`.
6. Trae con `traerTodo`.
7. El último mensaje de cada pedido: `mensajes` por `entidad_tipo = "requerimiento"` e `in("entidad_id", …)` **de a lotes de 200**, como manda CLAUDE.md. Si esa consulta falla, `ultimoMensaje` queda en null y el reporte sale igual — es un agregado y no puede tumbar la descarga.
8. Devuelve `xlsxMultiSheetResponse("pedidos-trabados.xlsx", [{ name: "Resumen", rows: … }, { name: "Detalle", rows: …, anchos: … }])`.

- [ ] **Step 2: Comprobar que compila y que el árbol resuelve**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Comprobar a mano contra la base**

Correr un script de lectura en el scratchpad que use `conLoTrabado` con `alcance: "todos"` y sin color ni estado, y contar las filas.
Expected: **127** — el mismo número que la suma de los tres chips de la franja. Si no da, el filtro quedó escrito dos veces.

- [ ] **Step 4: Commit**

```bash
git add "app/api/compras/mis-pedidos/reporte/route.ts"
git commit -m "feat(compras): la ruta que baja el reporte de pedidos trabados"
```

---

### Task 4: Los chips, los conteos cruzados y el botón

**Files:**
- Modify: `app/(app)/mis-pedidos/MisPedidosClient.tsx`

**Interfaces:**
- Consumes: todo lo exportado por la Tarea 1, y la ruta de la Tarea 3.
- Produces: nada que consuma otra tarea.

- [ ] **Step 1: Sacar el filtro del componente**

Borrar `interface Filtrable` (líneas 34-44) y las funciones locales `conAlcanceYBusqueda` y `conColor` (líneas 213-248), e importarlas de `lib/compras/filtroDeMisPedidos`. La lista pasa a armarse con `conElRecorte`.

- [ ] **Step 2: Correr la suite y el tipado**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS y sin errores — todavía no cambió ningún comportamiento.

- [ ] **Step 3: Commit del refactor, antes de agregar nada**

```bash
git add "app/(app)/mis-pedidos/MisPedidosClient.tsx"
git commit -m "refactor(compras): Mis pedidos arma su consulta con el filtro compartido"
```

- [ ] **Step 4: El estado como filtro**

`const [estado, setEstado] = useState<EstadoQueEspera | null>(null)`. Entra al `recorte` que se le pasa a `conElRecorte`, y a las dependencias de `cargar` y de `contar`.

El orden por antigüedad pasa a depender de **color o estado**, no sólo de color: hoy la línea 299 elige el orden con `color ?`; pasa a `color || estado ?`. Los dos `.order()` y sus comentarios no se tocan.

`estado` entra además al `colorPrevio`-equivalente que resetea la página: un estado nuevo vuelve a la página 0. **No** entra al bloque de las líneas 180-192 que suelta el color al cambiar alcance o búsqueda — el estado se conserva, y el porqué va en un comentario ahí mismo: un color es una propiedad del conjunto y queda viejo; «en comparativa» es una propiedad del pedido.

- [ ] **Step 5: Los siete conteos**

`contar` pasa de tres a siete, en el mismo `Promise.all`, todos con `select("id", { count: "exact", head: true })`:

- los tres de color se arman con `conColor(conLoQueEspera(conAlcanceYBusqueda(q, recorte), estado), c, hoy)` — o sea **con el estado elegido aplicado**;
- los cuatro de estado con `conLoQueEspera(conAlcanceYBusqueda(q, recorte), e)` y, si hay color, `conColor(…, color, hoy)` — **con el color aplicado**.

Ninguno se aplica a sí mismo. La regla de que un conteo que falló no es cero —el `throw` de la línea 334— vale igual para los cuatro nuevos.

- [ ] **Step 6: Los chips en pantalla**

Debajo de la fila de los tres colores, dentro del mismo bloque `{conteos && …}`, una fila con rótulo `Estado:` y un botón por estado reusando `ChipDelSemaforo`. Etiqueta: `COMPRA_LABELS[e].label`. Volver a tocar el chip activo lo apaga. La fila lleva `flex flex-wrap` — cuatro chips no entran en 343 px en una sola línea.

`ChipDelSemaforo` pide un `color: ColorDelPedido` para el punto. Para estos chips **no hay punto de semáforo**: agregarle una prop opcional `punto?: boolean` que por defecto es `true` es el cambio más chico; con `punto={false}` no se renderiza el `<span>` del círculo.

- [ ] **Step 7: El botón de descarga**

Dentro del mismo bloque de los conteos, un `<a href={…} download>` como las otras descargas del sistema (`app/(app)/rrhh/ausencias/AusenciasClient.tsx:68` es el patrón). La querystring lleva `alcance`, `busqueda`, `color` y `estado`.

Aparece sólo si la suma de los cuatro conteos de estado es mayor que cero.

- [ ] **Step 8: Verificar**

Run: `npx vitest run && npx tsc --noEmit && node scripts/revisar-responsive.mjs`
Expected: PASS, sin errores, y `revisar-responsive` en ROMPE 0.

Y a mano contra la base: que los cuatro conteos de estado sumen lo mismo que los tres de color. Si no dan iguales, el filtro se escribió dos veces.

- [ ] **Step 9: Commit**

```bash
git add "app/(app)/mis-pedidos/MisPedidosClient.tsx"
git commit -m "feat(compras): filtrar Mis pedidos por estado y bajar el reporte de lo trabado"
```

---

### Task 5: Dejarlo escrito

**Files:**
- Modify: `docs/COMPRAS.md`
- Modify: `CLAUDE.md`

- [ ] **Step 1: La sección en `docs/COMPRAS.md`**

Una sección `## Filtrar por estado y el reporte de lo trabado` con las tres cosas que no se deducen del código: que el conjunto lleva siempre el `neq("estado_aprobacion","DENEGADA")` y que sin él `SIN_INICIAR` cuenta 41 en vez de 14; que cada dimensión de chips cuenta **sin aplicarse a sí misma**, y por qué; y que el reporte **no excluye** los pedidos que ya llegaron al pañol —hoy son 0 de 127— porque un Excel que no suma lo mismo que los chips es peor que la columna que falta.

- [ ] **Step 2: El renglón en `CLAUDE.md`**

En la fila de Compras de la tabla, con enlace al spec y a este plan, siguiendo el formato de las entradas que ya están.

- [ ] **Step 3: La verificación entera, con el dev server parado**

Run: `npm test`, `npx tsc --noEmit`, `npm run build`, `node scripts/revisar-arbol-commiteado.mjs HEAD`
Expected: suite en verde, sin errores de tipos, build limpio y todos los imports resueltos.

`revisar-exportaciones` no aplica —no se escribe ninguna planilla de Google— y hoy sale con su `ROMPE 1` de `altaDeOS.ts`, que es viejo y ajeno a esta rama.

- [ ] **Step 4: Commit**

```bash
git add docs/COMPRAS.md CLAUDE.md
git commit -m "docs(compras): el filtro por estado y el reporte de trabados, con lo que no se deduce del codigo"
```
