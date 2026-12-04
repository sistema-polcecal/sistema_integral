# La casilla que no es un buzón del Workspace — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un usuario activo del SdG cuyo email no es buzón del Workspace deje
de poner las tres fases del cron de la Agenda en rojo, quede nombrado en un
aviso que abre `/administracion/usuarios`, y no se pueda crear de nuevo.

**Architecture:** Una clasificación angosta en `lib/core/google.ts` separa «esa
casilla no existe» de toda otra falla de Google. Las tres fases del cron
(`canales`, `barrido`, `pendientes`) devuelven dos baldes nuevos, `sinBuzon` y
`conBuzon`, y un cuarto paso del route reconcilia con eso la tabla
`agenda_casillas_sin_buzon`. De la tabla sale un aviso para `admin_sistema` y
una marca en la pantalla de usuarios. Las tres puertas que dejan a alguien
activo validan el buzón antes.

**Tech Stack:** Next.js 16 (App Router), Supabase (PostgREST + SQL), TypeScript,
vitest. Todo en castellano.

**Spec:** [docs/superpowers/specs/2026-12-03-agenda-casilla-sin-buzon-design.md](../specs/2026-12-03-agenda-casilla-sin-buzon-design.md)

## Global Constraints

- Todo en castellano: nombres, comentarios, mensajes de pantalla y de commit.
- **La migración la corre una persona a mano.** Se escribe con
  `npm run migracion "..."` (marca de tiempo, no contador) y **no se aplica
  desde acá**. El PR la lleva arriba con el SQL listo para copiar.
- Policies nuevas con la función **envuelta**: `using ((select es_admin()))`.
- Nunca `git add -A`: sólo los archivos tocados, por nombre.
- `select()` literal en la cadena, nunca armado en una variable.
- Verificación: `npm test`, `npm run tipos` (nunca `tsc` pelado),
  `NODE_OPTIONS=--max-old-space-size=8192 npm run build`,
  `node scripts/revisar-arbol-commiteado.mjs HEAD`.
- La firma que se reconoce es **una sola**: `invalid_grant` **y**
  `Invalid email or User ID`, las dos en el mismo texto.
- El denominador del portón sistémico es **`casillasActivas().length`**, nunca
  «las que esta fase consultó».

## Review Focus

Cinco entradas que el spec implica y que ningún test obvio ejercita. Cada una
tiene su test en la tarea que la posee.

1. **Un `email` en otro case o con espacios** (`Prueba.Compras@Polcecal.com `):
   `comoCasilla` normaliza en `canales.ts` pero la tabla guarda lo que le den y
   la pantalla compara contra `usuarios.email`. Si los dos lados no normalizan
   igual, la fila se inserta y nunca se borra. → Tarea 4.
2. **Dos usuarios activos con la misma casilla.** `canalesARenovar` deduplica
   con `vistas`, pero la tabla es por `usuario_id`: una casilla mala compartida
   tiene que dar **dos** filas, o la pantalla marca a uno solo. → Tarea 4.
3. **La casilla sin buzón que además tiene un canal vivo** (la persona que se
   va): `canales` no la consulta, `barrido` sí. La unión de las tres fases
   tiene que alcanzarla igual. → Tarea 4.
4. **El `PUT` que sólo manda `activo: true`**, sin `email` en el cuerpo: una
   validación colgada del request no lo ve. → Tarea 7.
5. **La tabla que todavía no existe** (ventana entre el push y la migración):
   `/administracion/usuarios` tiene que seguir andando y **decir** que no pudo
   comprobarlo, no callar ni romperse. → Tarea 8.

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `lib/core/google.ts` (modificar) | `esCasillaQueNoExiste`: la única firma reconocida |
| `lib/core/google.test.ts` (crear o ampliar) | Su tabla de casos |
| `lib/agenda/canales.ts` (modificar) | Los baldes en `canales` y `barrido`, el portón, `casillasActivas` con id |
| `lib/agenda/reintentarPendientes.ts` (modificar) | Los baldes en `pendientes` |
| `lib/agenda/casillasSinBuzon.ts` (crear) | `laTablaQueQueda` (pura) y `reconciliarCasillasSinBuzon` (escribe) |
| `lib/agenda/casillasSinBuzon.test.ts` (crear) | La reconciliación |
| `supabase/migrations/<ts>_agenda_casillas_sin_buzon.sql` (crear) | La tabla y su policy |
| `app/api/cron/agenda/route.ts` (modificar) | El cuarto paso y su `registrarSincronizacion` |
| `lib/core/saludDeLasSincronizaciones.ts` (modificar) | La entrada de `agenda/revision-de-casillas` en `REGISTRO` |
| `lib/core/buzonDelWorkspace.ts` (crear) | `comprobarElBuzon`, compartida por las tres puertas |
| `lib/core/buzonDelWorkspace.test.ts` (crear) | Los tres finales |
| `app/api/administracion/usuarios/route.ts` (modificar) | Validación en el alta y lectura de la tabla en el `GET` |
| `app/api/administracion/usuarios/[id]/route.ts` (modificar) | Validación al reactivar |
| `app/api/remises/empleados/[id]/cuenta/route.ts` (modificar) | Validación en el alta de chofer |
| `lib/core/altaDeUsuario.test.ts` (crear) | Las tres puertas, incluida la del estado resultante |
| `lib/home/avisos.ts` (modificar) | La entrada `agenda-casillas-sin-buzon` y su conteo |
| `lib/home/avisosDeUsuario.ts` (modificar) | `DE_UNA_LISTA` |
| `lib/home/moduloDelAviso.test.ts` (modificar) | El contrato ensanchado |
| `app/(app)/administracion/usuarios/` (modificar) | La marca en la fila y el «no se pudo comprobar» |
| `docs/AGENDA.md`, `app/api/cron/agenda/route.ts` (docstring) | Lo que no se deduce del código |

---

### Task 1: La clasificación angosta

**Files:**
- Modify: `lib/core/google.ts`
- Test: `lib/core/google.test.ts`

**Interfaces:**
- Produces: `esCasillaQueNoExiste(mensaje: string): boolean`

- [ ] **Step 1: Escribir el test que falla**

```ts
describe("esCasillaQueNoExiste", () => {
  const REAL = 'Google OAuth: {"error":"invalid_grant","error_description":"Invalid email or User ID"}';
  it("reconoce el texto real del 24/11/2026", () => {
    expect(esCasillaQueNoExiste(REAL)).toBe(true);
  });
  it("no reconoce una delegación revocada", () => {
    expect(esCasillaQueNoExiste('Google OAuth: {"error":"unauthorized_client"}')).toBe(false);
  });
  it("no reconoce una clave rota ni una cuenta de servicio borrada", () => {
    expect(esCasillaQueNoExiste('{"error":"invalid_grant","error_description":"Invalid JWT Signature"}')).toBe(false);
    expect(esCasillaQueNoExiste('{"error":"invalid_grant","error_description":"Invalid grant: account not found"}')).toBe(false);
  });
  it("pide las dos mitades", () => {
    expect(esCasillaQueNoExiste("invalid_grant")).toBe(false);
    expect(esCasillaQueNoExiste("Invalid email or User ID")).toBe(false);
  });
  it("una cadena vacía es false", () => {
    expect(esCasillaQueNoExiste("")).toBe(false);
  });
});
```

- [ ] **Step 2: Correrlo y ver que falla**

Run: `npx vitest run lib/core/google.test.ts`
Expected: FAIL, `esCasillaQueNoExiste is not exported`

- [ ] **Step 3: Implementar `esCasillaQueNoExiste(mensaje: string): boolean` en `lib/core/google.ts`**

Subcadena sobre el texto, las dos mitades. Va **al lado de `obtenerToken`**,
con un docstring que diga por qué es angosta: lo que no se reconoce sigue
siendo rojo, y ésa es la dirección segura. Nombrar en él las tres firmas que
**no** entran (`unauthorized_client`, `Invalid JWT Signature`, `Invalid grant:
account not found`), porque es lo que impide que alguien la ensanche a
`invalid_grant` a secas.

- [ ] **Step 4: Correr y ver que pasa**

Run: `npx vitest run lib/core/google.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/core/google.ts lib/core/google.test.ts
git commit -m "feat(agenda): reconocer la casilla que no es buzon del Workspace"
```

---

### Task 2: Los baldes en `canales`, y el portón

**Files:**
- Modify: `lib/agenda/canales.ts`
- Test: `lib/agenda/canales.test.ts`

**Interfaces:**
- Consumes: `esCasillaQueNoExiste` (Tarea 1)
- Produces:
  - `casillasActivas(supabase): Promise<{ id: string; email: string }[]>`
  - `DeLosCanales` con `sinBuzon: string[]` y `conBuzon: string[]`
  - `elBaldeQueCorresponde(sinBuzon: string[], cuantasActivas: number): "dato" | "sistemico"`

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("elBaldeQueCorresponde", () => {
  it("una casilla mala de dieciocho es un error de dato", () => {
    expect(elBaldeQueCorresponde(["x@y.com"], 18)).toBe("dato");
  });
  it("todas las activas es sistemico", () => {
    expect(elBaldeQueCorresponde(Array.from({ length: 18 }, (_, i) => `u${i}@y.com`), 18)).toBe("sistemico");
  });
});

// En el bloque de `ponerAlDiaLosCanales`, con el doble de Supabase y el de Google:
it("una casilla sin buzon no ensucia fallos y los demas canales quedan en pie", async () => {
  // 18 usuarios activos, 17 con canal fresco, el malo sin canal.
  // El Google de mentira tira el texto real sólo para el malo.
  const r = await ponerAlDiaLosCanales(base.cliente, APP_URL, AHORA);
  expect(r.fallos).toEqual([]);
  expect(r.sinBuzon).toEqual(["prueba.compras@polcecal.com"]);
});
it("si fallan asi todas las activas, vuelve a ser un fallo", async () => {
  // Los 18 sin canal, los 18 contestan con el texto real.
  const r = await ponerAlDiaLosCanales(base.cliente, APP_URL, AHORA);
  expect(r.sinBuzon).toEqual([]);
  expect(r.fallos).toHaveLength(18);
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/agenda/canales.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

En `lib/agenda/canales.ts`:
- `casillasActivas` pasa a `select("id, email")` y devuelve `{ id, email }[]`;
  ajustar sus dos llamadores (`ponerAlDiaLosCanales`, `barrerLasCasillas`).
- `abrirUno` devuelve además `sinBuzon: boolean`, puesto cuando
  `esCasillaQueNoExiste(textoDe(e))` en el `catch` de `abrirCanal`.
  **Sólo ahí**: el `catch` de `cerrarCanal` no cambia — que no se pueda cerrar
  el canal viejo no dice nada del buzón.
- `ponerAlDiaLosCanales` acumula candidatos a `sinBuzon` y las casillas que
  abrieron o renovaron bien en `conBuzon`, y al final aplica
  `elBaldeQueCorresponde`: con `"sistemico"` los vuelca a `fallos` con el texto
  que ya tenían.

El comentario del portón dice el porqué del denominador: en una corrida normal
esta fase consulta **una sola** casilla, así que medir contra lo consultado
dispararía el portón justo en el caso que esto arregla.

- [ ] **Step 4: Correr toda la suite del archivo**

Run: `npx vitest run lib/agenda/canales.test.ts`
Expected: PASS, incluidos los tests que ya estaban

- [ ] **Step 5: Commit**

```bash
git add lib/agenda/canales.ts lib/agenda/canales.test.ts
git commit -m "feat(agenda): la casilla sin buzon sale de los fallos de canales"
```

---

### Task 3: Los baldes en `barrido` y en `pendientes`

**Files:**
- Modify: `lib/agenda/canales.ts`, `lib/agenda/reintentarPendientes.ts`
- Test: `lib/agenda/canales.test.ts`, `lib/agenda/reintentarPendientes.test.ts`

**Interfaces:**
- Consumes: `esCasillaQueNoExiste` (Tarea 1), `elBaldeQueCorresponde` (Tarea 2)
- Produces: `DelBarrido` y `DeLosPendientes`, los dos con `sinBuzon: string[]` y
  `conBuzon: string[]`; `revisarLaCasilla` con un séptimo parámetro opcional
  `sinBuzon?: string[]`

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("una casilla sin buzon deja de preguntar por sus otros eventos", async () => {
  // 3 eventos futuros de la misma casilla; Google tira el texto real en el primero.
  const sinBuzon: string[] = [];
  const fallos: string[] = [];
  await revisarLaCasilla(base.cliente, CASILLA, fallos, AHORA, conteoVacio(), Infinity, sinBuzon);
  expect(sinBuzon).toEqual([CASILLA]);
  expect(fallos).toEqual([]);
  expect(google.lecturas).toBe(1); // no preguntó por los otros dos
});

it("sin el balde, el fallo sigue yendo a fallos (el webhook no cambia)", async () => {
  const fallos: string[] = [];
  await revisarLaCasilla(base.cliente, CASILLA, fallos, AHORA);
  expect(fallos).toHaveLength(1);
});

it("el barrido cuenta la casilla una vez y no por evento", async () => {
  const r = await barrerLasCasillas(base.cliente, AHORA);
  expect(r.sinBuzon).toEqual([CASILLA]);
  expect(r.fallos).toEqual([]);
});

// reintentarPendientes.test.ts
it("un pendiente cuya casilla no existe no cuenta como fallo", async () => {
  const r = await reintentarLosPendientes(base.cliente, AHORA);
  expect(r.sinBuzon).toEqual([CASILLA]);
  expect(r.fallos).toEqual([]);
  expect(r.siguen).toBe(0);
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/agenda/canales.test.ts lib/agenda/reintentarPendientes.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

- `revisarLaCasilla`: séptimo parámetro `sinBuzon?: string[]`. En el `catch` de
  `leerEvento`, si `esCasillaQueNoExiste(textoDe(e))` **y** vino el balde, se
  empuja la casilla y se **corta el bucle devolviendo lo acumulado**: los demás
  eventos de esa casilla van a contestar lo mismo. Sin el balde (el webhook),
  el comportamiento de hoy no cambia: va a `fallos`.
- `barrerLasCasillas` le pasa un balde propio, arma `conBuzon` con las casillas
  que leyeron al menos un evento sin esa firma, y aplica
  `elBaldeQueCorresponde` contra el largo de `casillasActivas`.
- `reintentarLosPendientes`: la falla de Google llega como
  `enGoogle.pendiente` (una cadena), no como excepción, así que la rama de
  `if (enGoogle.pendiente)` pregunta primero por `esCasillaQueNoExiste`. Ahí
  **no se anota el pendiente como fracaso nuevo ni se cuenta en `siguen`**: el
  evento queda como estaba, que es lo correcto —no hay a quién escribirle—. El
  mismo portón contra `casillasActivas`.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/agenda/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/agenda/canales.ts lib/agenda/canales.test.ts lib/agenda/reintentarPendientes.ts lib/agenda/reintentarPendientes.test.ts
git commit -m "feat(agenda): el barrido y los pendientes tambien separan la casilla sin buzon"
```

---

### Task 4: La tabla y la reconciliación

**Files:**
- Create: `supabase/migrations/<marca>_agenda_casillas_sin_buzon.sql`,
  `lib/agenda/casillasSinBuzon.ts`, `lib/agenda/casillasSinBuzon.test.ts`

**Interfaces:**
- Consumes: `casillasActivas` (Tarea 2); los `sinBuzon`/`conBuzon` de las tres
  fases (Tareas 2 y 3)
- Produces:
  - `laTablaQueQueda(entrada: { activas: { id: string; email: string }[]; sinBuzon: string[]; conBuzon: string[]; guardadas: { usuario_id: string; casilla: string }[] }): { upsert: { usuario_id: string; casilla: string }[]; borrar: string[] }`
  - `reconciliarCasillasSinBuzon(supabase, entrada, detalle: string): Promise<{ sinBuzon: number; error: string | null }>`

- [ ] **Step 1: Escribir la migración**

`npm run migracion "agenda casillas sin buzon"`, y en el archivo la tabla del
spec (§3) más la policy de select envuelta y sólo para `es_admin()`. Sin
policies de escritura: la escribe el cron con el cliente admin. El encabezado
dice qué se rompe si el código se mergea sin ella.

**No se aplica desde acá.** Queda para el PR.

- [ ] **Step 2: Escribir los tests que fallan**

```ts
describe("laTablaQueQueda", () => {
  it("inserta la casilla mala y no toca a las sanas", () => { /* 18 activas, 1 en sinBuzon, 0 guardadas */ });
  it("borra la fila del usuario que dejó de estar activo, aunque ninguna fase lo haya mirado", () => {
    // activas = las 17 buenas; sinBuzon = []; conBuzon = []; guardadas = [el malo]
    expect(laTablaQueQueda(entrada).borrar).toEqual([ID_MALO]);
  });
  it("borra la fila de la casilla que volvió a andar", () => { /* el malo en conBuzon */ });
  it("NO borra la fila que ninguna fase alcanzó estando el usuario activo", () => {
    // el corte por tiempo: no está ni en sinBuzon ni en conBuzon
    expect(laTablaQueQueda(entrada).borrar).toEqual([]);
  });
  it("normaliza el email igual que los canales", () => {
    // activas con "Prueba.Compras@Polcecal.com ", sinBuzon con "prueba.compras@polcecal.com"
    expect(laTablaQueQueda(entrada).upsert).toHaveLength(1);
  });
  it("dos usuarios activos con la misma casilla dan dos filas", () => {
    expect(laTablaQueQueda(entrada).upsert).toHaveLength(2);
  });
  it("una casilla que no está en el padrón no se inserta", () => {
    expect(laTablaQueQueda(entrada).upsert).toEqual([]);
  });
});
```

- [ ] **Step 3: Correrlos y ver que fallan**

Run: `npx vitest run lib/agenda/casillasSinBuzon.test.ts`
Expected: FAIL

- [ ] **Step 4: Implementar `laTablaQueQueda` y `reconciliarCasillasSinBuzon` en `lib/agenda/casillasSinBuzon.ts`**

`laTablaQueQueda` es pura y compara con `comoCasilla` de los dos lados.
`reconciliarCasillasSinBuzon` hace el `upsert` con
`{ onConflict: "usuario_id" }` **sin tocar `detectado_el`** —se escriben
`casilla`, `visto_el` y `detalle`— y el `delete` con `.in("usuario_id", …)` en
lotes de 200.

El docstring del archivo dice por qué vive afuera de las fases: el camino de
arreglo —desactivar al usuario— no pasa por ninguna, porque
`ponerAlDiaLosCanales` se va por su `return` temprano cuando no hay nada que
renovar.

- [ ] **Step 5: Correr y ver que pasan**

Run: `npx vitest run lib/agenda/casillasSinBuzon.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/<marca>_agenda_casillas_sin_buzon.sql lib/agenda/casillasSinBuzon.ts lib/agenda/casillasSinBuzon.test.ts
git commit -m "feat(agenda): la tabla de casillas sin buzon y su reconciliacion"
```

---

### Task 5: El cuarto paso del cron

**Files:**
- Modify: `app/api/cron/agenda/route.ts`, `lib/core/saludDeLasSincronizaciones.ts`
- Test: `lib/agenda/casillasSinBuzon.test.ts`, `lib/core/saludDeLasSincronizaciones.test.ts`

**Interfaces:**
- Consumes: `reconciliarCasillasSinBuzon` (Tarea 4), los tres resultados de fase
- Produces: el recurso `agenda/revision-de-casillas` en `sincronizaciones`

- [ ] **Step 1: Escribir el test que falla**

```ts
it("la reconciliacion corre aunque canales no tuviera nada que renovar", async () => {
  // 17 canales frescos, el usuario malo ya desactivado, su fila en la tabla.
  // `ponerAlDiaLosCanales` se va por su return temprano.
  await correrElCron();
  expect(filasDe("agenda_casillas_sin_buzon")).toEqual([]);
});
```

```ts
it("alcanza a la casilla que solo vio el barrido, la que conserva su canal vivo", async () => {
  // El usuario que se fue: su canal vence recién en seis días, así que `canales`
  // ni la consulta; tiene eventos futuros, así que `barrido` sí.
  await correrElCron();
  expect(filasDe("agenda_casillas_sin_buzon").map((f) => f.casilla)).toEqual([CASILLA_DEL_QUE_SE_FUE]);
});
```

Y en el test del registro, que la entrada nueva esté declarada:

```ts
it("agenda/revision-de-casillas está en el REGISTRO", () => {
  expect(REGISTRO.some((e) => e.modulo === "agenda" && e.recursos.includes("revision-de-casillas"))).toBe(true);
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/agenda/casillasSinBuzon.test.ts lib/core/saludDeLasSincronizaciones.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

En el route, un cuarto bloque `try` con la misma forma que los tres de arriba:
llama a `reconciliarCasillasSinBuzon` con la unión de los tres `sinBuzon` y los
tres `conBuzon`, y registra
`{ modulo: "agenda", recurso: "revision-de-casillas", ok, filas: cuántas quedaron, error }`.
**Corre aunque alguna fase haya tirado**: en ese caso sus baldes son vacíos,
que es lo mismo que «no alcanzó a mirar» y no borra nada.

En `REGISTRO`, la entrada con `toleranciaHoras: 50` y el comentario que diga
que es el mismo número que `canales` y `barrido` porque **las tres las corre el
mismo bucle del mismo cron**.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/api/cron/agenda/route.ts lib/core/saludDeLasSincronizaciones.ts lib/agenda/casillasSinBuzon.test.ts lib/core/saludDeLasSincronizaciones.test.ts
git commit -m "feat(agenda): el cron reconcilia las casillas sin buzon y lo anota"
```

---

### Task 6: El aviso

**Files:**
- Modify: `lib/home/avisos.ts`, `lib/home/avisosDeUsuario.ts`,
  `lib/home/moduloDelAviso.test.ts`
- Test: `lib/home/avisos.test.ts`, `lib/home/avisosDeUsuario.test.ts`

**Interfaces:**
- Consumes: la tabla (Tarea 4)
- Produces: el aviso `agenda-casillas-sin-buzon` con `href: "/administracion/usuarios"`

- [ ] **Step 1: Escribir los tests que fallan**

```ts
it("el aviso de casillas sin buzon lleva a la pantalla donde se arregla", () => {
  const [a] = avisosDeConteos({ casillasSinBuzon: 1 });
  expect(a).toMatchObject({ id: "agenda-casillas-sin-buzon", cantidad: 1, href: "/administracion/usuarios" });
});
it("solo le llega a quien administra el sistema", () => {
  const avisos = [{ id: "agenda-casillas-sin-buzon", titulo: "x", cantidad: 1, href: "/x" }];
  expect(sinLoQueNoPuedeAtender(avisos, { ...NADIE, administraElSistema: false })).toEqual([]);
  expect(sinLoQueNoPuedeAtender(avisos, { ...NADIE, administraElSistema: true })).toHaveLength(1);
});
```

Y el contrato de `moduloDelAviso.test.ts` ensanchado:

```ts
it("toda entrada declara su modulo, salvo las de una persona y las que acota DE_UNA_LISTA", () => {
  for (const [id, modulo] of MODULO_POR_AVISO) {
    if (modulo === null) {
      expect(ES_POR_PERSONA.has(id) || id in DE_UNA_LISTA, `${id} no tiene modulo, no es de una persona y no esta acotado`).toBe(true);
    } else {
      expect(moduloDelAviso(id), id).toBe(modulo);
    }
  }
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/home/`
Expected: FAIL

- [ ] **Step 3: Implementar**

- En `AVISOS`: `{ clave: "casillasSinBuzon", id: "agenda-casillas-sin-buzon",
  titulo: "Usuarios activos sin casilla en el Workspace", modulo: null,
  href: "/administracion/usuarios" }`, con el comentario que explique la
  tercera forma y por qué no va en `ES_POR_PERSONA` —ahí llegaría sólo los
  lunes—.
- En `avisosDeLosModulos`, el conteo de la tabla, detrás de
  `opciones.saludDelSistema` (es un hecho de `admin_sistema`, como la salud).
- En `DE_UNA_LISTA`: `"agenda-casillas-sin-buzon": "administraElSistema"`.
- El contrato ensanchado, con el comentario de qué sigue poniéndose en rojo:
  una entrada sin módulo que no esté en ninguna de las dos listas.

Su número **sí** se imprime: no entra como excepción en `suNumeroSeMuestra`,
porque cuenta cosas de verdad.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/home/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/home/avisos.ts lib/home/avisosDeUsuario.ts lib/home/moduloDelAviso.test.ts lib/home/avisos.test.ts lib/home/avisosDeUsuario.test.ts
git commit -m "feat(agenda): avisar de los usuarios activos sin casilla del Workspace"
```

---

### Task 7: La prevención en las tres puertas

**Files:**
- Create: `lib/core/buzonDelWorkspace.ts`, `lib/core/buzonDelWorkspace.test.ts`,
  `lib/core/altaDeUsuario.test.ts`
- Modify: `app/api/administracion/usuarios/route.ts`,
  `app/api/administracion/usuarios/[id]/route.ts`,
  `app/api/remises/empleados/[id]/cuenta/route.ts`

**Interfaces:**
- Consumes: `esCasillaQueNoExiste` (Tarea 1)
- Produces: `comprobarElBuzon(email: string): Promise<"existe" | "no-existe" | "no-se-pudo-comprobar">`

- [ ] **Step 1: Escribir los tests que fallan**

```ts
describe("comprobarElBuzon", () => {
  it("la firma de no-existe da no-existe", async () => { /* el Google de mentira tira el texto real */ });
  it("un token que sale da existe", async () => { /* ... */ });
  it("Google caído da no-se-pudo-comprobar, no no-existe", async () => { /* tira un timeout */ });
  it("sin GOOGLE_SERVICE_ACCOUNT_JSON da no-se-pudo-comprobar", async () => { /* ... */ });
});

describe("las tres puertas", () => {
  it("el alta de administración se niega con 400 y no crea nada", async () => { /* ... */ });
  it("el alta de administración sigue, con aviso, si Google no contesta", async () => { /* ... */ });
  it("el alta de un chofer de Remises se niega igual", async () => { /* ... */ });
  it("el PUT que sólo manda activo:true igual valida, sin email en el cuerpo", async () => {
    // El cuerpo es { activo: true }. El email sale de la fila, no del request.
    expect(respuesta.status).toBe(400);
  });
  it("el PUT que no reactiva no le pregunta nada a Google", async () => {
    // cuerpo { nombre: "X" } sobre un usuario ya activo: cero llamadas
    expect(google.llamadas).toBe(0);
  });
});
```

- [ ] **Step 2: Correrlos y ver que fallan**

Run: `npx vitest run lib/core/buzonDelWorkspace.test.ts lib/core/altaDeUsuario.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

`comprobarElBuzon` pide `obtenerToken([SCOPE_CALENDAR], email)` y traduce: la
firma → `"no-existe"`, un token → `"existe"`, **cualquier otra cosa** →
`"no-se-pudo-comprobar"`. Su docstring dice que es el mismo criterio angosto de
la lectura por la otra punta: sólo puede negar ante una prueba, nunca ante una
caída de Google.

En las tres rutas, antes de crear o reactivar. En el `PUT`, **lo que la dispara
es el estado resultante** —que el usuario quede activo cuando no lo estaba— y
no la presencia de `email` en el cuerpo, que nunca viene. Un comentario al lado
lo dice, porque es el agujero que no da error.

- [ ] **Step 4: Correr y ver que pasan**

Run: `npx vitest run lib/core/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/core/buzonDelWorkspace.ts lib/core/buzonDelWorkspace.test.ts lib/core/altaDeUsuario.test.ts app/api/administracion/usuarios/route.ts "app/api/administracion/usuarios/[id]/route.ts" "app/api/remises/empleados/[id]/cuenta/route.ts"
git commit -m "feat(administracion): no dejar crear ni reactivar un usuario sin casilla del Workspace"
```

---

### Task 8: La marca en la pantalla de usuarios

**Files:**
- Modify: `app/api/administracion/usuarios/route.ts` (el `GET`),
  `app/(app)/administracion/usuarios/`

- [ ] **Step 1: Escribir el test que falla**

```ts
it("si la tabla todavía no existe, el GET contesta los usuarios y dice que no pudo comprobarlo", async () => {
  // El doble hace fallar la lectura de agenda_casillas_sin_buzon con 42P01.
  expect(cuerpo.usuarios).toHaveLength(18);
  expect(cuerpo.sinBuzonComprobado).toBe(false);
});
```

- [ ] **Step 2: Correrlo y ver que falla**

Run: `npx vitest run lib/core/altaDeUsuario.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

El `GET` lee la tabla en una **consulta aparte** —no un embed: `usuarios` ya
tiene más de un camino a varias tablas y un embed ambiguo contesta 300 que
ningún test local ve— y tolera su error devolviendo
`sinBuzonComprobado: false`. La pantalla marca la fila del usuario afectado
diciendo las dos cosas: que esa casilla no existe en el Workspace y que, como
el email no se edita, la salida es desactivarlo y crearlo de nuevo bien. Si
`sinBuzonComprobado` es `false`, una línea que lo diga, en vez de callar.

- [ ] **Step 4: Correr y ver que pasa**

Run: `npx vitest run lib/`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app/api/administracion/usuarios/route.ts "app/(app)/administracion/usuarios"
git commit -m "feat(administracion): marcar al usuario cuya casilla no existe en el Workspace"
```

---

### Task 9: La documentación y el comentario falso

**Files:**
- Modify: `docs/AGENDA.md`, `app/api/cron/agenda/route.ts` (docstring),
  `CLAUDE.md` (el renglón de la Agenda)

- [ ] **Step 1: Corregir el docstring que miente**

El de `app/api/cron/agenda/route.ts` dice «**Corre a las 5 UTC, antes que todos
los demás**» y `vercel.json` lo corre `0,10,20,30,40,50 * * * *`. Decir cada
diez minutos, y nombrar el cuarto paso.

- [ ] **Step 2: La sección de `docs/AGENDA.md`**

Reemplazar la frase «habría que decidir qué hace el sistema con él» por lo que
hace, con: la cronología del 24/11 al 03/12 (1.381 corridas, 9,6 días); que las
**tres** fases fallaban igual y que `barrido` detecta antes que `canales` en el
caso de quien se va; que el denominador del portón es el padrón y no lo
consultado, con el porqué; que el canal huérfano de un usuario inactivo se
deja vencer a propósito; y las tres puertas del alta.

- [ ] **Step 3: El renglón de `CLAUDE.md`**

En la fila de la Agenda, una línea con el spec, el plan y las dos o tres cosas
que no se deducen del código.

- [ ] **Step 4: Verificación de la casa, sobre el commit**

```bash
npm test
npm run tipos
NODE_OPTIONS=--max-old-space-size=8192 npm run build
node scripts/revisar-arbol-commiteado.mjs HEAD
```

- [ ] **Step 5: Commit y push**

```bash
git add docs/AGENDA.md app/api/cron/agenda/route.ts CLAUDE.md
git commit -m "docs(agenda): que hace el sistema con una casilla que no es buzon del Workspace"
```

El PR lleva **arriba de todo** el SQL de la migración listo para copiar y la
frase de qué se rompe si se mergea sin aplicarla: las tres fases del cron en
rojo con `42P01` y `/administracion/usuarios` sin las marcas.
