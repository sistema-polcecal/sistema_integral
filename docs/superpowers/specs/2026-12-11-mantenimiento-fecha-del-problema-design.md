# Avisos: la fecha del problema, aparte de la del aviso

Un aviso va a poder decir **cuándo pasó la falla**, que no siempre es el día en
que alguien la avisó. Hoy tiene una sola fecha y eso no se puede distinguir.

## Qué se quiere y por qué

La planilla de avisos tiene una columna `FECHA` y la tabla `avisos` la guarda
en `fecha`. Además hay `created_at`, que es cuándo entró el registro. Lo que
falta es el tercer dato, que es el que de verdad le importa a Mantenimiento:
**el día en que la máquina empezó a fallar**.

Ese tercer dato no existe hoy en ninguna parte: `created_at` y `fecha` ya están
separados, pero las dos hablan de cuándo se enteró el sistema, no de cuándo
empezó la falla. El usuario agrega la pregunta al formulario de Google —que es
por donde entran todos los avisos— y su respuesta cae en una columna nueva.
`FECHA` **queda como está**.

## Lo que hay hoy (medido entre el 10 y el 14/12/2026)

- **La pestaña `AVISOS` no es la hoja de respuestas: es un derivado.** El libro
  `GOOGLE_SHEETS_AVISOS_ID` (`1Iyfy3Az…`) tiene **una sola pestaña**, y sus
  columnas son `QUERY(IMPORTRANGE(…))` contra **otro libro**,
  `1ov0MtSUChNt_cJDZe-VgDUy2fI9BB0NxgfCR1YqQKDU`, pestaña
  `Respuestas de formulario`:

  | Celda | Qué trae | De dónde |
  |---|---|---|
  | `A2` | A, B (`FECHA`), C | `QUERY(… "A2:V10000", "SELECT Col1,Col2,Col6")` |
  | `D3` | D | `FILTER(FLATTEN(… "G2:U10000"), …)` |
  | `E2` | E, F | `QUERY(… "V2:W10000", "SELECT Col1, Col2")` |
  | `G2` | G | `QUERY(… "A2:V10000", "select * where Col4=…")` |
  | `G3`, `G4`… | G | `TEXTJOIN(" ", TRUE, H3, I3)`, una por fila |
  | `H3`, `I3` | H, I | `IMPORTRANGE(…, "Respuestas de formulario!D3:D")` y `E3:E` |
  | `L2` | L | `QUERY(… "w2:x10000", "SELECT Col2")` |

  **Todo eso referencia por posición** (`Col1`, `Col2`, `Col6`, y los rangos
  `A2:V`, `G2:U`, `V2:W`, `w2:x`, `D3:D`, `E3:E`).

- **El comentario de `lib/mantenimiento/planillaDelAviso.ts` dice que esa
  planilla «es la hoja de respuestas del formulario».** No lo es, y la
  distinción no es cosmética: decide dónde se mira cuando una columna trae otra
  cosa. Se corrige en esta tarea.

- `lib/mantenimiento/avisos.ts` también lee **por posición**, con el mapa `COL`
  (A = 0 … L = 11). Su propio docstring ya avisa: *«Si alguien inserta una
  columna en el medio, esto se rompe en silencio»* — y cita el caso en que el
  código leía las observaciones de la K, que hoy es la imagen.

- La tabla `avisos` ya tiene `fecha` y `created_at` **por separado**.

- `POST /api/mantenimiento/avisos` **ya acepta `fecha` en el cuerpo** y la
  valida con `fechaDeLaCarga()` (rechaza lo ilegible, lo futuro y lo de más de
  un año). Ningún formulario se la manda.

- **Ni `NuevoAvisoModal` ni `FormularioAvisoOffline` tienen campo de fecha.**
  `lib/core/mandarOEncolar.ts` lo dice textual: *«el formulario de aviso no
  tiene campo de fecha, así que con el reloj adelantado la ruta contesta 400 y
  quien cargó no tiene dónde corregirlo»*.

- **Ningún aviso se cargó nunca desde la app**: `app_created` está en `false` en
  los 309 que devolvió la consulta. La planilla llega hasta `A311`; los dos que
  faltan son de hoy y todavía no se sincronizaron. O sea que, al día de hoy,
  **el formulario de Google es la única puerta de entrada real**.

- La cuenta de servicio `sheets-reader@mantenimientopp.iam.gserviceaccount.com`
  **no tiene acceso al libro de respuestas** (lo comprobé: «The caller does not
  have permission»). El `IMPORTRANGE` funciona porque corre con el permiso del
  dueño de la planilla, no con el nuestro.

- **La pestaña `AVISOS` tiene hoy `columnCount: 12` exactas**: la `M` no existe
  todavía. Hasta que el usuario la cree, una fila de trece celdas no tiene
  dónde entrar.

- **El libro es `locale: es_MX`** (`timeZone: America/Araguaina`). Eso importa
  por lo que dice `lib/core/fechaDeSheets.ts` en su propio encabezado: *«Se
  escribe el serial y NO el texto… La planilla del formulario es `es_MX` hoy y
  puede no serlo mañana. Un número no se interpreta»*.

- **`filaParaLaPlanilla` escribe `FECHA` como texto `d/m/aaaa`** (`fechaAR`), que
  es justo lo que esa regla prohíbe. Hoy no rompe nada —`es_MX` lee d/m, y
  además ningún aviso se cargó nunca desde la app—, pero está latente y esta
  tarea es la que empieza a ejercitarlo.

- **`texto()` convierte `#REF!` y `#N/A` en `null` sin decir nada**, a propósito
  (hay una fórmula de esa planilla que deja el error en la celda de quién
  avisó). O sea que una columna cuyo `IMPORTRANGE` se cae es indistinguible de
  una columna vacía.

## Objetivos

- El SdG guarda, sincroniza y muestra la fecha del problema que llega del
  formulario.
- Las dos altas de la app —con señal y sin señal— la pueden cargar.
- Vacía quiere decir **«no se cargó»**, y se ve que está vacía.

## No-objetivos

- **No cambia nada de lo que hoy se calcula con `FECHA`**: el MTBF, el historial
  del equipo y el orden de la lista siguen saliendo de ahí. Si algún día el
  historial tiene que usar la del problema, es otra decisión y otro trabajo.
- No se rellenan los 309 avisos que ya están.
- El SdG no escribe ni la columna de `Respuestas de formulario` ni la fórmula de
  `AVISOS`: las pone el usuario a mano. Leer sí; escribir es la planilla de
  producción.

## Anti-objetivos (qué sería un fracaso aunque «funcione»)

- **Que la columna nueva se lea por posición y un día traiga otra cosa sin que
  nadie se entere.** Ya pasó una vez en esta misma pestaña.
- **Que vacío se convierta en hoy, o en la fecha del aviso.** Es la forma exacta
  del error que dio vuelta 885 fechas en Compras: un dato que nadie eligió,
  indistinguible de uno real.
- **Que la columna se inserte en el medio de `Respuestas de formulario`.** Eso
  corre todos los `Col N` y los rangos de arriba: `FECHA` pasaría a traer otra
  cosa y el SdG la importaría sin notarlo.

## Restricciones

- **La migración la corre una persona.** El código que nombre la columna nueva
  no se pushea hasta que esté aplicada: nombrarla antes rompe el `select("*")`
  de la pantalla de avisos y la sincronización, que hoy andan.
- **La planilla manda**: lo que ella deja de traer se borra. La columna nueva
  entra en ese mismo régimen.
- `revisar-exportaciones`: toda ruta que toque un campo que se exporta tiene que
  exportar.
- `agregarFila` escribe con `USER_ENTERED`, así que **una fecha va como serial**
  con `serialDelDia()` y nunca como texto. Es la regla medida del núcleo, y la
  escribe el mismo archivo que la lee.

## Approaches

**A. Columna nueva en `AVISOS` que trae la de respuestas, y columna nueva en la
tabla.** *(elegida)* La `M` de `AVISOS` lleva un `IMPORTRANGE` de la columna que
agregue el usuario, copiando el patrón que ya usan la H y la I. `avisos.ts` suma
la posición al `COL`, `filaDeAviso` devuelve el campo, y de ahí la
sincronización lo guarda sola: hace un `upsert` del objeto entero, no campo por
campo. El alta de la app escribe su valor literal en su propia fila, como ya
hace con la `J`.

**B. Que el SdG lea el libro de respuestas directo.** No tocaría ninguna fórmula
de `AVISOS` —que es exactamente lo que dejó las once pestañas de Compras en
blanco el 19/10/2026—, pero pide compartir ese libro con la cuenta de servicio,
una variable de entorno más, leer dos libros por corrida y cruzarlos por N° OA.
Más piezas para el mismo dato, y una lectura más que puede fallar.

**C. Que la fecha del problema viva sólo en el SdG**, sin planilla. Descartada
con el número: los 309 avisos entraron por el formulario y **ninguno** por la
app, así que el campo quedaría vacío para todos.

El usuario eligió **A**.

## El diseño

### 1. La planilla — hecho por el usuario el 17/12/2026, comprobado

Está puesta y es la que dice este diseño. Comprobado contra la planilla real ese
día:

- `AVISOS` pasó a **`columnCount: 13`**.
- `M1` dice exactamente **`FECHA DEL PROBLEMA`**.
- `M3` es
  `=IMPORTRANGE("1ov0MtSUChNt_cJDZe-VgDUy2fI9BB0NxgfCR1YqQKDU", "Respuestas de formulario!Y3:Y")`,
  o sea la **`Y`** del libro de respuestas, **con el mismo desfasaje de fila que
  la `H` y la `I`** (arranca en la 3 y lee desde la 3). Eso es lo que hace que
  quede alineada: la `H` y la `I` usan ese mismo desfasaje y hoy traen, fila por
  fila, el nombre que corresponde a cada aviso.
- **La columna está vacía en las 313 filas**, porque la pregunta del formulario
  es nueva y todavía nadie la contestó. Por eso **la comprobación contra un
  aviso conocido no se puede hacer todavía**: queda para la primera respuesta
  real, y es la única que distinguiría «alineada» de «cada aviso con la fecha
  del de al lado».

**Lo que falta en la planilla: el formato de la `M`.** Medido el 17/12/2026, la
`B` (`FECHA`) tiene `numberFormat: DATE, d/M/yyyy` y la `M` **no tiene ninguno**.
Una fecha llega ahí como serial por los dos caminos —el `IMPORTRANGE` de una
pregunta de tipo fecha, y el alta de la app—, así que sin formato las dos se van
a ver como `46035`. Se arregla copiándole a la `M` el formato de la `B`.

### 1-bis. Cómo se decidió eso (queda por si hay que rehacerlo)

En el formulario de Google, la pregunta nueva es **de tipo fecha** —confirmado
por el usuario—, no de texto corto. Importa: una respuesta de texto como «a
principios de diciembre» la leería `fechaDeSheets` como `null`, y eso la vuelve
idéntica a «nadie la cargó», que es el objetivo que esta tarea viene a cumplir.

En `Respuestas de formulario`, la columna nueva va **al final**, después de la
última que hoy existe. Las fórmulas de `AVISOS` llegan hasta la `X`, así que una
columna más allá no corre nada de lo que ya está.

En `AVISOS`, columna **`M`** (la primera libre después de `Observaciones`):

- `M1`: el encabezado, exacto — **`FECHA DEL PROBLEMA`**.
- `M3`: un `IMPORTRANGE` **con el mismo desfasaje de fila que `H3` e `I3`**, que
  son las que hoy quedan alineadas con el resto:

  ```
  =IMPORTRANGE("1ov0MtSUChNt_cJDZe-VgDUy2fI9BB0NxgfCR1YqQKDU", "Respuestas de formulario!<L>3:<L>")
  ```

  donde `<L>` es la letra de la columna nueva — resultó la **`Y`**.
  **Comprobarlo contra un aviso conocido antes de darlo por bueno**: que la fila
  de `A307` muestre en `M` la fecha que esa persona cargó, y no la del renglón
  de al lado. Un desfasaje de una fila acá no rompe nada y le pone a cada aviso
  la fecha de otro.

- **La columna `M` se formatea como fecha.** Una fecha llega ahí como serial, y
  un serial en una celda sin formato se ve como `46035`.

La pestaña tenía **doce columnas exactas** antes de esto, así que la `M` tiene
que existir antes de que la app cargue su primer aviso: si no, la fila de trece
celdas no entra.

### 2. La base — migración que corre el usuario

```sql
alter table public.avisos add column fecha_del_problema date;
```

Con el encabezado que explique por qué son tres fechas y no una:
`created_at` es cuándo entró el registro, `fecha` cuándo se avisó, y
`fecha_del_problema` cuándo empezó a fallar la máquina.

**Se llama `fecha_del_problema` y no `fecha_aviso`, y es una decisión.** Un
`fecha_aviso` al lado de `fecha` es el mismo par que `fecha_tomado` /
`fecha_descanso` en los francos: dos nombres parecidos para dos cosas distintas,
y confundirlos fue el bug que pintó 35 huecos un lunes. El nombre largo no se
confunde con nada.

### 3. El código

**`lib/mantenimiento/avisos.ts`**

- `COL.fechaDelProblema = 12`.
- Una constante con el encabezado esperado, exportada: es lo que ata el código a
  la planilla en un solo lugar.
- `AvisoLeido.fecha_del_problema: string | null`, leído con `fechaDeSheets()`
  —que resuelve d/m y no m/d, y un serial directo—.
- `filaParaLaPlanilla`: la fila crece hasta la `M` y escribe **el serial**, con
  `serialDelDia()`. Vacío si no vino.
- **`FECHA` pasa a escribirse igual**, por serial, y `fechaAR` desaparece. Son
  dos líneas en la misma función; dejar dos formatos de fecha en la misma fila
  sería escribir la trampa al lado del arreglo. Hoy no cambia ningún dato
  —ningún aviso se cargó desde la app— y saca de encima el único lugar del
  módulo que todavía le confiaba una fecha al locale de la planilla.
- **Una función pura nueva que compare la fila de encabezados contra la que el
  código espera**, las trece. Devuelve qué columna no coincide, no un booleano.
  La comparación va normalizada (sin acentos, sin mayúsculas, sin espacios de
  más) con el `norm` que ya está en `planilla.ts`: ese encabezado lo tipea una
  persona.
- **Una función pura que diga si una celda trae un error de fórmula**
  (`#REF!`, `#N/A`, …). `texto()` los convierte en `null` sin ruido, y acá hace
  falta distinguirlos de una celda vacía.

**`lib/mantenimiento/sincronizar.ts`**

- `sincronizarAvisos` comprueba **los trece encabezados antes de leer las filas**,
  y si alguno no coincide **no importa nada**: se anota la corrida como
  `ok: false` con el motivo —qué columna esperaba qué y qué encontró— y se
  vuelve. La pantalla de Avisos lo muestra en rojo.

  **Esto cambia respecto del primer borrador, que decía «no se aborta».** El
  motivo: la comprobación vive en `AVISOS`, y ahí la causa más probable de que
  un encabezado deje de decir lo que decimos es que **alguien corrió las
  columnas** — y entonces `FECHA`, `DESCRIPCIÓN`, `OT ASIGNADA` e `Imagen`
  también se están leyendo de donde no son. Como el `upsert` escribe el objeto
  entero y la planilla manda, seguir importando es el único caso en que la
  defensa detecta el problema **y lo deja hacer daño igual**. Frenar deja la
  base como estaba; seguir la corrompe.

- **Un `#REF!` en la columna nueva no borra lo guardado.** Si alguna fila trae
  un error de fórmula en la `M`, `fecha_del_problema` **se deja afuera del
  `upsert` de toda la corrida** —el lote va con las mismas claves para todas las
  filas, así que es la corrida entera o ninguna— y la corrida se anota con el
  motivo. Sin esto, un `IMPORTRANGE` caído pone el campo en `null` en los 311
  avisos, y nada lo distingue de «todavía nadie la cargó». El encabezado no
  cubre este caso: `M1` es un literal que sigue intacto mientras `M3` se rompe.

- Lo demás sale solo: el `upsert` manda el objeto entero.

**`app/api/mantenimiento/avisos/route.ts`**

- Acepta `fecha_del_problema` en el cuerpo.
- **No se valida con la misma vara que `fecha`, y las dos diferencias son el
  punto de este campo:**
  - **Ausente quiere decir `null`, no hoy.** `fecha` sin valor se completa con
    el día de hoy porque la carga es en el momento; la del problema sin valor es
    un dato que nadie tiene, y ponerle hoy sería inventarlo.
  - **No tiene tope hacia atrás.** El de doce meses de `fechaDeLaCarga` se
    escribió contra *el reloj de un teléfono que perdió la pila*, y acá la fecha
    la elige una persona en un calendario. Este campo existe justamente para
    decir «esto viene fallando desde hace rato», y rechazarlo deja la carga sin
    señal parada **para siempre**: un 400 es definitivo para la cola. El usuario
    pidió «por lo menos un mes atrás»; sin piso eso se cumple y no hay una
    frontera arbitraria que explicarle a nadie.
- Lo que sí se rechaza con 400 y su motivo: **lo ilegible y lo futuro**.
- Esa lógica vive en una **función pura propia** —no en el cuerpo de la ruta—
  para poder probarla: es lo que ya hizo `repartirRegistroDeOT`.
- **La ruta comprueba los encabezados antes de escribir la fila.** Es gratis: ya
  lee la pestaña entera para calcular el próximo N° OA (`filas.slice(1)`), así
  que tiene la fila 1 en la mano. Hoy escribe por posición y a ciegas sobre la
  planilla de producción: con una columna corrida, la fecha iría a parar encima
  de `Observaciones` sin que nada chille. Si no coinciden, **502** —pasajero
  para la cola, así que la carga queda y se reintenta— con el motivo.
- Y como el campo se exporta, se escribe en la planilla en la misma alta
  (`filaParaLaPlanilla` ya lo cubre: es la fila nueva, no un update).

**Los dos formularios**

- `NuevoAvisoModal.tsx`: un campo de fecha, **opcional**, rotulado para que se
  entienda que no es la de hoy — algo como «Cuándo empezó el problema», con la
  aclaración de que se deja vacío si no se sabe.
- `app/cargar/FormularioAvisoOffline.tsx`: el mismo campo, agregado también a
  `VACIO` para que el borrador lo conserve.
- **Los dos selectores llevan `max` en el día de hoy**, así que una fecha futura
  no se puede elegir. No es cosmético: `mandarOEncolar` marca
  `fechaDelReloj: true` cada vez que nadie tipeó `fecha`, y con eso el cartel de
  `app/cargar/envio.tsx` le diría «corregí la hora del aparato» a alguien cuyo
  problema es otro campo, que él mismo puede arreglar. Haciendo inalcanzable el
  400 desde el formulario, ese consejo equivocado no llega a aparecer.
- `mandarOEncolar` **no se toca**: su trato especial es sólo para `fecha` (la que
  pone el reloj del teléfono cuando nadie la escribió). La del problema viaja en
  el cuerpo como un campo más, y vacía viaja vacía.

**La pantalla**

- La tabla y las tarjetas **siguen mostrando `FECHA`** donde la muestran hoy: es
  el dato que todos conocen y el que ordena la lista.
- La del problema se muestra **sólo cuando existe y es distinta** de `FECHA`.
  Con 309 avisos que la van a tener vacía, una columna de blancos es ruido que
  se deja de mirar.
- Va en **las dos pantallas que muestran un aviso**: `/mantenimiento/avisos` y
  `/mis-avisos`. Las dos leen con `select("*")`, así que el dato ya les llega.

**`lib/mantenimiento/types.ts`**: el campo nuevo en `Aviso`.

### 4. Qué se testea

Vitest sobre lo puro, que es donde están las decisiones:

- `filaDeAviso` lee la `M` —serial y texto— y la devuelve como ISO; una celda
  vacía da `null`.
- `filaParaLaPlanilla` escribe la `M` **como serial** y **deja la `L` donde
  estaba**: la fila crece, no se corre. Y `FECHA` también sale como serial.
- La comprobación de encabezados: los trece iguales → sigue; uno cambiado, uno
  de menos y las columnas corridas un lugar → los tres dicen **cuál** falló, no
  sólo que algo falló.
- La detección de error de fórmula: `#REF!` y `#N/A` se distinguen de una celda
  vacía.
- La función de la ruta: ausente → `null`; ilegible y futura → el motivo; **una
  de hace tres años → la fecha, no un error** —es el caso que el tope de doce
  meses rechazaba y que acá tiene que pasar—.

### 5. El orden, que importa

1. ~~El usuario agrega la columna en `Respuestas de formulario`, la `M` en
   `AVISOS` con su fórmula y su encabezado, y pasa la letra y el encabezado.~~
   **Hecho el 17/12/2026** (`Y` allá, `M` acá, `FECHA DEL PROBLEMA`).
2. Falta **el formato de fecha de la `M`**, y conviene que esté antes de la
   primera respuesta: si no, la primera persona que conteste la pregunta va a
   ver un `46035` en la planilla y va a creer que algo se rompió.
3. Se escribe la migración; **el usuario la corre**.
4. Recién entonces se pushea el código que nombra `fecha_del_problema`.

Entre el push y la migración hay una ventana en la que el deploy ya salió y el
SQL todavía no corrió: nombrar la columna ahí rompe lo que hoy anda.

La comprobación de alineación —que la `M` de un aviso traiga **su** fecha y no
la del de al lado— **sólo se puede hacer con la primera respuesta real**, porque
hoy la columna está vacía en las 313 filas. Es lo primero que hay que mirar
cuando aparezca.

## Lo que queda a criterio de quien lo construya

- El texto exacto de los rótulos y de la ayuda de los dos formularios.
- Dónde aparece la fecha del problema en la fila y en la tarjeta del aviso.
- El texto del mensaje cuando el encabezado no coincide, con la única condición
  de que nombre la columna y diga qué se dejó de leer.

## El riesgo que queda, y uno que ya estaba

**El que agrega esta tarea** es el de siempre en esa pestaña: una columna que se
mueva en el libro de respuestas se lleva puesto el `IMPORTRANGE` de la `M`. Las
dos defensas tapan lo que se puede tapar —que un encabezado de `AVISOS` deje de
ser el que creemos, y que la `M` venga con un error de fórmula—; lo que no ve
nadie desde acá es que la `M` siga ahí, sin error, **trayendo otra columna** del
libro de respuestas. El SdG no puede leer ese libro, así que no hay con qué
comparar. Si eso pasa, cada aviso va a tener una fecha del problema plausible y
equivocada, y lo único que lo va a delatar es que alguien la mire y no cierre.

**Y uno que esta tarea elige no cubrir**: frenar la importación ante un
encabezado distinto quiere decir que **un retoque inocente en la planilla
—renombrar `Imagen` a `IMAGEN`, agregar un espacio— corta la sincronización
hasta que alguien lo note**. La comparación normalizada se come las mayúsculas,
los acentos y los espacios de más, que es lo que hace esa clase de retoque
inofensiva; un renombre de verdad va a frenar, y eso es a propósito: el motivo
sale en rojo en la pantalla de Avisos y dice qué columna y qué encontró.

**Y uno que ya estaba, que no es de esta tarea pero conviene que esté escrito:**
el alta de la app agrega su fila **debajo** de los derrames
(`A2`, `D3`, `E2`, `H3`, `I3`, `L2`). La próxima respuesta del formulario hace
crecer esos derrames un renglón, y si justo abajo hay una fila literal escrita
por la app, el derrame choca y la pestaña se llena de `#REF!`. Nunca pasó porque
**ninguno de los 309 avisos se cargó desde la app**. La `M` suma un derrame más
y no cambia esa forma. Arreglarlo es otro trabajo —el alta tendría que insertar
la fila en vez de agregarla al final, o la pestaña dejar de ser un derrame—, y
el día que alguien empiece a cargar avisos desde la app va a aparecer solo.
