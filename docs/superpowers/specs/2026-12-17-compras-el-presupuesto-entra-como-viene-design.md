# El presupuesto entra como viene

Acordado el 17 de diciembre de 2026. **Da vuelta la comparativa de Compras**: el
presupuesto deja de entrar por un libro del Drive que alguien llena a mano y pasa
a entrar por el SdG, en el formato en que el proveedor lo mandó —PDF, foto o un
mensaje de WhatsApp pegado—, leído por un modelo y confirmado por una persona.

Es el paso 4 del [spec del 19/10](2026-10-19-las-planillas-las-llena-el-sistema-design.md)
—«las planillas las llena el sistema»— pero **adelantado y acotado a la mitad que
duele**, y con una razón medida para saltearse el orden: ese spec pone a Compras
cuarto porque hay que apagar el formulario de Google, y esto **no lo toca**.

## El problema, medido el 17/12/2026

```
Desde el 1 de diciembre no entró ni un presupuesto al sistema,
por ningún camino. Dieciséis días.
```

Mientras tanto entraron 88 pedidos nuevos y hay **78 esperando en
`EN_COMPARATIVA`**, con una mediana de 27 días y un p90 de 113.

La causa está en el reloj: `/api/cron/compras-sync` importa los pedidos del libro
principal y **no lee ninguna comparativa**. Los presupuestos entran sólo cuando
alguien abre esa pantalla y la relee a mano. Las 455 cotizaciones del Drive con
fecha del 01/12 **llevan todas el mismo `created_at` al microsegundo**: son una
sola relectura masiva, no 455 presupuestos.

Y eso explica los tres síntomas de golpe:

| | |
|---|---|
| `elegida` | **1 de 1.541** — no se puede elegir entre presupuestos que no están |
| Pedidos con 2+ presupuestos en el sistema | **185 de 2.510** (7,4%) |
| De los 78 en `EN_COMPARATIVA`, con libro enlazado | **21**. De los otros 57 el sistema no sabe ni dónde se juntan |
| Libros de comparativa distintos | **229** para 1.772 pedidos (mediana 3 por libro, el mayor tiene 157) |

**Elegir un presupuesto ya está programado** —`/api/compras/cotizaciones/[id]/elegir`,
y elegir aprueba la compra— pero al lado, el botón «Avanzar →» abre un modal que
pide proveedor, IVA y envío por su cuenta. Se llega a `APROBADO` sin pasar nunca
por la comparativa. No falta la función: **hay dos caminos y gana el corto**.

### Lo que NO es el problema

El alta. Se está mudando sola y no hay que empujarla:

| semana | por la app / total |
|---|---:|
| 17–24/11 | 13 / 40 — 33% |
| 24/11–01/12 | 14 / 35 — 40% |
| 01–08/12 | 23 / 38 — **61%** |
| 08–15/12 | 24 / 46 — 52% |
| 15/12 a hoy | 25 / 42 — **60%** |

El formulario de Google ya es la minoría sin que nadie lo apagara. Apagarlo es el
paso que el spec del 19/10 reserva para después, y **este diseño no lo adelanta**.

> El «131 de 2.510 nacieron en la app» que circuló al empezar esta sesión es el
> total histórico, dominado por la importación de agosto, y **engaña**. La cuenta
> que vale es la de la semana.

## Intención

Que juntar presupuestos y decidir una compra se haga en el SdG porque **ahí es más
rápido**, no porque se prohibió el otro lado. La prohibición —bloquear el libro—
viene después y es un paso aparte.

## Objetivos

- Que un presupuesto se cargue **en el formato en que llegó**, sin tipear.
- Que el sistema sepa, en todo momento, cuántos presupuestos tiene un pedido.
- Que elegir proveedor vuelva a ser posible, porque los números están adentro.
- Que mover diez pedidos cueste una acción y no diez.

## No objetivos

- **Apagar el formulario de Google.** Es el paso 4 del otro spec y afecta a los
  catorce. Acá no se toca.
- **Integrarse con WhatsApp.** El texto se pega a mano. No hay API, no hay número
  de empresa, y pedirlo multiplicaría el proyecto.
- **Migrar los 1.772 pedidos con libro enlazado.** Lo viejo queda donde está.
- **Reemplazar `/compras/presupuestos`** (la carga por proveedor, de noviembre).
  Queda como está y sin tocar: anda, y romperla no compra nada.

## Anti-objetivos

Lo que haría fracasar esto aunque funcione:

- **Que el sistema adivine a qué pedido va un renglón.** Es la regla de la casa
  —«enlazar al que se le parece es peor que dejar en null»— y acá tiene una
  consecuencia concreta que decidió el usuario: ver «La regla» más abajo.
- **Que un número que el modelo no entendió valga cero.** Ya costó caro dos
  veces: el IVA ilegible que entraba como 0 (arreglado el 26/11) y el «= 18 Hs»
  del cuaderno de Piparo que salió **1.845 horas** sin ninguna marca.
- **Que haya dos lugares donde cargar lo mismo** y el sistema sea el lento. Es
  exactamente lo que pasó con la pantalla de presupuestos de noviembre.

## Restricciones

- **Castellano** en todo: pantallas, mensajes, commits.
- La migración la **aplica una persona** en el editor SQL de Supabase. Un agente
  escribe el SQL y espera.
- `.env.local` apunta a **producción**. Leer sí; escribir una planilla real, no.
- El árbol está compartido con otra sesión: **nunca `git add -A`**.
- `AI_GATEWAY_API_KEY` tiene que estar en Vercel. **El tier gratuito no incluye a
  Sonnet 5** (403 antes de llegar al modelo), medido el 02/11/2026.

## Approaches

### Por dónde atacar el módulo

Se consideraron tres, con el usuario, el 17/12:

| | |
|---|---|
| **A — Seguir el spec al pie** | Envases, Carbonilla, Inventario, y Compras cuarto. Es el orden acordado y la razón es buena. **Descartada**: Compras llega dentro de meses y es lo que se pidió hoy. |
| **B — Cortar el libro principal de Compras ya** | Apagar el formulario y el importador, encender la bajada. **Descartada**: resolvería el alta, que es justo lo único que ya se resuelve solo, y dejaría intacto el cuello. |
| **C — Dar vuelta la comparativa primero** ✅ | Ataca los 57 de 78 atascados, destraba la decisión, y **no necesita apagar el formulario**, así que no tiene que esperar su turno. |

La B no está mal, está **después**: es el final de este mismo camino, cuando el
formulario ya sea testimonial.

### Por dónde entra un presupuesto

Tres formas, mostradas como maquetas:

| | |
|---|---|
| **A — Una bandeja** | Se tira todo adentro y después se ordena. Contesta «¿qué llegó y todavía no cargué?». **Descartada por el usuario**: obliga a decirle a qué pedido va cada renglón, que es el paso difícil, y una bandeja que nadie vacía es otro lugar donde se acumula. |
| **B — Desde el pedido** ✅ | Se abre el RI y se le cuelgan los presupuestos. El pedido ya está elegido: no hay nada que adivinar. |
| **C — Por proveedor, con el archivo adentro** | Es la pantalla de noviembre más la entrada del archivo. **No elegida como camino principal**, y por eso queda intacta. |

El costo conocido de la B está medido y el usuario lo aceptó explícitamente: de
224 respuestas de proveedor, el **29% cubre más de un pedido** (máximo 7), así que
esas respuestas se suben más de una vez. Se prefirió repetir la subida antes que
dejar que el sistema reparta renglones por su cuenta.

## La regla

Es lo que el usuario agregó y es el corazón del diseño:

> Si el presupuesto que cargo a un RI trae más de una cotización y alguna no
> corresponde a ese RI, **que no la baje**: que sólo baje lo que corresponde. Y esa
> misma cotización la bajo en los RI correspondientes.

En concreto:

1. **La unidad de carga es el pedido, siempre.** El archivo puede traer diez
   renglones; se guardan sólo los que la persona tildó.
2. **Lo que no se tildó no se guarda en ningún lado.** Ni como borrador, ni como
   «pendiente de asignar», ni en una bandeja. Desaparece.
3. **El sistema nunca decide a qué pedido va un renglón.** Lo dice el lugar desde
   donde se cargó, y nada más.
4. **El mismo archivo se sube de nuevo** desde cada pedido que le corresponda.

Esto es lo que vuelve innecesaria la parte difícil de la bandeja, y lo que hace que
este diseño no pueda producir un enlace equivocado: no hay enlace automático que
equivocar.

## La pantalla

Desde la ficha de un pedido, un botón **«Cargar presupuesto»**. Se suelta un PDF,
una imagen, o se pega el texto de un WhatsApp. El sistema lee y muestra los
renglones encontrados:

```
Pedido 2501 — «Ficha Macho 32A - 3P+N+T» · cantidad 4
┌────────────────────────────────────────────────────────────┐
│ 📄 Presupuesto FASE 3 — 17-12.pdf                          │
│    leído en 6 s · 3 renglones encontrados    [cambiar]     │
└────────────────────────────────────────────────────────────┘

 ¿Cuál de estos es el de este pedido?

 ☑  Ficha macho 32A 3P+N+T              4    16.809,03   21
    se parece a lo que pide este pedido
 ☐  Cable 3×2,5 mm — rollo 100 m        2    42.100,00   21
    no es de este pedido · cargalo desde el suyo
 ☐  Prensacable PG-16                  10    ⚠ revisar   21
    el precio no se entendió — «3.9OO»

 Los dos que dejás sin tildar no se guardan en ningún lado.

 [ Guardar 1 presupuesto en el pedido 2501 ]  [ Cancelar ]
```

Tres decisiones de esta pantalla, propuestas en la conversación y aprobadas:

- **Nada viene tildado.** El resaltado del primer renglón es una **sugerencia por
  parecido** con lo que pide el pedido, no una selección. Si no se toca nada, no
  se guarda nada. Es la diferencia entre sugerir y enlazar.
- **El mismo archivo, al volver en otro pedido, se reconoce** —por el hash de sus
  bytes— y la pantalla dice qué renglón ya se tomó y dónde. Sigue sin elegir por
  nadie: hay que tildar igual.
- **Un renglón que no se entendió se muestra en ámbar y no se puede guardar así.**
  Hay que corregirlo a mano. No vale cero, no vale vacío.

## Qué se construye

### 1. La entrada del archivo

Una ruta nueva, `POST /api/compras/requerimientos/[id]/presupuestos/leer`, que
recibe el archivo (o el texto pegado), lo guarda en un bucket y devuelve los
renglones que el modelo leyó. **No guarda ninguna cotización**: sólo lee y
propone. Guardar es el paso siguiente, con lo que la persona tildó, por la ruta
de cotizaciones que ya existe.

Se calca el patrón del cuaderno de Piparo
([app/api/mantenimiento/cuaderno/fotos/route.ts](../../../app/api/mantenimiento/cuaderno/fotos/route.ts)),
que está en producción y ya pagó sus errores:

- `generateObject` del paquete `ai`, con esquema de zod y `temperature: 0` —es
  transcribir, no redactar: el mismo papel tiene que dar lo mismo—.
- Modelo por variable de entorno (`COMPRAS_PRESUPUESTO_MODELO`), con
  `anthropic/claude-sonnet-5` por defecto. **El default es el modelo bueno a
  propósito.**
- `maxDuration = 300` y `AbortSignal.timeout(240_000)`. Una página de cuaderno
  tardó 201 y 214 s en dos corridas reales; un PDF de varias hojas puede más.
- `NoObjectGeneratedError` se rescata: con **un solo** renglón que no valide,
  `generateObject` tira la lista entera, y el renglón que el modelo no entendió
  tiene que entrar igual, **dudoso y con lo que dijo**.
- El fallo se guarda **con lo que dijo el modelo, sin traducir**.

### 2. De qué proveedor es

`compras_cotizaciones.proveedor_id` es `not null` con FK a `proveedores`, así que
el nombre que el modelo leyó del papel **no alcanza**: hay que llegar a un id.

- **El proveedor se elige una vez por archivo, no por renglón.** Un documento es
  la respuesta de un proveedor; ésa es la unidad, medida sobre 224 respuestas.
- **El sistema propone y no enlaza.** Si el nombre leído se parece a uno de los
  273 proveedores, el desplegable arranca con ése **sugerido**, igual que el
  renglón resaltado: visible, y hay que confirmarlo. Un emparejamiento difuso
  automático sería «enlazar al que se le parece» y está prohibido.
- **Si el proveedor no existe**, se abre el `NuevoProveedorModal` que ya está, con
  el CUIT obligatorio. Esa obligatoriedad es deliberada en este camino —lleva a
  una orden de compra— y no se afloja acá.

### 3. Los números

**No se escribe un parser nuevo.** `lib/compras/numeroDeCampo.ts` ya existe, ya
lee `"0.500"`, `"1,234.56"` y los negativos, y ya tiene 23 tests. Su
`numerosDelRenglon()` acepta la etiqueta opcional desde el 27/11, justamente para
poder usarse fuera de la pantalla de presupuestos.

Lo que el modelo devuelve es **texto tal como está en el papel**, y lo convierte
`numerosDelRenglon()`. Lo que no convierte, queda dudoso.

### 4. Guardar es la ruta que ya existe, con un solo agregado

Lo que la persona tildó se guarda por
`POST /api/compras/requerimientos/[id]/cotizaciones`, **una llamada por renglón
tildado**. Hace bastante más que un insert, y todo eso se quiere:

- exige `estado_aprobacion = 'APROBADA'` y se niega sobre una comparativa
  congelada;
- mueve `SIN_INICIAR` a `EN_COMPARATIVA` sola;
- llama a `exportarRequerimiento()`;
- y **agrega la fila al libro del Drive** cuando el pedido tiene
  `comparativa_drive_id`.

Ese último punto es a propósito y es lo que evita que los dos lados diverjan
mientras la bajada (9) no esté hecha. Y el riesgo evidente —que la próxima relectura
del Drive borre lo que escribió la app— **no existe**: la relectura excluye lo
propio con `.neq("origen", "app")`
([comparativa/route.ts](../../../app/api/compras/requerimientos/[id]/comparativa/route.ts)),
desde que el id en la planilla lo hizo posible.

**El único agregado es una guarda numérica.** Hoy esa ruta comprueba que
`precio_unitario` **esté**, no que sea un número: un `"3.9OO"` viaja hasta la
columna `numeric` y vuelve con el mensaje de Postgres, que no le dice nada a
nadie. Se le suma el rechazo explícito, en castellano, de un precio, una
cantidad, un descuento o un IVA que no sean un número finito — y es también
donde el ámbar deja de ser sólo del cliente, porque un POST directo lo saltearía.
Nada más de esa ruta se toca.

**Y no hay `unique (requerimiento_id, proveedor_id)`**: la migración 026 lo quitó
porque un proveedor puede cotizar dos marcas del mismo artículo, y la planilla
tiene columna MARCA. O sea que un precio corregido que vuelve a entrar es una
**fila nueva**, no un choque; corregir una cotización ya cargada es otro camino,
el de noviembre.

### 5. Saber que ese archivo ya se usó

Hace falta una **migración**, y la aplica una persona. Una tabla chica,
`compras_presupuestos_archivos`: el hash sha-256 de los bytes, la ruta en el
bucket, el nombre original, el pedido desde el que se subió, quién y cuándo. La
cotización guardada apunta a esa fila.

Con eso, al volver el mismo archivo en otro pedido se contesta «ya lo subiste en
el 2501, donde tomaste tal renglón».

**Lo que esa tabla NO guarda son los renglones que no se tildaron.** Guardar el
archivo es deliberado —es lo que permite contestar «qué decía» sin la tabla, como
el cuaderno con su bucket— pero los renglones descartados no se persisten en
ningún lado, que es la regla 2 y no admite excepción por comodidad.

### 6. El pegado de WhatsApp

Entra por la misma puerta: un `<textarea>` en lugar del archivo, el mismo prompt,
el mismo esquema. Se guarda como un `.txt` en el bucket, para que «qué decía» se
pueda contestar después sin la tabla.

### 7. Un renglón ilegible nunca sale del lado del modelo

El ámbar se decide en un solo lugar, `normalizarRenglones()`: el modelo devuelve
**el texto tal como está en el papel** y quien lo convierte a número es
`numerosDelRenglon()`. Lo que no convierte queda dudoso y sin número, así que la
pantalla no tiene un número que mandar. La guarda de la ruta de guardar (punto 4)
cierra el caso del POST directo.

Lo que **no** se copia del cuaderno es su tope de plausibilidad: allá un renglón
de más de 200 horas se marca dudoso porque una quincena tiene un techo conocido.
**Un precio no tiene techo**, y un umbral inventado marcaría dudosa la compra cara
de verdad. Acá el único criterio es si el número se pudo leer.

### 8. La acción en lote

El cuarto frente del pedido original, y es independiente de todo lo anterior. Hoy
**no hay una sola acción en lote en todo el módulo**: cada pedido es abrir el
modal, elegir, guardar.

Se agrega selección por casilla en `/compras/requerimientos` y dos acciones:

- **Poner en espera / sacar de la espera** — no necesita ningún dato.
- **Avanzar** — **sólo para las transiciones que no piden datos.** Pasar a
  `PEDIDO` exige proveedor, IVA y envío, que son distintos por pedido: ése no
  entra al lote y la barra tiene que decir por qué.

Cuatro cosas que el lote **no** puede relajar, porque son las que hoy protegen a
la acción de a una:

- **El permiso se comprueba fila por fila**, no una vez para la selección. En
  `PARA_COMPRAR` el paso es de quien la tiene asignada y de nadie más, y eso no
  deja de valer porque haya diez tildadas.
- **Cada fila escribe lo mismo que escribiría sola**: su exportación a la
  planilla y su registro. Un lote que ahorra la exportación es exactamente la
  divergencia silenciosa contra la que existe `revisar-exportaciones`.
- **El resultado se informa por fila.** Siete salieron, tres no y por qué. Un
  lote que dice «listo» tapando tres fallos es peor que no tenerlo.
- **Un fallo no cancela a las demás.** Son independientes entre sí.

### 9. La bajada del libro de comparativa

Es el paso que completa la inversión, y **va último y en su propio deploy**. Hasta
que se haga, el libro del Drive se sigue leyendo como hoy.

Reglas heredadas del spec del 19/10, que no se renegocian:

- **El importador y la bajada no pueden convivir.** Se apaga uno y se enciende la
  otra en el mismo deploy. No hay estado intermedio sano.
- **Antes de cortar hay que probar que los dos lados dicen lo mismo**, con un
  simulador que no escriba una sola celda —el hermano de
  `scripts/simular-bajada-envases.mts`— y que dé cero diferencias reales.
- La protección de la pestaña **la pone el propio sistema** al terminar de
  escribir, dejándose como única editora. Probado el 19/10 contra un libro real.

## El alcance de esta tarea

**Lo entregable son los puntos 1 a 8.** El 9 —la bajada— es un proyecto aparte y
no se planifica acá, porque depende de una decisión que es del usuario (229 libros
o uno) y de una comprobación que tiene que hacer una persona. Hasta que se haga,
el libro del Drive se sigue leyendo como hoy y los dos lados se mantienen en
sincronía porque guardar sigue escribiendo allá.

## Lo que queda sin resolver

- **Si la bajada escribe los 229 libros o uno solo.** Hoy son 229 porque los creó
  una persona cuando los necesitó. Escribir uno solo es una bajada y no 229, pero
  **cambia dónde mira el que hoy abre «su» comparativa**. Es una decisión del
  usuario y no del código.
- **Si el dueño de cada planilla puede saltearse la protección.** Es lo único que
  quedó abierto de la trampa 1 del spec del 19/10, y lo tiene que comprobar una
  persona abriendo
  [PRUEBA PROTECCION](https://docs.google.com/spreadsheets/d/1neEDekcdPvCRiNOxibrkoD6EnWMMiL3nVX1mWpYXwiI/edit)
  y tratando de escribir en `A1`.
- **Cuánto sale leer un PDF por mes.** Con 6,7 pedidos por día y varios
  presupuestos cada uno, conviene medirlo en la primera semana real antes de que
  sorprenda en la factura.

## Cómo se sabe que funcionó

No cuando el código esté desplegado. Es la lección del 13/10 y del intento de
carbonilla de septiembre:

- **Cotizaciones nuevas con `origen = 'app'`** por semana, contra las del Drive.
  Hoy el número de las dos últimas semanas es **cero y cero**.
- **Pedidos con 2 o más presupuestos en el sistema**, hoy 7,4%.
- **`elegida`**, hoy 1 de 1.541.
- **La mediana de `EN_COMPARATIVA`**, hoy 27 días.

Los cuatro se miden con una consulta y no con una impresión.

## Lo que el builder decide

- La forma exacta del esquema de zod y del prompt.
- El nombre y los límites del bucket (tipos permitidos y tamaño **tienen que
  coincidir con `allowed_mime_types` de la migración**: un tipo que la ruta acepta
  y el bucket no se ve como un 502 de Storage que no explica nada).
- Cómo se muestra la sugerencia por parecido, mientras no tilde nada sola.
- El orden de los renglones en la confirmación.
