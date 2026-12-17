# El presupuesto entra como viene — plan de implementación

> **Para quien lo ejecute con agentes:** SUB-SKILL REQUERIDA: usar
> superpowers:subagent-driven-development (recomendada) o
> superpowers:executing-plans para implementar tarea por tarea. Los pasos usan
> casillas (`- [ ]`) para el seguimiento.

**Objetivo:** que un presupuesto se cargue en el SdG desde la ficha del pedido,
en el formato en que llegó —PDF, imagen o texto de WhatsApp pegado—, leído por un
modelo y confirmado renglón por renglón por una persona.

**Arquitectura:** una ruta nueva **lee y propone** sin guardar nada; la pantalla
muestra los renglones y la persona tilda los que son de ese pedido; guardar usa la
ruta de cotizaciones que ya existe, una llamada por renglón tildado. Toda la
lógica que se puede probar sin red vive en `lib/compras/` como funciones puras: el
modelo devuelve **texto**, y convertir a número es trabajo de
`numerosDelRenglon()`, que ya existe y ya tiene tests.

**Stack:** Next.js 16 (App Router), Supabase, `ai` (`generateObject`) sobre el AI
Gateway de Vercel, zod, vitest.

**Spec:** [docs/superpowers/specs/2026-12-17-compras-el-presupuesto-entra-como-viene-design.md](../specs/2026-12-17-compras-el-presupuesto-entra-como-viene-design.md)

**Alcance:** puntos 1 a 8 del spec. **El 9 —la bajada del libro de comparativa—
queda afuera**: depende de una decisión del usuario (229 libros o uno) y de una
comprobación manual.

## Global Constraints

- **Todo en castellano**: nombres, comentarios, mensajes de pantalla y de commit.
- **El árbol está compartido con otra sesión. Nunca `git add -A`**: agregar por
  nombre los archivos de la tarea.
- **Las migraciones las aplica una persona** en el editor SQL de Supabase. Un
  agente las escribe y queda a la espera; no puede correr DDL.
- **El modelo sale de `COMPRAS_PRESUPUESTO_MODELO`**, con default
  `anthropic/claude-sonnet-5`. El default es el modelo bueno a propósito. El tier
  gratuito del AI Gateway **no incluye a Sonnet 5**: devuelve 403 antes de llegar
  al modelo.
- **La llamada al modelo va con `temperature: 0`, `maxRetries: 1`,
  `AbortSignal.timeout(240_000)`, y la ruta con `maxDuration = 300`.**
- **Los tipos que la ruta acepta tienen que coincidir con `allowed_mime_types`
  del bucket.** Un tipo que la ruta acepta y el bucket no se ve como un 502 de
  Storage que no explica nada.
- **Un desplegable se escribe `<Select>`** (`components/Select.tsx`), nunca
  `<select>` nativo.
- **`className="input w-20"` no mide 20**: `.input` está fuera de toda capa y su
  `width: 100%` le gana a cualquier `w-*`. El ancho va en un `div` que envuelva al
  campo.
- **Una grilla de tres columnas lleva breakpoint**: `grid-cols-1 sm:grid-cols-3`.
  El ancho útil del teléfono es 343 px.
- **Nada viene tildado y el sistema nunca enlaza solo.** Una sugerencia se ve y se
  confirma; si la persona no toca nada, no se guarda nada.
- **Un número que no se pudo leer no vale cero.** Queda dudoso, sin número, y no
  se puede guardar así.

## Review Focus

Lo que el spec implica, ninguna tarea ejercita por su cuenta, y es lo que más
probablemente muerda a quien lo use. Cada línea tiene su test en la tarea que
posee el código:

1. **Un PDF de varias páginas que pasa los 240 s** — tiene que fallar diciendo que
   tardó demasiado, no colgarse hasta el corte de la plataforma (Tarea 4).
2. **Un archivo que el bucket no acepta** (`.xlsx`, `.docx`, `image/heif`) — tiene
   que rechazarse con su nombre y su tipo, antes de subirlo (Tarea 4).
3. **Un presupuesto que no está en pesos** — la columna `moneda` existe y el papel
   lo dice; leer `USD 1.200` como 1.200 pesos es un error de un orden de magnitud
   (Tareas 1 y 6).
4. **El mismo archivo subido dos veces en el mismo pedido** — distinto de subirlo
   en otro pedido, que es el caso previsto. Tiene que avisar, no duplicar en
   silencio (Tarea 7).
5. **Un archivo del que no sale ningún renglón** —una foto borrosa, un remito que
   no es un presupuesto— tiene que decirlo y no mostrar una lista vacía sin
   explicación (Tareas 1 y 6).

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/<ts>_compras_presupuestos_archivos.sql` | El bucket y la tabla del archivo subido |
| `lib/compras/presupuestoLectura.ts` | Esquema zod, prompt, normalización y rescate. Sin red |
| `lib/compras/sugerirDelPresupuesto.ts` | Qué proveedor y qué renglón **sugerir**. Sin red |
| `app/api/compras/requerimientos/[id]/presupuestos/leer/route.ts` | Sube el archivo y devuelve lo que el modelo leyó. No guarda cotizaciones |
| `app/(app)/compras/requerimientos/[id]/CargarPresupuesto.tsx` | La pantalla de carga y confirmación |
| `app/api/compras/requerimientos/[id]/cotizaciones/route.ts` | **Modificar**: la guarda numérica, y nada más |
| `app/api/compras/requerimientos/lote/route.ts` | La acción en lote |
| `lib/compras/lote.ts` | Qué transiciones admite el lote. Sin red |

---

## Tarea 1: La migración

Va primera para que el usuario la pueda aplicar mientras se construye el resto.
Nada de la Tarea 7 se puede verificar sin ella.

**Archivos:**
- Crear: `supabase/migrations/<timestamp>_compras_presupuestos_archivos.sql`
  (el nombre lo genera `npm run migracion "compras presupuestos archivos"`)

**Interfaces:**
- Produce: la tabla `public.compras_presupuestos_archivos` y el bucket
  `compras-presupuestos`, que usan las Tareas 4 y 7.

- [ ] **Paso 1: Generar el archivo con marca de tiempo**

Correr: `npm run migracion "compras presupuestos archivos"`
Esperado: imprime la ruta del archivo nuevo. **No usar un contador**: dos
sesiones toman el mismo número y chocan.

- [ ] **Paso 2: Escribir la migración**

El encabezado explica **por qué** existe la tabla, en el estilo de
`20261101224005_mantenimiento_cuaderno_de_piparo.sql`: guardar el archivo es lo
que permite contestar «qué decía» después, y **la tabla no guarda los renglones
que no se tildaron** — ésa es la regla 2 del spec y no admite excepción por
comodidad.

```sql
create table if not exists public.compras_presupuestos_archivos (
  id               uuid primary key default gen_random_uuid(),
  -- Desde qué pedido se subió. No es "a qué pedido pertenece": el mismo
  -- archivo se sube de nuevo desde cada pedido que le toque.
  requerimiento_id uuid not null references public.compras_requerimientos(id) on delete cascade,
  -- sha-256 de los bytes. Es lo que reconoce al mismo archivo cuando vuelve.
  hash             text not null,
  ruta             text not null,
  nombre           text not null,
  tipo             text not null,
  subido_por       uuid references public.usuarios(id) on delete set null,
  created_at       timestamptz not null default now()
);

create index if not exists compras_presupuestos_archivos_hash_idx
  on public.compras_presupuestos_archivos (hash);

alter table public.compras_cotizaciones
  add column if not exists archivo_id uuid
    references public.compras_presupuestos_archivos(id) on delete set null;
```

RLS en la tabla nueva: lectura y escritura para quien puede gestionar Compras.
**La policy llama a su función envuelta**: `using ((select tiene_acceso_compras()))`
y no `using (tiene_acceso_compras())` — pelada, Postgres la evalúa una vez por
fila y esa tabla empieza a costar proporcional a sus filas, sin avisar.

El bucket `compras-presupuestos` nace **acá y no a mano en el panel**, es
**privado**, y su `allowed_mime_types` es exactamente la lista que la Tarea 4
acepta: `application/pdf`, `image/jpeg`, `image/jpg`, `image/png`, `image/webp`,
`image/heic`, `text/plain`. Límite 10 MB.

- [ ] **Paso 3: Entregarla y esperar**

Decirle al usuario que la aplique en el editor SQL de Supabase y **quedar a la
espera**. No seguir a la Tarea 7 hasta que confirme.

- [ ] **Paso 4: Commit**

```bash
git add supabase/migrations/<archivo>.sql
git commit -m "feat(compras): la tabla y el bucket del presupuesto que entra como archivo"
```

---

## Tarea 2: Leer lo que mandó el proveedor

**Archivos:**
- Crear: `lib/compras/presupuestoLectura.ts`
- Test: `lib/compras/presupuestoLectura.test.ts`

**Interfaces:**
- Consume: `numerosDelRenglon`, `CamposTipeados` de `lib/compras/numeroDeCampo.ts`.
  Su segundo parámetro es **opcional** (`comoSeLlama?: string`).
- Produce:
  - `esquemaDelPresupuesto` (zod)
  - `PROMPT_DEL_PRESUPUESTO: string`
  - `type RenglonDePresupuesto = { descripcion: string; marca: string | null; cantidad: number | null; precio_unitario: number | null; descuento: number; iva: number; moneda: string; dudoso: boolean; loQueDecia: string[] }`
  - `normalizarRenglones(leido: unknown): { renglones: RenglonDePresupuesto[]; problemas: string[] }`
  - `rescatarDelTexto(texto: string): { esJson: boolean; crudo: unknown; renglones: RenglonDePresupuesto[]; problemas: string[] }`

- [ ] **Paso 1: Escribir los tests que fallan**

```ts
describe("normalizarRenglones", () => {
  it("el precio viaja como texto y lo convierte numerosDelRenglon", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Ficha macho 32A", cantidad: "4", precio_unitario: "16.809,03", iva: "21", moneda: "ARS" },
    ]});
    expect(renglones[0].precio_unitario).toBe(16809.03);
    expect(renglones[0].iva).toBe(0.21);
    expect(renglones[0].dudoso).toBe(false);
  });

  it("un precio que no se pudo leer queda dudoso y SIN número", () => {
    const { renglones, problemas } = normalizarRenglones({ renglones: [
      { descripcion: "Prensacable PG-16", cantidad: "10", precio_unitario: "3.9OO", iva: "21", moneda: "ARS" },
    ]});
    expect(renglones[0].dudoso).toBe(true);
    expect(renglones[0].precio_unitario).toBeNull();
    expect(renglones[0].loQueDecia).toContain("3.9OO");
    expect(problemas.join(" ")).toMatch(/no es un número/);
  });

  it("un IVA ilegible no vale cero", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", iva: "veintiuno", moneda: "ARS" },
    ]});
    expect(renglones[0].dudoso).toBe(true);
  });

  it("una moneda que no es ARS se conserva tal cual, y NO es un renglón dudoso", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Rodamiento SKF", cantidad: "1", precio_unitario: "1.200", iva: "21", moneda: "USD" },
    ]});
    expect(renglones[0].moneda).toBe("USD");
    expect(renglones[0].precio_unitario).toBe(1200);
    // `dudoso` quiere decir «no se pudo leer el número», no «está en otra
    // moneda». Un presupuesto en dólares es legítimo y su número se leyó bien;
    // lo que no puede pasar es que la moneda se pierda de vista, y de eso se
    // ocupa la pantalla (Tarea 6).
    expect(renglones[0].dudoso).toBe(false);
  });

  it("sin moneda en el papel asume ARS", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", iva: "21", moneda: null },
    ]});
    expect(renglones[0].moneda).toBe("ARS");
  });

  it("sin renglones devuelve lista vacía y lo dice", () => {
    const { renglones, problemas } = normalizarRenglones({ renglones: [] });
    expect(renglones).toEqual([]);
    expect(problemas.join(" ")).toMatch(/no se encontró ningún renglón/i);
  });
});

describe("rescatarDelTexto", () => {
  it("rescata la lista cuando un solo renglón no valida contra el esquema", () => {
    const r = rescatarDelTexto('{"renglones":[{"descripcion":"A","precio_unitario":"100"},{"nada":1}]}');
    expect(r.esJson).toBe(true);
    expect(r.renglones).toHaveLength(2);
    expect(r.renglones[1].dudoso).toBe(true);
  });

  it("sobre prosa dice que no hay nada que rescatar", () => {
    expect(rescatarDelTexto("No puedo leer esta imagen.").esJson).toBe(false);
  });
});
```

- [ ] **Paso 2: Correr y verificar que fallan**

Correr: `npx vitest run lib/compras/presupuestoLectura.test.ts`
Esperado: FAIL, el módulo no existe.

- [ ] **Paso 3: Implementar `lib/compras/presupuestoLectura.ts`**

El esquema de zod declara **todos los campos numéricos como `string`**: el modelo
transcribe lo que dice el papel y no interpreta. `normalizarRenglones` los pasa
por `numerosDelRenglon()` y marca `dudoso` **sólo** cuando ésa devuelve un problema.
`loQueDecia` guarda los textos crudos de los campos que no se pudieron leer: es lo
que la pantalla muestra en ámbar. `moneda` vacía o ausente se asume `"ARS"`, y
cualquier otra se conserva tal como vino.

`PROMPT_DEL_PRESUPUESTO` se escribe con el molde de `PROMPT_DEL_CUADERNO`
(`lib/mantenimiento/cuadernoLectura.ts:380`) y dice, con todas las letras: que
devuelva **un renglón por artículo cotizado**, que **copie los números tal como
están escritos** sin normalizar separadores, que **no invente** un precio que no
ve, y que indique la moneda que figura en el papel.

**No se copia el tope de plausibilidad del cuaderno.** Allá un renglón de más de
200 horas es dudoso porque una quincena tiene techo; **un precio no tiene techo**
y un umbral inventado marcaría dudosa la compra cara de verdad.

- [ ] **Paso 4: Correr y verificar que pasan**

Correr: `npx vitest run lib/compras/presupuestoLectura.test.ts`
Esperado: PASS

- [ ] **Paso 5: Commit**

```bash
git add lib/compras/presupuestoLectura.ts lib/compras/presupuestoLectura.test.ts
git commit -m "feat(compras): leer el presupuesto que mandó el proveedor, sin interpretar los números"
```

---

## Tarea 3: Sugerir sin enlazar

**Archivos:**
- Crear: `lib/compras/sugerirDelPresupuesto.ts`
- Test: `lib/compras/sugerirDelPresupuesto.test.ts`

**Interfaces:**
- Consume: `RenglonDePresupuesto` de la Tarea 2.
- Produce:
  - `sugerirProveedor(nombreLeido: string | null, proveedores: { id: string; nombre: string }[]): string | null`
  - `sugerirRenglon(descripcionDelPedido: string, renglones: RenglonDePresupuesto[]): number | null`

- [ ] **Paso 1: Escribir los tests que fallan**

```ts
describe("sugerirProveedor", () => {
  const lista = [
    { id: "a", nombre: "FASE 3 S.R.L." },
    { id: "b", nombre: "Singla Hermanos" },
    { id: "c", nombre: "Bulonera del Sur" },
  ];

  it("reconoce al proveedor aunque cambie la forma social", () => {
    expect(sugerirProveedor("FASE 3 SRL", lista)).toBe("a");
  });

  it("ignora acentos y mayúsculas", () => {
    expect(sugerirProveedor("bulonera del sùr", lista)).toBe("c");
  });

  it("ante la duda no sugiere nada", () => {
    expect(sugerirProveedor("Electro Sur", lista)).toBeNull();
  });

  it("sin nombre leído no sugiere nada", () => {
    expect(sugerirProveedor(null, lista)).toBeNull();
  });
});

describe("sugerirRenglon", () => {
  // Fixture del archivo de test: un renglón válido del que sólo importa la
  // descripción.
  const renglon = (descripcion: string): RenglonDePresupuesto => ({
    descripcion, marca: null, cantidad: 1, precio_unitario: 100,
    descuento: 0, iva: 0.21, moneda: "ARS", dudoso: false, loQueDecia: [],
  });

  it("sugiere el renglón que comparte las palabras del pedido", () => {
    const rs = [renglon("Cable 3x2,5 mm"), renglon("Ficha macho 32A 3P+N+T")];
    expect(sugerirRenglon("Ficha Macho 32A - 3P+N+T", rs)).toBe(1);
  });

  it("con dos renglones igual de parecidos no sugiere ninguno", () => {
    const rs = [renglon("Ladrillo refractario 622"), renglon("Ladrillo refractario 322")];
    expect(sugerirRenglon("Ladrillo refractario", rs)).toBeNull();
  });

  it("sin ningún parecido devuelve null", () => {
    expect(sugerirRenglon("Anemómetro", [renglon("Cable 3x2,5 mm")])).toBeNull();
  });
});
```

- [ ] **Paso 2: Correr y verificar que fallan**

Correr: `npx vitest run lib/compras/sugerirDelPresupuesto.test.ts`
Esperado: FAIL

- [ ] **Paso 3: Implementar `lib/compras/sugerirDelPresupuesto.ts`**

Comparación por palabras normalizadas (minúsculas, sin acentos, sin puntuación),
descartando las formas societarias (`srl`, `sa`, `sas`, `s.r.l.`) y las palabras
de una o dos letras. **Devuelve `null` ante el empate**: dos candidatos con el
mismo puntaje no se desempatan, porque desempatar es enlazar al que se le parece.

Al normalizar, **la `ñ` no se descompone**: usar `normalize("NFD")` y quitar
diacríticos convierte `ñ` en `n` y hace que «año» y «ano» coincidan. Normalizar
`ñ`/`Ñ` aparte, antes del `NFD`.

- [ ] **Paso 4: Correr y verificar que pasan**

Correr: `npx vitest run lib/compras/sugerirDelPresupuesto.test.ts`
Esperado: PASS

- [ ] **Paso 5: Commit**

```bash
git add lib/compras/sugerirDelPresupuesto.ts lib/compras/sugerirDelPresupuesto.test.ts
git commit -m "feat(compras): sugerir el proveedor y el renglón, y callarse ante el empate"
```

---

## Tarea 4: La ruta que lee y no guarda

**Archivos:**
- Crear: `app/api/compras/requerimientos/[id]/presupuestos/leer/route.ts`

**Interfaces:**
- Consume: todo lo de la Tarea 2; el bucket `compras-presupuestos` de la Tarea 1.
- Produce: `POST`, cuerpo `multipart/form-data` con `archivo` **o**
  `application/json` con `{ texto: string }`. Responde
  `{ archivo_id: string; hash: string; renglones: RenglonDePresupuesto[]; problemas: string[]; proveedor_sugerido: string | null }`.
  **Nunca inserta en `compras_cotizaciones`.**

- [ ] **Paso 1: Escribir la ruta**

Se calca `app/api/mantenimiento/cuaderno/fotos/route.ts`, que está en producción:
`maxDuration = 300`, `generateObject` con `temperature: 0` y `maxRetries: 1`,
`AbortSignal.timeout(240_000)`, y el rescate de `NoObjectGeneratedError` con
`rescatarDelTexto`.

Diferencias deliberadas con el molde:

- **Acepta además `application/pdf` y `text/plain`.** La lista de tipos tiene que
  ser **la misma** que el `allowed_mime_types` de la Tarea 1.
- **Un tipo que no está en la lista se rechaza antes de subir nada**, con 400 y el
  nombre y el tipo del archivo adentro del mensaje.
- **El texto pegado se guarda como `.txt`** en el mismo bucket y sigue el mismo
  camino.
- `image/jpg` se manda al modelo como `image/jpeg`: `image/jpg` no existe como
  tipo de medio.
- El fallo viaja **con lo que dijo el modelo, sin traducir** — un diagnóstico que
  no se distingue de otro no es un diagnóstico.
- Un corte por tiempo contesta **413 con «el archivo tardó más de 240 segundos;
  probá subiendo menos páginas»**, no un 500 genérico.

Permisos: `puedeEditarCompras`, igual que la ruta de cotizaciones. El pedido tiene
que existir y estar `APROBADA`; si no, 409 con el mismo texto que ya usa la otra
ruta.

- [ ] **Paso 2: Verificar que compila y que el árbol resuelve**

Correr: `npm run tipos`
Esperado: 0 errores.

- [ ] **Paso 3: Commit**

```bash
git add "app/api/compras/requerimientos/[id]/presupuestos/leer/route.ts"
git commit -m "feat(compras): una ruta que lee el presupuesto y no guarda nada"
```

---

## Tarea 5: La guarda numérica al guardar

**Archivos:**
- Modificar: `app/api/compras/requerimientos/[id]/cotizaciones/route.ts`
  (la validación del cuerpo, arriba del `createAdminClient()`)

**Interfaces:**
- Produce: el mismo POST, que ahora rechaza con 400 un `precio_unitario`,
  `cantidad`, `descuento`, `iva` o `costo_envio` que no sea un número finito.

- [ ] **Paso 1: Escribir el test que falla**

La ruta no tiene tests, así que la comprobación se saca a una función pura:

```ts
// lib/compras/cuerpoDeCotizacion.test.ts
describe("problemasDelCuerpo", () => {
  it("acepta un cuerpo con números", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: 100, iva: 0.21 })).toEqual([]);
  });
  it("rechaza un precio que no es número y lo nombra", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: "3.9OO" }).join(" "))
      .toMatch(/Precio unitario.*no es un número/);
  });
  it("rechaza un Infinity y un NaN", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: Infinity })).toHaveLength(1);
  });
  it("un campo ausente no es un problema: sólo el que viene se comprueba", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: 100 })).toEqual([]);
  });
});
```

- [ ] **Paso 2: Correr y verificar que falla**

Correr: `npx vitest run lib/compras/cuerpoDeCotizacion.test.ts`
Esperado: FAIL

- [ ] **Paso 3: Implementar `problemasDelCuerpo(body: Record<string, unknown>): string[]` en `lib/compras/cuerpoDeCotizacion.ts` y llamarla desde la ruta**

En la ruta, después de la comprobación de `precio_unitario` que ya está: si
devuelve problemas, `400` con los problemas unidos. **Nada más de esa ruta se
toca** — ni el 409 de congelada, ni el pase a `EN_COMPARATIVA`, ni la escritura al
Drive.

- [ ] **Paso 4: Correr y verificar que pasa**

Correr: `npx vitest run lib/compras/cuerpoDeCotizacion.test.ts && npm run tipos`
Esperado: PASS y 0 errores.

- [ ] **Paso 5: Commit**

```bash
git add lib/compras/cuerpoDeCotizacion.ts lib/compras/cuerpoDeCotizacion.test.ts "app/api/compras/requerimientos/[id]/cotizaciones/route.ts"
git commit -m "fix(compras): un precio que no es un número se rechaza acá y no en Postgres"
```

---

## Tarea 6: La pantalla

**Archivos:**
- Crear: `app/(app)/compras/requerimientos/[id]/CargarPresupuesto.tsx`
- Modificar: `app/(app)/compras/requerimientos/[id]/Comparativa.tsx`
  (el bloque de `puedeCargar`, alrededor de la línea 249)

**Interfaces:**
- Consume: la ruta de la Tarea 4; `sugerirProveedor`/`sugerirRenglon` de la Tarea
  3; `SelectorProveedor` de `app/(app)/compras/SelectorProveedor.tsx`;
  `NuevoProveedorModal` de esta misma carpeta.
- Produce: al confirmar, un `POST` por renglón tildado a
  `/api/compras/requerimientos/[id]/cotizaciones`, con `archivo_id` en el cuerpo.

- [ ] **Paso 1: Construir el componente**

Tres estados: soltar el archivo (o pegar el texto) → esperando la lectura → la
lista para tildar. Lo que tiene que ser cierto:

- **Ninguna casilla arranca tildada.** El renglón que devolvió `sugerirRenglon`
  se resalta y dice «se parece a lo que pide este pedido», sin tildarse.
- **El proveedor se elige una vez, arriba, no por renglón**, con `<Select>`
  dentro de `SelectorProveedor`, precargado con `sugerirProveedor` si hubo
  sugerencia. Si no está, abre `NuevoProveedorModal`.
- **Un renglón `dudoso` se ve en ámbar con lo que decía el papel** (`loQueDecia`)
  y **su casilla está deshabilitada** hasta que la persona corrija el número a
  mano en el campo de al lado.
- **Un renglón cuya `moneda` no es `"ARS"` muestra la moneda junto al precio**,
  en el renglón y en el botón de guardar. No es un error ni bloquea: es que leer
  `USD 1.200` como 1.200 pesos es un error de un orden de magnitud y la moneda no
  puede quedar fuera de vista. Viaja en el cuerpo del POST, que ya tiene columna.
- **El botón dice cuántos va a guardar y en qué pedido**: «Guardar 2 presupuestos
  en el pedido 2501». Con cero tildados está deshabilitado.
- **Los renglones no tildados no viajan en ningún cuerpo.**
- Si `problemas` vuelve con «no se encontró ningún renglón», se muestra ese texto
  y el botón de reintentar con otro archivo; **no una lista vacía**.
- El ancho de un campo va en un `div` que lo envuelva, nunca como `w-*` al lado
  de `.input`. Las grillas llevan `grid-cols-1 sm:grid-cols-3`.

En `Comparativa.tsx`, dentro del bloque que ya comprueba `puedeCargar`, un botón
**«Cargar presupuesto»** al lado del que ya existe. No se toca nada más de ese
archivo.

- [ ] **Paso 2: Verificar tipos y responsive**

Correr: `npm run tipos && node scripts/revisar-responsive.mjs`
Esperado: 0 errores de tipos; `ROMPE 0 · APRETADO 0`. El `MIRAR` conocido de
`calidad/ensayos/reporte` no cuenta.

- [ ] **Paso 3: Commit**

```bash
git add "app/(app)/compras/requerimientos/[id]/CargarPresupuesto.tsx" "app/(app)/compras/requerimientos/[id]/Comparativa.tsx"
git commit -m "feat(compras): cargar un presupuesto desde el pedido, tildando lo que le corresponde"
```

---

## Tarea 7: El archivo que vuelve

Necesita la migración de la Tarea 1 **aplicada**.

**Archivos:**
- Modificar: `app/api/compras/requerimientos/[id]/presupuestos/leer/route.ts`
- Modificar: `app/(app)/compras/requerimientos/[id]/CargarPresupuesto.tsx`
- Crear: `lib/compras/archivoYaUsado.ts`
- Test: `lib/compras/archivoYaUsado.test.ts`

**Interfaces:**
- Produce: `textoDeLoYaUsado(usos: { nro_ri: number; descripcion: string }[], pedidoActual: number): string | null`
  y, en la respuesta de la ruta, `ya_usado: { nro_ri: number; descripcion: string }[]`.

- [ ] **Paso 1: Escribir los tests que fallan**

```ts
it("dice en qué pedido se usó y qué se tomó", () => {
  expect(textoDeLoYaUsado([{ nro_ri: 2501, descripcion: "Ficha macho 32A" }], 2488))
    .toBe("Ya lo subiste en el pedido 2501, donde tomaste «Ficha macho 32A».");
});

it("sin usos anteriores no dice nada", () => {
  expect(textoDeLoYaUsado([], 2488)).toBeNull();
});

it("avisa distinto cuando ya se usó en ESTE mismo pedido", () => {
  expect(textoDeLoYaUsado([{ nro_ri: 2488, descripcion: "Cable 3x2,5" }], 2488))
    .toMatch(/en este mismo pedido/);
});

it("nombra los tres pedidos cuando fueron tres", () => {
  const t = textoDeLoYaUsado(
    [{ nro_ri: 2501, descripcion: "A" }, { nro_ri: 2502, descripcion: "B" }, { nro_ri: 2503, descripcion: "C" }], 2488);
  expect(t).toMatch(/2501/); expect(t).toMatch(/2503/);
});
```

- [ ] **Paso 2: Correr y verificar que fallan**

Correr: `npx vitest run lib/compras/archivoYaUsado.test.ts`
Esperado: FAIL

- [ ] **Paso 3: Implementar**

La ruta de lectura calcula el sha-256 de los bytes, busca en
`compras_presupuestos_archivos` por `hash`, y trae las cotizaciones que cuelgan de
esas filas con su `nro_ri` y su descripción. Inserta su propia fila y devuelve
`archivo_id` y `ya_usado`.

La pantalla muestra ese texto arriba, y **marca en gris los renglones que ya se
tomaron**, sin deshabilitarlos: el mismo artículo puede cotizarse para dos
pedidos distintos y decidirlo es de la persona.

- [ ] **Paso 4: Correr y verificar que pasan**

Correr: `npx vitest run lib/compras/archivoYaUsado.test.ts && npm run tipos`
Esperado: PASS y 0 errores.

- [ ] **Paso 5: Commit**

```bash
git add lib/compras/archivoYaUsado.ts lib/compras/archivoYaUsado.test.ts "app/api/compras/requerimientos/[id]/presupuestos/leer/route.ts" "app/(app)/compras/requerimientos/[id]/CargarPresupuesto.tsx"
git commit -m "feat(compras): el mismo archivo en otro pedido se reconoce y dice qué ya tomaste"
```

---

## Tarea 8: La acción en lote

Independiente de las siete anteriores.

**Archivos:**
- Crear: `lib/compras/lote.ts`
- Test: `lib/compras/lote.test.ts`
- Crear: `app/api/compras/requerimientos/lote/route.ts`
- Modificar: `app/(app)/compras/requerimientos/RequerimientosClient.tsx`

**Interfaces:**
- Produce:
  - `entraAlLote(estadoCompra: string): boolean`
  - `POST /api/compras/requerimientos/lote`, cuerpo
    `{ ids: string[]; accion: "avanzar" | "a_espera" | "sacar_de_espera" }`,
    respuesta `{ resultados: { id: string; ok: boolean; error?: string }[] }`.

- [ ] **Paso 1: Escribir los tests que fallan**

```ts
describe("entraAlLote", () => {
  it("avanzar a EN_COMPARATIVA no pide datos: entra", () => {
    expect(entraAlLote("SIN_INICIAR")).toBe(true);
  });
  it("APROBADO pasa a PEDIDO, que pide proveedor y costos: no entra", () => {
    expect(entraAlLote("APROBADO")).toBe(false);
  });
  it("un estado sin paso siguiente no entra", () => {
    expect(entraAlLote("RECIBIDO")).toBe(false);
    expect(entraAlLote("DENEGADO")).toBe(false);
  });
});
```

- [ ] **Paso 2: Correr y verificar que fallan**

Correr: `npx vitest run lib/compras/lote.test.ts`
Esperado: FAIL

- [ ] **Paso 3: Implementar la función, la ruta y la selección**

`entraAlLote` se apoya en el `SIGUIENTE_ESTADO` que ya usa
`RequerimientosClient.tsx`, y devuelve `false` para todo destino que necesite un
dato del modal.

La ruta recorre los ids **de a uno**, y por cada uno hace exactamente lo que hace
la acción individual: comprueba el permiso de esa fila —en `PARA_COMPRAR` el paso
es de quien la tiene asignada y de nadie más—, escribe, y exporta a la planilla.
**Un fallo no cancela a los demás**: cada id devuelve su propio `ok` y su propio
error.

En la pantalla, una casilla por fila y una barra que aparece con la selección, que
dice cuántos entran y **cuántos quedaron afuera y por qué**. Al terminar, el
resultado por fila: «7 salieron, 3 no» con el detalle.

- [ ] **Paso 4: Correr todo**

Correr: `npx vitest run lib/compras/lote.test.ts && npm run tipos && node scripts/revisar-responsive.mjs`
Esperado: PASS, 0 errores, `ROMPE 0`.

- [ ] **Paso 5: Commit**

```bash
git add lib/compras/lote.ts lib/compras/lote.test.ts app/api/compras/requerimientos/lote/route.ts "app/(app)/compras/requerimientos/RequerimientosClient.tsx"
git commit -m "feat(compras): mover diez pedidos cuesta una acción y no diez"
```

---

## Al terminar

```bash
npm test
npm run tipos
node scripts/revisar-arbol-commiteado.mjs
node scripts/revisar-responsive.mjs
node scripts/revisar-exportaciones.mjs
```

De `revisar-exportaciones` se espera **ROMPE 1 · MIRAR 0**, y ese 1 es
`lib/mantenimiento/altaDeOS.ts`, **que es anterior y ajeno a esta rama**. Un ROMPE
nuevo se distingue del viejo por el nombre del archivo y no por el número.

`npm run build` **no se corre con `npm run dev` levantado**: deja la app en 500.

## Cómo se sabe que funcionó

No cuando esté desplegado. Las cuatro medidas del spec, contra producción:
cotizaciones nuevas con `origen = 'app'` por semana (hoy **cero** las últimas
dos), pedidos con 2 o más presupuestos (hoy **7,4%**), `elegida` (hoy **1 de
1.541**) y la mediana de `EN_COMPARATIVA` (hoy **27 días**).
