# La OT que dura varios días (Agenda) — diseño

**30/11/2026 · proyecto**

## Qué pasa hoy y por qué molesta

El evento de una OT en la Agenda dura **1:30 el día de la fecha comprometida y
nada más**. Una orden cuyo trabajo está previsto de lunes a viernes se ve, en
`/agenda` y en los cinco calendarios de Google, como si fuera sólo del lunes:
el martes, el miércoles y el jueves la orden no existe para nadie que mire su
calendario.

La orden sí sabe cuánto dura: `ordenes_trabajo.fecha_fin` existe desde la
migración `20261104161017_ot_fecha_fin.sql`, el formulario de alta la pide
—con `min={fecha_ejecucion}`, por eso no hay datos sucios— y
`lib/mantenimiento/alertas.ts` ya la usa para decidir si una orden está
atrasada. **La Agenda no la lee en ninguna parte**: cero menciones de
`fecha_fin` en todo `lib/agenda/`.

Medido contra producción el 30/11/2026:

- De **2.583 OT**, **148 tienen `fecha_fin` cargada**: **139 con el mismo día
  que el inicio** —o sea «duró un día», y a ésas no les cambia nada— y **nueve
  con ventana de verdad**. Cero con el fin anterior al inicio.
- Las ventanas miden 1, 1, 2, 3, 3, 5, 7, 7 y **21 días** (mediana 3). Ocho de
  las nueve entraron por la app.
- **Cinco de las nueve ya tienen evento, y las cinco lo muestran sólo el primer
  día**: las OT 1988, 2963, 3071, 3081 y 3176.
- **De esas cinco, tres son de órdenes cerradas**, y dos de ellas —la 1988 y la
  3176— se cerraron **el primer día** de una ventana de ocho.
- Abiertas hoy con ventana hay **cuatro**: la 3071 (2 al 5/12), la 3081 (3 al
  4/12), la 3157 (19 al 24/11) y la **3108, del 9 al 30/11: veintiún días**.
- **Ningún evento cruza hoy la medianoche** en hora de Argentina. Los diez que
  lo parecen al leer la base son el tope de las 20:00 visto en UTC.

## Qué tiene que pasar

Una OT con ventana aparece **el mismo rato, todos los días menos el domingo**,
desde la fecha comprometida hasta la de fin: un bloque de 1:30 por día, a la
misma hora, en `/agenda` y en los cinco calendarios.

Se eligió así sobre la alternativa de un bloque que ocupe el día entero: con la
3108 eso le taparía a cinco calendarios tres semanas de arriba abajo.

```
      lun  mar  mié  jue  vie  sáb  dom
12:00  ▓▓   ▓▓   ▓▓   ▓▓   ▓▓   ▓▓    ·
13:30   ·    ·    ·    ·    ·    ·    ·
```

### Objetivos

- Que una orden con ventana se vea cada día hábil de su ventana, en la pantalla
  y en Google, a la misma hora.
- **Una sola definición de «la ventana».** `alertas.ts` ya tiene una y no puede
  haber una segunda que se le despegue.
- Idempotente: la sincronización corre cada diez minutos y un evento que se
  reescribe en cada corrida alerta en cada corrida.
- Que una OT **sin** ventana —2.574 de 2.583— no cambie en nada.

### No objetivos

- **No se le crea evento a una OT que no lo tiene.** `esCandidataAlCalendario`
  no se toca: el evento nace sólo si la fecha no pasó, y ese freno existe
  porque 574 de 780 órdenes tienen la ejecución anterior al alta.
- **No se edita la ventana desde la Agenda.** La ventana es de la orden y se
  carga en Mantenimiento; la Agenda la refleja.
- No se manda una invitación más: los eventos de OT se escriben con
  `sendUpdates=none` (`avisaALosInvitados()`).
- **El mes de órdenes de Mantenimiento queda afuera.** Tampoco dibuja la
  ventana hoy, pero es otra pantalla y otro pedido.
- **Los feriados no se saltean.** Se saltea el domingo y nada más: el sistema
  no tiene calendario de feriados en ninguna parte, e inventar uno acá sería
  una tabla nueva que después nadie mantiene.

### Anti objetivos (lo que lo volvería un fracaso aunque funcione)

- **Que la grilla pinte N días y el apilado cuente uno.** Es la misma trampa
  que ya mordió en el mes de órdenes —la grilla usaba la fecha pendiente y
  `postergar` contaba sobre `fecha_ejecucion`— y acá sería que dos OT de la
  misma especialidad con ventanas que se cruzan queden dibujadas una encima de
  la otra, sin error y sin aviso. **Ya hay un caso esperando en la base**: la
  3071 y la 3081 son las dos mecánicas y se cruzan el 3 y el 4 de diciembre.
- **Que a cinco personas les suene el teléfono veintidós veces.** Es el daño
  que motivó sacar las 120 invitaciones el 13/11/2026, entrando por la otra
  puerta: ahí eran invitaciones y acá sería el recordatorio propio del
  calendario, que `sendUpdates=none` **no** apaga y que una serie dispara una
  vez por día y por calendario.
- **Que un año mal tipeado llene cinco calendarios.** Un `fecha_fin` en 2036
  son miles de repeticiones. Es el gemelo exacto del cierre no creíble de la
  semana pasada, con peores consecuencias: aquél movía un evento, éste crea
  miles.
- **Que el evento se deje de ver y de vigilar desde el día 2.** Los dos filtros
  que hoy existen miran el `fin` de la fila, que es el del primer día.
- Que una OT sin ventana cambie de comportamiento.
- Que la repetición sobreviva a la orden: que cerrarla o moverla deje días
  colgados en cinco calendarios.

### Restricciones

- Todo en castellano.
- `fecha_ejecucion`, `fecha_fin` y `fecha_cierre` son `date` y **se comparan
  como texto**: en `AAAA-MM-DD` el orden alfabético es el cronológico, y
  parsearlas metería la zona del servidor (UTC) en un día que es de Argentina.
  La única aritmética permitida es contar días, con
  ``Date.parse(`${iso}T00:00:00Z`)``, que es lo que ya hace el `diasEntre`
  privado de `lib/agenda/vista.ts`.
- Las horas de pared se arman con aritmética sobre minutos y **sin `Date`**,
  como `horarioDeLaOT` y `horarioApilado`.
- `agenda_eventos.ot_id` es **`unique`**: una OT tiene como máximo un evento, y
  eso no cambia.
- Un evento que divergió en Google no se pisa.
- **`recurrence` omitido en un `PATCH` es «no la toques» y en un `PUT` es «no
  hay».** Es la misma asimetría que ya casi borra los cinco invitados de una
  OT, y `escribirEnGoogle` llega al `PUT` por dos caminos normales —`restaurar`
  y `crear` cuando Google contesta 409—, así que un reintento de la cola que no
  lleve la regla le saca la repetición al evento sin error y sin aviso. Vale
  igual para `reminders`.
- El presupuesto de Google por corrida (`LIMITE_DE_GOOGLE_MS`) vale igual.
- Las migraciones las corre una persona a mano en el editor SQL de Supabase.

## Las maneras que se consideraron

**A. Una fila de evento por cada día de la ventana.** N eventos de 1:30, cada
uno real en Google. Descartada por lo que cuesta: `ot_id` es `unique`, así que
arranca sacando esa restricción, y «una OT, un evento» está supuesto en todo el
módulo —`mandarLaOT` hace `.eq("ot_id", …).maybeSingle()`, `alNacerLaOT` lo
mismo, y encima están la sincronización, la cola de pendientes, el detector de
divergencia y las dos rutas de la API—. Es reescribir `lib/agenda` entero para
una población de nueve órdenes, y en Google la 3108 serían veintiún eventos en
cinco calendarios.

**B. Un evento recurrente: una fila, y una regla diaria.** *(la elegida)* La
fila sigue siendo una y el evento de Google lleva una `RRULE`, así que Google
lo repite solo en los cinco calendarios y `/agenda` lo repite desde la misma
ventana. Nada de la sincronización, la cola ni la divergencia cambia de forma.
Elegida porque es el cambio chico que da el resultado entero, y porque un
evento diario hasta el viernes es cómo un calendario dice «toda la semana».

**C. Repetirlo sólo en `/agenda` y dejar Google con un día.** Descartada: el
SdG y Google dirían cosas distintas a propósito, al revés de «el SdG manda y
Google es el espejo», y los cinco que miran su propio calendario —que es para
lo que el evento existe— seguirían viendo el lunes.

**D. Un evento estirado de corrido, del lunes a las 12:00 al viernes a las
13:30.** Descartada por el usuario al elegir la forma: los días del medio
quedan tapados de arriba abajo, y con la 3108 serían tres semanas.

## Cómo se hace

### 1. La ventana, en un solo lugar

Una función pura en `lib/agenda/evento.ts`, al lado de
`laFechaQueMandaEnElEvento`, que devuelve `{ desde, hasta, dias }`:

- `desde` es **`laFechaQueMandaEnElEvento(o)`**, que ya resuelve la fecha
  pendiente sobre la de la planilla y la excepción del cierre anterior al
  inicio.
- `hasta` es `fecha_fin` cuando es **posterior** a `desde`, y si no `desde`
  mismo. Es exactamente la regla de `vencimientoDe` en
  `lib/mantenimiento/alertas.ts`, que ya declara que un fin anterior al inicio
  es dato sucio y vale «dura un día».
- `dias` es la cantidad de días **en que el evento aparece**, o sea los del
  rango salvo los domingos (punto 3).

**No se escribe una segunda definición de la ventana.** `alertas.ts` resuelve
su propio inicio (`pendiente ?? ejecucion`) y la Agenda resuelve el suyo —que
lleva encima la excepción del cierre adelantado—, así que lo compartido es **la
regla del fin**, no la función entera. Quien lo implemente deja un test que ate
las dos: con la misma orden y sin cierre adelantado, el `hasta` de la Agenda y
el `vencimientoDe` de `alertas.ts` tienen que dar lo mismo. Sin ese test las dos
se despegan y nada avisa.

### 2. El corte del año mal tipeado

Una constante exportada, **`DIAS_DE_VENTANA_CREIBLE = 90`**, con el mismo
tratamiento que `DIAS_DE_CIERRE_CREIBLE`: una ventana más larga **no se repite
y se avisa**, con un texto que nombre las dos fechas y la cantidad de días.

El número sale de lo medido y de lo que ya existe: la ventana real más larga es
de **21 días**, así que 90 deja cuatro veces de aire; y 90 es el tope que
`postergar` ya usa para mover una orden hacia adelante, de modo que el sistema
tiene un solo horizonte y no dos. Entre 21 y 365 días no hay ninguna orden, así
que el corte no parte ningún caso real por el medio.

### 3. Los domingos no cuentan

El taller no trabaja el domingo, y el sistema ya lo dice en otro lado: el cron
`mantenimiento-recordatorios` sale **de lunes a sábado** justamente porque el
domingo no hay quien lo lea. Una serie de corrido le pondría a la 3108 **tres
domingos** en cinco calendarios.

Un caso de borde que hay que resolver y no dejar al azar: **si la fecha
comprometida cae domingo**, ese día igual aparece. La primera aparición es el
día que la orden dice, y una regla que la corriera al lunes estaría moviendo la
fecha de la OT desde el calendario. Quien lo implemente tiene que **comprobar
contra Google** que el `DTSTART` se conserva cuando no coincide con el `BYDAY`
—el RFC dice que sí, las implementaciones varían—, y si no se conserva, el
plan B es empezar la regla el primer día hábil y dejar el domingo como un día
suelto, no perderlo.

### 4. La hora se elige una vez, y tiene que entrar todos los días que aparece

Hoy `cuposDeLasFilas` arma un mapa `(día, especialidad, turno) → ids` y cada
evento toma **un** cupo, el de su día. Con ventana:

- un evento **toma un cupo en cada día en que aparece** —los del rango menos
  los domingos—, y
- la hora elegida es el primer hueco libre en **todos** esos días, no en el
  primero.

Una repetición no puede cambiar de hora según el día, así que elegir el hueco
mirando sólo el lunes es precisamente el anti objetivo principal: el miércoles
cae encima de otra. Si no hay ningún hueco libre en todos los días antes de
`TOPE_DE_ARRANQUE`, se topea y se anota `AVISO_DE_TOPE`, igual que hoy.

Esto se prueba con el caso que ya está en la base: la 3071 (2 al 5/12) y la
3081 (3 al 4/12), las dos MECÁNICO, cruzándose dos días.

### 5. La regla: `BYDAY` y un `COUNT` derivado

`RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=<apariciones>`.

El `COUNT` es una cuenta de **apariciones**, no de días del rango: la 3108, del
9 al 30/11, son 22 días de los cuales 3 son domingos, o sea 19.

`COUNT` y no `UNTIL`: `UNTIL` exige un instante **en UTC**
(`AAAAMMDDTHHMMSSZ`), y convertir una hora de pared de Argentina a UTC es justo
lo que todo este módulo evita hacer —las dos funciones de horario arman las
cadenas sin `Date` porque el servidor corre en UTC y una conversión mete su
zona en un día que es de Argentina—. `COUNT` no necesita ninguna conversión.

`lib/core/calendar.ts` arma el cuerpo con `start`/`end` como `dateTime` más
`timeZone`, y hoy no sabe de recurrencia: se le agrega el campo a las funciones
de escritura, mirando la asimetría `PATCH`/`PUT` de las restricciones.

### 6. El recordatorio del día se apaga, y sólo en estos eventos

Un evento repetido dispara el recordatorio propio del calendario **una vez por
día y por calendario**: la 3108 serían 22 × 5 = **110 notificaciones** donde hoy
hay 5. Se apaga con `reminders: { useDefault: false }` en el cuerpo.

**Tiene que ser un parámetro y no una constante**, por la misma razón por la
que `avisaALosInvitados` lo es: un evento que una persona carga a mano en la
Agenda conserva su recordatorio, y uno de OT que **no** se repite también. Sólo
se apaga en los repetidos.

Lo que esto no apaga, y conviene que quede escrito: el evento sigue apareciendo
en los cinco calendarios. Lo que se saca es el golpe en el teléfono, no la
visibilidad, que es para lo que el evento existe.

### 7. Dónde vive la ventana: una columna, no un embed

Una columna en `agenda_eventos`: **`repite_hasta date`**, nullable. `null`
quiere decir «no se repite», que es lo que son las 101 filas de hoy, y por eso
no hace falta backfill. Guarda **el último día en que el evento aparece**.

Se guarda el último día y no la cantidad de apariciones porque **los dos
filtros del punto 8 son SQL** y necesitan algo comparable contra hoy; el
`COUNT` que recibe Google se deriva de la ventana con la misma función pura que
saltea los domingos, de modo que la regla del domingo vive en un solo lugar y
no se repite en una expresión SQL.

**No se embebe `ordenes_trabajo` en el listado de la Agenda.** Esa tabla está
cerrada con `mant_puede_ver()` y la Agenda la ven los catorce: a quien no tenga
Mantenimiento el embed le devolvería `null` **sin error**, así que su pantalla
mostraría la ventana colapsada a un día y nadie se enteraría. Es exactamente la
trampa de `/mis-avisos`, donde el embed se había dado por verificado con la
`SUPABASE_SERVICE_ROLE_KEY`, que saltea RLS. `traerEventos` hace `select("*")`
sobre `agenda_eventos`, así que la columna le llega sola.

### 8. Los dos filtros que hoy lo harían desaparecer desde el día 2

Los dos miran el `fin` de la fila, que con una repetición es el del **primer**
día:

- `traerEventos` (`lib/agenda/listar.ts`) trae con
  `or(fin.gte.${desde}, divergencia.not.is.null, google_pendiente.not.is.null)`:
  **el evento se caería de `/agenda` al día siguiente**, estando todavía vivo en
  cinco calendarios.
- `revisarLaCasilla` (`lib/agenda/canales.ts`) filtra `.gte("fin", ahora)`:
  **desde el día 2 el evento deja de vigilarse**, así que un borrado en Google
  ya no se detectaría.

Los dos tienen que considerar `repite_hasta`. Es la razón de que la columna sea
una fecha y no una cuenta.

### 9. Qué hace que un evento existente se vuelva repetido

Hoy `queHacerConElEvento` reacciona **sólo a un cambio de día**: con la misma
fecha devuelve «no tocar», y `Plan.mover` lleva nada más que `{inicio, fin}`.
Tal como está, ningún evento de los que ya existen adquiriría nunca su regla, y
esto alcanzaría sólo a las órdenes futuras.

Hace falta una punta nueva: **la ventana de la fila no es la de la orden**
(`repite_hasta` guardado contra el calculado). Cuatro decisiones que van con
ella:

- **Va después de la guarda de cerrada** (punto 10).
- **No se escribe sobre un evento divergido**, como todo lo demás.
- **Una ventana que cambia puede obligar a mover la hora**, aunque el día no
  cambie, porque el hueco tiene que estar libre en todos los días (punto 4).
  Eso hoy no pasa nunca y es la parte que más se parece a un efecto
  inesperado: conviene que el plan lo pruebe explícitamente.
- **La idempotencia se apoya en esa misma comparación**: día igual y
  `repite_hasta` igual es «no tocar». Sin eso, la corrida de cada diez minutos
  reescribe la serie para siempre.

### 10. Una orden cerrada

**Una OT cerrada no se convierte en repetida.** Sigue valiendo la regla de que
el evento de una orden cerrada no se toca —el corte de `planDelEvento` en su
primera línea—, con la única excepción que ya existe, la del cierre anterior al
inicio.

La consecuencia está medida y conviene saberla antes de desplegar: de los cinco
eventos con ventana que hay hoy, **tres son de órdenes cerradas**, así que el
despliegue cambia solamente la **3071** y la **3081**.

**Y una orden que se cierra a mitad de su ventana recorta la repetición al día
del cierre.** Es una segunda excepción del mismo tipo que la de la semana
pasada, y por el mismo argumento, por la otra punta: una 3108 que se cierra el
día 3 dejaría dieciocho días prometiendo trabajo ya hecho en cinco calendarios,
que es justo el defecto que aquella rama existió para arreglar.

### 11. La grilla repite

`grilla.ts` ya parte un evento en `PedazoDelDia` por cada día que toca, con
`vieneDeAntes` y `sigueDespues`. La repetición es **otra cosa** y las dos
conviven: un evento que aparece cinco veces produce cinco pedazos de 1:30, uno
por día, cada uno entero. Cada pedazo tiene que poder decir cuál de los N es,
para que la pantalla muestre «día 3 de 5» y nadie lea cinco bloques como cinco
órdenes.

Vale saber que **el partido por medianoche nunca corrió con datos reales**: hoy
ningún evento cruza la medianoche en hora de Argentina. Lo que lo defiende son
sus tests, y esta rama le suma el primer uso de verdad del vecino.

### 12. Lo que esto no arregla, y es sabido

**`postergar` mueve `fecha_ejecucion` y `fecha_ejecucion_pendiente`, y nunca
`fecha_fin`.** Correr una OT con ventana más allá de su fin deja el fin atrás
del inicio nuevo, y por la regla de `alertas.ts` eso es dato sucio y vale «dura
un día»: la ventana **se colapsa a un día, en silencio**. Hoy no pasa —cero
órdenes en ese estado—, pero pasará la primera vez que alguien posponga una de
las cuatro abiertas.

Queda afuera a propósito: arreglarlo es decidir si posponer arrastra la
ventana, y eso se decide en `postergar`, que es de Mantenimiento. La Agenda
estaría inventando días que la orden no dice.

**Y lo que Google puede desarmar sin que nadie se entere.** `queDivergio`
compara el inicio y el fin escritos contra lo que devuelve `leerEvento`, que
para una serie es **el maestro**. Entonces: borrar la serie entera llega como
`borrado` y se detecta; pero borrar **una** ocurrencia, arrastrar una
ocurrencia, o editar «ésta y las siguientes» dejan el maestro intacto y **no se
detectan**. Con ventanas de ocho y veintidós días, «el domingo no vengo» es el
caso probable. Se acepta: ampliar el contrato de divergencia a la regla es un
cambio de otro tamaño, y lo que se pierde es la detección de un cambio que la
persona que lo hizo quiso hacer.

### 13. La primera corrida real

Un script de sólo lectura, como `scripts/que-eventos-se-moverian.mts`, que diga
qué eventos pasarían a repetirse, hasta qué día y cuántas apariciones, con el
bloque `ENV_PATH` que todos los de este repo necesitan para correr desde un
worktree.

**El número no es la señal.** Hoy serían dos. Lo que distingue un bug es el
invariante: toda orden listada tiene que estar abierta, tener `fecha_fin`
posterior a su inicio efectivo y una ventana de 90 días o menos. El script lo
imprime.

## Lo que se prueba

Vitest sobre las funciones puras, que es donde están las decisiones:

- **La ventana**: sin `fecha_fin`, con el mismo día, con ventana; el fin
  anterior al inicio; el corte de los 90 días; la fecha pendiente ganándole a
  la de la planilla; el cierre adelantado de la semana pasada moviendo el
  `desde`.
- **Los domingos**: una ventana que los contiene, una que empieza en domingo y
  una que es sólo un domingo.
- **El apilado con dos ventanas que se cruzan**, que es la prueba que sostiene
  el anti objetivo principal, con los datos de la 3071 y la 3081.
- **La idempotencia**: la segunda corrida sobre el mismo estado no escribe.
- **La grilla** con un evento repetido.
- **El test que ata** el `hasta` de la Agenda con el `vencimientoDe` de
  `alertas.ts`.
- **Los dos filtros** del punto 8, que son los que hoy harían desaparecer el
  evento desde el día 2.

Los tests que hoy fijan que una OT sin ventana se comporta como se comporta
**no pueden ponerse en rojo**: son 2.574 de 2.583 órdenes.

## Lo que queda a quien lo implemente

- El texto exacto del aviso de la ventana no creíble, y si el evento se escribe
  sin repetición o no se escribe.
- Si los parámetros de recurrencia y de recordatorio de `lib/core/calendar.ts`
  son obligatorios, como `avisaALosInvitados`.
- La forma en que la grilla marca «día 3 de 5».
- El nombre de la función de la ventana y si `diasEntre` se exporta desde
  `vista.ts`.
- Comprobar contra Google el `DTSTART` en domingo (punto 3).
- La subsección de `docs/AGENDA.md` y el renglón del `CLAUDE.md`.
