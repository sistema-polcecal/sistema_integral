# Compras — la comparativa se enlaza sola, y aprende de la corrección

**Fecha:** 17/12/2026
**Estado:** diseño acordado, sin implementar

## Qué problema resuelve

Un pedido aprobado tiene que poder llegar a la planilla donde viven sus
presupuestos. Hoy ese vínculo depende de que una persona pegue un link en la
celda de comparativa de la hoja por área, y cuando no lo hace el pedido queda
sin respaldo localizable: **739 de 2.511 requerimientos no tienen ninguna
planilla enlazada** (medido el 17/12/2026).

Lo que se pide es que el enlace aparezca solo cuando el pedido entra a
comparativa, aprendiendo de los pedidos y links que ya existen, y que **una
corrección a mano enseñe**.

## El objetivo es la trazabilidad, y eso decide el resto

El usuario lo dijo así: «necesito que tenga esa trazabilidad». De ahí sale la
decisión que gobierna todo el diseño, y que es suya y no del sistema: **prefiere
un enlace puesto por parecido —que él corrige si está mal— antes que un pedido
sin enlace.**

Eso invierte la regla general del repo («enlazar al que se le parece es peor que
dejar en null») **para este caso y sólo para este caso**, y se puede hacer
porque acá se cumplen las tres condiciones que allá no se cumplen: el enlace
**dice de dónde salió**, **es reversible desde la pantalla**, y **no puede
provocar una escritura hasta que una persona lo confirme**. La regla sigue
valiendo donde el enlace es mudo, irreversible o actúa solo.

## Goals

- Cuando un pedido entra a comparativa —**por la app o por la planilla**— queda
  enlazado a un libro sin que nadie pegue un link.
- Una corrección a mano cambia la respuesta **para el pedido siguiente**, no
  después de acumular varias.
- Siempre se puede saber quién puso cada enlace: la planilla, una persona, o el
  sistema.
- Una suposición **no puede escribir en Google** hasta que alguien la confirme.

## Non-goals

- **No se crean planillas nuevas.** El modelo sigue siendo un libro por
  artículo, compartido entre pedidos: hoy 209 archivos sirven a 1.689 pedidos.
- **No se mantiene el enlace en el tiempo.** Se pone una vez y no se vuelve a
  calcular.
- **No se rellenan los pedidos viejos.** Ver «Lo que esto no arregla».
- **El predictor no lee ni escribe ninguna planilla.** Trabaja sólo contra la
  base.

## Anti-goals — qué lo volvería un fracaso aunque funcione

1. **Que el sistema aprenda de sus propias suposiciones.** Es el más grave y es
   silencioso. Si el enlace sugerido entra a la historia como un dato más, el
   predictor se entrena con su propia salida y cada error se vuelve evidencia
   del próximo. Medido: «Bolsas de cal Güemes» aparece en 6 pedidos repartidos
   en 2 libros; con tres suposiciones a BOLSONES, una corrección a BOLSAS 25KG
   queda en minoría para siempre.
2. **Que una suposición no se distinga de una decisión.** Un enlace que parece
   humano y no lo es, es peor que no tenerlo: nadie lo revisa.
3. **Que una suposición pise lo que puso una persona o lo que dice la celda de
   la planilla.**
4. **Que una suposición le escriba al libro de otro artículo.** No alcanza con
   que el predictor no escriba: hay cuatro rutas que escriben en el libro
   **enlazado**, y una suposición equivocada las apunta al archivo que no es.
5. **Que una corrida del cron enlace cientos de pedidos de golpe** sin que nadie
   pueda frenarlo.

## Lo que se midió

### Cuánto acierta aprender de la historia

Backtest temporal contra los 1.689 pedidos que ya tienen su planilla: para cada
uno se predice usando **sólo los RI de número anterior**, que es la situación
real. 1.703 casos evaluados.

| Qué | Resultado |
|---|---|
| **La correcta sale primera** | **71,6 %** |
| Está entre las tres primeras | 79,8 % |
| Entre las cinco primeras | 81,7 % |
| El nombre del archivo se deduce de la descripción | **1,6 %** (27 de 1.689) |
| Archivos con algún parecido, promedio | 43 |

**La precisión no sube de 95 % con ningún corte** — ni exigiendo descripción
idéntica, donde igual yerra 1 de cada 21. Eso **no es del algoritmo**: el mismo
artículo está archivado en dos libros distintos según quién lo cargó.

| El pedido dice | El sistema propone | Está en |
|---|---|---|
| Bolsas de cal Güemes | BOLSONES | BOLSAS 25KG |
| LAMPARA LED 30 W - E27 | LÁMPARA LED | LUMINARIA |
| Planchuela 1/4" x 2" | PLANCHUELAS | HIERROS |
| Precintos largo 300 mm | PRECINTOS | BULONES |

LÁMPARA LED y LUMINARIA se equivocan la una por la otra **en los dos sentidos**.
Ninguna regla puede resolver una inconsistencia que está en los datos; por eso
el camino es corregir y aprender, y no afinar el parecido.

De la cuarta sugerencia en adelante casi no se gana nada: si alguna vez se
muestran candidatos, son **tres**.

### Por dónde entran los pedidos a comparativa

Medido sobre 4.644 filas de `compras_historial`. La app estampa `usuario_id`;
la sincronización lo deja en null.

| Transición | Total | Por la app | Por la planilla |
|---|---|---|---|
| `estado_aprobacion → APROBADA` | 773 | **28 (3,6 %)** | 745 |
| …últimos 90 días | 461 | 10 (2,2 %) | 451 |
| `estado_compra → EN_COMPARATIVA` | 291 | **73 (25,1 %)** | 218 |
| …últimos 90 días | 208 | 60 (28,8 %) | 148 |

**Esto es lo que obliga a enganchar también en la sincronización.** Un enganche
sólo en la app alcanzaría a 3 de cada 10 pedidos, y la frase «al aprobar se
enlaza solo» sería falsa para la mayoría.

## Approaches

**A — La historia a secas.** El predictor mira los enlaces confirmados y una
corrección es una fila más. Casi no hace falta nada nuevo. Se descartó por lo
medido: contra los 6 pedidos de «Bolsas de cal Güemes», una corrección no gana
la votación y el pedido siguiente vuelve a salir mal. No cumple lo pedido.

**B — La corrección manda. ← elegida por el usuario**
Cada cambio a mano se guarda como una corrección, con lo que decía ese pedido y
a qué libro se lo mandó. Al predecir se miran **primero las correcciones**: si
una se parece lo suficiente, gana sin discutir; si no, se cae a la historia. Una
sola corrección arregla toda esa familia al pedido siguiente, y queda auditable.

**C — Un diccionario de artículo → planilla, curado a mano.** El más predecible
y el que nunca sorprende, pero son 209 libros para mantener y es lo que la
historia ya dice sola. Se descartó por el costo de curaduría.

## Cómo predice

Entrada: el texto de la descripción del pedido. Salida: un `drive_id` candidato
con su puntaje, o nada.

1. **Tokens** de `norm(descripcion)`, sin palabras vacías. **Los números
   quedan**: lo único que separa «LAMPARA LED 100 W» de «LAMPARA LED 30 W» es el
   número, y tirarlo mezcla dos artículos distintos.
2. **Peso IDF** sobre el corpus de descripciones: «rodamiento» distingue,
   «para» no.
3. **Parecido**: Jaccard pesado por IDF entre los tokens de los dos textos.
4. **Puntaje de un libro candidato**: el máximo entre sus pedidos. Un libro con
   muchos pedidos no gana por volumen sino por tener uno que se parece.
5. **Las correcciones primero.** Si alguna corrección tiene parecido ≥ umbral,
   gana su libro. Si no, gana el mejor de la historia.

**La historia son los enlaces confirmados y nunca los sugeridos** (anti-goal 1).

### Enlaza siempre, sin piso de parecido

**Decisión del usuario del 17/12/2026, tomada con el número a la vista.** Gana
el mejor candidato cualquiera sea su puntaje:

| | Enlaza | Se equivoca |
|---|---|---|
| **Siempre ← elegido** | todos | **1 de cada 3,5** (71,6 % de acierto) |
| Sólo con parecido ≥ 0,50 | 44 % | 1 de cada 20 |

La primera versión de este documento decía «cerca de 1 de cada 20» para la regla
sin piso. **Era un error**: ese 95 % es la precisión *de los que superan un
corte*, no de todos. Queda escrito acá porque el número equivocado ya circuló y
es el que alguien podría recordar.

**Sin candidatos con parecido mayor a cero no se enlaza nada** y la ficha lo
dice. Es raro —el promedio es 43 candidatos— pero pasa con vocabulario nuevo.
*(Mi decisión: ahí no hay nada que elegir, y poner el libro más usado sería
inventar.)*

### El umbral de las correcciones no está medido, y hay que decirlo

Se propone **0,50**, que es donde el backtest de la historia daba 94,9 % de
acierto. Pero ese número es de la historia, no de las correcciones: **hoy hay
cero correcciones, así que no hay con qué medirlo**. Es un supuesto, como los
cortes del semáforo del CRM, y va como constante nombrada en un solo lugar para
poder moverlo cuando haya datos.

### Dos correcciones que se contradicen: gana la más reciente

*(Mi decisión.)* Los datos tienen pares que se equivocan en los dos sentidos
(LÁMPARA LED ↔ LUMINARIA), así que dos correcciones pueden superar el umbral
apuntando a libros distintos. **Gana la más reciente**, y un empate de puntaje
se rompe también por fecha. Es la única regla que hace cierta la promesa «una
corrección arregla esa familia»: con cualquier otra, la corrección de ayer puede
ganarle a la de hoy y el sistema queda oscilando entre dos personas.

**Una corrección no caduca.** Si deja de valer, la próxima corrección la pisa,
que es el mismo mecanismo.

## Qué se guarda

### `compras_requerimientos.comparativa_origen`

Texto: `planilla` · `persona` · `sugerida`. Es lo que hace posibles los
anti-goals 1, 2 y 4.

El relleno de lo que ya existe va a **`planilla`** para los enlaces de hoy. Eso
**mezcla** los que vinieron de la celda con los que eligió una persona en la
app, y da igual para lo único que decide esta columna: **ninguno de ellos es una
suposición**, así que todos son material de aprendizaje legítimo y todos pueden
escribir en su libro. Queda dicho para que nadie lea después esa columna como si
distinguiera esas dos cosas en los pedidos viejos.

**`origen` tiene que seguir al `drive_id` en todos lados.** *(Mi decisión, y
obliga a tocar tres lugares que el primer borrador no nombraba.)* Hay tres
escritores más de `comparativa_drive_id`, y si no actualizan `origen` un enlace
que después puso la celda o una persona se queda etiquetado `sugerida`: la ficha
miente, la escritura al libro queda trabada sin motivo, y ese par
descripción→libro queda fuera del aprendizaje para siempre.

| Quién escribe el `drive_id` | Qué `origen` le corresponde |
|---|---|
| `fusionarConLoQueYaHabia` (la sincronización, desde la celda) | `planilla` |
| `compras/comparativas/vincular` (la tanda) | `planilla` |
| `compras/presupuestos` (sólo cuando está en null) | `persona` |
| El POST de `comparativa` (elegir o cambiar a mano) | `persona` |
| El predictor | `sugerida` |

### `compras_comparativa_correcciones`

Una fila por cambio a mano: el requerimiento, **una copia del texto de la
descripción en ese momento**, el `drive_id` anterior y el nuevo, quién y cuándo.

La copia del texto no es redundante: la descripción del pedido la puede
reescribir la sincronización desde la planilla, y la lección fue sobre el texto
que había cuando alguien la enseñó. Leerla por join contra el pedido haría que
una corrección cambiara de significado sola.

**Se graba sólo cuando el cambio reemplaza algo.** Que una persona elija
planilla donde no había ninguna no es una corrección: es una decisión original,
y ya entra al aprendizaje como `origen = 'persona'`. Una corrección es alguien
diciendo «eso que había, no».

## Dónde se engancha

Las dos puertas por donde un pedido entra a comparativa, **sólo si
`comparativa_drive_id` está en null**. Nunca pisa.

**1. La app** — el PATCH de `app/api/compras/requerimientos/[id]/route.ts`, que
cubre aprobar el pedido (que mueve el estado solo) y moverlo desde la bandeja de
`/compras/para-aprobar`. Es el 29 % de los casos.

**2. La sincronización** — dentro de `importarDesdeSheets`, cuando una fila
entra a comparativa desde la celda. Es el 71 %, y es la que vuelve cierta la
promesa.

No se engancha en los otros dos lugares que ponen `EN_COMPARATIVA` —la carga de
presupuestos y el alta de cotizaciones—, porque ahí la planilla ya se eligió en
ese mismo flujo.

### La corrida del cron lleva freno

*(Mi decisión, por el anti-goal 5.)* Si una pasada fuera a enlazar más de un
puñado de pedidos, **corta sin enlazar y lo informa**, como el freno del borrado
de espejo. Una pegada de 200 filas en la planilla no puede convertirse en 200
suposiciones de un saque, de madrugada y sin nadie del otro lado. El número
exacto y la forma de levantarlo quedan al constructor; la regla de la casa es
que **el cron no levanta su propio freno**.

### El orden de la verdad

1. Lo que corrigió una persona.
2. El link que trae la celda de la planilla.
3. La suposición.

La sincronización ya escribe `comparativa_drive_id` cuando la celda lo dice
(`fusionarConLoQueYaHabia`: la planilla gana cuando dice algo). Eso queda como
está y es correcto: la celda es una afirmación humana y le gana a una
suposición — pero ahora además tiene que poner `origen = 'planilla'`.

### Qué NO escribe la suposición

**`comparativa_url` no se toca.** Esa columna dispara el trigger
`compras_marcar_editado_en_app` y **se exporta a la celda de la planilla**:
escribir ahí una suposición sería mandarle a la planilla algo que nadie decidió
y, de paso, congelar ese pedido para la sincronización. El cambio manual sí la
sigue escribiendo, como hoy — ahí sí hay una decisión que la planilla tiene que
conocer.

`comparativa_drive_id` no está en el `if` de ese trigger (migración 027), así
que escribirla no marca nada.

**`comparativa_nombre` queda en null.** *(Mi decisión, y es de las que no se
deducen leyendo.)* `archivosPorHacer` en `lib/compras/vincular.ts` calcula
`yaLeido` a partir de esa columna: si la suposición escribiera el nombre, la
vinculación en tanda daría ese archivo por leído y **nunca lo abriría para traer
los presupuestos**. El enlace existiría y las cotizaciones no llegarían nunca,
que es la mitad de la trazabilidad. Dejarlo en null lo mantiene en la cola.
Consecuencia: la ficha, que hoy con `nombre` en null dice *«la que enlaza la
planilla»*, necesita decir otra cosa — sale de `origen`, no del nombre.

## Una suposición no escribe en Google hasta que se confirma

**Decisión del usuario del 17/12/2026** (anti-goal 4). Con 1 de cada 3,5
enlaces equivocados, dejar que una suposición escriba sería meterle filas —y una
columna— al libro de otro artículo.

Mientras `origen = 'sugerida'`, las **cuatro rutas que escriben en el libro
enlazado** se niegan y piden confirmar:

- `compras/requerimientos/[id]/cotizaciones` — carga un presupuesto a mano y lo
  escribe en el libro; antes llama a `asegurarLaColumnaDelId`, que **le agrega
  una columna al archivo**.
- `compras/requerimientos/[id]/comparativa/subir`
- `compras/cotizaciones/[id]/elegir` — marca la fila elegida.
- `compras/cotizaciones/[id]` — corrige y vacía celdas.

**Leer no está trabado.** La vinculación en tanda abre la planilla y trae sus
filas sin escribir nada, así que los presupuestos llegan igual y el enlace sirve
desde el primer día. Lo único que espera es escribir.

### De `sugerida` se sale por dos puertas, y las dos enseñan

Es lo que cierra el circuito, y es la razón por la que esta decisión mejora el
aprendizaje en vez de sólo frenar algo:

| La persona… | El enlace queda | Qué aprende el sistema |
|---|---|---|
| **Confirma** que es la correcta | `origen = 'persona'` | ese par descripción→libro entra a la historia |
| **La cambia** por otra | `origen = 'persona'` + una fila de corrección | esa corrección le gana a toda la historia |

O sea que **una suposición entra al aprendizaje recién cuando una persona la
avala**, que es exactamente el anti-goal 1 resuelto por construcción y no por
una regla que haya que recordar.

## Qué se ve en pantalla

En la ficha del pedido, un enlace con `origen = 'sugerida'` dice que **lo eligió
el sistema por parecido**, y ofrece las dos salidas en el mismo lugar:
confirmarlo o cambiarlo. El botón de cambiar ya existe.

Un intento de escribir en el libro con el enlace sin confirmar tiene que
explicar **qué** hay que confirmar y por qué, no sólo negarse.

Los textos exactos quedan al constructor.

## Riesgo asumido

**Cerca de 1 de cada 3,5 enlaces va a estar mal**, y algunos no se van a
corregir nunca porque nadie los mira. Es una decisión explícita del usuario del
17/12/2026 con el número a la vista: prefiere eso a que el pedido quede sin
enlace. Lo que lo hace sostenible es que el enlace diga que es una suposición,
que corregirlo enseñe, y que no pueda escribir en Google sin que alguien lo
avale.

**Lo que esto no arregla:** los 739 pedidos que hoy ya están sin planilla. De
ésos, **673 ya están aprobados y sólo 5 siguen pendientes**, así que el enganche
no los alcanza ni los va a alcanzar. Llenarlos sería una corrida aparte, y
conviene decidirla después de ver cómo le va a esto con pedidos de verdad —
entre otras cosas porque esa corrida enlazaría 739 de una, con 1 de cada 3,5
mal y nadie mirando.

## Cómo se comprueba

- El predictor es una **función pura** en `lib/compras/`, con vitest: es donde
  este repo pone la lógica que importa. Los cuatro pares ambiguos medidos
  (BOLSONES/BOLSAS 25KG, LÁMPARA LED/LUMINARIA, PLANCHUELAS/HIERROS,
  PRECINTOS/BULONES) son el material de prueba bueno.
- El backtest queda como script (`scripts/medir-sugerencia-de-comparativa.mts`)
  con los números de hoy escritos adentro, como
  `comprobar-gasto-de-mantenimiento.mts`: si alguien lo corre y da muy distinto,
  algo cambió.
- La migración la **aplica el usuario a mano** en el editor SQL de Supabase.
  Hasta que corra, nombrar las columnas nuevas en un `select()` rompe lo que ya
  andaba, así que el orden de despliegue importa.

## Lo que queda al constructor

- La forma exacta de los tests y sus casos.
- Los textos de pantalla, incluido el del rechazo al escribir sin confirmar.
- El número del freno del cron y cómo se levanta a mano.
- Si el predictor lee la historia con una consulta por aprobación o con algo
  cacheado. Son 2.511 filas; empezar por lo simple y medir. En la
  sincronización, que procesa muchas filas de una, conviene leerla una vez por
  corrida y no una por pedido.
