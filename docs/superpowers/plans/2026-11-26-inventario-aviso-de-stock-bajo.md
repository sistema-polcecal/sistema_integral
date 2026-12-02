# Aviso de stock bajo al cargar un movimiento — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que al registrar una salida o un ajuste en el pañol, si el stock queda
bajo el mínimo, el sistema lo diga en el momento y ofrezca cargar el
requerimiento con el formulario ya completo, como pedido del área Almacén.

**Architecture:** La regla vive en una función pura de `lib/inventario/` —como
`avisoDeStockNegativo`, su hermana— y la calcula **la ruta**, con el
`stock_resultante` real que devolvió el RPC y el RI abierto que el cliente no
tiene. La pantalla sólo dibuja lo que la ruta le manda: un cartel con
`useConfirm()` cuando hay algo que decidir, y texto en la tarjeta de
«Registrado» cuando no. El formulario de RI es `NuevoRequerimientoModal`, el
mismo que ya montan el stock y el catálogo.

**Tech Stack:** Next.js 16 (App Router), Supabase/PostgREST, React, Vitest.

**Spec:** [docs/superpowers/specs/2026-11-26-inventario-aviso-de-stock-bajo-al-cargar-un-movimiento-design.md](../specs/2026-11-26-inventario-aviso-de-stock-bajo-al-cargar-un-movimiento-design.md)

## Global Constraints

- Todo en **castellano**: nombres, comentarios, textos de pantalla y mensajes de
  commit. Conventional commits (`feat(inventario): …`).
- El corte es **estricto**: `stockResultante < stockSeguridad`. Es exactamente
  `faltante > 0`, la columna generada de `inventario_articulos`. Nunca `<=`.
- Sólo `tipo` **`salida`** y **`ajuste`**. `entrada` no avisa nunca.
- `stockSeguridad <= 0` no avisa nunca.
- **No bloquea.** El movimiento ya quedó registrado antes de que esto corra.
- Puede haber otra sesión en este árbol: **nunca `git add -A`**, se agregan los
  archivos por nombre.
- Un desplegable se escribe `<Select>`, no `<select>`. Una grilla de 3 columnas
  lleva breakpoint (`grid-cols-1 sm:grid-cols-3`). Un ancho al lado de `.input`
  va en un `div` que lo envuelva.

## Review Focus

Cinco entradas que el spec implica y que, si se implementan al revés, no las
atrapa nada. Cada una tiene su test en la Tarea 1:

1. **`stockResultante` exactamente igual a `stockSeguridad`** → NO avisa. Es el
   corte estricto, y es el que más fácil se escribe al revés.
2. **`stockResultante` negativo** → sí avisa, además del aviso de stock
   negativo que ya existe. Son dos cosas distintas y las dos tienen que verse.
3. **`descripcion` en null** → el cartel no puede decir «null quedó en 2».
4. **Un ajuste que sube el stock pero lo deja bajo el mínimo** → avisa igual. El
   aviso mira dónde quedó, no hacia dónde se movió.
5. **La consulta de pedidos falló** (`errorPedidos`) → avisa, pero **sin
   cartel y sin ofrecer pedir**: no se propone un pedido que no se pudo
   comprobar que no sea duplicado.

---

## Task 1: La regla, pura

**Files:**
- Modify: `lib/inventario/reponer.ts` (extraer `haceCuanto()`)
- Modify: `lib/inventario/movimiento.ts` (agregar `avisoDeStockBajo()`)
- Test: `lib/inventario/movimiento.test.ts`

**Interfaces:**
- Consumes: `RiAbierto` y `AvisoDePedido` de `lib/inventario/reponer.ts`;
  `TipoMovimiento` de `lib/inventario/movimiento.ts`.
- Produces:
  ```ts
  // lib/inventario/reponer.ts
  export function haceCuanto(dias: number): string;   // 0 → "hoy", 1 → "hace 1 día", 55 → "hace 55 días"

  // lib/inventario/movimiento.ts
  export interface AvisoDeStockBajo {
    /** Lo que dice la tarjeta de «Registrado». Siempre hay texto cuando hay aviso. */
    texto: string;
    /** El cartel que tapa, o `null` cuando no hay nada que decidir. */
    cartel: AvisoDePedido | null;
  }
  export function avisoDeStockBajo(datos: {
    tipo: TipoMovimiento;
    descripcion: string | null | undefined;
    stockResultante: number;
    stockSeguridad: number;
    /** El pedido en curso, o `null` si no tiene. */
    riAbierto: RiAbierto | null;
    /** Por qué no se pudo comprobar si ya está pedido. Si viene, no hay cartel. */
    errorPedidos?: string | null;
  }): AvisoDeStockBajo | null;
  ```

- [ ] **Step 1: Extraer `haceCuanto()` en `lib/inventario/reponer.ts`**

Hoy esa frase está escrita adentro de `avisoDePedidoAbierto`. Se saca a una
función exportada y `avisoDePedidoAbierto` pasa a llamarla. El comportamiento no
cambia: los tests que ya existen de `avisoDePedidoAbierto` tienen que seguir
pasando sin tocarlos.

- [ ] **Step 2: Correr los tests de `reponer` para verificar que no cambió nada**

Run: `npx vitest run lib/inventario/reponer.test.ts`
Expected: PASS, sin tests modificados.

- [ ] **Step 3: Escribir los tests que fallan en `lib/inventario/movimiento.test.ts`**

```ts
const bajo = {
  tipo: "salida" as const,
  descripcion: 'BULON 1/2 - 2"',
  stockResultante: 2,
  stockSeguridad: 10,
  riAbierto: null,
};

describe("el aviso de que el stock quedo bajo el minimo", () => {
  it("sin pedido en curso ofrece pedirlo", () => {
    const a = avisoDeStockBajo(bajo)!;
    expect(a.cartel).not.toBeNull();
    expect(a.cartel!.confirmText).toBe("Pedirlo");
    expect(a.cartel!.cancelText).toBe("Ahora no");
    expect(a.cartel!.message).toContain('BULON 1/2 - 2"');
    expect(a.cartel!.message).toContain("2");
    expect(a.cartel!.message).toContain("10");
    expect(a.texto).toContain("10");
  });

  // El corte es `faltante > 0`, que es estricto. Con `<=` el formulario
  // llamaria "bajo" a algo que /inventario/stock muestra como normal.
  it("justo en el minimo no avisa", () => {
    expect(avisoDeStockBajo({ ...bajo, stockResultante: 10 })).toBeNull();
  });

  it("arriba del minimo no avisa", () => {
    expect(avisoDeStockBajo({ ...bajo, stockResultante: 11 })).toBeNull();
  });

  // 395 de 1.213 articulos tienen el minimo en 0: sin minimo no hay contra
  // que comparar, e inventar un corte seria adivinar.
  it("sin minimo cargado no avisa", () => {
    expect(avisoDeStockBajo({ ...bajo, stockSeguridad: 0 })).toBeNull();
  });

  it("una entrada no avisa nunca", () => {
    expect(avisoDeStockBajo({ ...bajo, tipo: "entrada" })).toBeNull();
  });

  // Mira donde quedo, no hacia donde se movio.
  it("un ajuste que sube el stock pero lo deja bajo el minimo avisa igual", () => {
    expect(avisoDeStockBajo({ ...bajo, tipo: "ajuste" })).not.toBeNull();
  });

  // Son dos cosas distintas: una dice "falta reponerlo" y la otra "hay un
  // error de carga". Las dos tienen que verse.
  it("con el stock negativo avisa igual", () => {
    expect(avisoDeStockBajo({ ...bajo, stockResultante: -3 })).not.toBeNull();
  });

  it("sin descripcion no dice null", () => {
    const a = avisoDeStockBajo({ ...bajo, descripcion: null })!;
    expect(a.cartel!.message).not.toContain("null");
    expect(a.cartel!.message).not.toContain("undefined");
  });

  // Mas de la mitad de los casos medidos. No hay nada que decidir: el pedido
  // ya esta hecho, asi que no interrumpe.
  it("con un pedido en curso no abre cartel y lo dice en el texto", () => {
    const a = avisoDeStockBajo({
      ...bajo,
      riAbierto: { id: "r-1", nro_ri: 1847, diasDelRi: 55, cuantosAbiertos: 1 },
    })!;
    expect(a.cartel).toBeNull();
    expect(a.texto).toContain("1847");
    expect(a.texto).toContain("hace 55 días");
  });

  it("un pedido de hoy lo dice sin inventar un dia", () => {
    const a = avisoDeStockBajo({
      ...bajo,
      riAbierto: { id: "r-1", nro_ri: 1847, diasDelRi: 0, cuantosAbiertos: 1 },
    })!;
    expect(a.texto).toContain("hoy");
  });

  // No se propone un pedido que no se pudo comprobar que no sea duplicado.
  it("si no se pudo comprobar si ya esta pedido, avisa pero no ofrece pedir", () => {
    const a = avisoDeStockBajo({ ...bajo, errorPedidos: "timeout" })!;
    expect(a.cartel).toBeNull();
    expect(a.texto).toContain("no se pudo comprobar");
  });
});
```

Agregar `avisoDeStockBajo` al `import` que ya encabeza el archivo.

- [ ] **Step 4: Correr los tests para verificar que fallan**

Run: `npx vitest run lib/inventario/movimiento.test.ts`
Expected: FAIL — `avisoDeStockBajo is not a function`.

- [ ] **Step 5: Implementar `avisoDeStockBajo()` en `lib/inventario/movimiento.ts`**

Va al lado de `avisoDeStockNegativo`, con el docstring que explique las tres
decisiones: el corte estricto porque es `faltante > 0`, que el caso ya-pedido no
interrumpe porque no hay nada que decidir, y que un fallo de la consulta no
propone un pedido. Importa `haceCuanto`, `type RiAbierto` y `type AvisoDePedido`
de `./reponer`.

El orden de los tres casos: primero los cortes que devuelven `null`, después
`errorPedidos`, después `riAbierto`, y el cartel al final.

- [ ] **Step 6: Correr los tests para verificar que pasan**

Run: `npx vitest run lib/inventario/movimiento.test.ts lib/inventario/reponer.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add lib/inventario/movimiento.ts lib/inventario/movimiento.test.ts lib/inventario/reponer.ts
git commit -m "feat(inventario): la regla de cuando el stock quedo bajo el minimo"
```

---

## Task 2: La ruta lo calcula y lo devuelve

**Files:**
- Modify: `app/api/inventario/movimientos/route.ts`

**Interfaces:**
- Consumes: `avisoDeStockBajo()` de la Tarea 1; `pedidosAbiertosPorCodigo()`,
  `riAbiertoDe()`, `type RequerimientoConCodigo` de `lib/inventario/reponer.ts`;
  `hoyEnArgentina()` de `lib/core/fechas.ts`.
- Produces: el POST devuelve un campo más, al lado de `stock_negativo`:
  ```ts
  stock_bajo: AvisoDeStockBajo | null
  ```

- [ ] **Step 1: Ampliar la consulta del artículo**

La ruta ya consulta `inventario_articulos` por `descripcion` para armar la fila
de la planilla. Se le agrega `stock_seguridad` a ese mismo `select`: no es una
consulta nueva.

- [ ] **Step 2: Buscar el RI abierto de ese código**

Después del espejo y antes del `return`, y **sólo si** `tipo` no es `entrada` y
`stock_seguridad > 0` — si no va a haber aviso, no se consulta.

Con el cliente de la sesión (no el admin), `.eq("codigo", mov.codigo)` sobre
`compras_requerimientos`, trayendo `id, nro_ri, codigo, fecha,
estado_aprobacion, estado_compra`. Es un código, no cincuenta: sin `traerTodo()`
y sin `.in()`, por lo mismo que lo razona `app/api/inventario/articulos/route.ts`.

Un error **no voltea la respuesta**: el movimiento ya se registró. Se guarda el
mensaje y se le pasa a `avisoDeStockBajo` como `errorPedidos`, que es lo que
hace que no se ofrezca pedir.

Para el `RiAbierto` se usan `pedidosAbiertosPorCodigo(…, hoyEnArgentina())` y
`riAbiertoDe()` — la misma definición de «abierto» que las otras dos pantallas,
no una nueva.

- [ ] **Step 3: Agregar `stock_bajo` al JSON de la respuesta**

Al lado de `stock_negativo`, con un comentario que diga lo mismo que éste: que
el número sale del RPC y no del que el navegador tenía cargado.

- [ ] **Step 4: Verificar que el árbol compila**

Run: `npx tsc --noEmit`
Expected: sin errores en `app/api/inventario/movimientos/route.ts`.
(Si muere por memoria: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`.)

- [ ] **Step 5: Correr la suite entera**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add app/api/inventario/movimientos/route.ts
git commit -m "feat(inventario): el movimiento contesta si el stock quedo bajo"
```

---

## Task 3: La pantalla avisa y abre el pedido

**Files:**
- Modify: `app/(app)/inventario/movimientos/nuevo/page.tsx`
- Modify: `app/(app)/inventario/movimientos/nuevo/NuevoMovimientoClient.tsx`

**Interfaces:**
- Consumes: `stock_bajo` de la Tarea 2; `useConfirm()` de
  `components/ConfirmProvider`; `NuevoRequerimientoModal` y
  `type ValoresIniciales` de
  `app/(app)/compras/requerimientos/NuevoRequerimientoModal`;
  `altaDeReposicion()` de `lib/inventario/reponer`.
- Produces: nada que use otra tarea.

- [ ] **Step 1: La página carga los catálogos de Compras y resuelve los dos ids**

En `page.tsx`, sumar al `Promise.all` que ya está:
`compras_areas` (`activo`, orden `orden`), `empresas` (orden `nombre`) y
`compras_ubicaciones` (`activo`, orden `orden`) — las mismas tres consultas que
ya hace `app/(app)/inventario/stock/page.tsx`.

De ahí salen, **por igualdad exacta de nombre**, `areaAlmacenId` (`"Almacén"`) y
`ubicacionPanolId` (`"Pañol"`). Si alguno no aparece va `""` y la persona lo
elige a mano: es la misma regla de todo el sistema —enlazar al que se le parece
es peor que dejar vacío—, y acá el campo es obligatorio, así que un vacío se ve.

Los cinco valores viajan como props nuevas al cliente.

- [ ] **Step 2: El cliente guarda lo que contestó la ruta**

En `guardar()`, `setHecho(...)` suma un campo `bajo: body.stock_bajo ?? null`.
El tipo de `hecho` crece con él.

- [ ] **Step 3: El cartel, después de registrar**

Al final de `guardar()`, si `body.stock_bajo?.cartel` y
`await confirmar(body.stock_bajo.cartel)`, se abre el modal con:

```ts
setPidiendo({
  ...altaDeReposicion({
    ...articulo,
    // El stock de verdad, el que devolvió el RPC: el detalle dice
    // "Había N de un mínimo de M" y N tiene que ser el de ahora.
    stock_actual: body.stock_resultante,
  }),
  areaId: areaAlmacenId || undefined,
  ubicacionId: ubicacionPanolId || undefined,
});
```

`setPidiendo` es un estado nuevo, `useState<ValoresIniciales | null>(null)`.

El `await confirmar(...)` va **después** de que el movimiento ya quedó guardado y
`hecho` ya está puesto: si alguien cierra el cartel, lo registrado sigue
registrado y la tarjeta ya lo dice.

- [ ] **Step 4: El texto en la tarjeta de «Registrado»**

Dentro del bloque `{hecho && (…)}`, `hecho.bajo.texto` se muestra siempre que
haya aviso —también cuando la persona dijo «Ahora no»—, y la tarjeta pasa a
ámbar: la condición que hoy dice `hecho.aviso || hecho.negativo` suma
`|| hecho.bajo`.

- [ ] **Step 5: El modal**

Al final del componente, igual que en `StockClient.tsx`:

```tsx
{pidiendo && (
  <NuevoRequerimientoModal
    areas={areas} empresas={empresas} ubicaciones={ubicaciones}
    inicial={pidiendo}
    onClose={() => setPidiendo(null)}
    onSaved={() => { setPidiendo(null); setPedido("El pedido se cargó."); }}
  />
)}
```

`pedido` es un `useState<string>("")` que se dibuja como un cartel verde arriba
del formulario y se limpia al registrar el movimiento siguiente.

- [ ] **Step 6: Verificar que compila y que la suite pasa**

Run: `npx tsc --noEmit && npm test`
Expected: PASS

- [ ] **Step 7: Correr los dos escáneres que miran lo que los tests no ven**

Run: `node scripts/revisar-responsive.mjs && node scripts/revisar-exportaciones.mjs`
Expected: ROMPE 0 en los dos. (`revisar-exportaciones` no debería cambiar: esta
tarea no escribe ninguna planilla.)

- [ ] **Step 8: Commit**

```bash
git add "app/(app)/inventario/movimientos/nuevo/page.tsx" "app/(app)/inventario/movimientos/nuevo/NuevoMovimientoClient.tsx"
git commit -m "feat(inventario): al quedar bajo el minimo, ofrecer el pedido en el momento"
```

---

## Cierre

- [ ] **Verificación final**

Run: `npm run build && node scripts/revisar-arbol-commiteado.mjs`
Expected: build verde y el árbol commiteado resuelve todos sus imports.
(`next build` con `npm run dev` levantado deja la app en 500: parar el dev
server antes.)

- [ ] **Anotar en `CLAUDE.md`, en la fila de Inventario de la tabla de módulos**,
  el enlace al spec y las dos cosas que no se deducen del código: que **estar
  bajo el mínimo es el estado normal de este pañol** —516 de 1.213 artículos—, y
  que por eso el corte es `faltante > 0` estricto **y además sin RI abierto**,
  que es lo que lo baja de ~5 avisos por día a ~2; y que **el caso ya-pedido no
  interrumpe a propósito**, porque es más de la mitad de los casos y no hay nada
  que decidir.
