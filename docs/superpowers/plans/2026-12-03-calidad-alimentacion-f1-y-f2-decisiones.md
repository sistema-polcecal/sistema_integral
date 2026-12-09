# Alimentación F1 y F2 — las decisiones que se tomaron al ejecutar

Esto son las **100 decisiones (rulings)** que un agente tomó en nombre del
usuario mientras ejecutaba el plan
[2026-12-03-calidad-alimentacion-f1-y-f2.md](2026-12-03-calidad-alimentacion-f1-y-f2.md).
Cada una lleva qué se decidió, por qué, y qué cuesta si está mal.

Vivían en el registro de ejecución (`.superpowers/sdd/2026-12-03-calidad-alimentacion-f1-y-f2/progress.md`),
que **se borró**. Este documento es lo único que queda de ellas.

Los compañeros de este documento son **el plan**, que dice qué había que hacer,
y **el spec**
([2026-12-02-calidad-alimentacion-f1-y-f2-design.md](../specs/2026-12-02-calidad-alimentacion-f1-y-f2-design.md)),
que dice qué se acordó. **Donde una ruling y el código discrepen, manda el
código**: estas decisiones se tomaron contra el árbol de ese día y varias se
corrigieron a sí mismas una ronda después.

Sobre la transcripción: las rulings 1 a 19 estaban en el registro como bloques
de prosa y las 20 a 100 como renglones largos; acá van todas con la misma
forma. Se restituyeron las tildes que el registro había perdido a partir de la
Ruling 20. **Los números, porcentajes, fechas, rutas de archivo, identificadores
y hashes de commit van verbatim**, que es lo que vuelve comprobable cada
decisión — y la mayoría no existe en ningún otro lado.

**Conteo comprobado**: están las 100, de la 1 a la 100, ninguna faltante y
ninguna duplicada. Además hay dos entradas que no son rulings nuevas y se
conservan donde estaban: una **Ruling 13b** (un addendum sin número propio) y
una segunda entrada de la **Ruling 4**, que es su confirmación por medición
durante la Task 5.

Contexto de cierre, del propio registro: rama `worktree-curva-pasante-y-excel`,
BASE del plan `41547010`; las diez tareas completas; la migración
`20261203103109_calidad_alimentacion.sql` **APLICADA** —el usuario la corrió el
04/12/2026 y se comprobó contra el catálogo de producción, no contra su
palabra: `calidad_alimentacion_ensayos` y `calidad_alimentacion_retenidos`
contestan 200 con 0 filas—; revisión final sobre 42 commits,
`90471fe9..98aacb5c`; ola final en cinco commits `6f88e8fc` · `d34843f6` ·
`fb2208c3` · `2b03507d` · `d28acb7a`, con la suite en 483 archivos / 8.439
pasados contra la base de 482 / 8.419.

---

## Lo que queda abierto

Quien retome esto lee esta sección y nada más. Son las decisiones que el
registro marcó **parkeadas** o **para el informe final**, no resueltas.

### Decisiones que las tiene que tomar el usuario

1. **La política del tamiz sin pesar, sin tomar** (Rulings 52 y 93). Las cuatro
   filas que no cierran —`#12` y `#325` de los dos molinos— difieren por esa
   política. Por eso **no se agregó un portón pre-escritura sobre los tamices
   finos**: un portón con un número elegido hoy se vuelve falso el día que la
   decisión se tome al revés. **Hay que decidirlo ANTES del paso 0 del
   despliegue**: la brecha hoy es **0,60 puntos en `#12` de Filler 2**, no los
   0,64 de la foto vieja, y el día que el import corra el número del sistema
   pasa a ser el que se ve y **la planilla deja de servir para comparar**.

2. **El paso 0 del despliegue no se hizo** (Ruling 93): nadie le avisó todavía a
   quien tipea que pare, así que la planilla **ya tiene 31 ensayos (16 F1 /
   15 F2) y no 29**, y toda cuenta de los documentos se corre sola todos los
   días. Donde citan un número dicen «medido el DD/MM sobre N ensayos».

3. **El spec dice tres ensayos donde son cuatro** (Rulings 79 y 80). La corrida
   en seco lista **cuatro** ensayos que no cierran; el que el spec omite es
   **Filler 1, 08/07/2026, 11,13 % de pasante**, y está fuera del rango que ese
   mismo párrafo del spec declara. **El spec queda sin corregir a propósito**:
   es el documento de lo que se acordó, y editarlo después de implementarlo
   para que coincida con lo medido borra la única evidencia de que lo medido no
   era lo esperado.

4. **Un dato roto de la planilla, que hay que decirle al usuario**: los rótulos
   `7/8`, `5/8`, `1/2` y `3/8` de la columna A **están guardados como serial de
   fecha** —alguien los tipeó y Google los leyó como 7 de agosto, 5 de agosto,
   etc.—. Por eso los rectángulos arrancan en la columna B y no tocan la A. No
   se arregló y no era de ninguna tarea: el redibujo no debe corregirlo por su
   cuenta. Es además la causa medida de la Ruling 97.

### Lo que pide una migración

5. **Ruling 47** — el residuo del PATCH: si la restauración falla **y** la
   persona recarga, la base sólo dice «pendiente» y el botón de reintentar
   vuelve; y un guardado exitoso de OTRO ensayo redibuja la planilla entera y
   publicaría el mezclado. Las dos necesitan **la misma columna de estado**, o
   sea una migración que corre una persona. Hoy el texto avisa de no usar ese
   botón si el último guardado quedó a medias. **Ruling 49**: al contarlo, los
   dos fallos están **CORRELACIONADOS** y no son independientes —una base que
   acaba de dar timeout es probable que vuelva a darlo—.

6. **Ruling 34** — la opción alternativa, no tomada en esta rama: usar
   `sincronizaciones` como el lugar donde vive la marca cuando no queda ninguna
   fila de ensayo. Sobrevive al sistema vacío, que es justo lo que
   `sheets_pendiente` no puede, pero pide una entrada en el `REGISTRO` de
   `saludDeLasSincronizaciones.ts` con su tolerancia.

7. **Ruling 38** — dos importantes estructurales parkeados: (a) un molino al
   que se le borró el último ensayo no puede recibir uno nuevo sin que una
   persona toque la planilla; (b) el consejo del freno «sacarlos de la
   planilla» lleva, en un bloque de una sola fecha, a la negativa de cero
   fechas. Los dos piden la misma decisión de diseño.

### Parkeados, listos para una tarde con este documento en la mano

8. **Ruling 55** — el primer write (`route.ts` línea 103) no repone ni marca
   ante un error no-23505.
9. **Ruling 68** — la ventana anterior al `router.refresh()`.
10. **Ruling 100** — los hallazgos 2 a 5 de la re-revisión de la ola final
    (`aria-label`, el margen que crece solo, las dos definiciones de «algo para
    revisar», y la constante intercambiable).
11. **Ruling 62** — los tres menores de la ronda 5 de la Task 9.
12. **Ruling 89** — los dos últimos menores de la Task 10.
13. **Ruling 35** — los dos menores diferidos de la Task 7.
14. Y los **menores diferidos por tarea**, que están al final de este documento.

### Límites conocidos, que no son defectos

15. **Ruling 28** — tras un fallo de Google en el DELETE el reintento queda
    muerto y hay que sacar la columna a mano. Es lo que el brief pide: levantar
    el freno automáticamente borraría datos que el SdG no vio.
16. **Ruling 39** — **borrar un ensayo es irreversible en los gramos**: la fila
    de `auditoria` guarda `muestra_inicial_g` pero no los doce retenidos.
17. **Ruling 17** — el formato de las celdas nuevas: la primera corrida muestra
    números crudos y hay que formatear a mano una vez.

### Cosas de otros archivos del repo, que esta rama no tocó

18. **Ruling 30** — `scripts/revisar-exportaciones.mjs` tiene dos agujeros
    confirmados (sólo resuelve imports `@/`, y su chequeo de `cola` es un match
    de texto que un comentario satisface).
19. **Ruling 40** — la línea base de `revisar-modales` es **ROMPE 2**, no 1: el
    segundo es `app/(app)/inventario/reponer/ReponerClient.tsx:401`, un
    `fixed inset-0` escrito a mano que entró por `03d953eb`, ancestro de
    `origin/main`. No es de esta rama.
20. **Ruling 95, menor 3** — `numeroTipeado` reemplaza sólo la primera coma:
    preexistente y compartido.

### Un cabo suelto sin verificar

21. **Ruling 61** y lo que salió de ella: el implementador de la Task 9 vio 1
    test en rojo, no lo capturó y lo atribuyó al otro agente commiteando en el
    árbol. El revisor corrió `npm test` él mismo: **480 archivos / 8.391
    pasados / 0 fallados**, y el total coincide con el suyo (8.390 + 1 = 8.391),
    así que no se agregó ni se sacó ningún test entre las dos corridas: **un
    test se dio vuelta y volvió**. La atribución al otro agente queda **SIN
    VERIFICAR, no refutada**.

### Y una obviedad que conviene no perder

22. **La importación todavía no corrió.** Las dos tablas estaban vacías en la
    última medición, y el script `scripts/importar-alimentacion.mts` es de una
    sola vez.

---

## Rulings previas a la ejecución

### Ruling 1 — leer la tablita de los seis vive en un solo lugar, y es la Task 2

La Task 2 la necesita para congelar el fixture y la Task 9 para controlar la
importación. Que cada una la busque por su cuenta son dos definiciones de
«dónde está la tablita» que se pueden desincronizar, que es el defecto que todo
este trabajo ataca. Se exporta desde
`lib/calidad/alimentacion/planilla/leer.ts` como
`leerLosSeisDeLaPlanilla(grilla)`, la Task 2 la usa desde el medidor y la Task 9
la importa. **Costo si está mal:** la Task 2 depende de un archivo que crea la
Task 4, así que hay que adelantar esa función — se la agrego a la Task 2 como
paso propio y la Task 4 la encuentra ya escrita.

### Ruling 2 — la Task 2 no duplica la derivación del layout

`scripts/medir-la-planilla-de-alimentacion.mts` ya deriva el ancho desde el
renglón de fechas; la Task 4 lo hace de nuevo sobre `unknown[][]`. En vez de
dejar dos, el `--json` de la Task 2 **usa `leerElLayout`**. Eso invierte el
orden del plan: la Task 4 pasa a ir antes que la Task 2. **Nuevo orden de
ejecución: 1, 4, 2, 3, 5, 6, 7, 8, 9, 10.** Las dependencias lo permiten —la
Task 4 sólo consume la Task 1—. **Costo si está mal:** ninguno para el
resultado; si la Task 4 saliera mal, la Task 2 lo descubre enseguida al no
reproducir los seis, que es mejor que descubrirlo cuatro tareas después.

### Ruling 3 — la Task 6 no lleva tests y es correcto

`escribir.ts` es orquestación de E/S contra Google: leer, frenar, escribir. Todo
lo que decide algo —derivar, frenar, dibujar— está en las Tasks 4 y 5, que sí
tienen tests. Un test de `escribir.ts` sería un test de mentiras sobre `fetch`.
Su control es el paso 5 de la Task 4 contra la planilla real y la importación de
la Task 9. **Costo si está mal:** un error de cableado ahí no lo atrapa ningún
test y aparece recién en la primera escritura real, que es exactamente por lo
que el spec pone el freno y la copia de la pestaña.

### Ruling 4 — el formato de `Muestra inicial (g)` y de los `%`

La Task 5 asume el `serialDelDia` de las fechas pero el plan no dice qué formato
lleva el renglón de `Muestra inicial (g)` ni el de los `%`. Van como número, no
como texto: es la regla de la casa (`USER_ENTERED`, nada como texto salvo
prosa). Los `%` se escriben como **fracción** (0,2291) y no como 22,91, porque
las celdas de esa planilla ya tienen formato de porcentaje y la fórmula que
reemplazamos devolvía fracción. **Costo si está mal:** los porcentajes se verían
×100 en la planilla — visible al instante en la primera escritura, y lo agarra
el paso de la Task 9 que compara los seis.

*(Confirmada por medición durante la Task 5: ver más abajo, en el grupo de esa
tarea.)*

---

## Task 1 — los tamices y el reparto

### Ruling 5 — el tercer minor de la Task 1 deja de ser cosmético en la Task 7 y va en su dispatch

El `Map` de `repartoDe` busca por igualdad exacta de `abertura_mm`, y esa
columna es `numeric` en Postgres: lo que vuelve por PostgREST puede ser
`"0.841"` (string) o un float que no empate con el literal del código. Hoy no
muerde porque nada lee de la base. **Costo si está mal:** el reparto devolvería
todo en cero sin un solo error — exactamente el modo de fallo callado que este
trabajo ataca. La Task 7 lo contempla al construir el `Ensayo` desde la fila.

### Ruling 6 — quién escribe `leerLosSeisDeLaPlanilla`

Después del Ruling 2, `leerLosSeisDeLaPlanilla` la escribe la Task 2 sobre el
`leer.ts` que crea la Task 4. El Ruling 1 decía lo contrario porque se escribió
con el orden original. **Costo si está mal:** ninguno; es una función más en un
archivo que ya existe.

---

## Task 4 — leer el layout de la planilla

### Ruling 7 — el paso 5 de la Task 4 se cumple con un script descartable

`scripts/medir-la-planilla-de-alimentacion.mts` lee la planilla plana y no usa
`leerElLayout`, así que «comprobarlo contra la planilla de verdad» es correr los
dos y ver que coinciden. El permanente es el `--json` de la Task 2 (Ruling 2);
el de la Task 4 va al scratchpad y no se commitea. **Costo si está mal:** se
repite la comprobación en la Task 2, que es donde queda fija.

### Ruling 8 — nueve asertos del plan no aseguraban nada, y los escribí yo

`toMatchObject({ problema: /algo/i })` con el regex pelado **pasa siempre**:
contra un string, un RegExp no es un matcher asimétrico y la comparación de
subconjunto lo da por bueno coincida o no. Medido acá mismo con un control
negativo —`/esto no esta en el texto/i` también pasaba—, que es lo único que
separa «el aserto anda» de «el aserto no mira»; sin él se concluye lo que
concluyó el implementador de la Task 4, que era lo contrario (creyó que nunca
podía pasar) y lo llevó al arreglo correcto por el camino equivocado. Siete de
las nueve son el test entero de `validarEnsayo` en la Task 3: el validador se
habría dado por probado sin que un solo mensaje se comprobara. Corregidas en el
plan con `expect.stringMatching(...)` (commit `87e55427`) antes de que la Task 3
las herede. **El patrón no existe en ningún test del árbol** —se buscó—, así que
es daño que introduje y que queda contenido en este plan. **Costo si está mal:**
ninguno; `expect.stringMatching` es estrictamente más fuerte.

> Revisión de la Task 4: spec ✅, calidad Approved. 0 Critical, 0 Important,
> 3 Minor. El ⚠️ («no pude confirmar la corrida contra la planilla real») lo
> resolvió el controlador: ese script es descartable por el Ruling 7, así que su
> ausencia del diff es lo correcto. Lo que informó —**15 fechas en Filler 1, 14
> en Filler 2, `columnaResumen` 31 y 29**— coincide con el medidor
> independiente.

### Ruling 9 — el primer Minor de la Task 4 se recalifica a Important y entra al fix loop

El lazo de fechas corta en la primera celda que no parsea, que es lo que el
brief pide y es correcto para encontrar dónde terminan; lo que no puede
distinguir es «acá se terminaron» de «hay una en blanco en el medio y siguen más
a la derecha». Las de la derecha se caen de `bloques`, así que
`loQueLaPlanillaTieneDeMas` no las nombra, el freno de `escribir.ts` no ve nada
y **el redibujo pisa columnas con ensayos reales**. La Task 6 ya frena un
`Cargando…` con `estaCalculando()`; lo que queda sin frenar es una columna vacía
de verdad —alguien inserta una columna o borra un encabezado—. El revisor lo
graduó Minor por «no es comportamiento pedido», que es graduar el plan y no el
efecto: lo que la persona obtiene es pérdida de datos silenciosa en la planilla
de producción, y el usuario eligió explícitamente «lo detecta y avisa antes de
pisarlo». **Costo si está mal:** unas líneas y un test de más en una función que
de todos modos tiene que decidir dónde termina el bloque.

### Ruling 10 — el falso positivo del barrido posterior al corte se difiere, y va en el dispatch de la Task 6

El re-revisor marcó sin verificar que el barrido nuevo podría disparar con un
número suelto a la derecha del corte. **Es real y lo comprobé**: `fechaDeSheets`
toma cualquier número ≥ 1 como serial (`lib/core/fechaDeSheets.ts:14-18`), así
que una celda numérica en el renglón de fechas a la derecha del resumen se
leería como una fecha y devolvería `problema`. Hoy no pasa —ahí dicen «Promedio»
y «Malla (mm)», y la corrida real dio 15 y 14 sin falso positivo—. Se difiere
por tres cosas: el efecto es un freno ruidoso y reversible, no la pérdida
silenciosa que acabamos de cerrar; no hay discriminador barato, porque **la casa
escribe las fechas como serial** (`serialDelDia`), así que después del primer
redibujo las fechas de verdad también son números y filtrar «sólo texto con
forma de fecha» rompería la detección justo en las filas que escribe el SdG; y
acotarlo pide una ventana de fechas plausibles, que es un criterio que el plan
no fijó. **Costo si está mal:** el redibujo queda frenado y nadie entiende por
qué — por eso va a la Task 6, que es donde ese `problema` llega a una persona,
con el encargo de que el mensaje alcance para diagnosticarlo.

---

## Task 2 — el medidor y los promedios

> **Los seis coinciden con la planilla.** F1 piedra 69,25/69,258 · binder
> 7,84/7,837 · arena 22,91/22,905. F2 piedra 59,6/59,577 · binder 8,0/7,975 ·
> arena 32,4/32,448. La mayor diferencia es **0,048** contra una tolerancia de
> **0,05** que no se tocó, y el esperado sale de `seisDeLaPlanilla` —celdas de
> la planilla leídas el mismo día—, no de `losSeis`: el revisor confirmó que la
> independencia es estructural y no aparente. Es el aserto que ata el trabajo
> entero a lo que gerencia ya leía.

### Ruling 11 — el Important de la Task 2 es el Ruling 9 por la otra puerta

El rango `A1:BZ60` del medidor hace que las columnas de más allá **no estén en
la grilla**, así que el renglón de fechas «termina» ahí: `leerElLayout` corta, y
el barrido posterior al corte —lo que arreglamos en la ronda 1 de la Task 4—
sólo recorre `renglon.length`, que ya viene cortado. Encuentra nada y devuelve
un bloque sano y truncado. La planilla crece dos columnas por ensayo y por
molino, así que es una fecha y no una hipótesis. Entra al fix loop. Con él van
dos de calidad de test que están en los mismos archivos: el test de
`promedioSimple` sólo contaba doce elementos, y el de `promedioPonderado`
recalculaba en el test la misma fórmula de la implementación —pasaría contra una
implementación equivocada del mismo modo—. **Costo si está mal:** leer la
pestaña entera trae algunas celdas de más por corrida de un script de
desarrollo.

> Al completarse: el medidor lee la pestaña entera con el nombre pelado y ya no
> escribe ninguna posición; la corrida real salió byte a byte igual al fixture,
> que no se regeneró. El `--json` imprime las fechas en ISO porque `leerElLayout`
> devuelve ISO: es la única diferencia visible y se aceptó. **Para la Task 6:**
> `leerValores(ID, HOJA)` con el nombre de pestaña pelado —con espacios y
> acento— funciona contra la planilla real; comprobado en esa corrida. Esa es la
> forma que conviene reusar, y no un rango acotado.

---

## Task 3 — la migración y el validador

> Revisión: spec ✅, calidad Approved. 0 Critical, 0 Important, 6 Minor. La
> migración es `20261203103109_calidad_alimentacion.sql`. El DDL coincide
> columna por columna con lo que fija el spec, `sheets_pendiente` está, las
> cuatro policies van envueltas y `puede_editar_calidad()` existe de verdad
> (`20260916090409_calidad_schema.sql:60`) — eso último se verificó porque una
> policy contra una función inexistente falla recién al aplicarla, a mano y en
> producción, donde ningún test de acá llega.

### Ruling 12 — el primer Minor de la Task 3 se recalifica a Important

Una fecha imposible —`2026-13-45`— pasa el regex de formato, llega al cast de
Postgres y le devuelve un 500 opaco a quien carga, que es exactamente lo que
este validador existe para no hacer. Se lee como cosmético sólo porque la
pantalla manda fechas bien formadas; la ruta acepta lo que llegue. Y el repo ya
tiene la regla escrita en mayúsculas en `lib/core/fechas.ts` y `fechaDeSheets.ts`
después del incidente de las 885 fechas: **una fecha imposible se descarta, no
se corrige**, comprobada de ida y vuelta porque `Date.parse` rueda el 30 de
febrero al 2 de marzo y devuelve un valor plausible. El revisor observó que
`validarMuestra` tiene el mismo hueco y que eso vuelve consistente a éste:
consistencia con un hueco no es razón para conservarlo. Con él van los tests de
lo que este validador hace **distinto** —juntar todos los problemas, rechazar un
tamiz repetido, rechazar un retenido no numérico en vez de nulificarlo— que no
estaban pinchados por nada. **Costo si está mal:** unas líneas de validación que
la pantalla casi siempre hace innecesarias.

> Al completarse — **fallo de TDD declarado y resuelto**: el implementador
> escribió `esFechaIso` y los cinco tests en la misma edición, así que el de la
> fecha imposible nunca pasó por rojo. Se cerró por mutación —dejar `esFechaIso`
> en sólo-forma hace fallar ese test y ningún otro—, lo que convierte la
> pregunta en evidencia; el primer intento de mutación con NaN se descartó bien,
> porque la fecha seguía rechazándose y no probaba nada. Los otros cuatro son
> tests de caracterización sobre comportamiento que ya existía: pasar de entrada
> es el resultado correcto. `esFechaIso` rechaza `2026-02-30` —el caso que
> rueda, que una implementación ingenua deja pasar— y no sólo `2026-13-45`.

---

## Task 5 — el dibujante

### Ruling 4, confirmado por medición

Los porcentajes van como **fracción**. Medido leyendo la planilla real con
`sinFormato: true` —la lectura por omisión devuelve el texto con `%`, que es lo
que habría hecho imposible la pregunta—: `0.4508146774407206` se ve «45,08%» y
`0.2095560970441784` se ve «21,0%»; la tablita trae `Arena (0 a 6mm)` en 0.2291
y 0.3245. `dibujar.ts` divide por 100 en un solo lugar. Era una decisión mía sin
verificar y pedí que se midiera en vez de heredarse: equivocarla multiplicaba
cada porcentaje de la planilla por cien.

> **Dos hallazgos sobre la planilla real que valen más que la tarea:**
>
> - **Los rótulos `7/8`, `5/8`, `1/2` y `3/8` de la columna A están guardados
>   como serial de fecha.** Alguien los tipeó y Google los leyó como 7 de
>   agosto, 5 de agosto, etc. Por eso los rectángulos arrancan en la columna B y
>   no tocan la A. **No se arregló y no es de esta tarea**: es un dato roto de
>   la planilla que hay que decirle al usuario, no algo que el redibujo deba
>   corregir por su cuenta.
> - **Los dos resúmenes hoy no están alineados** —Filler 1 en la columna 31,
>   Filler 2 en la 29— y la regla `1 + 2×max(fechas) + 2` los manda a los dos a
>   la 33. O sea que **la primera redibujada corre el resumen de Filler 1 dos
>   columnas a la derecha**, y hay que saber si las celdas que deja atrás quedan
>   con los números viejos. Se mandó a revisar con el argumento de por qué
>   importa: gerencia lee esos seis números y nada más, así que dos tablitas
>   donde debería haber una es peor que un error visible. *(Corregido más tarde
>   por la Ruling 83: Filler 2 se corre cuatro, no dos.)*

### Ruling 13 — el Important de la Task 5 es real y arrastra dos más

La tablita se ubica en `columnaResumen + 6` y nada borra dónde estaba, así que
cada ensayo nuevo la corre dos columnas y deja la vieja al lado. Lo que lo
vuelve grave y no sucio: **`leer.ts` la busca por su rótulo en la columna que
sea**, así que la copia vieja es un match perfectamente válido y la lectura
siguiente puede traer los seis números viejos — los únicos que gerencia mira.
Con él entran dos: **`ANCHO_DEL_RESUMEN = 3` es geometría escrita en código**,
sobre la que descansa la comprobación de que los resúmenes no dejan fantasma —el
revisor lo dijo con todas las letras: «si el resumen viejo fuera más ancho, ni el
código ni los tests lo agarrarían»—, que es el defecto fundacional de este
trabajo con otro disfraz; y **`promedioSimple`/`promedioPonderado` devuelven `0`
para un tamiz que nadie pesó nunca**, o sea la distinción `""`/`0` un nivel más
arriba, afirmando una medición que no se hizo. Este último se arregla **ahora**
porque la pantalla que también los consume todavía no existe: `porcentaje` pasa
a `number | null`. **Costo si está mal:** el tipo nullable obliga a la pantalla
de la Task 8 a decidir qué dibujar para un tamiz sin datos, que es una decisión
que igual hay que tomar.

### Ruling 13b — cinco rectángulos es lo correcto

La duda del implementador queda cerrada: el título de la tarea («tres») hablaba
de tres **clases** de rectángulo, no de tres rectángulos; la Task 6 itera sobre
los que haya.

### Ruling 14 — el arreglo de la ronda 1 dejó al lector sin poder leer lo que escribe el dibujante, y eso abre la ronda 2

`leerElLayout` pone `columnaResumen` en la primera columna después de la última
fecha y mide `anchoResumen` leyendo el encabezado **en esa columna**; `dibujar`
escribe el resumen en `1 + 2n + 2` y deja en blanco justo ese par de columnas,
que es uno de los ocho casos que pide el brief. O sea que la lectura siguiente a
la primera redibujada encuentra el encabezado vacío, da ancho 0 y devuelve
`problema`. Antes de la ronda 1 el lector ubicaba mal el resumen en silencio;
ahora se planta. **Ninguno de los dos es correcto, y ningún test podía verlo
porque cada mitad se prueba contra un fixture que concuerda consigo misma.** Por
eso lo que se pide no es sólo la línea que lo arregla sino **un test de ida y
vuelta** —dibujar, aplicar los rectángulos sobre una grilla, volver a leerla y
exigir que el layout que sale sea el que el dibujante supuso—: el dibujante y el
lector son dos mitades de un contrato, y sin algo que recorra el lazo cualquier
cambio futuro a una mitad lo rompe igual y en silencio. **Costo si está mal:** el
test de ida y vuelta es más caro de escribir que los otros y puede quedar
frágil; a cambio es el único que puede ver esta clase de defecto.

> Al completarse: `columnaResumen` cambió de significado —era «la primera
> columna después de la última fecha» y ahora es «la columna del encabezado
> `Malla`»—, y el revisor comprobó que **no queda ningún consumidor en el
> significado viejo**: es justo la forma de error que produjo el defecto de la
> ronda 1. Buscar por rótulo no es geometría escrita en código: el código no
> escribe ninguna posición, la saca de dónde aparece el rótulo, y si no está
> devuelve `problema` en vez de adivinar. Existe
> `lib/calidad/alimentacion/planilla/ida-y-vuelta.test.ts`. **La planilla real
> tiene exactamente una celda `Tamaño aproximado`** (fila 4, columna 39), así
> que no hay copia vieja hoy.
>
> **Para la Task 6, lo que cambió de interfaz:** `leerElLayout` devuelve
> `{ bloques, tablita }` y `dibujarLaPlanilla` toma la tablita vieja como tercer
> argumento — hay que pasarle `layout.tablita` o el blanqueo no ocurre.

---

## Task 6 — el escritor contra Google

*(Dos de estas rulings —la 32 y la 36— no son de la Task 6 sino de archivos
compartidos del repo que hubo que tocar mientras corría; van en su lugar del
registro.)*

> Revisión: spec ✅ en los cinco pasos, calidad «Needs fixes». 0 Critical,
> 4 Important, 3 Minor. Lo que **sí** quedó bien es justo lo que podía fallar en
> silencio: las bases de fila y columna (1 y 0) llegan intactas a
> `escribirBloque`, el mensaje de error arma su referencia A1 con el **mismo**
> índice que la escritura —no dos fuentes de verdad, que es lo que costó seis OT
> el 21/10— y `asegurarColumnas` recibe una cuenta y no un índice.

### Ruling 15 — el registro va `delega` y no `cola`

Lo preguntó el implementador y lo mandé a decidir al revisor sin decirle hacia
dónde me inclinaba. Decisivo: el comentario del propio script dice que desde un
`cola` no hace falta propagar «porque ese módulo anota él mismo y por eso su
llamador no se puede olvidar», y `redibujarLaPlanilla` **no anota** —lo dice su
propia entrada—. `quienesEscriben` arma `puertas` sólo con los `delega`, así que
la ruta de la Task 7 no se contaría como escritora y nadie le preguntaría nunca
qué la protege: el hueco exacto por el que se creó el script. Precedente de la
misma forma: `lib/calidad/envases/espejo.ts` es `delega`. **Costo si está mal:**
la Task 7 necesita su propia entrada, que es el registro funcionando.

### Ruling 16 — el relato de «un fallo se cura solo» era falso y entra al fix loop

El cuerpo se rellena hasta `columnaResumen - 1` y en el camino blanquea el
encabezado `Malla (mm)` viejo; si falla el rectángulo siguiente, la lectura
posterior no encuentra `malla`, devuelve `problema` y **todas las redibujadas
futuras se traban** hasta que una persona retipee esa celda, cosa que nada le
dice. Y el mensaje prometía lo contrario. Se arregla escribiendo el resumen
antes que el cuerpo —seguro por construcción, porque `dibujar.ts` sólo blanquea
celdas que ningún otro rectángulo cubre—. **Costo si está mal:** ninguno; el
orden de los rectángulos no cambia el resultado de una corrida completa.

### Ruling 17 — el formato de las celdas nuevas se documenta y no se programa

Las columnas que el redibujo coloniza —el par separador en blanco— no traen el
formato de lo que se escribe ahí, y `escribirBloque` sólo escribe valores. Una
fecha nueva podría verse `46212` y un porcentaje `0,2291`. Para la vuelta es
inofensivo en fechas (`fechaDeSheets` acepta el serial) y **no** en la tablita:
`leerLosSeisDeLaPlanilla` saca el `%` y lee el número, así que una celda con
formato da 45,08 y una sin formato 0,4508 — un factor de cien, en silencio, en
el camino que justamente verifica el sistema contra la planilla. Ni el revisor
ni yo podemos comprobar el renderizado de Google desde acá, así que **no se
agrega código de formato sobre una hipótesis sin verificar**: va en la sección de
primera corrida, nombrando la consecuencia de la tablita. **Costo si está mal:**
la primera corrida muestra números crudos y hay que formatear a mano una vez.

### Ruling 18 — `confirmarEncogimiento` no podía cumplirse con un molino en cero y se frena en vez de pisar

El filtro de `dibujar.ts` pide `ensayos.length > 0`, así que un molino sin
ensayos en el sistema se saltea y su bloque sobrevive: el freno nombra esas
fechas, la persona confirma, y siguen ahí — y la próxima corrida vuelve a frenar
con las mismas, para siempre. La regla de `dibujar.ts` es correcta aislada
(blanquear un bloque entero destruiría lo que la planilla tiene), así que el
arreglo va donde se encuentran: negarse nombrando el molino y diciendo que
vaciar un bloque es trabajo manual. **Costo si está mal:** vaciar un molino desde
la app sigue sin poder hacerse, que es el estado de hoy pero dicho.

> Fix round 1/5: el implementador convirtió el Ruling 16 en medición. Aplicando
> los rectángulos sobre una copia en memoria de la grilla real y releyendo tras
> cada prefijo, con el orden original **2 de 5 cortes dejan la planilla
> ilegible** y de derecha a izquierda **los 5 quedan legibles**. El revisor
> comprobó que el experimento podía salir al revés —discrimina— y que sólo cubre
> el caso de crecimiento.

### Ruling 19 — el sort descendente destapó un solapamiento y se arregla recortando, no ordenando

El `relleno` del resumen lo ensancha hasta el borde viejo; en un encogimiento
confirmado de dos o más ensayos eso alcanza las columnas de la tablita nueva, en
sus mismas filas. `cubierta()` ya protege de esto a los rectángulos que blanquean
la tablita, pero nada protege al relleno del resumen. Con el orden viejo la
tablita se escribía última y ganaba; con el nuevo se escribe primera y el
resumen le borra la columna de rótulos. La corrida devuelve `ok` con la tablita
rota y `leerLosSeisDeLaPlanilla` ya no la encuentra: los seis números que mira
gerencia, destruidos por una corrida exitosa, en el camino que existe para
reconciliar sistema y planilla. Se recorta el relleno para que no cubra ninguna
celda que otro rectángulo escribe —la regla de `cubierta()` generalizada— en vez
de ordenar alrededor del solapamiento, porque eso **vuelve verdadera** la frase
del docstring que dice que el estado final no depende del orden; hoy esa frase es
falsa justo ahí, que es peor que no haberla escrito. **Costo si está mal:** el
recorte deja una celda sin blanquear que debería blanquearse, visible en la
planilla.

### Ruling 20 — el invariante de la ronda 3

«La escritura que saca un ancla vieja es la que pone la nueva»: `Malla (mm)` y
`Tamaño aproximado` son anclas porque el lector encuentra por ellas, así que un
blanco que tape un ancla vieja viaja pegado al pedazo que escribe la nueva y no
suelto, donde el orden lo puede mover. **Si está mal**, cuesta que una achicada
de 6+ ensayos quede sin `Malla` tras un fallo de escritura parcial, y el repliegue
declarado es angostar la promesa del docstring en vez de prometer de más.

### Ruling 21 — cerrar a mano el renombre en vez de redispachar

El defecto era dos identificadores desalineados y el agente estaba muerto, no
atascado en una decisión. **Si está mal**, lo ve la re-revisión acotada, que mira
el diff entero igual.

> Fix round 3/5: el implementador se colgó (watchdog, 600 s sin avance) con el
> renombre a medias —`dibujar.ts` exponía `sacaUnAnclaVieja` y el test seguía en
> `sobranteDeUnCorte`—. Lo cerró el controlador (dos ocurrencias, mecánico).
> Verde: alimentación 78/78, suite 8249/8257 (8 skipped), `npm run tipos`
> limpio. Commit `c420f855`.
>
> Re-revisión de la ronda 3: finding 1 ADDRESSED, cero regresiones nuevas.
> Medido por el revisor con su propia simulación: orden viejo deja 3 de 12
> estados intermedios ilegibles con k = 5..9, orden nuevo deja 0; y sacando el
> corte por filas vuelven 6 de 12, o sea que el experimento del implementador
> podía dar al revés y no estaba armado para confirmar.

### Ruling 22 — el «Minor: nada testea el `sort` de `grupo` en `escribir.ts`» pasa a IMPORTANT

Devolverlo al sort de dos vías pasa los 78 tests, o sea que el arreglo entero de
tres rondas no está sujetado por nada, y este par de archivos regresionó tres
veces seguidas: la probabilidad de que la cuarta la vea un test es la única
defensa que queda. **Si está mal**, cuesta un test de más.

### Ruling 23 — los k de los docstrings están contra un layout que ya no existe

Están contra un layout que sólo existe ANTES de la primera redibujada (el
resumen pegado a la última fecha, que es la geometría del helper `bloque()`); en
el estado estable el estado ilegible aparece en **k = 3 y 4, no en 4 y 5**. La
promesa «una achicada de 3 es segura» es falsa, así que se corrige el número y
no sólo la prosa. **Si está mal**, alguien confía en un margen que no tiene.

### Ruling 24 — el mensaje de error de `redibujarLaPlanilla` promete de más

Dice que «la próxima redibujada que salga bien la deja completa» y es falso: el
`Malla` fantasma sobrevive a una redibujada entera (k = 6, celdas (6,33) y
(24,21)), porque `leer.ts` toma el `Malla` de más a la izquierda, mide
`anchoResumen` = 3 y el relleno queda en 0. Es inofensivo para el lector y sucio
en la planilla. Se arregla el TEXTO —de la prosa y del mensaje que lee una
persona— y no el comportamiento, que es correcto: la regla de la casa es que un
diagnóstico que promete de más es peor que no tenerlo. **Si está mal**, alguien
limpia a mano algo que se limpiaba solo.

> Ronda 4/5 — los cuatro ítems cerrados (commit `215e8f37`). 115/115 en
> alimentación, suite 8290, tipos limpio, exportaciones en la línea base. El
> implementador corrigió al controlador: la celda (24,21) que se le pasó como
> fantasma es el `Malla` NUEVO de Filler 2, y el fantasma real es sólo (6,33) —
> comprobó en vez de aceptar, que es lo que se le pide. Y corrigió un número que
> nadie preguntó: el pedazo marcado existe desde k = 5 (layout dibujado) y k = 6
> (pegado), no desde siete.
>
> Re-revisión de la ronda 4: ítems 1 y 2 ADDRESSED con prueba literal (el revisor
> puso el comparador viejo en una copia y el test nuevo falla 3 de 9; con el
> actual pasa 9 de 9), ítems 3 y 4 PARCIALES y cosméticos, cero regresiones.

### Ruling 31 — el hallazgo del mensaje de `vaciados` se arregla en el TEXTO y jamás aflojando el lector

El mensaje de `vaciados` manda a borrar las columnas a mano y eso deja la
planilla imposible de redibujar, porque `leerElLayout` rechaza un bloque con
`fechas.length === 0`. Ese guardia es portante: una planilla recalculando
devuelve celdas vacías indistinguibles de un bloque vacío, que es el 13/10/2026
(una OT encima de la fila 623). Verificado el mecanismo leyendo `leer.ts:160`.
Va a la ronda 5, que es la última del tope. **Si está mal**, el mensaje dice de
menos en vez de empujar a un estado sin vuelta.

### Ruling 32 — vitest no excluía `.superpowers/**` *(archivo compartido)*

El espacio de trabajo del plan entró a la suite: un revisor dejó ahí
`escribir.old.ts` con su `escribir.test.ts`, o sea una copia DELIBERADAMENTE
ROTA, y `npm test` quedó en rojo por un archivo que tiene que estar roto. Se
arregló en `vitest.config.mts` (commit `fd98ad36`) aunque sea un archivo
compartido, porque mientras el plan corre cada `npm test` mezcla los tests del
repo con los que un agente dejó tirados y el número deja de significar algo: un
verde puede ser de otra cosa. Es el mismo argumento ya escrito para `.claude/**`,
por otra puerta. Línea base nueva y de verdad: **477 archivos / 8.295 tests**,
todos verdes. **Si está mal**, se revierte una línea.

### Ruling 36 — `lib/core/embedsAmbiguos.test.ts` pasó a 30 s de tope *(archivo compartido)*

Commit `cf5f9d27`. NO es que tarde: no calcula nada, lee el disco sobre `app/` y
`lib/` enteros, así que su duración depende de cuántos workers de vitest estén
leyendo a la vez. Medido: **solo tarda 718 ms** y en la suite completa se pasaba
de los 5.000 por omisión, dos corridas seguidas sin nada compitiendo. Es un
archivo compartido y se tocó igual porque un timeout no dice qué falló sino que
no llegó, o sea que es indistinguible de un embed ambiguo de verdad — que es lo
que ese test existe para gritar y lo que dejó a Compras sin poder generar ninguna
orden el 24/11/2026. **Si está mal**, se baja el número.

> Ronda 5/5 cerrada (commit `22e25eac`). El implementador midió el mecanismo de
> la Ruling 31 en vez de creerle al controlador: con las columnas borradas y el
> rótulo en pie, `leerElLayout` dice «no trajo ninguna fecha»; borrando también
> el rótulo, «No encontré el bloque». Dejó el lector intacto y arregló el
> mensaje. Sacó `reintentable` del resultado del escritor —lo que decide es
> `fechasQueSobran` no vacía— y dejó el de `anotarLaPlanilla`, que sí lo leen las
> rutas.
>
> Re-revisión de la ronda 5: ítem 2 SOUND (el revisor recorrió TODA negativa de
> `escribir.ts` y ninguna llega no-reintentable con lista vacía; `vaciados` nunca
> puede traerla vacía porque el lector rechaza un bloque de cero fechas), ítem 3
> hecho, ítem 1 PARCIAL y cero regresiones.

### Ruling 37 — la ronda 5 sacó una promesa falsa y puso otra

«Se actualiza solo cuando se cargue otro», trazada por el revisor: al cargar el
ensayo nuevo las fechas viejas siguen sobrando, el freno se niega y nadie pasa
`confirmarEncogimiento`. Lo arregló el CONTROLADOR a mano (commit `6f42ebdc`)
estando en el tope de 5 rondas, porque es una frase y porque es exactamente el
defecto que la ronda existía para arreglar: dejarla era terminar la tarea con la
misma falla por la que se gastó la ronda. El test fija que ya no promete
recuperación automática. **Si está mal**, lo ve la revisión final, que mira el
branch entero.

### Ruling 38 — se PARKEAN dos importantes estructurales

Que el revisor mismo propuso parkear. (a) un molino al que se le borró el último
ensayo no puede recibir uno nuevo sin que una persona toque la planilla, porque
sus fechas viejas traban el freno para siempre; (b) el consejo del freno
«sacarlos de la planilla» lleva, en un bloque de una sola fecha, a la negativa de
cero fechas. Los dos piden la misma decisión de diseño —un confirmar acotado a
las fechas de un molino sin ensayos, o un modo de lector para un bloque vacío a
propósito— y ninguno es un arreglo de texto. Hoy el mensaje dice las dos salidas
manuales que existen. Alcanza a un molino por vez y pide haber borrado el último
ensayo. **Si está mal**, alguien edita una celda.

### Ruling 39 — borrar un ensayo es irreversible en los gramos

Dato que sale de esta revisión y va al informe final. La fila de `auditoria`
guarda `muestra_inicial_g` pero no los doce retenidos, así que «volver a cargar
lo que la planilla muestra» sólo se puede si la planilla todavía los tiene.

> Task 6 COMPLETA (commits `fbc79c74..6f42ebdc`, 5 rondas, 2 parkeadas con
> ruling).

---

## Task 7 — las rutas

> Dispatch (BASE `c420f855`): lleva la Ruling 5 (`abertura_mm` es `numeric` y
> `repartoDe` empareja por igualdad exacta: normalizar contra `TAMICES` al armar
> el `Ensayo` desde la base, porque un desajuste devuelve todo ceros sin error) y
> la consecuencia de la Ruling 15 (`escribir.ts` es `delega`, así que la ruta que
> lo llama necesita su propia entrada en `revisar-exportaciones.mjs`; la línea
> base del script es ROMPE 1 por `altaDeOS.ts`, ajeno).
>
> Ejercitada contra PostgREST de verdad por el controlador, con una fila sonda de
> fecha 1900-01-01 borrada al final; las dos tablas quedaron en 0 como estaban
> (`ejercitar-las-dos-tablas.mts`). Resultados: el `insert` de los doce retenidos
> entra de una; el `upsert` con `onConflict: "ensayo_id,abertura_mm"` PISA
> (12 filas, no 24) — la PK es compuesta y de verdad, no un índice parcial, así
> que tiene destino válido; el `delete` del ensayo se lleva los retenidos por
> cascade.

### Ruling 25 — la Ruling 5 no se materializó y queda cerrada con medición en vez de con conjetura

`abertura_mm` vuelve de PostgREST como `number` (25.4) y emparejan **12 de 12**
contra `TAMICES` por igualdad exacta, no 0. O sea que el escenario «devuelve todo
ceros sin error» no ocurre con estos doce valores. La normalización que agregó la
Task 7 se CONSERVA igual —no cuesta nada y la salida de un `numeric` depende de
la escala, que acá nadie fijó— pero deja de ser la defensa de un agujero conocido
y pasa a ser un cinturón. **Si está mal**, cuesta unas líneas que no hacían falta.

> Revisión: spec ✅ (la desviación del DELETE se sostiene: `fechasQueSobran` va
> por `{molino, fecha}`, así que una fecha del otro molino no se confunde, y el
> confirmar sólo pasa si TODA fecha de más es la recién borrada). Calidad
> aprobada con cambios: 4 importantes y 4 menores.

### Ruling 26 — los importantes 1 y 2 son UNO SOLO con dos puertas y se arreglan en una ronda

Hay estados donde la planilla queda vieja y NADA queda anotado: el DELETE del
último ensayo de un molino (`aMarcar` es `[]`, la segunda pasada muere en
«vaciados» sin `fechasQueSobran`, se clasifica reintentable y el reintento da 409
para siempre), el DELETE con `traerEnsayos` caído, y el PATCH cuyo encabezado
entra y cuyos retenidos fallan. Es la regla cardinal de la casa —toda ruta que
toca algo que se exporta anota el pendiente si no puede exportar— y el registro
de `revisar-exportaciones` dice `cola`, o sea que hoy afirma algo falso en tres
caminos. **Si está mal**, cuesta una ronda.

### Ruling 27 — el importante 3 viaja a la Task 8

Un ensayo guardado que el freno dejó fuera de la planilla no deja rastro durable:
NO se arregla en la ruta sino que viaja a la Task 8, porque lo que falta es que
la pantalla lo muestre, y el revisor lo dice así. El plan lo decidió a propósito,
pero se re-grada por efecto y no por lo que el plan nombró: gerencia lee la
planilla, así que ahí es donde un ensayo invisible hace daño. **Si está mal**, la
pantalla muestra un aviso de más.

### Ruling 28 — el importante 4 NO se toca

Tras un fallo de Google en el DELETE el reintento queda muerto y hay que sacar la
columna a mano: es lo que el brief pide («nunca levanta el freno») y levantar el
freno automáticamente es justo lo que borraría datos que el SdG no vio. Va al
informe final como límite conocido, no al código. **Si está mal**, alguien edita
una celda a mano.

### Ruling 29 — el menor del `puedenSacarse` SE TOMA y entra en la misma ronda

No se difiere. El implementador lo evitó sólo porque `escribir.ts` estaba tomado
por la ronda 4, y para cuando esa ronda cierre va a estar libre. Hoy la segunda
llamada re-lee y confirma vaciar TODO lo que sobre, no sólo lo borrado: una fecha
cargada a mano entre las dos lecturas se pierde. Ventana de segundos, pero es
pérdida de dato en la planilla, que es exactamente lo que el freno existe para
impedir. **Si está mal**, cuesta una opción de más en `escribir.ts`.

### Ruling 30 — `scripts/revisar-exportaciones.mjs` tiene un segundo agujero confirmado

Sólo resuelve imports `@/`, así que un `./` sobre un módulo `delega` es
invisible, y hay varios `lib/` que importan relativo; y además su chequeo de
`cola` es un match de texto que un comentario satisface. NO se arregla acá: es un
script compartido con todo el repo y tocarlo en esta rama mezcla dos trabajos. Va
al informe final junto con el de los comentarios que ya estaba anotado. **Si está
mal**, el script sigue dando una falsa tranquilidad que ya daba antes de esta
rama.

> Ronda 1/5 cerrada (commit `cc9687dd`). Entró también `puedenSacarse` en
> `escribir.ts`, o sea la Ruling 29. Re-revisión: los tres ADDRESSED.
> `puedenSacarse` verificado: `sobran` se filtra por `molino`+`fecha` exactos,
> así que una fecha tipeada a mano SIGUE trabando el freno, que es lo que se
> quería; una sola lectura confirmada; `confirmarEncogimiento` intacto y ya
> ninguna ruta se lo pasa.

### Ruling 33 — regresión nueva, IMPORTANTE, y es la cuarta ronda seguida con exactamente una

`POST /planilla` llama `anotarLaPlanilla(..., [])` y la rama `else` nueva de
`consultas.ts` hace que cualquier fallo común de Google en un reintento termine
diciendo «Además no hay ningún ensayo donde anotar que la planilla quedó
desactualizada», que es falso cuando los ensayos existen y ya están pendientes. El
reintento existe justamente para mostrar lo que dijo Google SIN TRADUCIR, y ahora
le pega una mentira atrás. Se arregla distinguiendo «no hay nada que marcar» (el
`[]` del reintento, legítimo: el pendiente ya está) de «no hay dónde marcar» (el
DELETE con el sistema vacío). Va a la ronda 2/5 de la Task 7. **Si está mal**, un
mensaje dice de menos.

### Ruling 34 — la idea de usar `sincronizaciones` NO se toma en esta rama

La idea del revisor de usar `sincronizaciones` como el lugar donde vive la marca
cuando no queda ninguna fila de ensayo es buena —sobrevive al sistema vacío, que
es justo lo que `sheets_pendiente` no puede— pero pide una entrada en el
`REGISTRO` de `saludDeLasSincronizaciones.ts` con su tolerancia, y un recurso que
aparece en la vista sin declararse sale como `salud-sin-declarar`: o sea que es
una decisión de diseño con consecuencias en la campana y el push de los
administradores, no un parche. Va al informe final como opción. Mientras tanto la
recuperación natural existe y está medida: al cargar el ensayo siguiente, el
freno nombra la fecha vieja. **Si está mal**, un sistema vacío queda sin marca
hasta la próxima carga.

### Ruling 35 — los dos menores se DIFIEREN

La inconsistencia de que el freno con fecha ajena no anota mientras `quedoVacio`
sí, y el apagón del reintento tras un PATCH que cambió la fecha. El segundo el
revisor lo trazó y concluyó que no es peor que lo que reemplazó (antes se trababa
igual y sin marca), y su causa raíz es que la fecha vieja se pierde al commitear
el encabezado, que es un cambio de modelo. **Si está mal**, cuesta un arreglo en
otra rama.

> Re-revisión de la ronda 2: ADDRESSED, **cero regresiones nuevas: la primera
> ronda de la rama sin una**. El revisor verificó que el detector de «no hay
> dónde anotar» es sano —RLS no puede filtrarlo a cero porque la policy es la
> misma función que las rutas ya exigen, y el `not("id","is",null)` del caso
> `"todos"` empareja todo— y que las otras tres rutas no pueden pasar lista
> vacía. Tres menores diferidos: el test prohíbe dos redacciones y no cualquiera;
> «no queda ningún ensayo» queda sobreafirmado en una carrera de borrado
> concurrente; y un reintento con el sistema vacío ya no dice nada, que es
> inalcanzable porque la UI sólo ofrece reintentar si hay un pendiente.
>
> Task 7 COMPLETA (commits `a47e5ba6..e43c6e7f`, review clean).

---

## Task 8 — la pantalla y la ruta de edición

*(La Task 8 y la Task 9 corrieron en paralelo, a propósito y sobre archivos
disjuntos: Task 8 toca `app/api/.../ensayos/[id]` y `lib/calidad/alimentacion/`,
Task 9 sólo el script.)*

> Primera entrega (commit `13740d2e`), DONE_WITH_CONCERNS. Suite 478/8322, tipos
> limpio, responsive y exportaciones en la línea base.

### Ruling 40 — la línea base de `revisar-modales` estaba VIEJA

La que yo venía repitiendo (ROMPE 1) estaba vieja y el implementador tenía razón:
son **2**. El segundo es `app/(app)/inventario/reponer/ReponerClient.tsx:401`, un
`fixed inset-0` escrito a mano que entró por `03d953eb`, comprobado ancestro de
`origin/main`. No es de esta rama. Es exactamente la regresión que
`revisar-modales` existe para atrapar, y pasó porque ese chequeo todavía no está
en el CI. Va al informe final.

### Ruling 41 — la Ruling 27 NO se entregó y se devuelve a la Task 8

Con autorización explícita de tocar las rutas. La franja vive sólo en la sesión
donde pasó, así que al recargar el ensayo está en el sistema, no en la planilla, y
la pantalla no lo dice — que es el daño exacto que esto venía a evitar, porque
gerencia lee la planilla. Marcar `sheets_pendiente` en la negativa del freno no es
un parche: el flag significa «el sistema tiene esto y la planilla no lo muestra
bien» y tras una negativa del freno en un POST eso es literalmente cierto. Además
resuelve la inconsistencia que un revisor ya había marcado (`quedoVacio` se anota
y el freno no, siendo los dos incurables por reintento). Condición: el rastro NO
puede prometer que reintentar lo arregla — es la tercera vez en esta rama que una
promesa de recuperación resulta falsa. **Si está mal**, un ensayo queda marcado de
más y se ve en una franja.

> Revisión: spec ✅, calidad aprobada. El rastro durable quedó entregado y
> verificado, y ningún texto promete una recuperación que no pasa: la franja del
> freno dice que reintentar no lo arregla y se queda sin botón. Cero límites,
> alertas o colores contra umbrales, que es lo que el usuario pidió. Dos
> importantes.

### Ruling 42 — el importante 1 ES CONSECUENCIA DE MI RULING 41 y lo corrijo en vez de defenderlo

Mandé marcar `sheets_pendiente` en la negativa del freno razonando que el flag
significa «el sistema tiene esto y la planilla no lo muestra bien»: cierto para un
POST, FALSO para un DELETE. Tras un borrado que el freno negó, se marcan los
ensayos que QUEDAN —o todos, incluido el otro molino— y la franja dice «la
planilla todavía no los muestra» nombrando ensayos inocentes que sí están en la
planilla. A gerencia se le dice exactamente lo inverso de lo que pasa: que falta
dato, cuando lo que sobra es dato viejo. La raíz: un flag carga dos hechos
distintos —«el sistema tiene algo que la planilla no» y «la planilla tiene algo
que el sistema no»— y tras recargar no queda con qué distinguirlos. Se arregla el
TEXTO para que sea cierto de las dos direcciones, no inventando una columna: una
columna es cambio de diseño y la redacción honesta no cuesta nada. **Si está
mal**, la franja dice menos de lo que podría.

### Ruling 43 — el importante 2 entra en la misma ronda

Un PATCH que guarda el encabezado y falla en los retenidos deja la pantalla
mostrando los valores viejos mientras la base tiene los nuevos. Es raro, pero la
persona está mirando números que no son los guardados, y eso en una pantalla que
existe para que gerencia mire números.

> Re-revisión de la ronda 1: finding 1 PARCIAL (la franja de después de recargar
> quedó cierta en las dos direcciones, pero las variantes `fallo` y `freno` listan
> los marcados sin el matiz, y son las que se ven EN EL MOMENTO de la acción),
> finding 2 arreglado para la pantalla pero destapó una importante, tres menores
> hechos. El test del borrado es un test de verdad: el revisor comprobó que falla
> si se deja de marcar y falla si se marca todo, y que el `false` no es un
> `undefined` disfrazado.

### Ruling 44 — la importante nueva se manda a arreglar POR LA RAÍZ y no escondiendo el botón

«Probar de nuevo» publica el ensayo mezclado. El camino del medio-guardado no
redibuja a propósito, porque encabezado nuevo con los doce pesos viejos es un
ensayo mezclado; pero al refrescar aparece la franja con su botón detrás del
modal, y `POST /planilla` redibuja TODO lo que hay en la base, así que un clic
escribe justo eso en la planilla y limpia el único flag que lo registraba. La raíz
es que la base no debería poder quedarse con un ensayo mezclado: los porcentajes
son pesos sobre muestra inicial, así que un encabezado nuevo con los doce viejos
da números falsos en la pantalla también, no sólo en la planilla. Sin transacción
en PostgREST, eso es leer el encabezado antes y reescribirlo si fallan los
retenidos —una escritura compensatoria que puede fallar y que, si falla, tiene que
decirlo nombrando qué quedó inconsistente—. Repliegue declarado: si no se puede
hacer honesta, que el medio-guardado no ofrezca un reintento que publique. **Si
está mal**, cuesta una lectura de más por PATCH.

> Ronda 2 cerrada (commit `ed818820`). Tomó la raíz de la Ruling 44 y descartó el
> ordenamiento con argumento —escribir los pesos primero sólo da vuelta el
> desajuste, y no puede correr DDL para una función transaccional—: lee el
> encabezado entero antes de cambiarlo y lo reescribe si fallan los pesos; si la
> restauración TAMBIÉN falla, 400 con `inconsistente: true`, los dos errores de
> base sin traducir, y la instrucción de no usar «Probar de nuevo».

### Ruling 47 — se PARKEA el residuo que queda, que pide una columna

Si la restauración falla Y la persona recarga, la base sólo dice «pendiente» y el
botón de reintentar vuelve; y un guardado exitoso de OTRO ensayo redibuja la
planilla entera y publicaría el mezclado. Las dos necesitan la misma columna de
estado, o sea una migración que corre una persona, y las dos piden **dos fallos
de escritura seguidos en el mismo request** para existir. Hoy el texto avisa de no
usar ese botón si el último guardado quedó a medias. Va al informe final como la
mejora nombrada. **Si está mal**, en un caso de doble fallo alguien publica un
ensayo mezclado y lo ve en los seis números.

> Re-revisión de la ronda 2: la escritura compensatoria salió FIEL (repone los
> seis campos que el update toca, `actualizado_en: null` vuelve bien contra una
> columna nullable, `sheets_pendiente` queda intacto en los dos caminos) y la
> frase de la dirección en sesión nombra el ensayo correcto en todos los caminos
> trazados. Cero regresiones de comportamiento.

### Ruling 48 — importante nueva, y es un caso que no habíamos visto ninguno de los dos

`errorRetenidos` NO prueba que el upsert haya fallado. Un `statement timeout` es
atómico y ahí está bien, pero si el upsert COMMITEA y se pierde la respuesta, el
error llega igual, el código repone el encabezado viejo encima de los pesos
NUEVOS, y eso es un mezclado al revés que además se anuncia como «No se cambió
nada» y no deja marca. Se arregla leyendo las DOS mitades antes de tocar cualquiera
y reponiendo las dos: así la frase es cierta commitee o no commitee. Cuesta una
lectura más por PATCH, el mismo precio que ya se aceptó para el encabezado. **Si
está mal**, cuesta una consulta de doce filas por edición.

### Ruling 49 — los dos fallos están CORRELACIONADOS, y así hay que decirlo

Al escribir la nota de lo parkeado, decir que los dos fallos están CORRELACIONADOS
y no que son independientes: una base que acaba de dar timeout es probable que
vuelva a darlo. Llamarlos independientes hace parecer el caso mucho más raro de lo
que es, y ésa es la clase de tranquilidad falsa que esta rama viene corrigiendo.

> Ronda 3 entregada (commit `a314357a`). La ruta lee las DOS mitades antes de
> tocar cualquiera y repone las dos, y no arranca si no puede leer los pesos; tres
> tests nuevos (upsert commiteado con respuesta perdida, restauración de pesos
> fallida, lectura de pesos fallida). Más los cuatro menores: el texto de
> `inconsistente` sale de `lib/` y nombra el molino, la variante `a-medias`
> nombra el ensayo marcado, la frase post-recarga dice una sola cosa cierta, y el
> comentario viejo y el assert de `actualizado_en`.
>
> Re-revisión de la ronda 3: el arreglo de fondo ANDA (las dos mitades se leen
> antes de tocar nada y se reponen las dos; en el camino del upsert commiteado con
> respuesta perdida el ensayo vuelve igual, `sheets_pendiente` intacto y sin
> escribir la planilla), pero la MISMA ronda metió una regresión Important.

### Ruling 53 — la regresión va a una ronda 4 y no se parkea

Al reescribir la frase post-recarga se sacó la advertencia de no usar «Probar de
nuevo», y el texto nuevo dice que ese botón distingue «los dos casos» cuando hay
TRES: un `inconsistente` después de recargar es indistinguible de un
`sheets_pendiente` común, el panel queda `puedeReintentar: true`, y el botón
postea a `/planilla`, que redibuja TODO y publica el ensayo mezclado a la planilla
que mira gerencia. O sea que la ronda que vino a impedir el mezclado le devolvió
el camino de salida. Es la sexta frase de esta rama que afirma algo que no pasa, y
el test nuevo FIJA la remoción con un `not.toMatch(/no uses/i)` — así que además
quedó blindada. Vuelve como condicional, que es cierta en todo camino de recarga.
**Si está mal**, cuesta una línea de más en un cartel.

### Ruling 54 — entra a la misma ronda la asimetría del texto de `inconsistente`

Los pesos se dicen hedgeados («pueden ser…») y el encabezado se dice afirmado
(«son falsos»), cuando un error de restauración del encabezado tampoco prueba que
no commiteó — es exactamente la Ruling 48 por la otra mitad. Y «El ensayo marcado
es el que quedó a medias» es falso cuando `pendientes` ya traía otros de un fallo
de Google anterior, que es lo normal.

### Ruling 55 — se PARKEA el tercer menor

El primer write (`route.ts` línea 103) no repone ni marca ante un error no-23505.
Un update commiteado con respuesta perdida ahí deja encabezado nuevo con pesos
viejos, pero **no afirma nada**: devuelve el error crudo, no dice «No se cambió
nada», y reintentar reescribe las dos mitades. Arreglarlo pide decidir si reponer
un encabezado que quizá commiteó, que es la misma ambigüedad sin salida sin
transacción. Va al informe final. **Si está mal**, un error raro de base deja un
ensayo con muestra nueva y pesos viejos hasta que alguien reintente.

> Ronda 4 entregada (commit `6fa2e104`, cinco archivos). La advertencia vuelve
> como `CUIDADO_ANTES_DE_REINTENTAR`, condicional y en las DOS ramas que dibujan
> el botón, con la enumeración reescrita a «cuál de esas dos es» para que no
> afirme exhaustividad, y el test ahora exige que la frase ESTÉ en vez de que otra
> no esté. El encabezado de `inconsistente` quedó hedgeado como los pesos y «son
> falsos» se fue entero con su rama `seguro`. El singular del ensayo marcado queda
> sólo cuando hay uno.
>
> La ronda encontró y arregló DOS frases falsas más, la séptima y la octava —
> «Google no dejó escribir la planilla» es falsa en la rama `fallo`, donde
> `redibujarConLoQueHay` puede volver con un fallo de LECTURA sin haber tocado
> Google nunca y donde el `catch` del cliente mete ahí un fallo de red del
> navegador; y «No se pudieron guardar los doce pesos» contradecía el hedge de dos
> frases después. **Van ocho frases falsas en esta rama y las ocho las encontró un
> revisor, ninguna un test.**

### Ruling 63 — la preocupación propia del implementador va a la re-revisión, no se acepta ni se descarta de palabra

Si `anotarLaPlanilla` falla dentro de la rama `inconsistente`, la ruta devuelve el
`error` original y no el aumentado, así que ese fallo es invisible y el ensayo
queda SIN marcar, con lo que el aviso `a-medias` podría nombrar a otro. Va a la
re-revisión con el encargo de verificarla y graduarla por lo que le pasa a la
persona. Es la misma regla que apliqué con la acusación a la planilla y con
`cargado_por`, y las dos veces pagó.

### Ruling 64 — la re-revisión de esta ronda va en el modelo más capaz y no en el barato

Lo que hay que juzgar no es un diff sino si cada frase es cierta en todo camino que
la alcanza, que es exactamente donde esta rama falló ocho veces, y además hay que
mirar si el hedging se pasó de rosca —sacar «son falsos» entero puede dejar un
camino donde los porcentajes se SABEN mal y el texto sólo dice que podrían estarlo,
que es el mismo defecto del otro lado—.

> Re-revisión de la ronda 4: lo que la ronda vino a hacer está BIEN y verificado
> trazando ruta → `pantalla.ts` → JSX: la advertencia se renderiza en las dos
> ramas con botón (el `<p>{franja.explicacion}</p>` es incondicional), y el
> hedging NO se pasó de rosca: se revisó combinación por combinación contra la
> ruta y no queda ningún camino donde los porcentajes se SEPAN mal, porque una
> restauración fallida nunca prueba que el valor nuevo quedó. Cero regresiones
> nuevas. Pero encontró una Critical y dos Important.

### Ruling 65 — CRITICAL, y es la de verdad

`AlimentacionClient.tsx:154` renderiza `detalle` SÓLO cuando `tipo === "fallo"`, y
la rama `freno` lo llena siempre. Así que en el freno del bloque vaciado, el texto
largo de `escribir.ts` cuyo único propósito es decir «no conviene borrar esas
columnas a mano, un bloque sin ninguna no se distingue de una planilla recalculando
y desde entonces no se podría redibujar nada ni cargar un ensayo de NINGÚN molino»
muere en una variable que nadie dibuja — y lo que la persona ve es la línea
genérica «hay que importarlos al sistema o SACARLOS DE LA PLANILLA», que es
exactamente la acción que ese texto existe para impedir. Confirmado contra
`leer.ts:159-166`: `fechas.length === 0` en cualquiera de los dos molinos hace que
`leerElLayout` devuelva `problema` y se caen los redibujos de LOS DOS bloques. Es
alcanzable por uso normal: la ruta DELETE contempla borrar el último ensayo de un
molino. Entra a la ronda 5 sí o sí.

### Ruling 66 — la preocupación del implementador queda VERIFICADA y es peor de lo que él decía

Entra también. El texto aumentado de `anotarLaPlanilla` se tira por las dos puntas
(la ruta devuelve el `error` local y `desenlaceDelGuardado` lee sólo
`cuerpo.error`), y la consecuencia no es «esa falla no se ve»: con UNA marca previa
—el caso normal— la pantalla imprime el singular y nombra por molino y fecha a un
ensayo SANO como no confiable mientras el mezclado queda sin nombrar. Ésa es la
NOVENA frase falsa de la rama, y no hace falta código nuevo para alcanzarla. Con
cero marcas la pantalla se queda muda y además «vuelve al recargar la página» pasa
a ser falsa. Pide dos fallos apilados, por eso no es Critical. El arreglo es una
línea en la ruta.

### Ruling 67 — entra la tercera

«No se pudo escribir la planilla.» es falsa en el camino de escritura parcial,
donde `escribir.ts:452-470` devuelve «La planilla quedó a medio redibujar: de N
bloques falló el M». La frase afirma que no se escribió nada una línea arriba del
monospace que dice que se escribió la mitad, y en el sub-caso `quedaResumenViejo`
el detalle avisa de celdas viejas que ningún redibujo va a limpiar — o sea que la
frase de arriba es justo la razón para no seguir leyendo. La predecesora era falsa
en el mismo camino, así que es un arreglo incompleto y no una regresión.

### Ruling 68 — se PARKEA el menor de la ventana anterior al `router.refresh()`

Durante un viaje al servidor la franja se dibuja contra el `ensayos` viejo, así que
el singular puede nombrar a otro aunque la marca haya andado, y un `fallo` con cero
marcas dibuja el botón sin la advertencia. Se corrige solo y arreglarlo pide tocar
cómo la pantalla se entera de lo que acaba de guardar. Va al informe final. **Si
está mal**, un cartel dice algo impreciso durante un segundo.

### Ruling 69 — la re-revisión de la ronda 5 lleva un encargo que las otras no tuvieron

Comprobar que la extracción a `FranjaDeLaPlanilla.tsx` sea TEXTUAL. Es lo único del
commit que puede cambiar comportamiento en silencio con todos los tests en verde,
porque los tests nuevos se escribieron contra el componente ya extraído: si algo se
movió en la mudanza, los tests lo fijan movido. Se compara contra lo que
`AlimentacionClient.tsx` tenía en `6fa2e104`.

> La ronda 5 se cayó por límite de uso ANTES de tocar nada —el árbol quedó limpio
> en `6fa2e104` y el agente sólo alcanzó a decir que iba a leer archivos—, así que
> no hubo trabajo a medias que recuperar ni nada que revertir. Re-despachada igual,
> en opus, con el mismo encargo. Vale anotarlo porque un fallo así se parece a una
> ronda entregada cuando uno vuelve al registro días después: lo que lo distingue
> es `git log` y un `git status` limpio, no la memoria.
>
> Ronda 5 entregada (commit `63417da2`), la del tope. Nueve tests nuevos, todos en
> rojo primero, y CUATRO de ellos sobre HTML renderizado y no sobre la constante —
> que es lo único que podía atrapar la Critical, porque ahí la frase era correcta y
> simplemente no se dibujaba. Para poder renderizarla sacó la franja a
> `FranjaDeLaPlanilla.tsx`. El freno del bloque vaciado ahora dibuja tres párrafos
> y el del medio manda a leer el detalle ANTES de tocar la planilla, nombrando el
> riesgo. «Sacarlos de la planilla» no aparece más en esa pantalla y hay un test
> que lo fija; en el freno `sobran` normal aparece una sola vez, en el detalle,
> donde es correcto. De las tres consecuencias de la Ruling 66, la 1 la cierra la
> línea de la ruta; la 2 se cierra por otro lado —`avisoDelEnsayoAMedias` deja de
> nombrar a nadie—; y la 3 queda MITIGADA y no eliminada, que es lo honesto.
>
> Re-revisión de la ronda 5: la extracción a `FranjaDeLaPlanilla.tsx` quedó
> PROBADA textual y no leída: el revisor reconstruyó el JSX de `6fa2e104` al lado
> del mudado y comparó `renderToStaticMarkup`, byte a byte idéntico. Los dos
> reacomodos que parecían cambios los colapsan las reglas de espacios de JSX.

### Ruling 70 — se EXCEDE el tope de rondas por una ronda más, con argumento

El tope existe para cortar rondas que no convergen, y éstas convergieron: cada una
cerró lo que se le mandó y lo que aparece ahora no es un arreglo fallido sino un
mecanismo PREEXISTENTE que recién se vio al dibujar la franja — `escribir.ts`
evalúa `sobran` ANTES que `vaciados`, y sólo el DELETE y el PATCH que cambia la
clave pasan `puedenSacarse`. Así que la advertencia buena sale UNA vez y el mismo
estado, al recargar y al reintentar, recomienda dos veces «sacarlos de la
planilla», que es la acción que deja las dos pestañas imposibles de redibujar. Y
peor: con la planilla una fecha adelantada, borrar el último ensayo no llega nunca
a la advertencia buena. Mandarlo a la ola de la revisión final no reduce el
trabajo, sólo lo mueve a un pase que es para hallazgos nuevos. **Si está mal**, es
una ronda de más sobre código que ya andaba.

### Ruling 71 — y la lección que vale más que el arreglo

Mi propio test de la ronda 5 afirmaba que «sacarlos de la planilla» no aparece más
en la pantalla, y era cierto del ÚNICO render que el test ejercita y falso del
estado: ni la variante `pendiente` ni el freno `sobran` posterior se dibujaban ahí.
O sea que el test nuevo, escrito justamente para atrapar frases falsas sobre lo
renderizado, afirmó el mismo tipo de cosa que vino a prevenir. El arreglo de esa
clase no es otro `not.toMatch` sino recorrer los estados que la pantalla puede
alcanzar desde una acción, que es lo que el revisor hizo con un script.

### Ruling 72 — el arreglo de fondo NO es más texto

El sistema YA sabe si sacar esas fechas vaciaría un bloque —es exactamente lo que
`vaciados` calcula—, así que el consejo tiene que salir de ese cálculo y no de una
frase fija. Un molino que quedaría vacío se informa como `vaciados` aunque también
le sobren fechas, y donde hoy se dice «sacarlos de la planilla» se dice lo seguro
para ESE caso. **Si está mal**, el freno de sobrantes queda más conservador de lo
necesario y alguien tiene que mirar la planilla para destrabarlo.

> Ronda 6 entregada (commit `286e4912`, nueve archivos, 12 tests nuevos todos en
> rojo primero). El consejo ya no sale de una frase fija sino del mismo cálculo
> que detecta el bloque vaciado, y el test camina la SECUENCIA de estados desde un
> borrado —la respuesta, la franja `pendiente` al recargar, y el freno después de
> reintentar— en vez de un render. El estado 3 ahora llega al mismo veredicto que
> el 1, palabra por palabra; antes contestaba el freno contrario.
>
> El implementador encontró y arregló una SEXTA instancia del mismo peligro que no
> estaba en la lista —la franja `pendiente` y un comentario de código en
> `ensayos/[id]/route.ts` que decía «hay que sacar esa columna a mano»—. Es el
> mismo consejo en la misma situación, y que apareciera fuera del inventario
> confirma que el inventario no era el método: el método es recorrer los estados.

### Ruling 73 — la re-revisión no acepta el test de tres estados como la respuesta

Porque es el encuadre del propio implementador de la pregunta que tiene que
contestar. Se le pide ENUMERAR por su cuenta cómo se llega a un freno o a una
franja `pendiente` —qué rutas llaman al escritor, qué le pasa cada una, y cómo
puede verse la planilla— con un script, que es el estándar que fijó el revisor
anterior. Un test que prueba «ningún estado alcanzable desde un borrado» no prueba
«ningún estado», y el implementador lo dice él mismo, que es lo correcto.

> Re-revisión de la ronda 6: el peligro QUEDA CERRADO y cerrado en el código, no en
> tres renders. El revisor enumeró el espacio de estados con dos probes propios que
> copian las líneas de decisión de `escribir.ts` de antes y de después, y un grep
> deja una sola instancia viva del consejo peligroso: la rama `sobran` de
> `escribir.ts:439`, donde llegar a esa rama IMPLICA que ningún bloque tiene todas
> sus fechas en `deMas`, así que la frase «se comprobó antes de decirlo» es cierta.
> Y confirmó que el reorden es el arreglo correcto para el caso del día uno: con el
> sistema vacío y la planilla con sus 15/14 columnas históricas, el orden viejo
> daba «sacarlos de la planilla» sobre las 29 — el consejo que ladrilla.

### Ruling 74 — pero el reorden sacó del portón una AUTORIZACIÓN y no sólo un diagnóstico

Y eso costó una operación que andaba. Es una regresión que metimos nosotros y se
arregla en una ronda 7, la última. Medido por el probe con los mismos insumos antes
y después: corregir la FECHA del único ensayo de un molino ANTES escribía y HOY da
freno de bloque-sin-fechas, sin botón de reintentar y para siempre —el reintento y
un POST de otro molino pegan en el mismo freno hasta que una persona edite la
planilla de producción a mano—. Pasa porque `vacioQuedaria` se calcula sobre
`deMas` sin filtrar, así que la fecha que la persona acaba de pedir sacar cuenta
como faltante. El autor sabía que ese caso es seguro —su docstring dice que
confirmando se resuelve— pero `redibujarConLoQueHay` nunca pasa
`confirmarEncogimiento` y ninguna ruta puede: la salida se construyó y se dejó sin
cablear.

### Ruling 75 — el arreglo es el que el revisor nombró y no otro

Las dos preguntas son separables y el código las confunde: QUÉ DEJARÍA el borrado a
mano de una persona (decide el texto) no es QUÉ DEJARÍA el redibujo del sistema
(decide si se niega). La segunda sigue siendo «tiene este molino algún ensayo en el
sistema», que es el `vaciados` viejo. El portón se queda ahí y `vacioQuedaria` se
usa sólo para elegir la redacción en la rama `sobran`. Eso conserva el arreglo de
la ronda 6 sin su costo. **Si está mal**, vuelve el consejo peligroso en el caso del
día uno, que es el que motivó todo.

### Ruling 76 — y la asimetría de los tests que lo explica

Los TRES usos de `puedenSacarse` en la suite tienen el molino en cero ensayos, así
que la mitad «escribe» del camino de corrección no se ejercita. La opción
inalcanzable (`frenanIgual`, que ninguna ruta puede disparar) quedó fijada con un
test y la regresión alcanzable no tiene ninguno. El balance está dado vuelta, y eso
es lo que hay que corregir junto con el código.

> Ronda 7 entregada (commit `b8807c09`), la que arregla la regresión de la
> Ruling 74. Seis tests nuevos y tres aserciones actualizadas; el probe con los
> mismos insumos da A1 «ESCRIBE» donde `286e4912` daba freno. `frenanIgual` no se
> cableó ni se comentó: con el portón de vuelta en «tiene este molino algún
> ensayo», ese conjunto ES el portón y desapareció solo — lo que estaba muerto de
> verdad era `confirmarEncogimiento`, y su docstring ahora lo dice.

### Ruling 77 — la re-revisión lleva el encargo de establecer LAS DOS MITADES por su cuenta y no una

Que la corrección escriba Y que ningún estado recomiende el borrado peligroso,
porque tiran en direcciones opuestas y arreglar una es exactamente como se rompió
la otra la vez pasada. Y se le advierte que los dos probes copian a mano las líneas
de decisión de `escribir.ts`: el propio implementador lo dijo. Un probe que se
quedó viejo contesta con seguridad sobre código que ya no existe, que es peor que
no tener probe.

> Re-revisión de la ronda 7 LIMPIA — cero Critical, cero Important. Y la
> verificación es la más fuerte de toda la rama: el revisor no confió en los probes
> copiados a mano, extrajo el `escribir.ts` de `286e4912` con `git show` y corrió un
> barrido DIFERENCIAL de la función vieja contra la de hoy sobre **59.136 estados**.
> El delta entero son dos clases y las dos son las buscadas —**7.145 estados que
> pasaron de freno a ESCRIBE** (la regresión arreglada) y **8.421 que pasaron de dos
> salidas a una** (el ítem 2)—, **CERO estados pasaron de ESCRIBE a FRENO**, y la
> alcanzabilidad de la rama del consejo peligroso es idéntica byte a byte a la del
> commit anterior. Esa última línea es la prueba limpia de que arreglar la regresión
> no reabrió la Critical, que es justo lo que no se podía afirmar razonando.
>
> Y la Critical quedó ESTRUCTURAL y no incidental — tres invariantes asertadas sobre
> los mismos 59.136 estados, cero violaciones: (A) cuando el texto dice «sacarlos de
> la planilla», sacarlos deja a los DOS bloques con al menos una fecha; (B) cuando
> contesta ok, los dos molinos tienen algún ensayo, lo que junto con el `aDibujar` de
> `dibujar.ts` quiere decir que **el redibujo del propio sistema no puede producir un
> bloque sin fechas**; (C) «escribir la fecha nueva encima de la vieja» no se ofrece
> nunca para un molino sin ensayos. Y las dos salidas se verificaron SIMULÁNDOLAS: en
> ningún estado seguir una salida deja a la persona en el mismo mensaje sobre el
> mismo molino, que era el modo de fallo de la ronda 6.
>
> El revisor también corrigió al implementador sobre su propio riesgo — el informe
> decía que la redacción conservadora se dispara «para una lista que no vaciaría
> nada», y eso NO pasa nunca: `fechasQueSobran` en esa rama ES la lista completa de
> fechas de los bloques nombrados, así que borrarla siempre los vacía. Toda frase de
> ese mensaje es cierta en todo estado. Una nota de riesgo que describe mal el
> comportamiento es una trampa para el próximo lector, y por eso vale anotarlo.
>
> Task 8 COMPLETA (commits `13740d2e` · `f47da1ff` · `c8fe65ef` · `ed818820` ·
> `a314357a` · `6fa2e104` · `63417da2` · `286e4912` · `b8807c09`; 7 rondas de
> arreglos, la última re-revisión limpia, 3 menores + 2 estructurales parkeados).

### Ruling 78 — los tres menores de la ronda 7 se PARKEAN, y el segundo es el que importa

Para la ola única de la revisión final. El encabezado de `escribir.ts` todavía
justifica el ORDEN de los frenos por lo que ya no lo sostiene —hoy la protección
viene del chequeo anidado adentro de la segunda rama—, mientras que el orden sigue
siendo load-bearing por OTRA razón: darlo vuelta hace que un molino sin ensayos
caiga en `sobran` y se le ofrezca «escribir la fecha nueva» sin tener ninguna, que
es el bug que esta ronda sacó. O sea que el comentario invita a un reordenamiento
«seguro» que reintroduce el defecto. **Si está mal**, alguien reordena con confianza
y vuelve el ítem 2. *(Des-parkeado por la Ruling 92: entró a la ola final.)*

---

## Task 9 — el script de importación

> Revisión: spec ✅, calidad aprobada con cambios, CERO críticos. Confirmado por el
> revisor: nada escribe sin `--escribir`, la única llamada a Sheets usa el alcance
> de sólo lectura, `importacion.ts` importa `leer` y nunca `escribir`, y
> `--escribir` junto con `--simular` sale con 2. El manejo de los rótulos-fecha está
> bien cerrado: si cambia el formato o la lectura vuelve cruda, el bloque se omite
> con el motivo impreso, el control falla con exit 1 y no se escribe nada.

### Ruling 45 — dos importantes del script se arreglan antes de dárselo a nadie

(1) el rollback tira el resultado del `delete` y después imprime «se borró el
ensayo» haya pasado o no — si falló, queda un ensayo sin retenidos y el script dijo
lo contrario; (2) un ensayo a medio cargar es PERMANENTE e INVISIBLE: en la corrida
siguiente cae en `yaEstan`, se saltea contado como «Ya están», y nada detecta un
ensayo con menos de doce retenidos. Un script de una sola vez cuyo modo de fallo es
un huérfano silencioso que el rerun esconde es lo único que no puede ser.

### Ruling 46 — el residual de F1 se manda a investigar con una hipótesis concreta

El residual que el revisor no pudo explicar —**0,007 a 0,008** contra la planilla,
que el redondeo de display (0,005 máx) no cubre, mientras F2 coincide a cuatro
decimales—. La hipótesis: que la planilla promedie distinto de nosotros
(`promedios.ts` tiene `promedioSimple` y `promedioPonderado`). Si es eso, el control
está comparando dos estadísticas distintas y pasa sólo porque el dato es parejo, con
lo cual vale mucho menos de lo que parece y lo raro sería que F2 coincida, no que F1
difiera. Si no es eso, queda documentado como inexplicado — un 0,008 inexplicado y
rotulado como tal está bien; uno llamado «redondeo» sin serlo es cómo sobrevive un
número equivocado.

> **El revisor REPRODUJO la acusación a la planilla con sus propias lecturas y da
> bien.** Las doce celdas `G7:G18` de Filler 1 dicen `=F7/$D$5` cuando su gramo es F
> y su muestra es `$F$5`; barrió los 37 renglones y son las únicas doce de todo el
> libro cuyo denominador no es el de su columna. Su aritmética, independiente: los
> cuatro tamices de piedra corren 0,0012 + 0,0020 + 0,0016 + 0,0022 = **0,0070**, que
> es exactamente el residuo; binder 0,0008; arena es el complemento y da 0,0078. **El
> sistema tiene razón y la planilla tiene el error.**

### Ruling 50 — el reloj del `undo` se RE-GRADÚA de Minor a Important por efecto

La hora del `delete` sale de `new Date()` local y `cargado_en` sale del `now()` de la
base: con el reloj local adelantado el undo no borra nada, sin error y sin aviso, y
la persona cree que deshizo. Es la misma familia que esta rama viene corrigiendo
cinco veces —un mensaje que promete algo que no pasa— y acá el mensaje es la única
salida de una escritura a producción. Cuesta una ronda más; **si está mal**, alguien
no puede deshacer una importación de 29 ensayos.

### Ruling 51 — el control post-escritura pasa a comparar los 29×12 `retenido_g`

Contra `plan.aInsertar` y no sólo los seis. El propio revisor midió por qué: `losSeis`
calcula arena como 100 menos piedra y binder, así que los seis miran dos tercios del
tamizado y un renglón fino mal escrito vuelve invisible. La comparación exacta contra
lo que se mandó es gratis —el dato ya está en memoria— y no pide elegir una
tolerancia.

### Ruling 52 — NO se agrega un portón pre-escritura sobre los tamices finos

Hoy pasaría —la diferencia mayor es 0,0022— pero las cuatro filas que no cierran
(`#12` y `#325` de los dos molinos) difieren por la política del tamiz sin pesar, que
es una decisión del usuario sin tomar: un portón con un número elegido hoy se vuelve
falso el día que la decida al revés. La tabla por tamiz ya nombra las 24 filas con su
causa y la lee una persona antes de correr.

> Re-revisión de la ronda de arreglos (`26005ea2`) LIMPIA — cero Critical, cero
> Important, cero regresiones. Los tres Important están cerrados: el rollback chequea
> su error e imprime el id y el delete exacto; `ensayosIncompletos` corre ANTES de
> escribir, en seco y en escritura, y nombra el ensayo con `tiene N de 12`; el host
> sale en todos los modos.

### Ruling 56 — el hueco del undo por id se evalúa con lo que diga la re-revisión y no antes

Si el proceso muere entre un insert y la impresión, esas filas no están en ninguna
sentencia. El respaldo es el `delete` sin condición del encabezado del archivo, válido
sólo mientras las tablas estén vacías, que es hoy.

> Ronda 3 entregada (commit `799c3af3`), DONE_WITH_CONCERNS. No tomó la hora de la
> base —el cliente no puede leer `now()` y no hay RPC— sino que SACÓ el reloj entero:
> el `delete` impreso va `where id in (...)` con los ids que devolvió cada insert, y si
> no se creó nada lo dice en vez de imprimir una sentencia. Mejor que lo pedido: no hay
> reloj que pueda mentir. `compararRetenidos` compara los 348 exactos y nombra las
> diferencias por ensayo y tamiz; el control de los seis queda.
>
> La diferencia de baseline que el implementador no pudo explicar (20 tests de más) es
> la ronda 3 de Task 8, que corría a la vez — **8358 + 16 de `a314357a` + 4 suyos =
> 8378**. No hay otra sesión metida.
>
> Re-revisión de la ronda 3 LIMPIA — cero Critical, cero Important, cero regresiones de
> comportamiento. El undo por id se caminó path por path: las 29 bien, el error en el
> ensayo N, el delete compensatorio que anda, el que no anda, y en los cuatro la lista
> impresa contiene lo que hay en la base. El `Number(...)` de las dos puntas deja la
> comparación a salvo de que PostgREST devuelva string, y 300 filas en vez de 348 salen
> marcadas una por una como «falta» con exit 1.

### Ruling 57 — se RE-GRADÚA a Important la línea «no dejó ningún ensayo creado»

Por el mismo criterio de la Ruling 50. En el caso del upsert que timeoutea DESPUÉS de
commitear, el id no entró a `creados` y esa frase es falsa sobre una escritura a
producción — es la **séptima** frase de esta rama que afirma algo que no pasa. Entra a
una ronda 4 corta junto con el respaldo del proceso matado: hoy el `delete` sin
condición vive sólo en el encabezado del archivo y la corrida no lo nombra nunca, así
que justo quien más lo necesita —el que apretó Ctrl+C— es el único que no lo tiene
delante. Se imprime ANTES de escribir. **Si está mal**, son dos líneas de más en la
salida.

### Ruling 58 — entran a la misma ronda el conteo de comparados y la línea fusionada

El conteo de comparados sale del plan y no se contrasta contra 29×12, así que un plan
corto diría «N valores comparados, ninguno difiere» y suena a éxito; y la línea
fusionada `);const delaBase = ...` que esta ronda metió. Las dos son baratas y van con
lo de arriba.

> Ronda 4 entregada (commit `453da816`). Las cuatro adentro. El respaldo que se imprime
> antes de escribir NO es el delete sin condición sino `where cargado_por is null`, que
> el implementador verificó: la columna existe en la migración `20261203103109`, la POST
> de la pantalla siempre la llena con `user.id` y el script nunca la toca — así que
> borra lo que importó el script y respeta lo cargado a mano. La salvedad queda dicha en
> la salida: un ensayo importado y después corregido desde la pantalla sigue con
> `cargado_por` en null y también se borraría. Además un portón nuevo pre-escritura:
> `ensayosQueLaPlanillaAporta` cuenta los ensayos desde las columnas de fecha de la
> planilla y el script aborta si el plan no coincide.
>
> Re-revisión de la ronda 4: la afirmación de `cargado_por` queda VERIFICADA por las
> tres puntas y por una cuarta que no se había pedido: la columna es
> `uuid references usuarios(id)` nullable sin default (migración línea 42), la POST la
> llena siempre con `user.id` y es el único insert fuera del script, la PATCH escribe
> sólo `actualizado_por`/`actualizado_en` en las dos escrituras y nunca la toca, y la
> DELETE sólo borra. El `where cargado_por is null` selecciona exactamente las filas del
> script. Cero regresiones.

### Ruling 59 — una ronda 5 más para Task 9, la última del tope

Por una Important que es la **octava** de la misma familia: «dejar las dos tablas como
estaban» es CONDICIONAL a que las tablas estuvieran vacías al empezar, y el texto no lo
dice. Se imprime en toda corrida, `--simular` incluido, así que en la re-corrida de
recuperación que la propia salida recomienda un Ctrl+C haría que ese `delete` se lleve
también la importación buena anterior. Hoy las tablas están vacías y la exposición es
chica, pero el día que no lo estén la frase es falsa justo en el momento de pánico. **Si
está mal**, es media línea de más.

### Ruling 60 — entra a la misma ronda el conteo post-escritura, que el revisor mostró DECORATIVO

`comparados` se incrementa una vez por cada retenido del plan pase lo que pase del otro
lado, así que `comparados !== esperados` no puede dispararse nunca por su cuenta y la
línea «Se compararon los 348 valores esperados» es un conteo del plan disfrazado de
confirmación de la base. Lo que protege de verdad —el portón pre-escritura y las
diferencias «falta»— anda. Que cuente lo que volvió de la base o que la frase deje de
prometer lo que no mira.

> NO se fija el portón pre-escritura por los dos casos de borde que el revisor encontró
> (una fecha repetida en dos columnas con una ilegible, y dos bloques del mismo molino
> por una etiqueta mala). Ninguno aplica a esta planilla, y en el primero abortar es lo
> correcto: hay pérdida silenciosa de datos detrás.
>
> Ronda 5 entregada (commit `4fa98fea`), la del tope. El cartel se mudó a DESPUÉS de leer
> lo que ya hay y antes de escribir, y tiene tres ramas: vacías al empezar («estaban
> VACÍAS, leído recién») con el delete, ya había filas (sin delete, y lo dice), y la
> lectura falló (no promete la restauración). El conteo cuenta los retenidos del plan
> ENCONTRADOS en la relectura y sale 1 si no da.

### Ruling 61 — NO se acepta la atribución del rojo al otro agente

El implementador vio 1 test en rojo en su primera corrida, no lo capturó, la segunda
salió limpia y lo atribuyó al otro agente commiteando en el árbol. La re-revisión tiene
el encargo de correr `npm test` ella misma y nombrar el test si hay algo rojo. Un rojo
que alguien vio pasar y no anotó es exactamente lo que la regla de la casa prohíbe, y
acá además hay dos agentes escribiendo a la vez, que es la explicación cómoda. Si no se
confirma, lo corro yo antes de la revisión final.

> Re-revisión de la ronda 5 LIMPIA — cero Critical, cero Important, cero regresiones.
> Las tres ramas del cartel son ciertas en todo camino que las alcanza: la de vacías se
> comprobó además contra la base real con un `--simular` de sólo lectura (dijo VACÍAS y
> después «Ya están: 0»), y la de lectura fallida resulta inalcanzable en `--escribir`,
> que sale 1 antes de escribir. Mudar el cartel no costó nada.
>
> **El rojo del implementador** — el revisor corrió `npm test` él mismo y dio **480
> archivos / 8.391 pasados / 0 fallados**. El TOTAL coincide con el suyo (8.390 + 1 =
> 8.391), así que no se agregó ni se sacó ningún test entre las dos corridas: un test se
> dio vuelta y volvió. La atribución al otro agente queda **SIN VERIFICAR, no refutada**.
> Lo correcto es decirlo así y mirarlo en la revisión final, no darlo por cerrado.

### Ruling 62 — los tres menores de esta ronda se PARKEAN para la ola única de la revisión final

Que es para lo que existe —estamos en el tope de rondas de Task 9 y un menor no entra al
lazo—. Son: (1) la rama de «ya había filas» manda a «comparar contra la lista de arriba»
y esa lista no se imprime nunca; (2) el encabezado del archivo sigue diciendo que el
delete se imprime siempre, cuando ya es condicional — un comentario que promete lo que no
pasa, la misma familia; (3) en `--simular` la frase de las vacías es vacua porque no se
escribe nada. **Si está mal**, son tres retoques de texto que quedan para otro día.

> Task 9 COMPLETA (script `scripts/importar-alimentacion.mts`, commits `469c2732` ·
> `26005ea2` · `799c3af3` · `453da816` · `4fa98fea`; 4 rondas de arreglos, la última
> re-revisión limpia, 3 menores parkeados).

---

## Task 10 — la documentación

> Entregada (commit `11776b44`, dos archivos, +486/-16, ningún código tocado): la sección
> `## Alimentación F1 y F2 (03/12/2026)` en `docs/CALIDAD-ENSAYOS.md` con once
> subsecciones, y `CLAUDE.md` con Alimentación en el renglón de Calidad.
> `revisar-arbol-commiteado` limpio sobre 1.871 archivos.
>
> Además corrigió TRES frases que esta rama volvió falsas en documentos que ya estaban —
> la de «en Ensayos no hay planilla ninguna» (ahora acotada a las cuatro tablas
> `calidad_ensayos_*`), la de «los dos frentes de Calidad que tienen planilla y un tercero
> que no», y «Seguridad e Higiene tampoco tiene planilla, como Ensayos». Es exactamente la
> clase de cosa que se pudre sola: nadie las habría mirado, y las tres describen ahora un
> sistema que no existe más.

### Ruling 79 — el agente de Task 10 me CORRIGIÓ en tres puntos del encargo y tiene razón en los tres

Quedan anotados contra mi brief y no contra su trabajo. (1) Le dije «once frases falsas» y
el registro las numera hasta la NOVENA, nombra una décima sin numerar y deja de contar: no
hay ninguna cuenta de once en el material, y la escribió como «más de diez» con la lección
entera. Yo arrastré un número de una síntesis mía en vez de del registro, que es justo el
error que esta rama viene corrigiendo en los demás. (2) El brief pedía «los tres» ensayos
que no cierran, del spec; la corrida en seco lista **CUATRO**, y el que el spec omite
(**Filler 1, 08/07/2026, 11,13 % de pasante**) está fuera del rango que ese mismo párrafo
del spec declara. Escribió cuatro diciendo que el spec dice tres: es la desviación
correcta. (3) La fecha del fixture está en 02/12 en el spec y en 03/12 en el informe de
Task 2 y en el nombre del archivo.

### Ruling 80 — queda SIN CORREGIR el spec, que dice tres ensayos donde son cuatro

Va al informe final como dato para el usuario y no se toca acá: el spec es el documento de
lo que se acordó, y editarlo después de implementarlo para que coincida con lo medido borra
la única evidencia de que lo medido no era lo esperado. **Si está mal**, alguien lee el spec
y cuenta tres.

> Revisión: spec CUMPLE, calidad NO aprobada. El revisor verificó ~30 afirmaciones en la
> fuente (registro, informes, fixture, código, migración) y re-corrió los dos scripts cuyos
> conteos el documento cita. Lo que sostuvo es casi todo, incluida la corrección SILENCIOSA
> que el documento le hace al spec: el spec dice que el resumen arranca «en la primera
> columna que no es una fecha» y el código se ancla en la etiqueta `Malla (mm)`.

### Ruling 81 — CRITICAL, y es un número INVENTADO en tiempo de redacción

«Sacando el ensayo del 07/08 el promedio pasaría de 22,90 % a ~17,7 %» da **19,56 %**
recalculado del fixture commiteado con la regla de `repartoDe`. No está en el registro ni en
ningún informe. Lo que lo vuelve peligroso es que las otras DOS cifras de esa misma frase
están bien —el rango 8,42 / 69,73 y las dos fechas—, así que nada le avisa al lector cuál
desconfiar. Y la frase existe justamente para que alguien actúe sobre ella: exagera la
distorsión un 60 %. Entra a una ronda de arreglos.

### Ruling 82 — entra también la cuenta de auditoría de `CLAUDE.md`, que ESTA RAMA volvió falsa

Dice «catorce rutas y un ayudante compartido» y en el árbol son **quince**, porque el DELETE
de alimentación llama a `auditar()`. Medido por el revisor con `git grep -c "await auditar("`
contra la base de merge: **14 allá, 15 acá**. Es exactamente el fallo que `CLAUDE.md`
describe dos frases más abajo sobre sí mismo, y el barrido de frases falsas lo iba a pasar de
largo porque no habla de planillas.

### Ruling 83 — y la tercera que entra es un dato que el documento hereda mal de su fuente

Dice que la primera redibujada corre el resumen de Filler 1 dos columnas, y
`dibujar.ts:279` calcula la columna del resumen igual para los DOS bloques, así que Filler 2,
que está en la 29, se corre **CUATRO**. El encabezado de `escribir.ts` lo dice completo y
además avisa que el ensayo 15 de Filler 2 cae sobre una celda que hoy dice `Malla (mm)`. El
registro y el informe de Task 5 son la fuente incompleta de la que salió: **cuando el código
y un informe discrepan, manda el código**.

> Ronda de arreglos entregada (commit `dc082b7b`, tres archivos). El promedio recalculado del
> fixture da **19,5601** por dos caminos —el promedio simple por tamiz sumado por balde, que
> es el mismo corte que da el 22,90, y la media de los `repartoDe` por ensayo— y las otras
> tres cifras de esa frase se verificaron bien; ahora el documento dice de dónde sale cada
> una. Las rutas con `auditar()` pasan a quince con su entrada en la enumeración. El mapa de
> APIs se REGENERÓ (nunca a mano) y da **324 rutas / 505 handlers**, con calidad de 13 a 16.

### Ruling 84 — el cambio de «108 de 285 usan el cliente admin» a «126 de 324» era necesario

Contándolo del mapa generado. No es un extra: dejar el 285 en pie en la MISMA frase cuyo
número se acaba de corregir es el fallo que esa entrada describe. **Si está mal**, una cifra
de contexto queda alta o baja y se recuenta con el generador.

### Ruling 85 — y encontró por su cuenta una cuarta cifra falsa que nadie le pidió

La glosa «dos tercios pasando la #325» sobre un **58,41 %**, que son ocho puntos de más, EN
EL PÁRRAFO cuyo tema entero son números que engañan. Queda «casi el 60 %». Es el mismo
defecto que la Critical de esta ronda y apareció al lado: cuando un documento tiene una cifra
inventada conviene mirar las glosas, no sólo las cifras.

> Re-revisión de la ronda de arreglos — ACEPTADA, cero Critical, cero regresiones. El revisor
> re-derivó el promedio con su propio script reimplementando los baldes desde `tamices.ts` y
> `reparto.ts` en vez de correr el del implementador, y da **19,5601**; verificó además los
> dos caminos alternativos (**18,8867** ponderado, **20,4171** sacando los dos) y uno que
> nadie había mirado —sacando sólo el 23/09 da **23,94**—, o sea que NINGUNA lectura de los
> datos se acerca al 17,7 viejo. El mapa de APIs regenera byte a byte idéntico y su diff son
> las tres rutas de alimentación y los totales, nada de otro trabajo. Las 126 de 324 con
> cliente admin se contaron de la columna Marcas. Y el movimiento de columnas quedó confirmado
> por el cálculo: Filler 1 de la 31 a la 33 son dos, Filler 2 de la 29 son cuatro, y el ensayo
> 15 de Filler 2 ocupa las columnas 29 y 30, encima de la celda que hoy dice `Malla (mm)`.

### Ruling 86 — una ronda corta más para Task 10, y la que importa es la EVIDENCIA CIRCULAR

Por una Important de redacción y tres menores. El documento dice que
`VARIABLES-VERCEL.md` «ya decía» como en Producción y Despacho — y esa frase exacta la
escribió ESTA RAMA el 03/12 en el commit `038af531`. El apoyo preexistente de verdad es el
renglón de Cantera y `DESPACHO.md`. La sustancia es cierta; la cita no es independiente, y
citar el propio texto de uno como si fuera anterior es la forma más silenciosa de inventar
respaldo. **Si está mal**, son dos renglones de cita.

### Ruling 87 — y la Important

`CLAUDE.md` quedó diciendo que lo que sigue siendo sólo de Producción es «no volver a leer»,
y eso NO es exclusivo: `DESPACHO.md:53` dice que Despacho es espejo de una vía «igual que
Producción», y el renglón de Cantera lo mismo. Lo único propio de alimentación es la
RELECTURA PREVIA a escribir que alimenta el freno, y la última cláusula de la frase ya lo
dice. Arreglar una frase falsa metiendo otra, dos rondas después de que una cifra inventada
fuera la Critical, es lo que esta ronda tiene que no hacer.

> Ronda de redacción entregada (commit `98aacb5c`). Y encontró que la frase vieja estaba mal
> por una SEGUNDA razón que nadie había visto: Producción y Despacho TAMBIÉN llaman a
> `leerValores` antes de escribir, para ubicar la fila. O sea que «no vuelve a leer» era falso
> para ellos también, y la diferencia de verdad no es si hay lectura sino PARA QUÉ: los dos
> leen para ubicar la fila y alimentación relee para decidir si escribe, que es de donde sale
> su freno.

### Ruling 88 — NO se enmienda el mensaje del commit anterior, donde quedó viva la cita circular

Este repo corrige hacia adelante —es la misma regla que «una migración aplicada no se edita,
se corrige con otra»—, y reescribir un commit ya hecho en un árbol que comparte otra sesión es
peor que una cita mal atribuida en un mensaje. La corrección va en el mensaje de este commit.
**Si está mal**, queda una frase equivocada en un mensaje de commit que el documento ya
contradice.

> Re-revisión de la ronda de redacción ACEPTADA — cero regresiones, y ningún reclamo falso
> nuevo de la clase que venía repitiéndose. La cita quedó verificada por ancestría: el renglón
> de Cantera viene de `91677413` y la frase de `DESPACHO.md` de `55db504b`, los dos ancestros
> de la base de merge `90471fe9`, mientras `038af531` es de esta rama. O sea que ahora cita
> sólo fuentes anteriores.

### Ruling 89 — se PARKEAN los dos últimos menores y se corta acá

Task 10 lleva tres rondas de arreglos y lo que queda son dos generalizaciones de una frase, no
afirmaciones falsas. (a) «Producción y Despacho leen para ubicar la fila» generaliza de más
sobre Despacho, cuyo camino de edición no lee nada: sólo `agregarFila` lee por dentro y una
orden con `sheets_fila` va derecho a `escribirCeldas`. (b) la lectura previa de Producción
TAMBIÉN puede terminar en no escribir —hace `continue` si la fila no es única o falta el
marcador de Rotura—, así que «leer para decidir si escribe» no es exclusivo; lo que la frase
afirma de verdad, que el freno por fecha es único, SÍ se sostiene. Seguir puliendo una frase
cierta es la no-convergencia que el tope de rondas existe para cortar. Van a la ola única de la
revisión final. **Si está mal**, `CLAUDE.md` describe a Despacho con una brocha un poco ancha.

> Task 10 COMPLETA (documentación; commits `11776b44` · `dc082b7b` · `98aacb5c`; 3 rondas de
> arreglos, la última re-revisión limpia, 2 menores parkeados). Con esto están las diez tareas
> del plan.

---

## Revisión final de la rama, la ola de arreglos y su re-revisión

> REVISIÓN FINAL despachada sobre la rama entera: **42 commits, `90471fe9..98aacb5c`, 691 KB de
> paquete**, en el modelo más capaz. Lleva el plan, el spec y el registro, con el encargo
> explícito de juzgar las decisiones parkeadas en vez de redescubrirlas —y de decir si alguna se
> decidió mal, que es el hallazgo más valioso que puede dar—. Se le nombró dónde está el riesgo
> de verdad: **las costuras entre tareas**, que es lo único que nadie leyó junto, porque cada
> revisión por tarea miró su propio brief y la pantalla, la ruta, el escritor, el lector y el
> script los construyeron agentes distintos en rondas distintas.
>
> Veredicto: **«lista para mergear, con arreglos»**. Cuatro hallazgos y varios menores. Lo que
> destacó como fuerte: el barrido diferencial de 59.136 estados, que convirtió la Critical en una
> propiedad estructural y no incidental; que nada de la geometría de la planilla está escrito en
> código; y la escritura compensatoria del PATCH, que lee las dos mitades por el motivo que
> normalmente se pasa de largo.

### Ruling 90 — hallazgo 1 ENTRA a la ola y va PRIMERO

El portón del import compara contra las celdas REDONDEADAS PARA MOSTRAR con tolerancia 0,05, y la
tablita de Filler 2 tiene formato de un decimal, así que el peor caso por formato solo es 0,05:
idéntico a su propia tolerancia. Medido hoy da **0,046**, o sea a 0,004 de abortar por un motivo
que no tiene nada que ver con los datos, con un cartel que dice «ALGO SE LEYÓ MAL: NO SIGAS»
indistinguible de un error real y sin modo de forzarlo. Y al revés, 0,05 sobre piedra y binder
deja pasar un error real de 0,04. La comparación EXACTA contra las celdas crudas ya está calculada
y etiquetada «informativo»: se invierten los papeles. Es el arreglo más barato de la lista y
protege la única operación irreversible de la rama. **Si está mal**, el portón queda demasiado
estricto y alguien tiene que mirar por qué.

### Ruling 91 — hallazgo 2 ENTRA

Los cuatro ensayos que no cierran entran al promedio y los seis números los cargan SIN MARCA. Y el
revisor nombró la consecuencia que no habíamos visto de la decisión de arena-como-complemento:
como los seis suman 100 por construcción, son **estructuralmente incapaces** de mostrar que un
ensayo devolvió más material del que entró. O sea que la única superficie que lo revelaría es justo
la que no puede. Se arregla con UNA frase de procedencia debajo de los seis, con el dato que ya está
en la página (`tabla.columnas[i].problema`): «N de los M ensayos promediados tienen algo para
revisar». Eso es procedencia y no un límite ni una alerta ni un umbral de color, así que no cruza la
raya que puso el usuario.

### Ruling 92 — hallazgo 4 y la Ruling 78 ENTRAN juntos y van segundos

El revisor promueve la 78 de «menor parkeado» a «la frase más peligrosa de la rama», y tiene razón:
invita activamente a un reordenamiento que reintroduce el bug que costó la ronda 7. Cuesta un
comentario. Con ella va el encabezado de `redibujar.ts`, que sigue diciendo que
`confirmarEncogimiento` es el único modo de destrabar cuando ninguna ruta lo pasa — en el archivo
cuyo propósito declarado es ser el único lugar donde vive esa decisión.

### Ruling 93 — hallazgo 3 NO entra como arreglo de código pero cambia los documentos

La planilla ya tiene **31 ensayos (16 F1 / 15 F2)** y no 29, porque nadie hizo todavía el paso 0 del
despliegue (avisarle a quien tipea que pare), así que TODA cuenta de esos documentos se corre sola
todos los días. Donde citan un número van a decir «medido el DD/MM sobre N ensayos». Y el dato que
el usuario necesita antes de decidir: **la brecha del tamiz sin pesar hoy es 0,60 puntos en `#12` de
Filler 2, no los 0,64 de la foto vieja**, y el día que el import corra el número del sistema pasa a
ser el que se ve y la planilla deja de servir para comparar. Va al informe final como decisión a
tomar ANTES del paso 0.

### Ruling 94 — NO se toma la sugerencia de escribir el aviso durable en `observaciones`

Es una escritura más en el camino donde las escrituras ya están fallando —y correlacionadas, por la
Ruling 49—, mete prosa del sistema en un campo de texto libre que la persona edita y puede borrar
sin saber que borra, y deja al próximo lector sin forma de distinguir una nota del sistema de una de
la persona. El revisor mismo lo ofrece como «vale un minuto de pensarlo, no una ronda». Pensado:
no. **Si está mal**, el residuo de la Ruling 47 sigue pidiendo una migración, que es donde ya
estaba.

### Ruling 95 — los menores 1, 2 y 4 ENTRAN a la ola

Porque son baratos y el 1 es el único con dientes: la pantalla dibuja `tabla.columnas[i]` y los
botones actúan sobre `delMolino[i]`, un SEGUNDO filtro en un SEGUNDO archivo; hoy coinciden, y el
día que no, «Borrar» borra el ensayo de al lado del que dice el botón, en silencio. La columna ya
trae `c.id`. El menor 3 (`numeroTipeado` reemplaza sólo la primera coma) es preexistente y
compartido: no se toca acá.

> OLA FINAL entregada: cinco commits `6f88e8fc` (1+2) · `d34843f6` (3+4) · `fb2208c3` (5+6) ·
> `2b03507d` (7) · `d28acb7a` (8). Suite **483 archivos / 8.439 pasados** contra la base de
> 482 / 8.419; tipos limpio; los dos scripts en su piso.

### Ruling 96 — la ÚNICA desviación del encargo es correcta y la adopto

Pedí tolerancia 1e-6 para la compuerta cruda y usó **0,01**, porque en crudo Filler 2 coincide exacto
(0,0000) pero Filler 1 deja **0,0073**, que es el defecto de la planilla del usuario (`=F7/$D$5` el
13/07) donde el número bueno es el nuestro. Con 1e-6 el script abortaría HOY: habría cambiado un
aborto falso por otro, que es exactamente el defecto que el hallazgo 1 vino a sacar. Mi número venía
de razonar «exacto es exacto» sin mirar que ya sabíamos que la planilla miente en una columna. **Si
está mal**, la compuerta deja pasar hasta 0,01 de error real.

### Ruling 97 — ítem 7 queda MEDIDO y sin cambiar, y la medición da vuelta la premisa

Con la grilla cruda entran **0 de 31** ensayos, porque los rótulos de tamiz llegan como seriales de
fecha y el control de rótulos descarta los dos bloques. O sea que «leer los gramos de la grilla
cruda» no es una mejora latente sino algo que rompe el import entero. El porqué queda escrito en el
punto de decisión, que es donde alguien va a querer cambiarlo.

### Ruling 98 — la ola encontró de paso DOS afirmaciones falsas más en los documentos y las arregló

Nombraban un `confirmar_encogimiento` que NO EXISTE en el árbol (lo que destraba es
`puedenSacarse`), y el umbral de `asegurarColumnas()` que decía «empieza a hacer falta con 16
fechas» YA SE CRUZÓ: medido, pide **44 columnas y la pestaña tiene 44**, el mismo empate que el
42-contra-42 del 03/12. O sea que el empate era casualidad y no una propiedad, y el documento lo
contaba como si fuera una propiedad. Van once y pico de frases falsas en esta rama y las dos últimas
aparecieron en la ola que venía a cerrar la lista.

> RE-REVISIÓN DE LA OLA FINAL: **«ship it»**, cero regresiones. Corrió además `npm run build` —que
> ninguno de los dos había corrido y la ola tocaba un componente de cliente— y `tsc` sobre el `.mts`.
> La tolerancia de 0,01 quedó VERIFICADA en la fuente y no aceptada: leyó las fórmulas de las 31
> columnas con `valueRenderOption=FORMULA` y encontró **exactamente una** con el denominador
> equivocado (Filler 1, 13/07, las doce celdas con k = 0,998468), lo que explica por qué piedra y
> binder se desvían en el MISMO relativo 1,5e-3 y por qué Filler 2 da 0,0000. Y el «el margen crece
> solo» lo confirmó con el modelo 1/N contra dos fechas distintas: **D = 0,1168 sobre 15 da 0,00704**
> —el 0,0070 medido el 03/12— **y sobre 16 da 0,0066**, el de hoy.

### Ruling 99 — el hallazgo 1 de esa re-revisión SE ARREGLA aunque venga marcado «can ship»

Y es la última cosa que se toca. El comentario de `pantalla.ts:106`, dos tests y una línea del
documento dicen que un ensayo malo «no los corre ni un punto», y medido leave-one-out sobre la
planilla viva **el 23/09 de Filler 1 corre los seis 0,97 / 0,02 / 0,96** y **el 17/11 de Filler 2
1,18 / 0,71 / 0,47**. Además la inferencia es un non sequitur: que sumen 100 quiere decir que los
seis no pueden REVELAR un ensayo imposible, no que lo resistan. O sea que es la **frase falsa número
doce** de esta rama, está adentro del comentario que justifica la función que la ola acaba de
agregar, y le enseña al próximo mantenedor justo lo contrario de su propia lección. Es texto en
cuatro archivos, sin comportamiento. Terminar la rama publicando una frase falsa recién medida sería
cerrar con el defecto que la rama entera se gastó en corregir. **Si está mal**, son cuatro
comentarios más prolijos de lo necesario.

### Ruling 100 — los hallazgos 2 a 5 se PARKEAN y van al informe final como ítems conocidos

Porque ninguno es falso para el usuario y el proceso no da una segunda ola. El **2** (el `aria-label`
sale de `c.fecha` y no de `ensayo.fecha`, así que no prueba el cableado que el informe dice que
prueba — el cableado SÍ lo fijan los tests unitarios de `elEnsayoDeLaColumna`), el **3** (el margen
crece solo mientras no aparezca una SEGUNDA columna con la misma fórmula copiada, y copiar la columna
vecina es justo como nace una fecha nueva; ese aborto sería correcto), el **4** (dos definiciones de
«algo para revisar»: `repartoDe` marca pasante < 0 y el importador < 0 o > 10 %, así que la pantalla
va a decir «1 de 16» donde el documento titula «Cuatro ensayos no cierran») y el **5** (nada impide
cambiar una constante por la otra en el punto de llamada). **Si está mal**, son cuatro ítems que
alguien resuelve en una tarde con el informe en la mano.

---

## Apéndice — los menores diferidos por tarea

No son rulings; son hallazgos que cada revisión marcó como menores y que se difirieron
explícitamente. Van acá porque también vivían sólo en el registro.

**Task 1**
- `pasante < 0` es comparación flotante estricta — un redondeo podría dar -1e-14 y marcar «pesa más
  que la muestra» sin razón.
- Los tests no fijan la precedencia de `problema`.
- Un `retenidos` con una abertura que no está en `TAMICES` se ignora en silencio. *(Esta última es la
  que la Ruling 5 recalificó y la Ruling 25 cerró con medición.)*

**Task 4**
- `filaPrimerTamiz` y la fila de muestra inicial se asumen por desplazamiento y no se contrastan
  contra los rótulos de la columna A. El brief sanciona el `+3`; es endurecimiento que el plan no
  pidió.

**Task 2**
- Dos filas `Piedra` en la columna de un molino se pisan en silencio (acotado a 6 filas,
  implausible).
- `.some()` usado por su efecto lateral al buscar el rótulo `Tamaño aproximado`.

**Task 3**
- `RetenidoValidado = Retenido` es un alias pelado.
- El índice por `ensayo_id` es redundante con la PK compuesta; lo pidió el brief y el comentario lo
  dice.
- Nada ata `actualizado_en` con `actualizado_por`.

**Task 5**
- Un molino con ensayos y sin bloque se saltea en silencio (`leerElLayout` devuelve siempre los dos).
- `bordeViejo = 9 + 2` como literal en el test de relleno.
- La fila de suma bajo la tablita (`1 | 1`) queda huérfana al moverse la tablita. Confirmado fuera de
  todo camino de lectura —no es renglón de fechas, no está en columna de fecha, no tiene rótulo y no
  cruza la columna A—, así que es residuo visual que el resumen al crecer termina pisando.

**Task 6**
- `revisar-exportaciones.mjs` matchea `escribirBloque(` sobre el texto entero, comentarios incluidos,
  y por eso marcó dos módulos puros como escritores. Se arregló sacándole los paréntesis a la prosa
  —correcto para hoy, porque declarar dos módulos puros como escritores metería una falsedad en el
  lugar hecho para la verdad—, pero el arreglo durable es que el detector saque comentarios antes de
  matchear. Es un script compartido y una decisión aparte.
- `asegurarColumnas` no hace crecer las filas. Si el segundo bloque llegara al fondo, Google rechaza
  el lote con su propio texto: molestia, no peligro.

**Task 7** (los tres de la re-revisión de la ronda 2)
- El test prohíbe dos redacciones y no cualquiera.
- «No queda ningún ensayo» queda sobreafirmado en una carrera de borrado concurrente.
- Un reintento con el sistema vacío ya no dice nada, que es inalcanzable porque la UI sólo ofrece
  reintentar si hay un pendiente.

*(Los de la Task 8, la Task 9 y la Task 10 están en las Rulings 55, 68, 62, 78, 89 y 100.)*
