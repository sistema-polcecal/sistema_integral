# Alimentación F1 y F2 — la granulometría de lo que entra al molino

**Fecha:** 02/12/2026
**Módulo:** Calidad → Ensayos
**Pantalla:** `/calidad/ensayos/alimentacion`, en el menú «Alimentación F1 y F2»

---

## Para qué

Gerencia controla si la mezcla que entra a los molinos está bien, y lo hace
mirando **seis números**: cuánta piedra, cuánto binder y cuánta arena tiene lo
que alimenta a cada molino.

Hoy esos seis números viven en una esquina de la planilla
[`Granulometrías alimentación F1 y F2`][planilla], pestaña
`Granulometrías alimentación`. Para que existan, alguien tiene que tipear cada
ensayo como **un par de columnas nuevas** —los doce retenidos en gramos y el
porcentaje de cada uno— y además acordarse de extender dos fórmulas que
enumeran celda por celda.

[planilla]: https://docs.google.com/spreadsheets/d/1T2e4oWDKBUPwx46YGKhjFAIfB_1aknS79v9vWGFLZyk/edit?gid=378967177

Eso ya falló: **el promedio ponderado tiene una fecha afuera en los dos
bloques** —a Filler 1 le falta el par `V/W` de catorce, a Filler 2 el `T/U` de
trece—. No falla, no avisa, y nadie lo puede ver sin leer la fórmula.

El pedido, en las palabras del usuario: *«Genera una nueva sección en calidad
ensayos, que se llame alimentación F1 y F2. En esa construí la misma tabla del
sheets que almacena por días, donde se calcule el porcentaje de cada malla
solo, y que cada dato histórico arme el promedio y lo presente en una tabla o un
indicador aparte. Que eso es lo que tiene que ver gerencia y es la tablita
chiquita de la derecha.»*

---

## Qué es un ensayo de alimentación, y qué no

**No es un ensayo de producto.** `/calidad/ensayos` mide el producto terminado:
Filler 1 y Filler 2 ahí son **finuras**, no molinos. Esto mide la **piedra que
entra** a esos molinos. Son dos cosas distintas que se llaman igual, y
`lib/produccion/molinos/formato.ts` ya se topó con la misma ambigüedad: por eso
su `nombreDelMolino()` nunca dice «Filler 1» pelado sino «molino Filler 1».
**Esta pantalla hace lo mismo.**

Un ensayo es: un molino, una fecha, la muestra inicial en gramos, y lo que quedó
retenido en cada uno de **doce tamices**.

| Tamiz | Abertura | Balde |
|---|---|---|
| `1"` | 25,4 mm | Piedra |
| `7/8"` | 22,6 mm | Piedra |
| `5/8"` | 16 mm | Piedra |
| `1/2"` | 12,7 mm | Piedra |
| `3/8"` | 9,51 mm | **Binder** |
| `#4` | 4,76 mm | Arena |
| `#12` | 1,68 mm | Arena |
| `#20` | 0,841 mm | Arena |
| `#50` | 0,297 mm | Arena |
| `#100` | 0,149 mm | Arena |
| `#200` | 0,074 mm | Arena |
| `#325` | 0,044 mm | Arena |
| *(lo que pasa la #325)* | — | Arena |

**Los cinco gruesos son pulgadas y los siete finos son números de malla.** Eso
es lo que impide meter esto en el catálogo de Ensayos: `calidad_ensayos_productos.mallas`
es una lista de enteros donde un `1` quiere decir malla #1, y acá quiere decir
una pulgada. Se guarda **la abertura en milímetros**, que es lo físico; el
rótulo (`1"`, `#4`) vive en código porque los doce no cambian.

**Los rótulos de la planilla no dicen dónde cortan de verdad.** Dice «Arena
(0 a 6mm)» y el corte real es el `#4`, **4,76 mm**; dice «Binder (6 a 10mm)» y
es sólo el `3/8"`, **9,51 mm**; dice «Piedra (mayor a 12)» y arranca en el
`1/2"`, **12,7 mm**. No hay tamiz de 6 ni de 10 mm en el juego, así que se usó
el más cercano.

**La pantalla del SdG nombra el tamiz; la planilla conserva sus rótulos.**
Preguntado al usuario el 02/12/2026: son los nombres que gerencia ya conoce de
memoria y los números no cambian, así que renombrarle tres filas a la planilla
que mira todos los días es un costo sin beneficio. Queda la incomodidad de que
el SdG escriba un rótulo que su propia pantalla dice de otro modo — asumida a
propósito, y por eso está escrita acá.

---

## Goals

1. Cargar un ensayo en el SdG: molino, fecha, muestra inicial y doce retenidos,
   **todo en gramos**.
2. **Ningún porcentaje se tipea.** El `%` de cada tamiz es `gramos / muestra
   inicial`, calculado.
3. La tabla histórica, con la misma forma que la planilla: fechas a lo ancho,
   tamices a lo alto.
4. Los seis números, sobre **todo el histórico**, arriba de todo.
5. La planilla sigue mostrando lo mismo, escrita por el SdG.

## Non-goals

- **Límites y alarmas.** Preguntado explícitamente: *«No se comparan con nada,
  solo preciso los números.»* No se carga nada en `calidad_ensayos_limites`, no
  hay aviso en la campana y no hay push.
- **Curva granulométrica y comparador.** No se pidió, y el juego de tamices no
  es ninguno de los dos que declara el catálogo de Ensayos.
- **Entrar al catálogo de productos de Ensayos.** Ver arriba.
- **Arreglar los datos viejos.** Los ensayos raros que se listan más abajo se
  importan tal como están y se señalan; corregirlos es del laboratorio.

## Anti-goals

Lo que haría de esto un fracaso aunque funcione:

- **Que los seis números cambien al mudarse al SdG.** Tienen que reproducir lo
  que la planilla muestra. Está verificado dos veces, con seis días y dos
  ensayos de diferencia: el 02/12/2026, calculados desde los gramos crudos, dan
  **69,26 · 7,84 · 22,90** para Filler 1 y **59,58 · 7,97 · 32,45** para
  Filler 2, contra los `69,25 / 7,84 / 22,91` y `59,6 / 8,0 / 32,4` escritos en
  la planilla. La diferencia es redondeo.
  **Esos seis números no son el aserto del test**: ver «Nada de la planilla se
  escribe en el código».
- **Que una celda vacía se vuelva un cero sin decirlo.** Son dos cosas
  distintas y la planilla las confunde; ver «Vacío no es cero».
- **Que la escritura del SdG borre un ensayo que alguien tipeó en la planilla.**
  Ver «Lo que hay que hacer antes de desplegar».

---

## Constraints

- **La cuenta de servicio puede escribir la planilla.** Verificado el
  02/12/2026: `sheets-reader@mantenimientopp.iam.gserviceaccount.com` obtiene
  token con scope de escritura y la metadata vuelve 200. **La pestaña no tiene
  ninguna protección.**
- **La pestaña tiene 42 columnas y al 02/12/2026 la última usada es la `AP`, o
  sea la 42.** Está llena. `asegurarColumnas()` hace falta en la **primera**
  escritura, no dentro de unos meses.
- **Una columna es de toda la hoja, y los dos bloques se pisan de costado.** Al
  02/12/2026 el resumen de Filler 1 es `AF`/`AG`/`AH` y el de Filler 2
  `AD`/`AE`/`AF`: **la misma columna `AF` es el `Malla (mm)` de uno y el
  `Ponderado` del otro**, en filas distintas. Mientras un molino tenga un ensayo
  más que el otro, esto pasa siempre. **No existe insertar una columna de fecha
  para un molino sin partir el resumen del otro.**
- **La planilla se sigue cargando a mano, hoy.** Entre el 26/11 y el 02/12/2026
  apareció un ensayo del 25/11 en cada molino, y con él se corrieron dos
  columnas: lo que el 26/11 era `AL:AN` hoy es `AN:AP`. Esto no es una
  curiosidad, es una restricción de despliegue: ver «Lo que hay que hacer antes
  de desplegar».
- **Las fechas de los dos bloques no coinciden.** Filler 1 tiene el 13/7 y el
  28/7; Filler 2 tiene el 31/7. Son dos tablas independientes que comparten
  columnas por casualidad.
- **`produccion_molinos` no sirve como catálogo.** Existe
  (`supabase/migrations/20261029092611_produccion_molinos_schema.sql`) y tiene a
  Filler 1 y Filler 2, pero su policy de select es
  `using ((select tiene_acceso_produccion()))`. Quien tenga Calidad y no
  Producción leería **cero molinos sin un solo error**, que es exactamente la
  trampa del valor hora en RRHH.
- **Las migraciones las corre una persona** en el editor SQL de Supabase.
- **Leer la planilla desde local está bien; escribirla es producción.**
- **Un cron nuevo cuesta un minuto de los diez** que hoy escalonan las
  sincronizaciones contra el límite de 60 lecturas/minuto de Sheets. Este
  trabajo **no agrega ninguno**; el porqué está en «La escritura se cura sola».

---

## Approaches

### A — El SdG escribe el par de columnas y arregla las fórmulas atrás

Cada ensayo entra como dos columnas al final de su bloque y el SdG reescribe los
dos promedios para incluirlo. Es la lectura literal del pedido.

**Se descartó** porque el siguiente par de Filler 1 cae encima de su propio
`Malla (mm)`: hay que correr su resumen a la derecha, y eso mueve también el de
Filler 2. Cada carga pasa a ser una cirugía de layout sobre una planilla que la
gente edita a mano. Y el volumen no acompaña: 27 ensayos en 4 meses y medio son
~38 por año, o sea **~76 columnas nuevas por año** sobre las 42 que hay.

### B — El SdG es dueño de los dos bloques y los vuelve a dibujar ← **la elegida**

Los ensayos viven en el SdG. Una importación de una sola vez levanta de la
planilla los 27 que ya están. De ahí en adelante, cada carga **redibuja los dos
rectángulos enteros** —fechas en orden, doce tamices, `Promedio`, `Ponderado` y
la tablita de los seis— como **valores y sin fórmulas**.

- **Se gana:** la fecha que falta en el ponderado deja de poder pasar, porque ya
  no hay una lista de celdas que alguien tenga que extender. El layout queda
  igual, así que gerencia ve lo mismo. Y el SdG puede mostrar los seis números
  sin depender de la planilla.
- **Se pierde:** si alguien tipea un número a mano en la planilla, no recalcula
  nada y la próxima carga lo pisa. Es el mismo riesgo asumido que Producción,
  donde manda el sistema — y es la dirección acordada el 19/10/2026 en
  [el spec de las planillas que llena el sistema](2026-10-19-las-planillas-las-llena-el-sistema-design.md).

### C — El SdG calcula y escribe sólo los seis números

Las columnas de fecha las sigue tipeando una persona; el SdG lee la planilla,
recalcula y pisa la tablita.

**Se descartó:** da los números, pero nadie deja de cargar a mano y los seis
siguen saliendo de columnas tipeadas. El usuario eligió B sabiendo esto.

---

## Lo que ya está medido

Los **29** ensayos de la planilla —15 de Filler 1 y 14 de Filler 2— leídos el
02/12/2026 con `scripts/medir-la-planilla-de-alimentacion.mts`. **Esto es lo que va a
encontrar la importación**, y está acá para que nadie lo vuelva a medir ni se
asuste cuando lo vea.

**Lo primero no es un dato sino la forma de leerlos.** La primera versión de ese
script traía el ancho de cada bloque escrito a mano (`hasta: 28` y `hasta: 26`),
que era exacto el 26/11/2026. El 25/11 alguien cargó un ensayo en cada molino;
el 02/12 el script **seguía informando catorce y trece, sin un error y sin un
hueco**, salteándose justo el ensayo más nuevo. Es el mismo modo de falla que el
promedio ponderado que este trabajo viene a matar, cometido por el medidor. De
ahí sale la regla de «Nada de la planilla se escribe en el código».

### Vacío no es cero

| | Ensayos | Dónde |
|---|---|---|
| Con algún cero explícito | 12 de 29 | casi todos en `7/8"`, donde no quedó nada retenido |
| Con alguna celda vacía | 8 de 29 | 6 sólo en `#325`, 2 en `#12` y `#325` — diez celdas en total |

La planilla las trata igual: `=AB18/$AB$5` sobre una celda vacía da `0,00%`.
**Pero no son lo mismo:** un cero dice «se tamizó y no quedó nada», un vacío
dice «no se pesó».

**La decisión:** `retenido_g` se guarda `null` cuando la celda está vacía y `0`
cuando dice cero. Para la cuenta, el `null` **cuenta como cero**, igual que
hoy — así el número no se mueve. En pantalla un vacío se dibuja `—` y un cero
`0,00`.

**Y eso no afecta a los seis números, por una razón que conviene saber:** las
diez celdas vacías están todas en `#12` y `#325`, que caen en **Arena**, y el
pasante —que absorbe lo que no se pesó— también. Mover gramos entre dos casillas del
mismo balde no cambia el balde. **Si algún día aparece un vacío en los cinco
gruesos, sí movería el número**, en silencio: por eso se guarda la diferencia
aunque hoy no cambie nada.

### Tres ensayos que no cierran

El pasante se despeja como `(inicial − Σ retenidos) / inicial`. En 26 de 29 da
entre 0,16 % y 4,92 %. En tres, no:

| Molino | Fecha | Inicial | Σ retenidos | Pasante | Qué parece |
|---|---|---|---|---|---|
| Filler 1 | 23/09/2026 | 373,17 g | 402,84 g | **−7,95 %** | 29,67 g de más: hay un retenido mal tipeado |
| Filler 1 | 07/08/2026 | 305,42 g | 127,03 g | **58,41 %** | dos tercios del material pasando la #325 no es creíble en alimentación de molino: o la muestra inicial está mal, o faltan renglones |
| Filler 2 | 17/11/2026 | 367,40 g | 368,49 g | **−0,30 %** | 1,09 g de más: puede ser redondeo |

**No se corrigen.** Son datos del laboratorio y el SdG no inventa. Se importan
tal cual y la pantalla **los señala**: un pasante negativo se muestra con su
signo, como la humedad negativa de Ensayos, cuyo `ValorEvaluado` ya dice que
*«recortarla a cero escondería justo lo que hay que corregir»*.

### Los seis números promedian cosas muy dispersas

Esto no cambia nada de lo que se construye, pero el usuario tiene que saberlo
porque es el número con el que decide:

| Molino | Arena: mínimo | Arena: máximo | Promedio |
|---|---|---|---|
| Filler 1 | 8,42 % (23/09) | 69,73 % (07/08) | 22,90 % |
| Filler 2 | 20,12 % (27/08) | 55,00 % (07/08) | 32,45 % |

Sacando el ensayo del 07/08 de cada molino, Filler 1 daría ~17,7 % de arena en
vez de 22,90 %. **El promedio no se cambia** —reproducirlo es un anti-goal—,
pero la pantalla muestra **cuántos ensayos lo forman** al lado, que es lo mínimo
para que un promedio de quince no se lea como una medición.

### Lo demás

- **29 ensayos: 15 de Filler 1 y 14 de Filler 2.** Ninguna fecha repetida dentro
  de su molino, lo que justifica el `unique (molino, fecha)`.
- Los doce tamices están en los 29, con los huecos de arriba.

---

## Nada de la planilla se escribe en el código

Es la regla que sale de todo lo anterior, y vale más que cualquier número de
este documento.

**Entre el 26/11 y el 02/12/2026 la planilla creció dos columnas**, y con eso se
vencieron: el mapa de columnas que este spec traía (`AL:AN` → `AN:AP`), el ancho
de los dos bloques, el conteo de ensayos y los seis números. Seis días.

Entonces, **todo lo que la planilla puede mover se deriva al leerla**:

| Qué | De dónde sale |
|---|---|
| Cuántas fechas tiene un bloque | se avanza de a dos columnas desde la `B` mientras el renglón de `Fecha:` traiga una fecha |
| Dónde arranca el resumen | la primera columna de ese renglón que **no** es una fecha |
| Qué fila es cada tamiz | la columna `A`, que trae los doce rótulos |
| Dónde arranca cada bloque | la celda de la columna `A` que dice el nombre del molino |

Lo único que se escribe en código son **los doce tamices y sus aberturas**, que
son el juego físico y no se mueven.

**Y el test no lleva los seis números de hoy.** Un literal copiado de una
planilla viva es exactamente el defecto de arriba, con otra ropa. Van dos cosas
distintas:

- **Un test de `vitest`** con un fixture **congelado** —los 29 ensayos tal como
  se leyeron el 02/12/2026, guardados en el repo— y sus seis números esperados
  al lado. Ese literal es legítimo porque el fixture no cambia nunca; es el que
  avisa si la cuenta cambia.
- **Una comparación que hace `importar.mts` contra lo que la planilla diga en
  ese momento**, leyendo la tablita de los seis donde esté. Es la que avisa si
  se leyó mal. No tiene literales.

---

## El modelo

```sql
create table public.calidad_alimentacion_ensayos (
  id                uuid primary key default gen_random_uuid(),
  -- Texto con check y NO una FK a produccion_molinos: ver Constraints.
  molino            text not null check (molino in ('Filler 1', 'Filler 2')),
  fecha             date not null,
  muestra_inicial_g numeric not null check (muestra_inicial_g > 0),
  observaciones     text,
  -- La planilla tiene una columna por fecha: dos ensayos del mismo molino el
  -- mismo día no se podrían dibujar. Medido: no hay ninguno en los 27.
  unique (molino, fecha),
  cargado_por       uuid references public.usuarios(id),
  cargado_en        timestamptz not null default now(),
  actualizado_por   uuid references public.usuarios(id),
  actualizado_en    timestamptz
);

create table public.calidad_alimentacion_retenidos (
  ensayo_id   uuid not null
                references public.calidad_alimentacion_ensayos(id) on delete cascade,
  -- La abertura en mm, que es lo físico. El rótulo (1", #4) vive en código.
  abertura_mm numeric not null,
  -- null = no se pesó. 0 = se tamizó y no quedó nada. Ver «Vacío no es cero».
  retenido_g  numeric,
  primary key (ensayo_id, abertura_mm)
);
```

Las doce filas de `retenidos` existen siempre, con `retenido_g` en null si no se
pesó: así «qué tamices tiene este ensayo» nunca es una pregunta.

**Las policies son las mismas dos que `calidad_ensayos_muestras`**, verificado
contra `supabase/migrations/20261006110617_calidad_ensayos.sql`: leer con
`tiene_acceso_calidad()` y escribir con `puede_editar_calidad()`. No
`es_admin_calidad()`, que es el nivel de los catálogos y los límites — cargar un
ensayo lo hace el laboratorio.

**Van envueltas: `using ((select tiene_acceso_calidad()))`.** Las de aquella
migración están escritas peladas porque son de antes del 14/10/2026; las
envolvieron después `20261014090512` y `20261014104956`, así que **copiar el
estilo de ese archivo reintroduce el problema** — una policy pelada se evalúa
una vez por fila y nada avisa: esa tabla simplemente empieza a costar
proporcional a sus filas.

**El pendiente de exportación** es una columna más en `ensayos`:
`sheets_pendiente boolean not null default false`. Por qué alcanza con un
booleano y no hace falta guardar qué campo falló —como sí lo necesita el aviso
de Mantenimiento— está en «La escritura se cura sola».

---

## La cuenta

Vive en `lib/calidad/alimentacion/`, fuera de las rutas, que es lo que permite
probarla. Es la parte donde está todo el valor:

- **`tamices.ts`** — los doce: rótulo, abertura en mm y a qué balde van. Es la
  única definición; la tabla de arriba sale de acá.
- **`reparto.ts`** — de un ensayo a sus porcentajes: `%` de cada tamiz, el
  pasante como `100 − Σ`, y los tres baldes. **Un pasante negativo se devuelve
  negativo.**
- **`promedios.ts`** — sobre un conjunto de ensayos, el promedio simple (de los
  `%` de cada fecha) y el ponderado (`Σ gramos ÷ Σ muestras iniciales`), **los
  dos sobre todas las fechas**.
- **`planilla.ts`** — de los ensayos a los dos rectángulos de celdas.
- **`importar.ts`** — la lectura de una sola vez de los 27.

**El promedio que manda es el simple**, porque es de donde salen los seis
números hoy. El ponderado se calcula y se escribe porque está en la planilla y
sacarlo sería tirar el trabajo de alguien — **pero sus números van a cambiar**,
porque por primera vez van a incluir todas las fechas. Hoy el ponderado de
Filler 1 dice 28,15 % en el `1"` sobre trece de catorce fechas. Eso hay que
decírselo al usuario cuando se despliegue, no después.

**Tests, sobre funciones puras:** el fixture **congelado** de los 29 ensayos del
02/12/2026, y el aserto que ata todo es que sus seis números dan
**69,26 · 7,84 · 22,90** y **59,58 · 7,97 · 32,45**. Si ese test se pone rojo,
la cuenta cambió. **El fixture se congela en el repo y no se vuelve a leer de la
planilla** — ver «Nada de la planilla se escribe en el código».

---

## La pantalla

```
┌─ Alimentación F1 y F2 ───────────────────── [ Cargar ensayo ]─┐
│                                                               │
│   ┌─ Tamaño aproximado ──────┬── Filler 1 ──┬── Filler 2 ──┐  │
│   │ Arena    (#4 y más fino) │    22,82 %   │    31,7 %    │  │
│   │ Binder   (3/8")          │     8,31 %   │     7,5 %    │  │
│   │ Piedra   (1/2" y arriba) │    68,88 %   │    60,8 %    │  │
│   └──────────────────────────┴ 14 ensayos ──┴ 13 ensayos ──┘  │
│                                                               │
│   molino Filler 1 ──────────────────────────── ◄ scroll ►     │
│   Tamiz   8/7      10/7     …    18/11    Promedio            │
│           g    %   g    %        g    %   simple  pond.       │
│   1"    32,98 16,5 …            46,67 12,7  27,72  28,15      │
│   7/8"   0,00  0,0 …            20,26  5,5   8,86   8,79      │
│   …                                                           │
│   #325     —   —   …              —    —     0,11   0,08      │
│   pasa #325    1,2 …                  0,9    5,32   ...       │
│                                                               │
│   molino Filler 2 ──────────────────────────── ◄ scroll ►     │
└───────────────────────────────────────────────────────────────┘
```

- **Los seis arriba de todo**, porque es lo único que gerencia abre a mirar.
- **Cada tabla histórica va en su propio contenedor con scroll.** Son 28
  columnas y el ancho útil en un teléfono es 343 px: sin eso,
  `scripts/revisar-responsive.mjs` lo marca y con razón.
- **«molino Filler 1»**, nunca «Filler 1» pelado. Ver «Qué es un ensayo de
  alimentación».
- **Un pasante negativo se señala** con el mismo tratamiento que un desvío de
  Ensayos: el valor se muestra, con el aviso al lado.
- **Los seis que muestra la pantalla son los recalculados por el SdG, con dos
  decimales en los dos molinos.** Que hoy Filler 2 muestre un decimal
  (`32,4 %`) y Filler 1 dos (`22,91 %`) es formato de celda heredado y no una
  decisión: las dos son `=SUM(...)` sobre los mismos porcentajes. Unificar en
  dos es mi decisión.
- El formulario de carga va en **`<Modal>`** con `useBorrador` y `tocado`: son
  catorce campos y perder la carga por un toque afuera es exactamente el defecto
  que `components/Modal.tsx` existe para no repetir.
- Los desplegables, **`<Select>`**; las grillas, `grid-cols-1 sm:grid-cols-N`;
  ningún ancho suelto al lado de un `.input`.

### Editar y borrar un ensayo

**Los dos entran**, y es mi decisión: son catorce números tipeados a mano y
`unique (molino, fecha)` no deja arreglar una fecha equivocada cargándola de
nuevo. De ahí salen las columnas `actualizado_por` / `actualizado_en`.

**El borrado se audita** con `auditar()` y el verbo `borrar`, que es la regla de
la casa para lo que no se deshace. Y acá se gana un significado propio: desde el
paso 3 del despliegue la planilla deja de ser una copia independiente, así que
borrar un ensayo en el SdG **lo borra también de la planilla** en el redibujo
siguiente. El registro va **antes** del borrado, como en `borradoDeEspejo.ts`:
si no entra, no se borra.

El borrado es además **el único camino que puede levantar el freno** de la
escritura —ver «El freno: la planilla no puede tener una fecha que el sistema no
tenga»—, y lo hace con una confirmación de la persona (`useConfirm()`), nunca
solo.

---

## La escritura a la planilla

Después de cada alta, edición o borrado, el SdG **redibuja los dos bloques
enteros** con `escribirBloque()` —rectángulos, no `reemplazarPestana()`, que
borraría la pestaña y con ella cualquier cosa que alguien haya agregado al
costado—. Son tres rectángulos: el bloque de Filler 1, el de Filler 2 y la
tablita de los seis.

### Los dos resúmenes se alinean, y eso cambia el layout

Hoy el resumen de cada molino está pegado a su última fecha, así que **flota**:
con quince ensayos en un molino y catorce en el otro, el `Malla (mm)` de uno cae
en la misma columna que el `Ponderado` del otro. Mantener eso obligaría a
escribir un rectángulo distinto cada vez y a borrar el anterior a mano.

**El SdG los alinea:** los dos resúmenes y la tablita arrancan en la misma
columna, calculada como *dos después del bloque más ancho de los dos*. El molino
que tenga un ensayo menos queda con un par de columnas en blanco antes de su
resumen.

Es **mi decisión, no del usuario**, y lo que se gana es que a partir de ahí
`Malla (mm)`, `Promedio` y `Ponderado` quieren decir lo mismo en las dos
mitades de la hoja, que es como alguien espera leer una planilla. Lo que se
pierde: la primera escritura mueve las columnas de lugar, una sola vez.

- **Todo como valor, nada como fórmula.** Es lo que hace que una fecha no se
  pueda quedar afuera de un promedio.
- **`USER_ENTERED` con números como número y la fecha como serial**
  (`serialDelDia()`), que es la regla de la casa: un `"19,58"` como texto lo
  interpreta la planilla según su locale.
- **Antes de escribir, `estaCalculando()`.** Una planilla que está recalculando
  devuelve `Cargando…` en unas celdas y vacías en las demás, y eso es
  indistinguible de una planilla sin datos — es lo que el 13/10/2026 mandó una
  OT nueva encima de la 623.
- **`asegurarColumnas()`** antes de escribir: hoy hay 42 y la última usada es la
  42. La pestaña está llena, así que hace falta ya.
- **Los rectángulos se escriben con relleno hasta el ancho anterior.** Si un
  bloque se achica —se borró un ensayo—, las celdas que quedaron atrás se pisan
  con `""`; si no, quedan colgando columnas que ya no existen.

### El freno: la planilla no puede tener una fecha que el sistema no tenga

**Antes de dibujar, el SdG lee las fechas que la planilla tiene ahora.** Si
alguna no está en la base, **no escribe nada** e informa cuál: «la planilla
tiene un ensayo del 09/12 de molino Filler 2 que el sistema no tiene».

Es **un solo freno y cubre los dos peligros**, que es por lo que quedó así:

- **El ensayo tipeado a mano después del corte.** Elegido por el usuario el
  02/12/2026 sobre las otras dos opciones —pisarlo callado, o importarlo solo—.
  Cuesta poco porque la escritura ya tiene que leer la planilla para derivar el
  layout, y la necesidad está medida: entre el 26/11 y el 02/12 aparecieron dos
  ensayos tipeados a mano.
- **La planilla dibujada desde una tabla vacía.** El deploy es automático y la
  migración la corre una persona, así que entre «migración aplicada» e
  «importación corrida» una carga redibujaría los bloques desde cero y
  **borraría los 29 ensayos**, que hoy sólo existen ahí. Con este freno, esa
  escritura se niega sola y nombra las 29 fechas que no reconoce. Un
  procedimiento no alcanzaba; esto sí.

Es la misma familia que `laPlanillaEncogio()` de `lib/core/sheets.ts` y el tope
de 50 filas de `borradoDeEspejo.ts`, y por el mismo motivo.

**Lo levanta un `confirmar_encogimiento`, y sólo lo usa el borrado de un
ensayo** —el único caso legítimo en que el sistema tiene menos fechas que la
planilla—, con la confirmación de la persona (`useConfirm()`). **Ningún camino
automático lo levanta.**

### La escritura se cura sola

**Un fallo de escritura no es un `console.warn`.** Se guarda con lo que dijo
Google sin traducir y se le dice a quien hizo la acción, que es la regla de la
casa desde que un diagnóstico indistinguible de otro costó una tarde.

Lo que acá es distinto de los otros espejos, y es el argumento para no agregar
un cron: **el dibujo es idempotente y completo**. No escribe «la fila nueva»:
escribe los dos bloques enteros desde la base. Así que **cualquier escritura
posterior que funcione se lleva encima todo lo que falló antes**. Un fallo no
pierde un dato, lo demora.

Entonces: `sheets_pendiente` se prende si la escritura falla, la pantalla lo
dice con el texto de Google y ofrece reintentar, y la próxima carga que salga
bien lo apaga para todos. **Ningún cron nuevo**, que es lo que mantiene las diez
ranuras de `vercel.json` separadas contra el límite de Sheets.

En `scripts/revisar-exportaciones.mjs` esto se declara como **`cola`**, con ese
argumento escrito: no es `pantalla` —las tres `pantalla` que hay pierden el dato
si nadie mira— porque acá el dato está en la base y vuelve solo.

**Un fallo y una negativa del freno no son lo mismo, y no se guardan igual.** Un
fallo es Google diciendo que no pudo: se reintenta y se cura solo. Una negativa
del freno es el sistema diciendo que **la planilla tiene algo que él no tiene**,
y reintentarla no la arregla nunca — hay que importar ese ensayo o borrarlo de
la planilla. Las dos prenden `sheets_pendiente`, pero el mensaje es distinto y
el de la negativa **nombra las fechas** que no reconoce. Mostrar «no se pudo
escribir, reintentar» sobre una negativa sería ofrecer un botón que no puede
funcionar.

---

## La importación de una sola vez

Un script, `scripts/importar-alimentacion.mts`, que lee la pestaña y escribe los
27 ensayos. **No es una ruta ni un cron**: corre una vez.

- Lee los gramos y la muestra inicial. **Los porcentajes no se importan:** son
  fórmulas y se recalculan.
- Una celda vacía entra como `null`, un cero como `0`.
- Es **idempotente** por `unique (molino, fecha)`: correrlo dos veces no
  duplica.
- Al terminar **imprime los seis números calculados y los compara contra los que
  están escritos en la planilla**. Si no dan, algo se leyó mal y hay que parar.
- Las fechas de la planilla se leen con **`fechaDeSheets()`**: están en d/m y
  leerlas al revés dio vuelta 885 fechas en Compras. El 8/7/2026 de la primera
  columna es el 8 de julio.

---

## Lo que hay que hacer antes de desplegar

En orden, y el orden importa:

0. **Avisarle a quien carga hoy que deje de tipear en la planilla**, y esperar
   a que haya cargado lo último. **Es el paso cero y no el último**: entre el
   26/11 y el 02/12/2026 apareció un ensayo en cada molino, o sea que la
   planilla está viva. Un ensayo tipeado después de la importación y antes de
   la primera escritura **lo borra el SdG sin saber que existió**.
1. **Sacar una copia de la pestaña** (`Archivo → Hacer una copia`). Es un minuto
   y es la única vuelta atrás que hay.
2. **Cargar `GOOGLE_SHEETS_ALIMENTACION_ID` en Vercel** y en los `.env.local`.
   Con el patrón `?? ""` del resto de los módulos, si nadie la carga la primera
   escritura falla del lado de Google — se cura sola en cuanto se cargue, pero
   hasta entonces la pantalla va a estar diciendo un error de Google que nadie
   va a relacionar con una variable que falta. Va en
   [docs/VARIABLES-VERCEL.md](../../VARIABLES-VERCEL.md).
3. **Correr la migración a mano** en el editor SQL de Supabase. Sin ella, toda
   la pantalla muere.
4. **Correr la importación** y verificar que los seis números den contra lo que
   la planilla diga en ese momento.
5. **Recién entonces** dejar que el SdG escriba la planilla.

El paso 5 es lo más peligroso del cambio, porque la planilla es la única copia
de esos datos. Lo que lo sostiene no es el orden sino el freno: un redibujo con
menos fechas de las que la planilla tiene **no se escribe**, así que una
escritura disparada antes del paso 4 se niega sola. Ver «El freno contra dibujar
la planilla vacía».

---

## Lo que queda a criterio de quien lo construya

- Cómo se dibuja el `%` al lado de los gramos en la tabla histórica: dos
  columnas por fecha como la planilla, o el `%` chiquito debajo del gramo. Lo
  segundo entra mejor en un teléfono.
- Si la tabla histórica arranca mostrando todas las fechas o las últimas N con
  un «ver todo». Hoy son 14 y entran; en un año son ~38.
- Dónde exactamente va el enlace en el menú de Calidad.
- Los nombres de los archivos dentro de `lib/calidad/alimentacion/`, mientras la
  cuenta quede separada de las rutas.

---

## Lo que no se resolvió y queda anotado

- **Los tres ensayos que no cierran.** Son del laboratorio. El SdG los muestra
  señalados; corregirlos es de quien los cargó.
- **El promedio sobre todo el histórico.** Se le preguntó al usuario si mirar
  los últimos N tenía más sentido —el promedio de Filler 1 mezcla julio con
  noviembre y cada ensayo nuevo lo mueve un catorceavo— y la respuesta fue que
  precisa los números como están. Si algún día se quiere una ventana, el lugar
  es `promedios.ts` y no la pantalla.
- **El ponderado va a cambiar de valor** al incluir las fechas que hoy no
  cuenta. Es un arreglo, pero es visible.
