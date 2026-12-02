# Ver y bajar la orden desde la Recepción del material — plan

> **Para quien lo ejecute:** los pasos van con checkbox (`- [ ]`) para poder
> tacharlos. Es un cambio chico: tres tareas.

**Goal:** que desde la fila de una recepción ya cerrada se pueda ver e imprimir
el PDF oficial de su orden de compra de Odoo, sin entrar a Odoo.

**Architecture:** una ruta `GET` nueva que reusa `pdfDeLaOrden()` y resuelve el
id de la orden leyéndolo de la fila, más dos botones en la pantalla de la
balanza que piden el mismo archivo por `fetch` y deciden qué hacer con el blob.

**Tech Stack:** Next.js 16 (App Router, Route Handler), Supabase, el cliente
JSON-RPC de Odoo que ya está en `lib/odoo/`.

**Spec:** [docs/superpowers/specs/2026-12-01-despacho-ver-y-bajar-la-orden-design.md](../specs/2026-12-01-despacho-ver-y-bajar-la-orden-design.md)

## Global Constraints

- Todo en **castellano**: nombres, comentarios, mensajes de pantalla y de commit.
- `maxDuration = 60` en la ruta: Odoo tardó **8,2 s** en renderizar la `P02619`.
- Un desplegable se escribe `<Select>` — acá no hay ninguno, pero la regla vale.
- Contra un `.btn-*` o `.card`, `disabled:cursor-not-allowed` y `text-*` **no se
  aplican** (están fuera de capa). Para deshabilitar va `opacity`, que sí pasa.
- Una grilla de tres columnas lleva breakpoint (`grid-cols-1 sm:grid-cols-3`).
- Nada de `git add -A`: se agregan por nombre los archivos tocados.

## Review Focus

Lo que la spec implica y ningún test de este repo puede ejercitar, porque las
rutas y las pantallas no tienen tests:

1. **Una recepción sin orden.** Existe de verdad: cerrada, con `odoo_error` y
   sin `odoo_purchase_order_id`. La ruta tiene que contestar 404 con texto, no
   reventar; la pantalla no tiene que mostrar los botones.
2. **Odoo caído o con las credenciales mal.** Tiene que volver el texto de Odoo
   sin traducir y verse en la pantalla donde se apretó, no una pestaña en blanco.
3. **El doble clic.** Ocho segundos es mucho: el botón se deshabilita mientras
   corre o se piden dos PDFs.
4. **La pestaña bloqueada.** Si se abre después del `await`, el navegador la
   frena y el usuario no ve nada ni entiende por qué.
5. **El nombre con acentos.** `Orden de compra - P02619.pdf` viaja en
   `filename*=UTF-8''…` percent-encoded; leerlo mal deja el archivo como
   `descarga.pdf` o peor.

Las 1 y 5 quedan cubiertas abajo —la 5 con test, la 1 por construcción—; las
otras tres se comprueban a mano en el navegador al final, que es lo que este
repo puede hacer.

---

### Tarea 1: el nombre del archivo, sacado de la cabecera

Hoy esa lectura es un regex escrito a mano adentro de `OrdenEnOdoo.tsx`. Se saca
al archivo que escribe esa misma cabecera, que es donde se puede probar.

**Files:**
- Modify: `lib/core/descarga.ts`
- Modify: `app/(app)/compras/requerimientos/[id]/OrdenEnOdoo.tsx` (la función `bajarPdf`)
- Test: `lib/core/descarga.test.ts`

**Interfaces:**
- Produces: `nombreDeLaCabecera(cabecera: string | null): string | null`

- [ ] **Paso 1: escribir el test que falla**

```ts
describe("nombreDeLaCabecera", () => {
  it("lee el filename* percent-encoded, que es el que trae los acentos", () => {
    expect(
      nombreDeLaCabecera(
        `attachment; filename="Orden de compra - P02619.pdf"; filename*=UTF-8''Orden%20de%20compra%20-%20P02619.pdf`
      )
    ).toBe("Orden de compra - P02619.pdf");
  });

  it("devuelve los acentos que el filename= de respaldo perdió", () => {
    expect(nombreDeLaCabecera(cabeceraDeDescarga("Solicitud de cotización - P02429.pdf")))
      .toBe("Solicitud de cotización - P02429.pdf");
  });

  it("cae al filename= común cuando no hay filename*", () => {
    expect(nombreDeLaCabecera(`attachment; filename="orden.pdf"`)).toBe("orden.pdf");
  });

  it("null cuando no hay cabecera o no hay nombre adentro", () => {
    expect(nombreDeLaCabecera(null)).toBeNull();
    expect(nombreDeLaCabecera("attachment")).toBeNull();
  });
});
```

- [ ] **Paso 2: correrlo y ver que falla**

Run: `npx vitest run lib/core/descarga.test.ts`
Esperado: FALLA con "nombreDeLaCabecera is not a function".

- [ ] **Paso 3: implementar `nombreDeLaCabecera` en `lib/core/descarga.ts`**

Prefiere `filename*=UTF-8''…` y lo pasa por `decodeURIComponent`; si no está,
usa el `filename="…"` común. El docstring dice por qué el orden es ése: el de
respaldo está transliterado a propósito, así que leerlo primero pierde los
acentos que la otra forma conserva.

- [ ] **Paso 4: correr el test y ver que pasa**

Run: `npx vitest run lib/core/descarga.test.ts`
Esperado: PASA.

- [ ] **Paso 5: usarla en `OrdenEnOdoo.tsx`**

En `bajarPdf`, reemplazar el regex inline por `nombreDeLaCabecera(res.headers.get("Content-Disposition"))`.
El comportamiento no cambia; el respaldo `${odooNombre ?? odooOrderId}.pdf` queda.

- [ ] **Paso 6: commit**

```bash
git add lib/core/descarga.ts lib/core/descarga.test.ts "app/(app)/compras/requerimientos/[id]/OrdenEnOdoo.tsx"
git commit -m "refactor(core): el nombre del archivo que baja sale de donde se escribe la cabecera"
```

---

### Tarea 2: la ruta que devuelve el PDF

**Files:**
- Create: `app/api/despacho/recepciones/[id]/pdf/route.ts`

**Interfaces:**
- Consumes: `pdfDeLaOrden(odooOrderId)` de `lib/odoo/pdfDeOrden`,
  `cabeceraDeDescarga(nombre)` de `lib/core/descarga`,
  `tieneAccesoDespacho(supabase, userId)` de `lib/despacho/auth`,
  `hayCredencialesOdoo()` y `avisoDeCredencialesFaltantes()` de `lib/odoo/client`.
- Produces: `GET /api/despacho/recepciones/<id>/pdf` → `application/pdf`, o JSON
  `{ error }` con 401 / 403 / 404 / 503 / 502.

- [ ] **Paso 1: escribir la ruta**

`export const maxDuration = 60;` y un `GET` que, en este orden:

1. 401 si no hay sesión;
2. 403 si no pasa `tieneAccesoDespacho` — **lectura alcanza**, y el comentario
   dice por qué (bajar un papel que ya existe no cambia nada de ningún lado);
3. 503 con `avisoDeCredencialesFaltantes()` si no hay credenciales de Odoo;
4. lee `odoo_purchase_order_id, odoo_purchase_name` de `despacho_recepciones`
   por el `id` de la URL. **El id de la orden sale de acá y nunca de la query**,
   y el comentario del archivo dice que ésa es la autorización: sin número en la
   URL no hay número que cambiar;
5. 404 si la fila no existe, y 404 con `"Esa recepción todavía no tiene orden de
   compra en Odoo."` si existe pero `odoo_purchase_order_id` es null;
6. `pdfDeLaOrden(...)` y devolver `new NextResponse(new Uint8Array(contenido))`
   con `Content-Type: application/pdf`, `Content-Disposition: cabeceraDeDescarga(nombre)`
   y `Cache-Control: no-store` —la orden puede cambiar en Odoo y el papel viejo
   no sirve—;
7. 502 con lo que dijo Odoo **sin traducir** si tira.

- [ ] **Paso 2: comprobar que compila**

Run: `npm run tipos`
Esperado: sin errores nuevos (puede haber de otras sesiones: mirar `git status`
antes de arreglar nada que no sea de esta tarea).

- [ ] **Paso 3: comprobar que no rompe el registro de exportaciones**

Run: `node scripts/revisar-exportaciones.mjs`
Esperado: `ROMPE 1 · MIRAR 3`, el mismo de antes — esta ruta no escribe ninguna
planilla, así que no se declara. El ROMPE es `lib/mantenimiento/altaDeOS.ts` y
es anterior a esta rama.

- [ ] **Paso 4: commit**

```bash
git add "app/api/despacho/recepciones/[id]/pdf/route.ts"
git commit -m "feat(despacho): el PDF de la orden de una recepcion"
```

---

### Tarea 3: los dos botones en la balanza

**Files:**
- Modify: `app/(app)/despacho/recepciones/RecepcionesClient.tsx`

**Interfaces:**
- Consumes: la ruta de la Tarea 2 y `nombreDeLaCabecera` de la Tarea 1.

- [ ] **Paso 1: agregar el estado y la función**

Un estado `pdf: { id: string; que: "ver" | "bajar" } | null` y una función
`abrirPdf(recepcionId, que, odooNombre)` que:

- si `que === "ver"`, hace `const tab = window.open("", "_blank")` **antes** de
  cualquier `await`, con el comentario de por qué;
- pide `/api/despacho/recepciones/${recepcionId}/pdf`;
- si no es `ok`, lee `json.error`, lo pone en `setError`, y cierra la pestaña
  que había abierto;
- con el blob: `ver` → `tab.location = url`; `bajar` → un `<a download>` con
  `nombreDeLaCabecera(...)` y respaldo `${odooNombre ?? recepcionId}.pdf`;
- libera el object URL y limpia el estado en el `finally`.

- [ ] **Paso 2: dibujar los botones**

En el bloque de la derecha de cada fila, al lado de donde hoy va
`puedeEditar && paso && …`: cuando **no hay próximo paso** (`!paso`) y
`recepcion.odoo_purchase_order_id` no es null, dos botones secundarios con
`disabled={pdf?.id === recepcion.id}` y `disabled:opacity-50` (nunca
`disabled:cursor-not-allowed`, que contra un `.btn-*` no se aplica). Mientras
corre, el que se apretó dice `Generando…`.

- [ ] **Paso 3: comprobar**

Run: `npm run tipos` y `node scripts/revisar-responsive.mjs`
Esperado: tipos sin errores nuevos; responsive `ROMPE 0 · APRETADO 0 · MIRAR 0`.

- [ ] **Paso 4: probarlo en el navegador**

Levantar `npm run dev`, entrar a `/despacho/recepciones` y, sobre una recepción
con orden, comprobar las tres de la Review Focus que ningún test alcanza: que
«Ver» abre el PDF en una pestaña (no bloqueada), que «Descargar» lo guarda con
el nombre de Odoo, y que el doble clic no dispara dos pedidos.

- [ ] **Paso 5: commit**

```bash
git add "app/(app)/despacho/recepciones/RecepcionesClient.tsx"
git commit -m "feat(despacho): ver y bajar el papel de la orden desde la balanza"
```

---

### Al terminar

- [ ] `npm test`
- [ ] `npx tsc --noEmit` (o `npm run tipos`)
- [ ] `npm run build` con el dev server **parado**
- [ ] `node scripts/revisar-arbol-commiteado.mjs`
- [ ] Actualizar la tabla «Cómo está armado» de [docs/DESPACHO.md](../../DESPACHO.md)
      con la ruta nueva.
