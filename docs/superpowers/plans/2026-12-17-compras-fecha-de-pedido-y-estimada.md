# La fecha de pedido se escribe sola, y la estimada se pide — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `fecha_pedido` se escriba sola por las dos puertas por las que un RI llega a PEDIDO, que la fecha estimada de recepción se pueda omitir con justificación y cargar después, y que `/mis-pedidos` muestre los pedidos que todavía no llegaron con su propio reloj.

**Architecture:** Nada de esto estrena pantalla ni ruta. La sincronización se suma al cálculo de transiciones que ya dispara las órdenes de Odoo; los tres campos nuevos entran por el `PATCH` del requerimiento, que ya exporta al libro de seguimiento y ya tiene cola; y el filtro nuevo de `/mis-pedidos` es una tercera dimensión en `filtroDeMisPedidos.ts`, al lado de las dos que ya existen. La lógica que decide va a `lib/` con tests, como siempre en este repo.

**Tech Stack:** Next.js 16 App Router, Supabase/PostgREST, vitest, TypeScript.

**Spec:** [docs/superpowers/specs/2026-12-17-compras-fecha-de-pedido-y-estimada-design.md](../specs/2026-12-17-compras-fecha-de-pedido-y-estimada-design.md)

## Global Constraints

- **Todo en castellano**: nombres, comentarios, textos de pantalla y mensajes de commit.
- **La migración la corre una persona.** Un agente escribe el archivo y puede aplicar DML por PostgREST, pero **no puede correr DDL**. La Tarea 1 deja la migración escrita y avisa; **la rama no se mergea a `main` hasta que el usuario confirme que la corrió**, porque el deploy es automático y nombrar una columna que no existe rompe lo que ya anda.
- **Nunca `git add -A`.** Puede haber otra sesión en el mismo árbol: se agregan los archivos tocados, por nombre.
- Un desplegable se escribe `<Select>`, nunca `<select>` nativo.
- Una grilla de tres columnas lleva breakpoint (`grid-cols-1 sm:grid-cols-3`). El ancho útil del teléfono es 343 px.
- **No poner una utilidad de ancho al lado de `.input`**: esa clase está fuera de capa y su `width: 100%` gana. El ancho va en un `div` que envuelva al campo.
- Las cadenas de `select()` van **literales**, no armadas en una variable, o se pierde la inferencia de tipos de Supabase.
- Commits convencionales en castellano (`feat(compras): …`). El cuerpo explica **por qué**. Terminan con `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.
- `npx vitest run` para los tests, `npx tsc --noEmit` para los tipos, `npx next build --webpack` para el build (Turbopack no corre dentro de un worktree).

## Review Focus

Cinco cosas que el spec implica y que ningún test de tarea ejercitaría solo. Cada una queda enganchada a la tarea dueña del código. Las tres primeras con un test de vitest; la cuarta con una medición contra la base, porque es una invariante de datos y no de una función; y la quinta sólo con una condición escrita en el código, **porque en este repo las pantallas no tienen tests** — es la más débil de las cinco y conviene mirarla a ojo antes de mergear.

1. **Un RI que entra a PEDIDO por segunda vez** (volvió a comparativa y se pidió de nuevo) **ya tiene `fecha_pedido`**: la sincronización no la pisa, igual que no la pisa la ruta. Pisarla diría que se pidió hoy algo que se pidió en septiembre. → Tarea 1.
2. **Un motivo de omisión que son sólo espacios** (`"   "`) pasa cualquier `Boolean()` y deja la puerta abierta con una justificación vacía — que es peor que ninguna, porque la bandeja lo cuenta como resuelto. → Tarea 3.
3. **Un pedido cuya fecha estimada es hoy**: tiene que ser «en fecha» y no «atrasado». El borde de un reloj es lo primero que se mira cuando alguien dice que el número está mal. → Tarea 4.
4. **Los tres conteos del reloj suman el total del filtro**, igual que los cuatro chips de estado suman 127. Si no suman, hay pedidos que no caen en ningún color y la franja miente. → Tarea 4.
5. **El botón del reporte con un filtro de entrega puesto** bajaría lo trabado en Compras mientras la pantalla muestra pedidos al proveedor: dos conjuntos distintos, el mismo botón. → Tarea 5.

---

### Task 1: La migración, y la fecha de pedido desde la sincronización

**Files:**
- Create: `supabase/migrations/<timestamp>_compras_observaciones_y_motivo_de_la_fecha_estimada.sql` (el nombre lo genera `npm run migracion`)
- Modify: `lib/compras/ordenesDesdeLaPlanilla.ts` (función nueva, al lado de `lasQuePasaronAPedido`)
- Modify: `lib/compras/sheets.ts` — el `select` de `previo` (~línea 798) y la fila del `upsert` (~línea 868)
- Modify: `lib/compras/types.ts` — dos campos en `RequerimientoConRelaciones`
- Test: `lib/compras/ordenesDesdeLaPlanilla.test.ts`

**Interfaces:**
- Consumes: `lasQuePasaronAPedido(escritas, previas)` y el tipo `EstadoCompra`, los dos ya en `ordenesDesdeLaPlanilla.ts`.
- Produces: `fechaDePedidoDeLaFila(estadoNuevo: unknown, estadoPrevio: EstadoCompra | null | undefined, fechaPedidoGuardada: string | null | undefined, hoy: string): string | null`. Devuelve `hoy` sólo cuando corresponde estrenar la fecha; `null` quiere decir «no escribir nada», que **no** es lo mismo que escribir `null`.
- Produces: las columnas `observaciones_compra` y `fecha_estimada_omitida_motivo`, ambas `text | null`, que consumen las tareas 3 y 5.

- [ ] **Step 1: Escribir el test que falla**

En `lib/compras/ordenesDesdeLaPlanilla.test.ts`:

```ts
describe("fechaDePedidoDeLaFila", () => {
  it("estrena la fecha cuando el RI entra a PEDIDO", () => {
    expect(fechaDePedidoDeLaFila("PEDIDO", "APROBADO", null, "2026-12-17")).toBe("2026-12-17");
  });

  it("no escribe nada si ya estaba en PEDIDO", () => {
    expect(fechaDePedidoDeLaFila("PEDIDO", "PEDIDO", null, "2026-12-17")).toBeNull();
  });

  it("no escribe nada si la fila no va a PEDIDO", () => {
    expect(fechaDePedidoDeLaFila("EN_COMPARATIVA", "SIN_INICIAR", null, "2026-12-17")).toBeNull();
  });

  // Review Focus 1: el RI que vuelve a pedirse. Pisarla diría que se pidió hoy
  // algo que se pidió en septiembre.
  it("no pisa la fecha de pedido que ya tenía", () => {
    expect(fechaDePedidoDeLaFila("PEDIDO", "EN_COMPARATIVA", "2026-09-04", "2026-12-17")).toBeNull();
  });

  it("estrena la fecha cuando el estado previo no existe (RI nuevo que entra ya en PEDIDO)", () => {
    expect(fechaDePedidoDeLaFila("PEDIDO", undefined, null, "2026-12-17")).toBe("2026-12-17");
  });
});
```

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/compras/ordenesDesdeLaPlanilla.test.ts`
Expected: FAIL — `fechaDePedidoDeLaFila is not a function`.

- [ ] **Step 3: Implementar `fechaDePedidoDeLaFila` en `lib/compras/ordenesDesdeLaPlanilla.ts`**

Va pegada a `lasQuePasaronAPedido` porque es la misma pregunta —«¿pasó a PEDIDO en esta corrida?»— con una condición más. El comentario tiene que decir las dos cosas que no se deducen: que **es el día en que el SdG se enteró y no el día del pedido** (la planilla no tiene esa columna), y que **no pisa** lo que ya había, que es la misma regla que aplica la ruta con `!actual.fecha_pedido`.

- [ ] **Step 4: Correr el test y ver que pasa**

Run: `npx vitest run lib/compras/ordenesDesdeLaPlanilla.test.ts`
Expected: PASS.

- [ ] **Step 5: Enganchar la función en la sincronización**

En `lib/compras/sheets.ts`:
- Importar `hoyEnArgentina` de `@/lib/core/fechas` (hoy no está importada en este archivo) y `fechaDePedidoDeLaFila` de `./ordenesDesdeLaPlanilla`, que ya se importa para `lasQuePasaronAPedido`.
- Agregar `fecha_pedido` a la cadena literal del `select` que arma `previo` (hoy trae `nro_ri, editado_en_app, estado_aprobacion, estado_compra, …`). Sin esa columna la guarda del Step 3 no puede saber si ya había fecha.
- En el cuerpo del `for`, al lado de `const yaHabia = previo.get(...)`, calcular la fecha una sola vez; y en el `aEscribir.push({...})`, después de `...fusion`, agregarla sólo cuando corresponde:

```ts
const fechaDePedido = fechaDePedidoDeLaFila(
  fusion.estado_compra, yaHabia?.estado_compra, yaHabia?.fecha_pedido, hoyEnArgentina()
);
// …
...(fechaDePedido ? { fecha_pedido: fechaDePedido } : {}),
```

El spread condicional y no una clave con `null`: `fecha_pedido` **no está hoy en el payload del upsert**, y mandarla en `null` borraría la fecha de los RI que ya la tengan.

- [ ] **Step 6: Escribir la migración**

Run: `npm run migracion "compras observaciones y motivo de la fecha estimada"`

Contenido del archivo:

```sql
alter table public.compras_requerimientos
  add column if not exists observaciones_compra text,
  add column if not exists fecha_estimada_omitida_motivo text;
```

El encabezado del archivo explica, como el resto de las migraciones del repo: que son dos columnas y no una porque «sin fecha porque nadie la cargó» y «sin fecha, y acá está el motivo» tienen que poder distinguirse; y que **no lleva constraint** que obligue a tener una de las dos, porque hay ~390 filas que hoy no tienen ninguna y una restricción las dejaría sin poder actualizarse por ningún camino. La puerta la pone el modal, no la base.

- [ ] **Step 7: Agregar los dos campos al tipo**

En `lib/compras/types.ts`, sobre `RequerimientoConRelaciones`:

```ts
observaciones_compra: string | null;
fecha_estimada_omitida_motivo: string | null;
```

- [ ] **Step 8: Verificar tipos y tests**

Run: `npx tsc --noEmit && npx vitest run lib/compras/`
Expected: 0 errores de tipos, todos los tests de `lib/compras` en verde.

- [ ] **Step 9: Commit**

```bash
git add lib/compras/ordenesDesdeLaPlanilla.ts lib/compras/ordenesDesdeLaPlanilla.test.ts lib/compras/sheets.ts lib/compras/types.ts supabase/migrations/
git commit -m "$(cat <<'EOF'
feat(compras): la fecha de pedido se escribe sola también desde la planilla

`fecha_pedido` estaba vacía en los 2.386 requerimientos del sistema. La ruta
que la escribe existe desde el 19/08 y nunca disparó: los 413 que están en
PEDIDO entraron por la planilla, 413 de 413, y el estado lo escribe la
sincronización. Es el mismo agujero que en octubre dejó sin crear las órdenes
de Odoo, y se tapa en el mismo lugar — el cálculo de transiciones que ya
existe.

No pisa la fecha que ya había, igual que la ruta: un RI que vuelve a pedirse
no dice que se pidió hoy. Y es el día en que el SdG se enteró, no el día del
pedido: la planilla no tiene esa columna.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 10: Decirle al usuario que la migración lo espera**

Nombrar el archivo generado y que las tareas 3 y 5 escriben esas columnas, así que **la rama no se mergea a `main` hasta que la corra**. Seguir con las tareas 2, 3 y 4 mientras tanto: ninguna necesita que esté aplicada para implementarse ni para que sus tests pasen.

---

### Task 2: El backfill de los que ya tienen orden en Odoo

**Files:**
- Create: `scripts/fecha-de-pedido-desde-la-orden.mts`
- Modify: `lib/compras/ordenesDesdeLaPlanilla.ts` (una función más)
- Test: `lib/compras/ordenesDesdeLaPlanilla.test.ts`

**Interfaces:**
- Produces: `fechaDePedidoDeLasOrdenes(ordenes: { created_at: string }[]): string | null` — la fecha, en `YYYY-MM-DD`, de la **primera** orden creada para ese RI. `null` si no hay ninguna.

- [ ] **Step 1: Escribir el test que falla**

```ts
describe("fechaDePedidoDeLasOrdenes", () => {
  it("devuelve el día de la orden, sin la hora", () => {
    expect(fechaDePedidoDeLasOrdenes([{ created_at: "2026-10-09T14:23:11.004Z" }]))
      .toBe("2026-10-09");
  });

  // Un RI que pagan las dos empresas genera una orden en cada contabilidad, y
  // se crean en el mismo request con segundos de diferencia. La primera es la
  // que marca cuándo se pidió.
  it("con dos órdenes toma la primera", () => {
    expect(fechaDePedidoDeLasOrdenes([
      { created_at: "2026-11-20T10:05:00Z" },
      { created_at: "2026-11-20T10:04:58Z" },
    ])).toBe("2026-11-20");
  });

  it("devuelve null si no hay órdenes", () => {
    expect(fechaDePedidoDeLasOrdenes([])).toBeNull();
  });
});
```

- [ ] **Step 2: Correr el test y ver que falla**

Run: `npx vitest run lib/compras/ordenesDesdeLaPlanilla.test.ts`
Expected: FAIL — `fechaDePedidoDeLasOrdenes is not a function`.

- [ ] **Step 3: Implementar `fechaDePedidoDeLasOrdenes`**

El comentario dice de dónde sale la fecha y por qué no se lee Odoo: el SdG crea la orden con `date_order: fechaParaOdoo(contexto.ahora)` y escribe la fila de `compras_odoo_ordenes` en el mismo request, así que `created_at` **es** ese `date_order`. Leer Odoo para esto sería una llamada de red para traer un número que ya está en la base.

- [ ] **Step 4: Correr el test y ver que pasa**

Run: `npx vitest run lib/compras/ordenesDesdeLaPlanilla.test.ts`
Expected: PASS.

- [ ] **Step 5: Escribir el script**

`scripts/fecha-de-pedido-desde-la-orden.mts`, con `ENV_PATH` para leer `.env.local` (nunca `source`: rompe el JSON de Google y el error imprime la clave privada). Hace, en este orden:

1. Trae los RI con `estado_compra = PEDIDO` y `fecha_pedido is null`.
2. Trae sus filas de `compras_odoo_ordenes` **en lotes de 100 ids**, porque un `.in()` con muchos ids arma una URL que PostgREST rechaza con un 400 sin decir por qué.
3. Para cada uno con orden, calcula la fecha con `fechaDePedidoDeLasOrdenes`.
4. **Imprime lo que va a hacer y pide `--aplicar` para hacerlo.** Sin la bandera no escribe nada. Es DML sobre producción y el repo ya tiene el precedente de los 177 pedidos de Odoo: una escritura masiva no puede ser el resultado de correr un script sin leer.
5. Con `--aplicar`, actualiza de a uno y vuelve a imprimir cuántos escribió.

El encabezado del archivo lleva la trampa medida: si alguien apretó la puesta al día masiva de `/compras/odoo/pendientes`, esas órdenes llevan la fecha del botón y no la del pedido, y **desde acá no se puede distinguir**. El script escribe el día en que se creó la orden y no pretende otra cosa.

- [ ] **Step 6: Correr el script en seco y leer la salida**

Run: `npx tsx scripts/fecha-de-pedido-desde-la-orden.mts`
Expected: lista los candidatos y no escribe nada. El número tiene que ser **23** (medido el 17/12/2026); si da muy distinto, mirar antes de aplicar — la población se mueve con cada sincronización, pero un salto grande quiere decir otra cosa.

- [ ] **Step 7: Aplicar y comprobar**

Run: `npx tsx scripts/fecha-de-pedido-desde-la-orden.mts --aplicar`
Expected: escribe los que listó. Después, comprobar contra la base que **los RI en PEDIDO con `fecha_pedido` son exactamente los que tienen fila en `compras_odoo_ordenes`**. Si hay alguno de más, el backfill se salió de su conjunto.

- [ ] **Step 8: Commit**

```bash
git add scripts/fecha-de-pedido-desde-la-orden.mts lib/compras/ordenesDesdeLaPlanilla.ts lib/compras/ordenesDesdeLaPlanilla.test.ts
git commit -m "$(cat <<'EOF'
feat(compras): los pedidos que ya tienen orden en Odoo estrenan su fecha

De los 413 en PEDIDO, 23 tienen orden de compra y por lo tanto tienen con qué
contestar sin preguntarle a nadie. Los otros 390 quedan sin fecha y ordenados
por antigüedad: no se les inventa una.

La fecha sale de `compras_odoo_ordenes.created_at` y no de Odoo. El SdG crea
la orden con `date_order` = ahora y escribe la fila local en el mismo request,
así que son el mismo instante. Medido: las 23 se crearon entre 0 y 43 días
después del requerimiento, mediana 7, todas después del 06/10 — o sea todas
las creó la sincronización en el momento de la transición.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: La fecha estimada se puede omitir, y los tres campos entran por las dos puertas

**Files:**
- Modify: `lib/compras/registrarElPedido.ts` — `faltaLaFechaEstimada`
- Modify: `lib/compras/registrarElPedido.test.ts`
- Modify: `app/api/compras/requerimientos/[id]/route.ts` — `CAMPOS_COMPRA` (~línea 60) y la llamada a `faltaLaFechaEstimada` (~línea 375)
- Modify: `app/(app)/compras/requerimientos/ModalAvanzar.tsx`
- Modify: `app/(app)/compras/seguimiento/FormularioRecepcion.tsx`

**Interfaces:**
- Consumes: las dos columnas de la Tarea 1.
- Produces: `faltaLaFechaEstimada({ estadoActual, nuevoEstado, fechaEstimada, motivoOmision, vuelveDeLaEspera })` — mismo nombre y mismas claves que hoy, más `motivoOmision: string | null | undefined`.

- [ ] **Step 1: Escribir los tests que fallan**

En `lib/compras/registrarElPedido.test.ts`, agregados a los que ya hay:

```ts
it("deja pasar sin fecha si hay un motivo escrito", () => {
  expect(faltaLaFechaEstimada({
    estadoActual: "APROBADO", nuevoEstado: "PEDIDO",
    fechaEstimada: null, motivoOmision: "El proveedor no confirma fecha",
  })).toBe(false);
});

it("sigue frenando cuando no hay ni fecha ni motivo", () => {
  expect(faltaLaFechaEstimada({
    estadoActual: "APROBADO", nuevoEstado: "PEDIDO",
    fechaEstimada: null, motivoOmision: null,
  })).toBe(true);
});

// Review Focus 2: un motivo de sólo espacios pasa cualquier `Boolean()` y deja
// la puerta abierta con una justificación vacía — que es peor que ninguna,
// porque la bandeja lo cuenta como resuelto.
it("un motivo de sólo espacios no es un motivo", () => {
  expect(faltaLaFechaEstimada({
    estadoActual: "APROBADO", nuevoEstado: "PEDIDO",
    fechaEstimada: null, motivoOmision: "   ",
  })).toBe(true);
});

it("con fecha no pide motivo", () => {
  expect(faltaLaFechaEstimada({
    estadoActual: "APROBADO", nuevoEstado: "PEDIDO",
    fechaEstimada: "2027-01-15", motivoOmision: null,
  })).toBe(false);
});
```

- [ ] **Step 2: Correr los tests y ver que fallan**

Run: `npx vitest run lib/compras/registrarElPedido.test.ts`
Expected: FAIL — el caso del motivo escrito devuelve `true` (hoy sólo mira la fecha).

- [ ] **Step 3: Cambiar `faltaLaFechaEstimada`**

La última línea pasa de `return !fechaEstimada;` a «falta si no hay fecha **y** no hay motivo con texto». Las tres guardas de arriba —`nuevoEstado !== "PEDIDO"`, `estadoActual === "PEDIDO"`, `vuelveDeLaEspera`— **no se tocan**: siguen valiendo por los motivos que su comentario ya explica.

El comentario del archivo suma por qué el motivo es texto libre y no una lista: de las 413 en PEDIDO, seis tienen fecha y ninguna tiene un motivo escrito en ningún lado, así que armar cinco opciones sería adivinar cuáles son los casos y la que falte se contesta con «Otro».

- [ ] **Step 4: Correr los tests y ver que pasan**

Run: `npx vitest run lib/compras/registrarElPedido.test.ts`
Expected: PASS, todos.

- [ ] **Step 5: Pasarle el motivo a la ruta**

En `app/api/compras/requerimientos/[id]/route.ts`:
- Agregar `"observaciones_compra"` y `"fecha_estimada_omitida_motivo"` a `CAMPOS_COMPRA`. Van ahí y no en `CAMPOS_ALTA` porque las decide quien compra, igual que el resto del seguimiento.
- En la llamada a `faltaLaFechaEstimada`, pasar `motivoOmision` con el mismo patrón que ya usa `fechaEstimada`: lo que viene en `cambios` si está la clave, y si no lo que tiene `actual`.
- El mensaje del 409 pasa a nombrar la salida: `"Antes de avanzar hay que cargar para cuándo se espera que llegue, o escribir por qué no hay fecha."`

No hay que tocar la exportación: `exportarSeguimiento(id)` se llama sin condición en cada `PATCH`, así que la fecha estimada que entre por cualquiera de las dos puertas ya sale al libro.

- [ ] **Step 6: Los tres campos en el modal**

En `ModalAvanzar.tsx`, en la rama que no es comparativa:
- Un `<textarea>` **Observaciones** (`observaciones_compra`), opcional, con la ayuda «Lo que el proveedor dijo sobre la entrega. Lo ve quien lo pidió.»
- Un `<textarea>` **Por qué no hay fecha** (`fecha_estimada_omitida_motivo`), que **aparece sólo cuando la fecha estimada está vacía**. Pedirlo siempre lo convierte en un campo que se ignora.
- `listo` pasa a `Boolean(proveedorId && costoIva && (fechaEstimada || motivo.trim()))` — la misma regla que el servidor. El `.trim()` no es cosmético: es el Review Focus 2 por el lado del botón.
- El texto «La fecha de pedido se registra sola con la de hoy» se queda, y suma que también la registra la sincronización cuando el estado llega por la planilla.
- Los dos campos van en el `confirmar()`, mandando `null` cuando están vacíos.

El ancho de los `<textarea>` no lleva utilidad al lado si usan `.input`: va en un `div` que los envuelva.

- [ ] **Step 7: Los dos campos en el formulario del seguimiento**

En `FormularioRecepcion.tsx` —que es la bandeja: la solapa PEDIDO de `/compras/seguimiento`— agregar a `campos` y al cuerpo del `PATCH`:
- `fecha_estimada_recepcion` (`<input type="date">`), que hoy no está y es lo que permite cargarla después sin mover el estado.
- `observaciones_compra` (`<textarea>`).
- `fecha_estimada_omitida_motivo` (`<textarea>`), visible sólo sin fecha estimada, igual que en el modal.

No hay que tocar nada más: este formulario ya escribe por el `PATCH` del requerimiento, que ya exporta. Y `faltaLaFechaEstimada` devuelve `false` cuando `estadoActual === "PEDIDO"`, así que guardar acá no puede tropezar con el 409.

- [ ] **Step 8: Verificar**

Run: `npx tsc --noEmit && npx vitest run lib/compras/ && node scripts/revisar-responsive.mjs`
Expected: 0 errores de tipos; tests de `lib/compras` en verde; `revisar-responsive` con **ROMPE 0 · APRETADO 0** y el MIRAR preexistente de `calidad/ensayos/reporte` como único resultado.

- [ ] **Step 9: Commit**

```bash
git add lib/compras/registrarElPedido.ts lib/compras/registrarElPedido.test.ts "app/api/compras/requerimientos/[id]/route.ts" "app/(app)/compras/requerimientos/ModalAvanzar.tsx" "app/(app)/compras/seguimiento/FormularioRecepcion.tsx"
git commit -m "$(cat <<'EOF'
feat(compras): la fecha estimada se puede omitir con justificación, y cargar después

El modal la exigía desde octubre y nunca corrió una sola vez: de las 1.557
fechas estimadas que hay, 1.546 son de RI ya recibidos y entraron importadas
del libro de seguimiento. Exigir un dato que a veces no existe es cómo una
pantalla se esquiva, no cómo se llena.

Ahora o va la fecha o va el motivo, nunca las dos vacías, y el motivo es texto
libre: no hay datos para armar una lista de opciones, y la que falte se
contesta con «Otro». Un motivo de sólo espacios no cuenta, en el botón y en el
servidor.

Y se puede cargar después desde la solapa PEDIDO del seguimiento, que escribe
por el mismo PATCH y por lo tanto exporta al libro igual que el modal.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: El reloj de la entrega y su filtro

**Files:**
- Create: `lib/compras/relojDelPedido.ts`
- Create: `lib/compras/relojDelPedido.test.ts`
- Modify: `lib/compras/filtroDeMisPedidos.ts`
- Modify: `lib/compras/filtroDeMisPedidos.test.ts`

**Interfaces:**
- Produces, de `relojDelPedido.ts`:
  - `type EstadoDeLaEntrega = "sin_fecha" | "en_fecha" | "atrasado"`
  - `const ESTADOS_DE_LA_ENTREGA: readonly EstadoDeLaEntrega[]` — en ese orden
  - `estadoDeLaEntrega(fechaEstimada: string | null, hoy: Date): EstadoDeLaEntrega`
  - `ETIQUETA_DE_LA_ENTREGA: Record<EstadoDeLaEntrega, string>` → `"sin fecha"`, `"en fecha"`, `"atrasado"`
  - `COLOR_DE_LA_ENTREGA: Record<EstadoDeLaEntrega, "gris" | ColorDelPedido>` → `"gris"`, `"verde"`, `"rojo"`

  **No lleva un `esEstadoDeLaEntrega`.** El `esEstadoQueEspera` que existe en `filtroDeMisPedidos.ts` está ahí porque la ruta del reporte recibe el estado por querystring y lo escribe quien quiera; acá no hay ninguna ruta que reciba la entrega, así que una guarda de tipo no protegería nada y sería una exportación muerta.
- Produces, de `filtroDeMisPedidos.ts`: `conLoPedido(q: Filtrable, entrega: EstadoDeLaEntrega, hoy: Date): Filtrable`, y `entrega: EstadoDeLaEntrega | null` dentro de `RecorteDeMisPedidos`.
- `Filtrable` suma `is(columna: string, valor: null): Filtrable`.

- [ ] **Step 1: Escribir los tests del reloj**

En `lib/compras/relojDelPedido.test.ts`:

```ts
const HOY = new Date("2026-12-17T00:00:00Z");

describe("estadoDeLaEntrega", () => {
  it("sin fecha cargada es su propio estado, no verde", () => {
    expect(estadoDeLaEntrega(null, HOY)).toBe("sin_fecha");
  });

  it("una fecha futura está en fecha", () => {
    expect(estadoDeLaEntrega("2027-01-15", HOY)).toBe("en_fecha");
  });

  it("una fecha pasada está atrasada", () => {
    expect(estadoDeLaEntrega("2026-11-04", HOY)).toBe("atrasado");
  });

  // Review Focus 3: el borde. Lo prometido para hoy todavía puede llegar hoy.
  it("la fecha de hoy está en fecha y no atrasada", () => {
    expect(estadoDeLaEntrega("2026-12-17", HOY)).toBe("en_fecha");
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `npx vitest run lib/compras/relojDelPedido.test.ts`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Escribir `lib/compras/relojDelPedido.ts`**

El encabezado dice las dos cosas que no se deducen leyéndolo:

- **Por qué no hay ámbar.** En el semáforo de lo trabado el ámbar es el tramo de 30 a 90 días, un degradé de espera. Acá hay un límite duro: o la fecha prometida pasó o no pasó. Un ámbar pediría inventar un corte —«llega en menos de una semana»— sin un dato detrás, que es lo que el CRM ya tiene anotado como supuesto sin medir.
- **Por qué gris no es verde.** «No sabemos cuándo llega» es un estado propio, y es hoy el de 407 de 413.

Y una diferencia con `semaforo.ts` que conviene no copiar mal: **`fecha_estimada_recepcion` es un `date`, no un `timestamptz`**. No hace falta el truco de `hastaExclusivo` que allá evita que un pedido de hoy a las 13:00 se caiga de los tres colores.

- [ ] **Step 4: Correr y ver que pasa**

Run: `npx vitest run lib/compras/relojDelPedido.test.ts`
Expected: PASS.

- [ ] **Step 5: Escribir los tests del filtro**

En `lib/compras/filtroDeMisPedidos.test.ts`, con el mismo `espia()` que ya usan los demás:

```ts
it("lo pedido sin fecha se filtra por el nulo", () => {
  const e = espia();
  conLoPedido(e, "sin_fecha", HOY);
  expect(metodos(e)).toEqual([
    ["eq", ["estado_compra", "PEDIDO"]],
    ["neq", ["estado_aprobacion", "DENEGADA"]],
    ["is", ["fecha_estimada_recepcion", null]],
  ]);
});

it("lo que está en fecha compara desde hoy, inclusive", () => {
  const e = espia();
  conLoPedido(e, "en_fecha", HOY);
  expect(metodos(e)).toContainEqual(["gte", ["fecha_estimada_recepcion", "2026-12-17"]]);
});

it("lo atrasado compara antes de hoy", () => {
  const e = espia();
  conLoPedido(e, "atrasado", HOY);
  expect(metodos(e)).toContainEqual(["lt", ["fecha_estimada_recepcion", "2026-12-17"]]);
});

// Un pedido que gerencia denegó no está esperando llegar, aunque su
// `estado_compra` siga diciendo PEDIDO. Es la misma regla que `conLoQueEspera`.
it("descarta siempre las denegadas", () => {
  for (const s of ESTADOS_DE_LA_ENTREGA) {
    const e = espia();
    conLoPedido(e, s, HOY);
    expect(metodos(e)).toContainEqual(["neq", ["estado_aprobacion", "DENEGADA"]]);
  }
});

it("el recorte con entrega puesta usa lo pedido y no lo trabado", () => {
  const e = espia();
  conElRecorte(e, { alcance: "todos", misAreas: [], busqueda: "", color: null, estado: null, entrega: "atrasado" }, HOY);
  expect(metodos(e)).toContainEqual(["eq", ["estado_compra", "PEDIDO"]]);
  expect(metodos(e).some(([m, a]) => m === "in" && a[0] === "estado_compra")).toBe(false);
});
```

- [ ] **Step 6: Correr y ver que falla**

Run: `npx vitest run lib/compras/filtroDeMisPedidos.test.ts`
Expected: FAIL — `conLoPedido is not a function`.

- [ ] **Step 7: Implementar en `lib/compras/filtroDeMisPedidos.ts`**

- `Filtrable` suma `is(columna: string, valor: null): Filtrable`.
- `RecorteDeMisPedidos` suma `entrega: EstadoDeLaEntrega | null`.
- `conLoPedido` aplica `.eq("estado_compra", "PEDIDO").neq("estado_aprobacion", "DENEGADA")` y después la condición del estado de entrega.
- `conElRecorte` atiende la entrega **primero**: si está puesta, es `conLoPedido(conAlcanceYBusqueda(...))` y nunca `conLoTrabado`. El comentario dice por qué son excluyentes: son dos poblaciones distintas —lo que espera a Compras y lo que espera al proveedor— y cruzarlas devuelve vacío siempre.

- [ ] **Step 8: Correr y ver que pasa**

Run: `npx vitest run lib/compras/`
Expected: PASS, todos.

- [ ] **Step 9: Comprobar contra la base que los tres suman**

Review Focus 4. Con un script temporal en el scratchpad, contar con `conLoPedido` los tres estados de entrega sobre `alcance: "todos"` sin búsqueda, y el total de PEDIDO no denegados.

Expected: `sin_fecha + en_fecha + atrasado` = el total. Si no suman, hay pedidos que no caen en ningún color y la franja miente. Borrar el script después.

- [ ] **Step 10: Commit**

```bash
git add lib/compras/relojDelPedido.ts lib/compras/relojDelPedido.test.ts lib/compras/filtroDeMisPedidos.ts lib/compras/filtroDeMisPedidos.test.ts
git commit -m "$(cat <<'EOF'
feat(compras): el reloj de lo pedido, que es otro y no el mismo con otros cortes

Un pedido que espera a Compras y uno que espera al proveedor no se miden
igual. El primero lleva días esperando y eso es un degradé; el segundo tiene
una fecha prometida que pasó o no pasó, y eso es un límite duro.

Por eso tres estados y no cuatro: no hay ámbar, porque inventarlo pediría un
corte sin un dato detrás. Y gris no es verde: «no sabemos cuándo llega» es su
propio estado, y hoy es el de 407 de 413.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: La pantalla y el documento

**Files:**
- Modify: `app/(app)/mis-pedidos/MisPedidosClient.tsx`
- Modify: `docs/COMPRAS.md`
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: todo lo de las tareas 1 a 4.

- [ ] **Step 1: El estado y los conteos**

En `MisPedidosClient.tsx`:
- `const [entrega, setEntrega] = useState<EstadoDeLaEntrega | null>(null)`.
- `recorte` suma `entrega`.
- `conteos` pasa de `{porColor, porEstado}` a `{porColor, porEstado, porEntrega}`, con `porEntrega: Record<EstadoDeLaEntrega, number>`. Los tres se cuentan sobre `conAlcanceYBusqueda` y **no** cruzados con color ni estado: ahí no hay segunda dimensión con la que cruzar.
- `delSemaforo` suma `entrega`, para que elegir un chip del reloj también vuelva a la página 1.
- Elegir un chip del reloj **suelta color y estado**, y elegir color o estado **suelta la entrega**. Son dos poblaciones excluyentes: dejar los dos puestos devuelve una lista vacía que parece un error del sistema.
- `cargar` y `contar` suman `entrega` a sus dependencias.
- El orden de la lista con `entrega` puesta es por `fecha_estimada_recepcion` ascendente con `nro_ri` descendente de desempate — lo más atrasado arriba, que es por lo que se mira esta franja. Con `sin_fecha` esa columna es toda nula, así que ahí manda el desempate.

- [ ] **Step 2: La franja del reloj**

Una tercera fila de chips, debajo de la de estado, con el rótulo `Pedidos que no llegaron:` y los tres de `ESTADOS_DE_LA_ENTREGA`, usando `ChipDelSemaforo` con punto. Para eso:
- El prop `color` de `ChipDelSemaforo` pasa a `ColorDelPedido | "gris"`.
- El mapa `COLORES` suma `gris: "#94a3b8"`.

`flex-wrap` sí o sí: tres chips con su rótulo no entran en los 343 px de un teléfono en una línea.

- [ ] **Step 3: Esconder el botón del reporte cuando hay filtro de entrega**

Review Focus 5. El reporte es de **lo trabado en Compras**; con un chip del reloj puesto la pantalla muestra pedidos al proveedor, que es otro conjunto. Un botón que dice «Bajar el reporte (29)» y baja otras 29 filas es peor que no tenerlo.

La condición pasa de `totalTrabado > 0` a `!entrega && totalTrabado > 0`.

- [ ] **Step 4: Los campos en el renglón**

En cada pedido en `PEDIDO`, mostrar:
- la fecha estimada, o `sin fecha` cuando no hay, con el color de `COLOR_DE_LA_ENTREGA`;
- el motivo de omisión cuando no hay fecha —es la respuesta de verdad a «¿cuándo llega?»—;
- las observaciones de Compras cuando las hay.

Los tres sólo en `PEDIDO`: en un RI que todavía no se pidió no dicen nada y ensucian la lista.

- [ ] **Step 5: Verificar la pantalla**

Run: `npx tsc --noEmit && npx vitest run && node scripts/revisar-responsive.mjs && node scripts/revisar-exportaciones.mjs`
Expected: 0 errores de tipos; toda la suite en verde; `revisar-responsive` ROMPE 0 · APRETADO 0 y sólo el MIRAR preexistente de `calidad/ensayos/reporte`; `revisar-exportaciones` con el **ROMPE 1 de `lib/mantenimiento/altaDeOS.ts`, que es anterior a esta rama y ajeno a ella** — si aparece un segundo ROMPE, es de acá.

- [ ] **Step 6: El build y el árbol**

Run: `npx next build --webpack && node scripts/revisar-arbol-commiteado.mjs HEAD`
Expected: compila; todos los imports del árbol de git resuelven.

- [ ] **Step 7: Escribir el documento**

En `docs/COMPRAS.md`, una sección `## La fecha de pedido y la fecha estimada (17/12/2026)` con las tres cosas que no se deducen del código, copiadas del spec:
1. la fecha de pedido es el día en que el SdG se enteró, no el día del pedido;
2. `fecha_estimada_recepcion` **se exporta** (columna I del libro SEGUIMIENTO DE COMPRA) y por eso las dos puertas pasan por el `PATCH`, mientras que las dos columnas nuevas no tienen columna allá y no deben ganar una;
3. el backfill no se puede repetir con efecto: escribe donde está en null, así que una fecha cargada a mano le gana.

Y las dos que van a verse raras y están bien: que 390 pedidos queden sin fecha a propósito, y que no haya ámbar.

En `CLAUDE.md`, un renglón al final de la fila de Compras de la tabla, con el mismo formato que los otros: la fecha, el link a la sección, al spec y al plan, y las tres cosas en una línea.

- [ ] **Step 8: Commit**

```bash
git add "app/(app)/mis-pedidos/MisPedidosClient.tsx" docs/COMPRAS.md CLAUDE.md docs/superpowers/specs/2026-12-17-compras-fecha-de-pedido-y-estimada-design.md docs/superpowers/plans/2026-12-17-compras-fecha-de-pedido-y-estimada.md
git commit -m "$(cat <<'EOF'
feat(compras): mis pedidos muestra lo que se pidió y todavía no llegó

Va aparte de los cuatro chips de lo trabado y no como un quinto, porque esos
cuatro tienen una cosa en común —todos esperan a Compras— y por eso sus
números cierran contra el total. PEDIDO espera al proveedor: meterlo ahí rompe
las dos cosas.

Elegir un chip del reloj suelta color y estado, y al revés: son dos
poblaciones excluyentes y dejar los dos puestos devuelve una lista vacía que
parece un error. Y el botón del reporte desaparece con el reloj puesto: baja
lo trabado en Compras, que con ese filtro no es lo que está en pantalla.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
EOF
)"
```

---

## Lo que este plan deja afuera, a propósito

- **No hay reporte de lo pedido.** El `.xlsx` que existe es de lo trabado en Compras. Agregarle una hoja de pedidos mezclaría dos conjuntos en un archivo; hacerle uno propio es otra tarea y nadie la pidió.
- **No se tocan los 10 de 413 que ya entraron al pañol diciendo PEDIDO.** Es otro problema, con su propia medición.
- **No sale ningún aviso ni push.** Un pedido atrasado cumple dos de las tres condiciones de `avisoAlInstante.ts` y con 407 sin fecha el primer día sería ruido.
- **No cambia quién puede marcar PEDIDO.** Sigue siendo `puedeEditar` de Compras.
