# Compras — la fecha de pedido se escribe sola, y la estimada se pide

Diseño acordado el 17/12/2026.

## El problema, medido

Hay 413 requerimientos en `PEDIDO`. De ellos:

| | |
|---|---|
| con `fecha_pedido` | **0** |
| con `fecha_estimada_recepcion` | **6** (1,5 %) |
| con `fecha_recepcion` | 0 |
| con orden de compra en Odoo | 23 (5,6 %) |
| que vinieron de la planilla (`sheets_fila` no nulo) | **413 de 413** |

`fecha_pedido` está vacía **en los 2.386 requerimientos del sistema**, no sólo
en los que están en PEDIDO. Nunca se escribió una.

Antigüedad desde `fecha` (el requerimiento): mediana 77 días, p90 172, máximo
454. Más de 300 pasan los 30 días.

Y la consecuencia que nadie vio: `/compras/seguimiento` trae sus filas con
`.order("fecha_pedido", { ascending: false, nullsFirst: false })`. **Ordena por
una columna que está vacía en las 413 filas**, así que el orden que ve Compras
es el que devolvió la base, ninguno.

## Lo que ya estaba construido y nunca corrió

Esto es lo primero que hay que saber antes de tocar nada, porque cambia el
tamaño del trabajo:

- **El cuadro flotante existe.** Es `ModalAvanzar.tsx`, se llama «Registrar el
  pedido», y ya pide la fecha estimada de recepción. Hoy la **exige**:
  `const listo = esComparativa ? … : Boolean(proveedorId && costoIva && fechaEstimada)`.
- **`fecha_pedido` ya se completa sola** al marcar PEDIDO, en
  `app/api/compras/requerimientos/[id]/route.ts`, desde el 19/08/2026.
- **La bandeja existe**: la solapa «PEDIDO» de `/compras/seguimiento`, con sus
  filtros por área y proveedor.
- **La orden de compra en Odoo también se crea sola** en esa transición.

Las cuatro cosas funcionan. Ninguna corre, por un solo motivo: **el estado lo
escribe la sincronización de la planilla, no una persona apretando el botón**.
De las 66 transiciones a PEDIDO que hubo desde que el push existe, ninguna vino
por la ruta de la app — está medido y escrito en el encabezado de
`lib/compras/sheets.ts`, donde en octubre se mudó por eso el disparador de las
órdenes de Odoo. A `fecha_pedido` y a la fecha estimada nadie las mudó.

De las 1.557 fechas estimadas que hay en toda la tabla, 1.546 son de RI ya
recibidos: entraron importadas del libro SEGUIMIENTO DE COMPRA. **Del modal no
salió ninguna.**

## Las decisiones

### 1. Se marca PEDIDO por las dos puntas, y las dos escriben la fecha

Se descartaron las dos puras:

- Que se siga marcando sólo en la planilla deja al modal sin poder existir —
  nadie está mirando una pantalla cuando eso pasa.
- Que pase a marcarse sólo en el SdG obliga a Compras a cambiar de herramienta
  de un día para el otro, y si siguen tocando la planilla el estado va y viene.

Así que las dos: **el modal cuando se marca desde el SdG, y la sincronización
cuando llega por la planilla.** Es también la dirección ya acordada en
[el spec de dar vuelta los espejos](2026-10-19-las-planillas-las-llena-el-sistema-design.md),
sin obligar a nadie a mudarse hoy.

### 2. `fecha_pedido` la escribe la sincronización donde ya se disparan las órdenes

No hay que inventar el cálculo: `lasQuePasaronAPedido(aEscribir, previo)` en
`lib/compras/sheets.ts` ya devuelve exactamente esa lista, y es la que hoy
dispara las órdenes de Odoo. **Mira transiciones y no estados**, así que no
manda el pasado — que es justo lo que queremos: los 413 que ya están ahí no se
tocan.

La fecha que se escribe es la del día de la corrida (`hoyEnArgentina()`), que
es lo mismo que escribe la ruta de la app. Lo que eso significa, dicho con
todas las letras: **es el día en que el SdG se enteró, no el día en que el
proveedor recibió el pedido.** No hay forma de saber el segundo: la planilla no
tiene columna de fecha de pedido — su mapa de columnas sólo tiene `FECHA`
(la del requerimiento) y `FECHA DE REQUERIMIENTO` (la de necesidad).

### 3. Odoo no le gana a nada, y eso corrige el pedido original

El pedido decía: «si se genera una orden de compra, que esa fecha le gane a la
que se almacena por marcar el RI como pedido». **No hay tal fecha.** El SdG crea
la orden con `date_order: fechaParaOdoo(contexto.ahora)` — el día en que la
crea, no el día del pedido. Está escrito y medido en el encabezado de
`lib/compras/pendientesDeOdoo.ts`, que por eso tiene un corte por fecha: mandar
un pedido de 2025 le pone fecha de hoy en Odoo.

O sea que «la fecha de Odoo» y «el día en que se creó la orden» son el mismo
número. No hay nada que desempatar, y **la regla de prioridad no se escribe**:
escribir un desempate entre dos cosas iguales es código que promete una
precisión que no existe.

Esto importa además por otro lado: la ruta de puesta al día masiva
(`/compras/odoo/pendientes`, 177 órdenes y $103 M) le pondría fecha de hoy a
pedidos de 2025. Si la regla hubiera existido, apretar ese botón habría dejado
~300 pedidos viejos pareciendo nuevos de golpe.

### 4. El pasado: sólo los 23 que tienen orden, y la fecha sale de la tabla local

Los 413 no se tocan **salvo** los que ya tienen orden en Odoo, porque ésos
tienen con qué contestar sin preguntarle a nadie.

Y la fecha no sale de Odoo: sale de `compras_odoo_ordenes.created_at`, que el
SdG escribe en el mismo momento en que crea la orden con `date_order = ahora`.
Son el mismo instante. **Una integración menos.**

Medido el 17/12/2026 sobre las 23: las órdenes se crearon entre **0 y 43 días
después del requerimiento, mediana 7**, y todas después del 06/10 — o sea todas
las creó la sincronización en el momento de la transición, ya con el disparador
arreglado. Es un proxy sano de «el día que la planilla dijo PEDIDO».

La trampa que queda anotada: si alguien apretó la puesta al día masiva, esas
órdenes llevan la fecha del botón y no la del pedido. Las tres del 15/12 (RI
2476, 2384 y 2256, con requerimientos de octubre a diciembre) podrían ser eso o
podrían ser tres RI marcados el mismo día en la planilla, que es igual de
común. **No se puede distinguir desde acá**, así que el backfill no pretende
distinguirlo: escribe el día en que se creó la orden y el documento dice que es
eso.

Los otros 390 quedan sin `fecha_pedido` y se ordenan por antigüedad del
requerimiento, que es el dato que sí existe. **No se inventa una fecha para
ellos.** Es la misma regla de siempre: enlazar al que se le parece es peor que
dejar en null.

### 5. La fecha estimada se puede omitir, pero con justificación

Hoy el modal la exige. Pasa a ser opcional **con una puerta**: o se pone la
fecha, o se escribe por qué no hay. Nunca las dos vacías.

La justificación es **texto libre y no una lista de motivos**. No hay datos
para armar la lista: de las 413, seis tienen fecha y ninguna tiene un motivo
escrito en ningún lado. Inventar cinco opciones sería adivinar cuáles son los
casos, y la que falte se va a contestar con «Otro», que no dice nada.

Va en **columna propia** y no dentro de observaciones, porque son dos preguntas
distintas y la bandeja necesita separarlas: «sin fecha porque nadie la cargó»
no es lo mismo que «sin fecha, y acá está el motivo». Metidas en el mismo campo
no se distinguen.

### 6. Observaciones es una columna nueva de Compras

`compras_requerimientos` no tiene ninguna columna de observaciones — se
revisaron las 67. `detalle_extra` y `motivo_rechazo` existen pero dicen otra
cosa, y reusar una por estar vacía es cómo un campo termina significando dos
cosas.

`observaciones_compra`, con ese nombre, para decir de quién es la observación:
la escribe Compras sobre el pedido («el proveedor dijo que entra la semana que
viene»), no el solicitante sobre el requerimiento.

**Y la ve el solicitante**, en `/mis-pedidos`. Ése es todo su valor: hoy la
pantalla le dice a alguien que su pedido está en PEDIDO y nada más. Lo mismo
con la justificación — «el proveedor no confirma fecha» es una respuesta de
verdad a «¿cuándo llega?».

### 7. En `/mis-pedidos`, PEDIDO va aparte y con su propio reloj

La fila de chips que existe son cuatro estados con una cosa en común: **todos
esperan a Compras** (`ESPERAN_A_COMPRAS` en `lib/compras/semaforo.ts`). Por eso
el reporte se llama «lo trabado» y por eso los números cierran —127 = 14 + 82 +
8 + 23 el 01/12—, que es el control que deja ver si alguien rompió el filtro.

**PEDIDO no espera a Compras: espera al proveedor.** Meterlo como quinto chip
rompe las dos cosas: la fila deja de significar una, y el control de la suma se
cae.

Así que es su propio chip, separado, con su propio reloj. Y el reloj es otro de
verdad, no el mismo con otros cortes:

| | |
|---|---|
| **Sin fecha** (gris) | no se cargó la estimada. Hoy, 407 de 413 |
| **En fecha** (verde) | la estimada es hoy o futura |
| **Atrasado** (rojo) | la estimada ya pasó |

**No hay ámbar, y es a propósito.** En el semáforo de lo trabado el ámbar es el
tramo de 30 a 90 días, un degradé de espera. Acá hay un límite duro: o la fecha
prometida pasó o no pasó. Un ámbar pediría inventar un corte —«llega en menos
de una semana»— sin un solo dato detrás, que es exactamente lo que el CRM tiene
anotado como supuesto sin medir. Cuando haya histórico de fechas cumplidas se
podrá medir; hoy no lo hay.

Y gris no es verde. «No sabemos cuándo llega» es un estado propio, y es hoy el
de prácticamente todos.

## Lo que hay que construir

1. **Migración** (la corre el usuario a mano en Supabase): dos columnas de
   texto en `compras_requerimientos`.
2. **La sincronización escribe `fecha_pedido`** en las que pasan a PEDIDO,
   sumándose al cálculo que ya existe.
3. **Backfill de las 23** desde `compras_odoo_ordenes.created_at`. Es DML, así
   que lo puede aplicar un agente por PostgREST.
4. **El modal**: la fecha estimada deja de ser obligatoria; aparecen el motivo
   de omisión y las observaciones; la puerta es «fecha **o** motivo».
5. **La bandeja**: en la solapa PEDIDO de `/compras/seguimiento`, poder cargar
   la fecha estimada y las observaciones después, sin tener que mover el
   estado.
6. **`/mis-pedidos`**: el chip de PEDIDO con su reloj de tres colores, y la
   fecha estimada, las observaciones y el motivo a la vista.

### La migración

```sql
alter table public.compras_requerimientos
  add column if not exists observaciones_compra text,
  add column if not exists fecha_estimada_omitida_motivo text;
```

Sin constraint que obligue a tener una de las dos. Lo pide el modal, no la
base: hay 390 filas que hoy no tienen ninguna de las dos y una restricción las
dejaría sin poder actualizarse por ningún camino.

## Las tres cosas que no se deducen del código

Para quien retome esto:

1. **La fecha de pedido es el día en que el SdG se enteró, no el día del
   pedido.** No existe el segundo en ninguna fuente: la planilla no tiene esa
   columna, y el `date_order` de Odoo lo escribe el propio SdG con la hora de
   creación. Cualquier cuenta de «cuánto tardó el proveedor» que arranque de
   acá está midiendo desde que la planilla lo dijo.
2. **`fecha_estimada_recepcion` se exporta** — es la columna I del libro
   SEGUIMIENTO DE COMPRA (`filaDeSeguimiento` en `lib/compras/seguimiento.ts`).
   El PATCH del requerimiento ya llama a `exportarSeguimiento(id)` y tiene cola
   (`seguimiento_pendiente`, que reintenta el cron). **El camino nuevo de la
   bandeja tiene que pasar por esa ruta y no por una propia**, o la fecha queda
   cargada en el sistema y ausente de la planilla donde miran los que no
   entran. `observaciones_compra` y el motivo **no** tienen columna allá, así
   que no tienen obligación de exportar — y eso se escribe acá para que no se
   agregue una por las dudas.
3. **El backfill no se puede repetir.** Escribe `fecha_pedido` donde está en
   null; corrido dos veces no hace daño, pero si alguien primero carga una
   fecha a mano y después lo corre, la de la orden no la pisa. Es el orden que
   queremos y conviene saberlo antes de «arreglarlo».

## Lo que este trabajo NO hace

- **No destraba a los 390 sin orden.** Siguen sin fecha de pedido y sin
  estimada. Lo único que cambia para ellos es que `/compras/seguimiento` los
  puede ordenar por antigüedad y que cargarles la fecha ahora es posible sin
  mover el estado.
- **No toca `fecha_recepcion` ni el seguimiento de lo que llegó.** Hay 10 de
  413 que ya entraron al pañol diciendo PEDIDO; eso es otro problema y tiene su
  propia medición.
- **No cambia quién puede marcar PEDIDO.** Sigue siendo `puedeEditar` de
  Compras.
- **No manda ningún aviso ni push.** Un pedido atrasado cumple la condición 1
  y la 3 de `avisoAlInstante.ts` pero no la 2 —nada se frena esperando a
  nadie—, y con 407 sin fecha el primer día saldría ruido. Cuando haya fechas
  cargadas se podrá decidir con datos.

## Cómo se comprueba

- `npm test`, `npx tsc --noEmit`, `npx next build --webpack`,
  `node scripts/revisar-arbol-commiteado.mjs`,
  `node scripts/revisar-responsive.mjs`, `node scripts/revisar-exportaciones.mjs`.
- Contra la base real, después del backfill: **23 requerimientos en PEDIDO con
  `fecha_pedido`**, y los 23 son exactamente los que tienen fila en
  `compras_odoo_ordenes`. Si dan más, el backfill se salió de su conjunto.
- Los tres colores del reloj de PEDIDO suman el total del filtro, como los
  cuatro chips de lo trabado suman 127.
