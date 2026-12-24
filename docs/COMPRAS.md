# Módulo Compras

Reemplaza la planilla **PEDIDOS DE COMPRA** por un circuito con usuarios,
permisos e historial. Portado desde `procedimientos-polcecal/COMPRAS`, que era
una app suelta, y reapuntado al núcleo del SdG.

## El circuito que modela

La planilla tiene dos capas, y el módulo conserva esa separación porque son dos
decisiones de personas distintas:

1. **Alta** — un área carga un Requerimiento Interno (RI): qué necesita, cuánto,
   dónde y para cuándo. Hoja `Requerimientos internos`.
2. **Aprobación** — gerencia aprueba o deniega. Columnas `PRIORIDAD`, `Empresa`
   y `Estado` del master.

   La prioridad y quién paga **las propone quien pide** cuando el pedido entra
   por el sistema, y gerencia las confirma o las cambia al aprobar. Desde el
   09/09/2026 el sistema las escribe en el master **en cada exportación** y no
   sólo al aprobar: si las escribiera al aprobar, un pedido cargado acá se vería
   en la planilla sin prioridad hasta que alguien lo apruebe, y ése es
   justamente el dato que sirve para decidir el orden.

   Esos dos campos no los fija quien pide: el área sugiere, gerencia decide. Es
   la regla real del circuito, y es lo que explica que el 68% del histórico esté
   marcado `URGENTE` — cuando la urgencia la declara el que pide, deja de
   distinguir.

   **Nacen sin valor y se muestran como «—».** No hay `NORMAL` ni `Ambas` por
   defecto: un valor por defecto es una decisión disfrazada de dato, y encima una
   que después nadie revisa porque el campo ya "tiene algo". Sin definirlos no se
   puede aprobar.

   Para que `Ambas` siga siendo expresable, quién paga tiene tres estados:
   `empresa_id` apunta a una empresa, o `paga_ambas` marca las dos, o ninguno de
   los dos y está sin definir.
3. **Compra** — el circuito propio de Compras, en la hoja `RI <ÁREA>`:

   | Estado | Quién actúa | Qué deja cargado |
   |---|---|---|
   | Sin iniciar | Compras | — |
   | En comparativa | Compras | carga los presupuestos y elige la planilla |
   | Para comprar | **NICO o MAXI** | eligen un presupuesto: elegir **es** aprobar |
   | Compra aprobada | Compras | quién la aprobó y cuándo |
   | Pedido | — | fecha, proveedor, costo + IVA y envío, y **para cuándo se espera que llegue** |

   En la planilla el estado dice a quién le toca: `PARA COMPRAR (NICO)`. Ese
   nombre no es decorativo — **sólo esa persona puede aprobar esa compra**. Si
   hay que cambiarla, Compras reasigna.

   Cada paso deja cargado lo suyo y la app no deja avanzar sin eso: llegar a
   `PEDIDO` sin proveedor ni costo es llegar a un pedido que después nadie puede
   seguir.

   `RECIBIDO` existe en la app pero **no en el desplegable de la planilla**, así
   que no se escribe. Se define al desarrollar el seguimiento de compra.

### La fecha estimada se pide al registrar el pedido (30/10/2026)

Vivía sólo en el formulario de recepción, o sea que se cargaba **cuando la cosa
ya había llegado**, que es justo cuando esa fecha no le sirve a nadie. Medido el
30/10/2026: de los **356 RI que estaban en PEDIDO** —los que alguien está
esperando— **7** tenían fecha estimada; de las 1.550 cargadas, casi todas eran
de RI ya recibidos. Quien pregunta «¿cuándo llega?» es el que no puede cerrar su
OT sin el repuesto, y la respuesta tiene que existir mientras todavía es una
espera.

Ahora la pide el modal **«Registrar el pedido»**, junto al proveedor y al costo,
y se exige para avanzar: es la misma regla de siempre —cada paso deja cargado lo
suyo—. Del formulario de recepción salió el campo editable, pero **la fecha se
sigue mostrando ahí**, al lado de «¿Cumplió Compras?»: es contra ella que se
juzga ese cumplimiento, y sin verla el juicio se da a ciegas. Corregirla —un
proveedor que avisa que se atrasa— se hace en **Gestión de compra**, en la ficha
del RI.

Tres cosas que no se deducen del código:

- **La exigencia es al *entrar* a PEDIDO, no en cada guardado que lo nombre.**
  No está en la tabla `FALTA` de la ruta por eso: el formulario de recepción
  manda `estado_compra: "PEDIDO"` en cada guardado sin fecha de recepción, así
  que metida ahí habría dejado sin poder cargarse los **349** RI que ya estaban
  en PEDIDO sin fecha. La condición es la misma con la que se dispara la orden
  de Odoo, y vive en [lib/compras/registrarElPedido.ts](../lib/compras/registrarElPedido.ts).
- **Volver de `EN_ESPERA` no la exige**, igual que no exige el proveedor ni el
  costo: volver de la espera es retomar donde estaba, y exigirle algo deja
  atrapado adentro al pedido que se frenó justamente porque le faltaba.
- **El modal se abre mucho menos de lo que parece.** Medido el 30/10/2026: de
  las **503 transiciones a PEDIDO** registradas, **5** tienen autor, y en los
  últimos 60 días fueron **299 y 1**. `fecha_pedido` está en null en los 2.220
  RI. El estado llega a PEDIDO por la **sincronización con la planilla**, casi
  siempre saltando `SIN_INICIAR → PEDIDO` de una — el mismo motivo por el que la
  orden de Odoo se mudó al importador el 02/10. Mientras mande la planilla, la
  mayoría de los pedidos va a seguir sin fecha estimada: esto la pide donde una
  persona la puede contestar, no en todos los casos. **Es el riesgo asumido y
  está decidido a pedido.**

### Y la orden de compra en Odoo se ofrece en el mismo modal

Ya se creaba sola al entrar a PEDIDO, **y en silencio**: el listado tiraba a la
basura el `orden_odoo` y el `aviso_odoo` que devuelve la ruta, así que ni el
número que contabilidad necesita ni el fallo llegaban a nadie — sólo se veían
entrando a la ficha de ese RI, y había **12 con `odoo_pendiente`**.

Ahora el modal lo dice, con un casillero **tildado por defecto** (que es lo que
el sistema venía haciendo). Lo nuevo no es crearla: es poder decir que no, y
enterarse de cómo salió. Sólo un `false` explícito la saltea — cualquier llamada
que no mande `crear_orden_odoo` la crea, como siempre. El casillero no aparece
si no hay credenciales de Odoo: ofrecer algo que no se va a hacer es peor que no
ofrecerlo.

Por eso cada requerimiento lleva **dos estados independientes**:

| Campo | Valores |
|---|---|
| `estado_aprobacion` | `PENDIENTE` · `EN_REVISION` · `APROBADA` · `DENEGADA` |
| `estado_compra` | `SIN_INICIAR` · `PARA_COMPRAR` · `EN_COMPARATIVA` · `PEDIDO` · `RECIBIDO` · `DENEGADO` |

Las hojas por área (`RI MANTENIMIENTO`, `RI ALMACÉN`, …) **no son entidades
distintas**: las 1764 filas cruzan todas contra el master, así que son vistas
filtradas. Acá son un filtro por área, no tablas separadas.

## Permisos

Los tres niveles del núcleo (`usuario_modulos.nivel`) se mapean así:

| Nivel | Puede |
|---|---|
| `lectura` | Consultar todo el circuito |
| `edicion` | Cargar comparativas y presupuestos, gestionar proveedor, costos y OC, asignar a quién le toca aprobar, y avanzar los estados del circuito |
| `admin` | Lo mismo, y además administrar el módulo: quiénes están en la lista de aprobadores |

Aprobar es más restrictivo que comprar a propósito: es una decisión sobre el
gasto, no una tarea operativa.

**Y es el único permiso donde ser administrador del sistema no alcanza.** La
planilla restringe la columna de aprobación del master a una lista de cuentas
(protección "APROBACIÓN DE GERENCIA"), y la app espeja esa misma lista: hace
falta el módulo Compras con nivel `admin`, sin atajos. Si un admin pudiera
aprobar sin estar en la lista, los dos lados dirían cosas distintas sobre quién
aprueba, justo en el control que más importa.

La lista vigente se ve en `/compras/configuracion`, para compararla con la de la
planilla. Las dos se mantienen a mano: no hay forma de leer los editores de una
protección de Google desde afuera de ella.

**Y quién lee esa lista no es un detalle: hasta el 27/11/2026 estuvo rota para
todos menos para los `admin_sistema`, en silencio.** Las tres listas de
Configuración —aprobadores de compra, aprobadores de OS y consultados— y el
desplegable «A quien le toca aprobarla» del diálogo «Comparativa lista» salen de
funciones que traen a la gente **embebiendo `usuarios(...)`** desde su tabla de
pertenencia. La tabla de pertenencia es abierta, pero `usuarios` está cerrada con
`usuarios_select_self` (migración 002): `using (id = auth.uid() or es_admin())`,
nunca ensanchada, y desde la `20260910091647` `es_admin()` es **sólo
`admin_sistema`**. O sea que a cualquier otro el embed le devolvía
`usuarios: null` en todas las filas menos la suya —**sin error**— y el `.filter()`
de cada función las descartaba como si esas personas no existieran.

Lo que eso producía, medido: **Facundo Ortiz, el encargado de compras, es
`encargado` y no `admin_sistema`**, así que al declarar una comparativa lista el
desplegable le ofrecía **una sola opción, él mismo**, y no podía asignarle la
compra ni a Maxi ni a Nico. En Configuración veía las tres listas con una sola
persona, y «sumar aprobador» le ofrecía un solo nombre. Nico y Bernardo son
`admin_sistema` y veían las cuatro: por eso pasó meses sin que nadie lo notara.
Lo reportó quien lo sufría, como un pedido de función —«que igualmente pueda
decidir si aprueba maxi o nico»— y no como un error, que es exactamente lo que
hace un fallo que no da error.

Hoy **las tres funciones leen con el cliente admin y ya no reciben un cliente**.
Dejarles el parámetro era dejar abierta la puerta por la que entró: quien escriba
la próxima pantalla pasaría la sesión, que es lo natural, y la lista volvería a
venir corta y callada. El permiso lo pone la pantalla. Vale notar que **las rutas
que agregan y sacan gente de esas listas ya usaban el cliente admin**: el agujero
estaba sólo en la lectura que las dibuja, que es el tipo de asimetría que no se
ve revisando una ruta sola.

**El alta es la excepción**: la puede hacer cualquier usuario activo del
sistema, tenga o no el módulo, desde `/mis-pedidos`. Son nueve áreas las que
piden materiales y exigirles un permiso convertiría a Compras en un cuello de
botella. Pedir no compromete nada; aprobar y comprar sí.

## Pantallas

| Ruta | Para qué |
|---|---|
| `/compras` | Indicadores, gasto por mes/área/empresa, principales proveedores |
| `/compras/requerimientos` | Listado completo con filtros, paginado en el servidor |
| `/compras/requerimientos/[id]` | Ficha: datos, aprobación, gestión de compra, **comparativa editable** e historial |
| `/compras/para-aprobar` | Bandeja de quien aprueba: lo suyo arriba, lo de otros abajo |
| `/compras/aprobaciones` | Cola por urgencia y antigüedad, con aprobación en tanda |
| `/compras/tablero` | Para comprar → En comparativa → Pedido |
| `/compras/presupuestos` | Cargar de una vez la respuesta de un proveedor: proveedor, fecha y planilla una vez, y después los renglones (ver `## Cargar la respuesta de un proveedor`) |
| `/compras/proveedores` | Padrón compartido con Mantenimiento, con volumen por proveedor |
| `/compras/ubicaciones` | Catálogo de "dónde se necesita", con detección de duplicados y fusión |
| `/compras/configuracion` | Estado de la sincronización con la planilla |
| `/mis-pedidos` | Fuera del módulo: cualquier usuario pide y sigue lo suyo |

**Aprobar no es un nivel: es estar en la lista** de `/compras/configuracion`.
Vale para las dos aprobaciones —la del requerimiento y la de la compra— y no
alcanza con ser administrador del módulo ni del sistema. Administrar es
configurar; aprobar es autorizar plata, y las hacen personas distintas.

Aprobar una compra pide las dos cosas: estar en la lista y ser la persona a la
que se le asignó.


## La comparativa

Los presupuestos se cargan en la ficha del RI, no en Google Sheets. El circuito
es el que sigue:

1. Compras **elige de la carpeta de Drive** la planilla de comparativa de ese
   artículo. Los nombres de los archivos son genéricos y no dicen a qué RI
   corresponden, así que lo elige la persona; el vínculo real es la columna A.
2. Compras **carga cada presupuesto** en un formulario con los campos de la
   planilla: proveedor, marca, unidad, precio unitario, cantidad, envío,
   descuento, IVA, hasta cuándo vale el precio, plazo de pago, condiciones,
   disponibilidad y comentario. Cada uno queda también como fila en la planilla.
3. Compras pasa el RI a **Para comprar** y designa a quién le toca.
4. Esa persona **aprueba la compra eligiendo un presupuesto**. Es un solo acto.
5. Al registrar el **Pedido**, el proveedor y los costos se bajan del
   presupuesto elegido en vez de tipearse otra vez.

**Cuántos presupuestos alcanza lo decide Compras.** No hay mínimo: hay casos de
proveedor único y casos urgentes donde exigir tres frena el pedido sin motivo. Lo
único que se exige para avanzar es que haya algo que mirar.

**El total suma el envío.** La fórmula de la planilla lo dejaba afuera, y eso
hace que dos presupuestos no sean comparables cuando uno cobra el flete y el otro
no. Lo calcula la base, en una columna generada, para que la cuenta viva en un
solo lugar:

```
total = unitario × cantidad × (1 − descuento) × (1 + IVA) + envío
```

**La comparativa se muestra de dos formas.** Mientras Compras la arma, una fila
por proveedor: el trabajo es administrar filas. Cuando le toca decidir a la
persona asignada, la comparación pasa a ser una matriz —atributos en filas, un
proveedor por columna, con la diferencia contra el más barato— porque ahí el
trabajo es comparar. En el teléfono esa vista se convierte en tarjetas apiladas.

**Al aprobarse la compra, la comparativa se congela.** Desde ahí es el respaldo
de por qué se eligió ese precio: no se agrega, no se edita y no se borra.

## Buscar entre las comparativas bajadas (26/11/2026)

`/compras/comparativas` es una pantalla de consulta: busca entre **todo lo que
se cotizó alguna vez** por producto, marca o número de RI, y por proveedor. Hasta
ahora eso sólo se podía mirar desde adentro de un pedido —entrando al RI 1340 se
ve lo que se cotizó para el RI 1340— y la pregunta al revés, «¿cuándo pedimos
esto antes y a cuánto nos lo cotizaron?», no tenía dónde hacerse.

Cuatro cosas que no se deducen del código:

**Se agrupa por artículo porque agrupar por pedido no mostraría nada.** Medido
el 26/11/2026 sobre las 1.078 cotizaciones importadas: están repartidas en 1.031
requerimientos y **1.002 de ésos tienen una sola cotización**. Sólo 29 pedidos
tienen dos o más, así que «la comparativa del pedido X» es casi siempre una fila
sola. Las mismas 1.078 caen en **840 artículos**, de los que **139 tienen dos o
más**: son los consumibles que se vuelven a pedir —correas, filtros, guantes—,
que es justo donde saber el precio anterior sirve para algo. El agrupador es
`clave_articulo` y no la descripción, que es lo que hace que «CORREA C-153» y
«Correa C 153» sean el mismo artículo.

**Cotizaciones y pedidos no son lo mismo, y la cabecera muestra los dos.** El
artículo más cotizado tiene **9 cotizaciones que son todas del RI 1865** —dos
proveedores compitiendo por una compra: eso es una comparativa— mientras que
«Filtro aceite motor» tiene 8 repartidas en pedidos de siete meses distintos, que
es historial. Son dos cosas y el total solo no las distingue: hay **139 artículos
con 2+ cotizaciones contra 119 con 2+ pedidos**, y los 20 de diferencia son
artículos pedidos una sola vez con varios presupuestos. Por eso el filtro «sólo
los pedidos más de una vez» mira **`pedidos` y no `veces`**: escrito al revés
—que fue como salió la primera versión— el filtro contradice su propia etiqueta.

**No reemplaza al histórico de la ficha del RI, y no es el mismo dato.**
`lib/compras/historicoDelArticulo.ts` mira `monto_conocido`, o sea **lo que la
compra terminó costando**, y se muestra adentro de un pedido para el artículo de
ese pedido. Esta pantalla mira lo que **se cotizó**, que incluye a los
proveedores a los que después no se les compró — que son justamente los que dejan
comparar. Los dos conviven a propósito.

**Un artículo cotizado en dos monedas no tiene rango de precio, y lo dice.** No
es un caso teórico: de los 840 artículos hay uno así —el de las 9 cotizaciones—,
porque entre las 1.078 hay una sola en dólares. Un mínimo que compara 1.000 pesos
con 1.000 dólares no está incompleto, está mal; es la misma regla que el embudo
del CRM, donde el monto no se convierte nunca. Y va el rango y no un promedio por
lo que ya dejó escrito `resumenDelHistorico`: un solo número se lee como una
promesa, y el precio de un consumible salta.

Se ejercita contra los datos reales con
`npx tsx scripts/probar-buscador-de-comparativas.mts`, que corre la misma
consulta y las mismas funciones que la pantalla. La pantalla en sí **no se abrió
en un navegador**: está detrás del login, como casi todo el sistema.

## Corregir un presupuesto ya cargado (30/11/2026)

Hasta el 30/11/2026 **un presupuesto cargado no se podía corregir**. El `PATCH`
de `compras/cotizaciones/[id]` existía, pero **ninguna pantalla lo llamaba** —la
tabla de la comparativa sólo ofrecía elegir y borrar—, no aceptaba ni el
proveedor ni la moneda, y terminaba avisando «la fila de la planilla no se
reescribió: si hace falta, corregila ahí». La única salida era borrar el
presupuesto y cargarlo de nuevo.

Lo pidió un caso real: el presupuesto de CP GOMA para el RI 2379 estaba cargado
en **pesos** y era en **dólares** —22,63 contra los 9,64 y 9,44 de los otros dos
del mismo pedido—, así que ganaba la comparativa por ser cien veces más barato
que el resto.

Ahora cada fila de la comparativa tiene **«Corregir»**, que abre **el mismo
formulario de carga, precargado**. Es el mismo a propósito: los campos, el total
que se calcula mientras se escribe y el alta de un proveedor que no está en la
lista son los mismos, y dos copias terminan con una que se queda atrás —es lo que
ya pasó con `comparativaCongelada`, que estaba escrita cinco veces y la copia
vieja mostraba un botón que la ruta rechazaba—.

Cuatro cosas que no se deducen del código:

- **La fila se ubica por el id y no por el número guardado.** `drive_fila`
  envejece —en estas planillas se insertan filas en el medio—, así que el número
  del día que se escribió puede estar señalando hoy el presupuesto de otro
  proveedor; reescribir ahí deja una fila coherente con los datos equivocados,
  que es lo que no se nota nunca. Hay filas así medidas: el `drive_fila` de tres
  cotizaciones apunta a celdas que tipeó una persona, sin `ID SISTEMA` ni N° de
  RI. Lo decide `dondeReescribir()` de
  [lib/compras/edicionDeCotizacion.ts](../lib/compras/edicionDeCotizacion.ts), y
  **si el id no aparece en ninguna fila no se escribe nada** y se dice por qué.
  De paso, cuando el id aparece en otra fila, el número guardado se corrige: sin
  eso, el borrado de ese presupuesto vaciaría la fila de otro.
- **Sólo se corrigen los presupuestos cargados acá** (`origen = 'app'`). Sobre
  una fila que vino de la planilla manda la planilla: la escribió una persona,
  con sus columnas y su criterio, y rearmarla entera con `filaParaPlanilla` le
  pisaría lo que el sistema no sabe leer. Por eso el botón no aparece en esas
  filas, y si alguien llama a la ruta igual, el cambio se guarda y se avisa que
  la próxima relectura lo va a perder.
- **`cotizacion` y `elegida` no se pueden corregir por ahí.** La primera es el
  dólar que se congela al elegir el presupuesto, y para entonces la comparativa
  ya está congelada; la segunda tiene su propia ruta, porque elegir **es**
  aprobar la compra y pide otros permisos.
- **Corregir no se puede sobre una comparativa congelada**, igual que cargar y
  que borrar. Desde que hay una compra decidida, la comparativa es el respaldo
  de por qué se eligió ese precio.

## Un número va a la celda como número (30/11/2026)

**Las 127 planillas de comparativa que se pudieron leer están en locale
`es_ES`, donde el punto separa los miles.** Las escrituras usan `USER_ENTERED`,
así que un `"14477.68"` mandado como texto no es un número válido ahí: Google lo
guarda **como texto**, y la fórmula del total —que multiplica esa celda—
devuelve `#VALUE!`.

Lo que lo volvió difícil de ver es que **depende del decimal, no de la fila**:
un `"290"` sin separador se parsea bien, así que el error aparecía sólo en
algunos presupuestos y parecía un problema de ese proveedor. Medido el
30/11/2026, de las filas que llevan `ID SISTEMA` —las que escribió el SdG—
**estaban rotas todas las que tenían decimales**.

Y conviene saber qué **no** es prueba de que esto anduviera: hay filas con
`drive_fila` apuntando a celdas que se ven bien y tienen el precio como número.
No son del sistema: no llevan `ID SISTEMA` ni número de RI, las tipeó una
persona —y lo que tipea una persona lo parsea Google con el locale de la
planilla, así que entra bien— y lo que está mal ahí es el `drive_fila` guardado,
que envejeció. Es la misma vejez que ya resuelve `ubicarLoDelSistema` al releer.

La regla ya estaba escrita en CLAUDE.md —«al escribir, nada va como texto… los
números como número»— y se cumplía para la fecha, que viaja como serial. Lo que
faltaba era el otro lado: `montoParaLaPlanilla` devolvía `String(...)`. Ahora
**el tipo es la defensa**: `filaParaPlanilla` devuelve `CeldaDeComparativa[]`
(`string | number`) y van como número el precio unitario, el envío, la cantidad,
el descuento, el IVA y el N° de RI.

Dos cosas que no se deducen del código:

- **El descuento y el IVA pasaron a ser la fracción** (`0.21`) y no `"21%"`. El
  string funcionaba, pero no sobrevive al decimal: el IVA del **10,5%** sale
  `"10.5%"`, con punto, y vuelve a ser texto. La celda está formateada como
  porcentaje —lo prueba que un 0,21 guardado se vea «21,00%»—, así que se sigue
  leyendo igual.
- **La cadena vacía sigue siendo cadena vacía**, y es lo único que no es número:
  es lo que deja la celda sin tocar cuando el dato no está, y lo que
  `filaParaPlanilla` mira para no escribir la fórmula del total sobre un
  presupuesto sin precio.

## Subir a la planilla lo que quedó sólo en el sistema (27/11/2026)

**Las dos rutas que cargan un presupuesto escriben sólo la fila que están
creando en ese momento.** Si justo entonces el pedido no tenía comparativa
vinculada, el presupuesto se guarda igual, el cartel lo dice —«no tiene una
comparativa vinculada, así que no se escribió en ninguna planilla»— y hasta el
27/11/2026 no volvía nadie por él: quedaba con `drive_fila` en null para
siempre.

**Vincular la planilla después tampoco lo subía, y eso es lo que no se deduce
leyendo el código.** Las dos puertas que vinculan —«Elegir comparativa de
Drive» en la ficha y el botón de `/compras/configuracion`— **leen** la planilla
hacia la base; ninguna empuja en la otra dirección. La única salida era borrar
el presupuesto y volver a cargarlo.

El caso no es raro, y por eso hay un botón y no una corrección a mano: **el
vínculo con la planilla suele llegar por la sincronización**, que lo lee del
hipervínculo escondido detrás del "LINK" del master, y eso puede pasar
**después** de que alguien cargó la respuesta del proveedor. Medido el
27/11/2026: de 13 presupuestos cargados por la app había uno así —el RI 2367,
CORREA B-58, con la planilla CORREAS ya vinculada—.

El botón **«Subir a la planilla (n)»** aparece en la ficha sólo si hay algo que
subir, y la cuenta sale de `loQueFaltaSubir()` de
[lib/compras/subirALaPlanilla.ts](../lib/compras/subirALaPlanilla.ts), la misma
función que usa la ruta: la pantalla no puede ofrecer algo distinto de lo que la
ruta va a hacer.

Tres cosas que no se deducen del código:

- **Sólo sube las de origen `app`.** Una `drive` nació de una fila de la
  planilla, así que escribirla sería devolverle a la planilla lo que ella misma
  dictó: un duplicado del presupuesto de otro proveedor, en la comparativa que
  después alguien usa para elegir a quién comprar. Si una `drive` tiene
  `drive_fila` nulo, lo que hay es un dato roto y subirla lo empeora.
- **Apretar de nuevo no duplica.** Antes de escribir nada, la ruta cruza los ids
  contra la columna `ID SISTEMA` con `ubicarLoDelSistema()` —el mismo cruce que
  hace la relectura—. Lo que ya aparece allá no se reescribe: se le anota el
  número de fila. Eso cubre los dos casos en que la fila existe y la base no lo
  sabe: el doble envío y la carga que escribió la fila pero no pudo guardar su
  número, que es un aviso que la ruta de carga ya contempla. Lo que **no** cubre
  son dos llamadas de verdad simultáneas, donde la segunda lee la planilla antes
  de que la primera escriba; la pantalla deshabilita el botón mientras corre,
  que es la misma defensa que tiene la carga desde la ficha.
- **Un presupuesto en dólares sin cotización no se escribe.** La planilla es toda
  en pesos: un unitario en dólares escrito tal cual se suma con los que están en
  pesos y el más barato pasa a ser el que está en otra moneda. Acá la regla sirve
  para **no escribir la fila entera**, y no sólo para dejar el precio vacío como
  hace `filaParaPlanilla`: una fila sin precio en una comparativa parece un
  presupuesto que el proveedor no coticó.

Como las dos rutas de carga, es `pantalla` en `revisar-exportaciones`:
`compras_cotizaciones` no tiene columna de pendiente —el `sheets_pendiente` del
pedido es del master—, así que un fallo de Google vuelve en el cuerpo, sin
traducir. La diferencia con las otras dos es que acá **reintentar es el camino
previsto**, y el botón sigue ahí mientras quede algo sin subir.

## Cargar la respuesta de un proveedor (26/11/2026)

[Spec](superpowers/specs/2026-11-26-compras-carga-de-presupuestos-design.md) ·
[plan](superpowers/plans/2026-11-26-compras-carga-de-presupuestos.md). Vive en
`app/(app)/compras/presupuestos`, `app/api/compras/presupuestos` y
`lib/compras/` (`cargaDePresupuestos.ts`, `numeroDeCampo.ts`, `ecoDelSistema.ts`,
`bloqueDeFilas.ts`).

Es el primer paso de «que el sistema mande y las planillas se usen menos», y
parte de un número: de **1.077** presupuestos, **1.069** entraron leyendo la
planilla y **8** se cargaron en el SdG; en octubre y noviembre el SdG tocó la
comparativa **dos veces**, y en toda su historia hubo **una sola** cotización
marcada como elegida. Del otro lado hay **200 planillas** en Drive y tres se
editaron el mismo día. **No es que la comparativa no se use: el SdG no estaba en
el camino.** Ahora se carga acá y la planilla recibe una copia de respaldo.

Lo que no se deduce del código:

- **La unidad de trabajo no es un pedido.** Medido sobre 224 respuestas de
  proveedor, el **29%** cubre más de un pedido (máximo **7**) y sólo el **4%**
  cruza más de un artículo. Por eso la pantalla elige proveedor, fecha y
  planilla **una vez** y después suma renglones, cada uno con su pedido, en vez
  de colgar de un pedido como la carga de la ficha, que sigue existiendo.
- **La columna del id va por nombre y nunca por letra.** Las comparativas miden
  **16, 19 y 20** columnas, y `REPUESTOS MÁQUINAS` ya usa la **T** para `EQUIPO`
  con datos adentro («Doosan 300»): fijar la letra habría pisado el equipo de
  alguien, y escribir fuera del ancho real hace que Google rechace **la
  escritura entera**, no la celda.
- **La relectura dejó de borrar lo que cargó el sistema.** El «Volver a traer»
  borraba por número de fila sin mirar el origen, a propósito (el RI 1865 está
  en el comentario). Con la columna de id esa defensa se da vuelta: borraría la
  fila y después saltearía su eco, y el presupuesto desaparecería del sistema
  quedando sólo en la planilla. Ahora el borrado lleva `.neq("origen", "app")`.
- **Una fila sin id se reconoce por su número de fila, y eso es transición.**
  Es la única forma de reconocer las **8** filas escritas antes de que la
  columna existiera. Se borra el día que esas 8 tengan id. **Y alcanza sólo a
  ésas**: la cláusula vale para las `'app'` cuyo id **no** aparece escrito en la
  planilla, nunca para todas. Con todas adentro, una fila 150 que hoy es un
  presupuesto tipeado a mano del mismo pedido —porque alguien insertó filas
  arriba— se salteaba como si fuera eco propio, y ese presupuesto **no entraba
  nunca al sistema sin que nada lo dijera**. Lo decide `ubicarLoDelSistema()`.
- **Un `drive_fila` guardado envejece, y la relectura es donde se corrige.**
  Antes de esto, cada «Volver a traer» borraba la fila `'app'` y la reinsertaba,
  así que su número se re-sincronizaba solo. Ahora la cotización sobrevive **con
  el número que tenía el día que se escribió**, y en estas planillas se insertan
  filas en el medio. **El id es para reconocer y la fila para volver a tocar**, y
  un número viejo hace que el `DELETE` vacíe la fila de otro: ese presupuesto
  queda en blanco en la planilla y, como en la base sigue siendo `'drive'` con su
  `drive_fila`, la próxima relectura lo borra y no lo re-importa — desaparece de
  los dos lados. Por eso **la fila que trae un id conocido dice dónde está esa
  cotización hoy** y las dos relecturas corrigen ahí el número. Si esa corrección
  falla no se avisa en pantalla: no hay nada que la persona pueda hacer, y la
  próxima relectura lo reintenta.
- **Qué le pasa al id cuando se borra un presupuesto.** El `DELETE` vacía la
  fila, y eso incluye la celda del id, porque el ancho sale de
  `anchoDeLaFilaEscrita()` —el mismo con el que se escribió— y no de
  `COLUMNAS_COMPARATIVA.length`. **Esa distinción no es cosmética**: con las 19
  fijas, el uuid sobrevivía solo en una fila por lo demás vacía en las planillas
  de 19 y 20 columnas —donde `ID SISTEMA` cae en el índice 19 o 20— y sí se
  limpiaba en las de 16, o sea que el borrado terminaba dependiendo del ancho de
  la planilla, que es justo lo que ubicar la columna por nombre existe para
  evitar. Y la asimetría que queda escrita a propósito: si una fila quedara con
  el id de una cotización ya borrada, el sistema no la reconocería como eco —el
  id dejó de estar en la base— y **el presupuesto volvería a entrar como
  `'drive'`**, con los datos de la planilla y sin su marca de elegida. Es
  coherente con «sobre lo que está en la planilla manda la planilla», pero hay
  que saberlo antes de vaciar una fila a mano.
- **La planilla ya no le gana a una corrección del sistema, y eso es nuevo.**
  Con la fila `'app'` viva para siempre y salteada en la relectura, **una
  corrección tipeada en la planilla sobre una fila del sistema no llega nunca al
  SdG**. Es coherente con «el sistema manda», y es lo que esta rama vino a hacer,
  pero durante la transición se sigue cargando en Sheets y Compras va a corregir
  ahí por costumbre. El `PATCH` de un presupuesto ya avisa la mitad simétrica
  —«la fila de la planilla no se reescribió»—; ésta es la otra, y no tiene
  cartel: el cambio simplemente se queda en la planilla. Si hay que corregir un
  presupuesto que cargó el sistema, se corrige **en el sistema**.
- **La FECHA de la planilla es la de la respuesta, no la del pedido**: de 323
  filas comparables, el **74%** difiere, mediana **+3 días**, y 233 de 238
  son posteriores. Eso destapó que la carga por pedido venía escribiendo ahí la
  fecha equivocada, y obligó a la columna `fecha_respuesta` (migración
  `20261126135912`, aplicada). Si la cotización no la trae, va la de hoy: nunca
  la del pedido y nunca una celda vacía.
- **La ruta no es idempotente, y se defiende por dos lados.**
  `unique(requerimiento_id, proveedor_id)` ya no existe —la migración 026 lo sacó
  a propósito, porque el mismo proveedor puede cotizar dos marcas para el mismo
  pedido y hay **7 pares repetidos** en la base—, así que un segundo envío
  inserta todo de nuevo y reescribe las filas. La **pantalla** apaga el botón
  mientras el POST está en vuelo y no lo rehabilita tras un 201; ante un corte de
  red o un 502 no se sabe si el servidor guardó, así que queda apagado y hay que
  mirar la ficha de cada pedido. Lo que la pantalla **no** puede cubrir son **dos
  pestañas** —o la misma carga en el teléfono y en la computadora— y el «Ya los
  revisé» apretado sobre un 502 que sí había guardado: eso lo frena la **ruta**,
  con un **409** cuando un renglón es idéntico en
  `(pedido, proveedor, precio unitario, fecha de respuesta)` a uno insertado hace
  menos de dos minutos (`renglonesYaCargados`). **No es un `unique` y no toca el
  caso legítimo**: dos marcas tienen precios distintos. Si la consulta del freno
  falla no se frena nada — no se rechaza una carga por no poder comprobar que no
  es un duplicado.
- **El costo contra la cuota de Google se cuenta por planilla, y no es «1
  lectura + 1 escritura».** Son **3 o 4 lecturas y de 1 a 3 escrituras** por
  planilla: `leerComparativa` gasta dos (cabecera y valores), `asegurarColumnas`
  una más —siempre, aunque no tenga nada que ensanchar—, y `agregarFilas` la
  columna A y el bloque; las escrituras de más son el encabezado `ID SISTEMA` y
  el ensanchado de la hoja, sólo la primera vez. El número importa porque se
  razona contra las **60 lecturas por minuto** que comparten los siete módulos.
  Lo que sí se cumple es que **nada de eso es por renglón**: siete renglones en
  una planilla cuestan lo mismo que uno.
- **El desplegable de planillas se pagina, y eso ya hacía falta.** La carpeta
  tenía **200 planillas** el 26/11/2026 y `listarComparativas()` pedía 200: ya
  estábamos en el tope. La 201 habría empujado a otra afuera y **el único síntoma
  es que no aparece** — quien la busca elige «Sin elegir», el presupuesto se
  guarda sin respaldo, y el aviso dice «no tiene comparativa vinculada», que
  manda a mirar el pedido cuando el problema estaba en la lista. Se sigue
  `nextPageToken`, que viene en la misma respuesta siempre que esté nombrado en
  `fields`.
- **Si Drive falla, lo cargado queda** y el fallo se dice en pantalla nombrando
  la planilla y los pedidos. No hay cola porque el libro de comparativa no tiene
  columna de pendiente: `compras_cotizaciones` no la tiene y el
  `sheets_pendiente` del pedido es del master. Por eso la ruta está declarada
  `pantalla` en `revisar-exportaciones`. El avance de estado al master sí va por
  cola y anota su pendiente **antes** del `after()`, para cubrir también el
  corte por `maxDuration`.
- **El pedido sin comparativa vinculada ahora avisa.** Antes el `if` no tenía
  `else` y se pasaba en silencio: son **63 de los 102** pedidos candidatos.
  Cargar un presupuesto le vincula la planilla.
- **El parseo de números decide plata** y por eso vive en
  `lib/compras/numeroDeCampo.ts`, con tests. Con los dos separadores, el decimal
  es el que está más a la derecha (`"12.500,50"` → 12500,5 y `"1,234.56"` →
  1234,56). **Trampa viva: `PresupuestoForm.tsx` todavía tiene su propio `num()`
  copiado, y ahí `"12.500"` da 12,5, mil veces menor y en silencio.** No se tocó
  porque es una pantalla en uso diario y la decisión es del usuario.
- **«Vacío» y «no se pudo leer» no son lo mismo, y confundirlos elegía
  proveedor.** La pantalla mandaba `(num(campo) ?? 0) / 100` para IVA y
  descuento: alguien que tipea `"21%"` en un campo rotulado «IVA %» cargaba
  **IVA 0**, la fórmula de la planilla daba un total **21% más bajo** que el de
  los otros proveedores, y en una comparativa donde gana el más barato eso
  decide la compra. Lo mismo perdía entero un `"1.500 $"` en envío y un
  `"cuatro"` en cantidad. Ahora `numerosDelRenglon()` separa las dos cosas: **un
  campo vacío sigue valiendo 0** en IVA y descuento —y `null` en precio,
  cantidad y envío, porque una celda sin cantidad no es una cantidad de cero—, y
  **un texto que no se pudo leer se rechaza y se nombra** antes de mandar nada,
  con el renglón y el campo. Es la misma vara que la ruta ya aplicaba al precio
  unitario, un piso más arriba.

**Los 8 presupuestos viejos se dejan como están: no se les escribe el id.**
Medido contra producción **el 26/11/2026** —la fecha importa, porque es un
número que alguien invalida el día que les escriba los ids—, los 8 tienen
`drive_fila` y ninguno está elegido, así
que la cláusula de transición ya los reconoce y no se duplican ni se borran.
Escribirles el id pediría escribir en 8 planillas de producción, que es una
acción de otro peso que una limpieza. **Queda una pregunta sobre el dato, no
sobre el código, para el usuario:** dos de esos ocho son del **mismo pedido y la
misma fila** (RI `0622980c`, fila 19), o sea una fila de planilla con dos
cotizaciones en la base. Antes la relectura borraba las dos y volvía una;
ahora sobreviven las dos y la fila se saltea, así que ese pedido pasa de **1
presupuesto a 2**.

## Pasar varios pedidos a comparativa de una vez (27/11/2026)

En el listado de `/compras/requerimientos` cada pedido que puede arrancar la
comparativa lleva una casilla; con uno o más elegidos aparece una barra con
**Pasar a comparativa**. Existe porque el circuito deja los pedidos aprobados
en `SIN_INICIAR` hasta que alguien los pone a juntar presupuestos, y eso se
hacía de a uno: medido el 27/11/2026 hay **62 pedidos aprobados esperando
ahí**, el más viejo del 20/08, o sea 62 idas y vueltas a la ficha.

Cuatro cosas que no se deducen del código:

**La planilla no se escribe entera en esa llamada, y no es una omisión.**
`reintentarPendientes` —el reintento que ya existía— hace **cinco pedidos por
corrida** y espera un segundo entre cada uno, porque «la cuota es por minuto y
ocho escrituras seguidas por cada uno la agotan en ráfaga». Un pedido que pasa
a comparativa se lleva la aprobación y las dos columnas a mano del master más
las de compra en la hoja de su área: del orden de media docena de escrituras,
que por sesenta pedidos son cientos. Así que el orden es **cola primero,
escritura después**: se guarda el estado de todos en un `update`, se les deja
`sheets_pendiente` puesto **antes** de tocar Google, y recién ahí se exportan
los que entren en el presupuesto de tiempo —cada exportación que sale bien
borra su propio pendiente—. Al revés, un corte dejaría pedidos cambiados en la
base, sin escribir en la planilla y sin nadie anotado para reintentarlo. Lo que
queda en la cola lo drena el cron de `compras-sync`, que corre cada diez
minutos y toma cinco por vez.

**Pasar un pedido a comparativa lo saca de la mano de la planilla, para
siempre.** El trigger de `editado_en_app` marca el pedido en cuanto cambia
`estado_compra`, y desde ahí la importación deja de pisarlo. De los 62, **60
todavía no estaban marcados**. No es una consecuencia nueva —avanzarlos uno por
uno hace lo mismo— pero de a sesenta es un solo paso grande, y por eso el
cartel de confirmación lo dice antes y no después.

**El historial se firma por tres condiciones y no por `usuario_id is null`.**
El `PATCH` de un pedido suelto le pone autor a la fila del trigger filtrando
por el RI y por «sin autor», y acá parecía natural cambiar el `eq` por un `in`.
No lo es: **4.032 de las 4.180 filas del historial no tienen autor** —las
escribe la sincronización de la planilla—, así que un `in` sobre 62 pedidos no
toca la fila recién creada sino toda su historia anterior. Medido: serían **57
filas viejas** firmadas con ese nombre y con la nota de la tanda, y **56 de
ellas son cambios de `estado_aprobacion`**, o sea justo el registro de quién
aprobó cada pedido. Por eso el `update` pide el campo, el valor nuevo y haber
nacido después de que la tanda empezara.

**Lo que no puede pasar no muestra casilla.** La regla vive en un solo lugar
—`motivoPorElQueNoPasa()` de
[lib/compras/pasarAComparativa.ts](../lib/compras/pasarAComparativa.ts)— y la
usan la tabla, la tarjeta del teléfono y el servidor, para que la casilla no
aparezca sobre algo que después va a ser rechazado. Son cuatro motivos
distintos y los cuatro existen en los datos de hoy: 89 sin aprobar (ahí entran
los **27 denegados** que siguen en `SIN_INICIAR`, filas viejas de antes de que
denegar pusiera `estado_compra: "DENEGADO"` — una selección de «todos» no los
revive), 33 ya en comparativa, **20 en espera** —que están frenados a propósito
y salen por su propia puerta, la que guarda `etapa_previa`— y 2.178 más
adelante en el circuito.

Se ejercita contra los datos reales, sin escribir nada, con
`npx tsx scripts/probar-pase-a-comparativa.mts`.

## El sistema sugiere qué comparativa enlazar (27/11/2026)

Al abrir «Elegir comparativa» en la ficha de un pedido, arriba de la carpeta
aparecen **hasta tres planillas sugeridas**, cada una con el motivo, y abajo
la carpeta entera como antes.

Hasta esta fecha el componente decía en su propio docstring que esto «no se
puede adivinar: lo elige la persona». Con **1.717 pedidos ya enlazados a mano**
eso se podía medir en vez de suponer, y medido resultó ser mitad cierto: no se
puede adivinar siempre, pero sí se puede sugerir. Simulando hacia adelante
—cada pedido adivinado usando sólo los que lo precedieron— la primera
sugerencia acierta el **76,4%** y la correcta está entre las tres el **87,7%**.

Cinco cosas que no se deducen del código:

**Sugiere y no elige, y la cuenta es la de siempre.** Una de cada cuatro veces
la primera no es la buena, y enlazar la planilla equivocada **importa a este
pedido los presupuestos de otro** — un error que no se nota hasta que alguien
mira la comparativa y no reconoce ninguna fila. Es la misma decisión que ya
había tomado `historicoDelArticulo` al no marcar nada solo: «un aviso que se
equivoca una de cada cinco veces enseña a ignorar los avisos».

**Hay dos clases de sugerencia y la pantalla las distingue.** La fuerte —el
mismo artículo ya se enlazó antes— acierta el **95,9%**, pero sólo puede
contestar en el **23,2%** de los pedidos, porque la mayoría son de un artículo
que nunca se pidió. Lleva un ✓ y dice cuántos pedidos iguales fueron a esa
planilla. Sin esa marca pesaría igual que una del 68% y dejaría de servir para
ahorrarse la revisión.

**La señal del nombre del archivo es la única que puede contestar por una
planilla que nunca se usó**, y eso importa más de lo que parece: el **12,8%**
de los enlaces estrenan un archivo, y ése es el techo duro de cualquier método
que sólo mire el pasado. En esos 175 estrenos el nombre solo acierta el
**68,6%**, porque las planillas se llaman como el artículo en plural —CORREAS,
MECHAS, CAÑOS, FICHAS, MANGUERAS, RODAMIENTOS—. Por eso el comparador unifica
singular y plural, y por eso la regla elegida saca «ES» y si no la «S»: está
medida contra la de sacar sólo la «S» —**73,3% contra 70,7%**— y los
TERMINALES pesan más que los CABLES, que es lo que esa regla rompe.

**El área del pedido se probó y se descartó**: acierta el 18,5%, peor que
tirar una moneda entre dos, y sumarla no movía el total.

**No hay nada que entrenar ni que mantener.** Lo que «aprende» es el historial
de `comparativa_drive_id`, que ya se escribía: no hay tabla nueva, no hay
migración y no hay modelo. Cada enlace que una persona hace mejora la
sugerencia siguiente, y un artículo enlazado dos veces a la misma planilla pasa
a la señal del 95,9%. Una corrección también se aplica sola: si alguien enlaza
distinto, el próximo pedido igual sigue al nuevo.

Dos detalles que se ven sólo mirando los datos de verdad: **sólo se sugiere lo
que está hoy en la carpeta** —7 de los 228 archivos del historial ya no están
en Drive, y ofrecerlos sería mandar a un callejón—, y **si las sugerencias
fallan la pantalla queda como estaba**: la ruta las envuelve en un `try` y
devuelve la carpeta igual, porque no poder sugerir no es motivo para no poder
elegir.

Se mide con `npx tsx scripts/medir-sugerencia-de-comparativa.mts`, que corre la
misma función contra los enlaces reales sin escribir nada.

## El semáforo de pedidos y el reclamo (12/11/2026)

`/mis-pedidos` pinta de verde, amarillo o rojo los pedidos que **esperan a
Compras**, y en los amarillos y rojos del área propia ofrece **«Reclamar»**:
abre el hilo de mensajes de ese RI con la pregunta redactada y los gestores de
Compras marcados. El diseño está en
[el spec](superpowers/specs/2026-11-12-compras-semaforo-y-reclamo-design.md) y
[el plan](superpowers/plans/2026-11-12-compras-semaforo-y-reclamo.md).

Seis cosas que no se deducen del código:

- **Los cortes son 30 y 90 días, y salieron de medir.** Con 10/30 quedaban 50
  de 106 en rojo y Mantenimiento abría la pantalla con 33 reclamos posibles;
  con 30/90 abre con 11. **El rojo tiene que costar poco de atender o deja de
  significar algo** — que es exactamente lo que ya le pasó a la prioridad de
  este módulo, con el 42% de los abiertos marcados `URGENTE`.
- **`EN_ESPERA` queda afuera del conjunto reclamable**, y es lo que evita que
  esto se muera en la primera semana: **9 de los 10 pedidos más viejos estaban
  ahí**, frenados a propósito. Sin excluirlos, lo primero que ve el área arriba
  de todo son pedidos que alguien congeló, y el primer reclamo se contesta con
  «ése está en espera».
- **El eje es la fecha de requerimiento y no la de necesidad.** La segunda está
  cargada en 539 de 540, pero el **91% ya está vencido** y el margen mediano
  entre pedir y necesitar es de **4 días**: la gente escribe «lo necesito ya»,
  así que esa fecha no ordena nada.
- **El destinatario sale del grant explícito de `usuario_modulos`, nunca de
  `nivelEnModulo()`.** Esa función le devuelve `admin` a todo `admin_sistema`
  sin mirar el grant: por ahí entraría una quinta persona que en Compras tiene
  `lectura` explícita. Es el mismo error que ya se pagó con
  `compras-por-aprobar`, que le llegaba a 6 personas de las cuales 3 no podían
  aprobar. Hoy los cuatro del grant coinciden con `compras_aprobadores`, pero
  son dos listas distintas por definición y pueden divergir.
- **El orden por defecto no cambia; al filtrar por un color, sí.** Medido para
  Mantenimiento —1.125 pedidos, 23 páginas— los 11 rojos caían en las páginas
  5, 6, 7, 11, 12 y 15 y **la página 1 no tenía un solo punto de color**: con
  el orden de siempre el semáforo era invisible. Y el orden sin filtro se deja
  porque esta pantalla también sirve para buscar si alguien ya pidió lo mismo,
  y eso se navega por número.
- **Hay 5 pedidos que esperan a un aprobador y no a Compras** (`estado_aprobacion
  = PENDIENTE`). Hoy no se nota porque las dos listas coinciden; el día que
  dejen de coincidir, esos reclaman a quien no decide.

Y una decisión de palabras que es una decisión de datos: el renglón dice
**«último mensaje»** y no «reclamado». El hilo guarda cualquier conversación
sobre el pedido, y el dato no sabe cuál fue un reclamo.

## Filtrar por estado y el reporte de lo trabado (01/12/2026)

A la franja del semáforo de `/mis-pedidos` se le sumó una segunda fila de chips
con **los cuatro estados que esperan a Compras** —sin iniciar, en comparativa,
para comprar y compra aprobada— y un enlace que baja un `.xlsx` de dos hojas
con el recorte que está en pantalla. El diseño está en
[el spec](superpowers/specs/2026-12-01-compras-filtro-por-estado-y-reporte-de-trabados-design.md)
y [el plan](superpowers/plans/2026-12-01-compras-filtro-por-estado-y-reporte-de-trabados.md).

Lo que agrega no es el filtro sino **el cruce**. La franja de arriba dice hace
cuánto que un pedido espera y la de abajo dice en qué quedó trabado, y son dos
preguntas distintas: un pedido que lleva 90 días sin empezarse y uno que lleva
90 días en comparativa tienen causas distintas y se destraban distinto. Medido
el 01/12/2026 sobre los 127 que esperan a Compras: **88 verdes, 10 amarillos y
29 rojos** por un lado; **14 sin iniciar, 82 en comparativa, 8 para comprar y
23 con la compra aprobada** por el otro. Las dos sumas dan 127, y eso es el
control: si alguna vez no dan iguales, el filtro se escribió dos veces.

Tres cosas que no se deducen del código:

- **El conjunto lleva siempre el `neq("estado_aprobacion", "DENEGADA")`, también
  cuando se eligió un estado.** Un pedido que gerencia denegó no espera a
  Compras aunque su `estado_compra` siga diciendo `SIN_INICIAR` — nadie vuelve
  a tocarlo, así que la columna se queda como estaba. Medido: sin ese descarte,
  el chip de «Sin iniciar» cuenta **41** donde la franja de color cuenta **14**,
  y las dos filas de chips dejan de sumar lo mismo en la misma pantalla.
- **Cada fila de chips cuenta sin aplicarse a sí misma.** Con «En comparativa»
  puesto, los tres de color dicen cuántos de **esos** son viejos; con «más de 90
  días» puesto, los cuatro de estado dicen en qué andan **esos** rojos. Si cada
  grupo se contara a sí mismo, el chip activo diría su propio total y los otros
  tres dirían cero, que no le sirve a nadie para decidir el próximo clic. De ahí
  que `conLoQueEspera` y `conColor` sean dos funciones y no una: la vieja ponía
  el conjunto y el rango de fechas juntos, y así no se pueden aplicar por
  separado.
- **El reporte no excluye los pedidos que ya llegaron al pañol, y eso es a
  propósito.** La pantalla sabe cuáles entraron —`llegadasPorRequerimiento`, que
  el 24/11/2026 encontró 161 RI con mercadería recibida y el estado sin
  decirlo—, así que sacarlos del Excel era posible. No se hace porque **un
  archivo que no suma lo mismo que los chips es peor que una columna que falta**:
  quien baja 127 y abre 112 filas no tiene cómo saber qué pasó con las otras 15.
  Hoy, además, el caso no existe: de los 127 trabados, **0 llegaron al pañol**.

Y dos decisiones de la pantalla que se ven raras y están bien:

- **El estado no se suelta al cambiar de alcance o de búsqueda, y el color sí.**
  Un color es una propiedad del conjunto —«los 15 más viejos de mi área»— y al
  cambiar de conjunto queda viejo; «en comparativa» es una propiedad del pedido
  y quiere decir lo mismo en mi área, en todas y con otra búsqueda. Soltarlo
  obligaría a volver a elegirlo en cada búsqueda.
- **El número del botón de descarga, con un estado elegido, es el de ese chip y
  no la suma de los cuatro.** Los otros tres cuentan lo que quedaría si se
  cambiara de estado, no lo que está en pantalla: sumarlos pondría 127 en un
  botón que baja 82 filas.

## Para qué OT se pidió un RI

Un RI puede recordar de qué orden de trabajo nació (`ot_id`) y de qué renglón de
repuesto (`ot_repuesto_id`), y la ficha lo dice arriba de «Entró al pañol».
Tres cosas que no se deducen del código:

- **Recordar el origen no dice que el repuesto se haya aplicado.** Eso es otra
  pregunta (la mitad B de la trazabilidad); esta línea sólo cuenta de dónde vino
  el pedido.
- **La planilla no trae nunca esas dos columnas**, así que la fusión las
  conserva y `fusionDeLaPlanilla` no tiene rama de planilla para ellas: no es un
  olvido. Sacarles la protección haría que la sincronización las borre.
- **La OT se lee con el cliente admin** porque `ordenes_trabajo` está cerrada
  con `mant_puede_ver()`; lo ve cualquiera que abra la ficha, que es la
  procedencia de su propio pedido. Si la orden se borró (`on delete set null`)
  la línea no se dibuja.

## Dar de alta un proveedor desde el presupuesto (24/11/2026)

### De qué empresa es el proveedor (24/11/2026)

En Odoo funcionan **dos perfiles** —POLCECAL es la `res.company` 1 y POLYSAN la
2— y en el SdG el padrón de proveedores es **uno solo**, compartido por los
catorce módulos. Esa unificación no se toca: lo que faltaba no era partir el
padrón, era que cada proveedor dijera con cuál de las dos trabaja. Hasta esta
fecha eso **no existía como dato** y lo decidía el pedido que estuviera
cotizando, que es otra cosa: el pedido dice quién paga **esa** compra.

Vive en dos columnas de `proveedores` —`empresa_id` y `trabaja_con_ambas`—,
excluyentes por el check `proveedores_empresa_o_ambas`. Se elige en el alta
(arranca en lo que dice el pedido y se puede cambiar) y se corrige después en
`/compras/proveedores`, que además filtra por empresa.

Cuatro cosas que no se deducen del código:

- **Son dos columnas y no un enum de tres valores**, para que sea la misma
  forma que `compras_requerimientos` (`empresa_id` + `paga_ambas`) y la
  traducción a company_ids de Odoo la haga **una sola función** en vez de dos
  que se parecen. Un enum `('POLCECAL','POLYSAN','AMBAS')` habría metido los
  nombres de las empresas dentro de un check constraint, que es justo lo que
  `empresas.odoo_company_id` existe para evitar.
- **Null quiere decir «no se sabe» y no rompe nada**: quien lo lea cae en el
  comportamiento anterior, deducir la empresa del pedido. Por eso la columna
  pudo nacer con 393 de las 484 filas vacías.
- **El backfill escribió sólo lo probado.** De los 130 proveedores con enlace
  en `proveedores_odoo`, **91 lo tienen en las dos empresas**: que exista un
  `res.partner` suyo en los dos perfiles prueba que las dos le compraron, así
  que ésos quedaron en `trabaja_con_ambas`. Los otros 39 —24 sólo en POLCECAL
  y 15 sólo en POLYSAN— **quedaron en null a propósito**: un enlace en una
  empresa prueba que ésa le compró, no que la otra no pueda, y escribir «sólo
  POLCECAL» ahí es enlazar al que se le parece.
- **Pedir una empresa en el filtro trae también a los de las dos**, porque el
  que le vende a las dos le vende a ésa. Lo que no entra es el que no lo
  declaró, que tiene su propia opción —«Sin declarar»—, y que es la lista que
  hay que mirar para completarlos.

La precedencia al buscar en Odoo está en `destinoDelAlta()`: manda lo que la
persona eligió, después lo que dice el pedido, y sin pedido se miran las dos
—enlazar no escribe nada allá—. Con un pedido que existe pero no dice empresa
ni AMBAS (17 de 1.024) **no** se miran las dos: se avisa, porque que el pedido
no conteste no es lo mismo que no tener pedido.


Cargando un presupuesto, el proveedor que no está en la lista se da de alta ahí
mismo, con el botón **Nuevo** al lado del selector. No es una comodidad de
pantalla: es el primer eslabón de la cadena «cargo la cotización y, si avanza,
le genero la orden de compra», que se cortaba en el último.

**El CUIT es obligatorio acá y no en `/compras/proveedores`.** No es una
inconsistencia: este camino existe para llegar a una orden de compra y aquél
no. Medido el 23/11/2026, de los 45 proveedores cotizados en 180 días que no
pueden llegar a una orden, **40 no tienen CUIT** — y sin CUIT no se puede ni
buscar si el proveedor ya está en Odoo ni crearlo sin arriesgar un duplicado en
la contabilidad. En la pantalla de administración sigue siendo opcional, porque
ahí se cargan también contratistas que nunca van a tener una orden en Odoo.

Seis cosas que no se deducen del código:

- **El alta lee Odoo y no le escribe.** Busca el `res.partner` por CUIT y lo
  enlaza si ya está; si no está, no crea nada y lo dice. **El partner nuevo se
  crea al generar la orden**, que es cuando hay una compra de verdad detrás y
  la empresa ya la decidió el RI. Crear al dar de alta habría puesto en la
  contabilidad proveedores de presupuestos que no prosperan, y el 40% de los RI
  son AMBAS, o sea dos partners por alta.
- **Elegir entre varios candidatos es `elegirPartnerDelEmisor()`**, la de
  Facturación, y **no elegir es un desenlace válido**. Sabe que un `parent_id`
  puesto es un contacto hijo —una dirección de entrega, no el proveedor—, que
  hay que ver los archivados para poder decir «está archivado» en vez de «no
  existe», y que con un empate real decide una persona. Copiar
  `cruzarProveedores()` en su lugar enlazaría en silencio a una dirección de
  entrega.
- **La búsqueda por CUIT tolera los guiones.** De 1.639 partners con `vat` en
  Odoo, 1.636 son dígitos puros y **dos tienen guiones**. Un `["vat","in",…]`
  no los encuentra, la pantalla diría «no está en Odoo» y la orden crearía el
  partner que ya existía — que no se borra una vez que tiene documentos.
- **`supplier_rank: 1` al crear no es cosmético.** El cruce masivo de
  `/api/odoo/proveedores/enlazar` busca `[["supplier_rank", ">", 0]]`: sin eso
  el partner recién creado queda invisible para el cruce y volvería a aparecer
  como «no está en Odoo» aunque esté.
- **`/api/compras/proveedores/con-odoo` escribe `proveedores_odoo`, que es una
  tabla de `admin`.** Es un ensanche deliberado y acotado: lo que se habilita
  no es «enlazar» sino «enlazar cuando el CUIT no deja lugar a dudas». El
  enlace se deriva del CUIT tipeado y lo frenan tres cosas —el CUIT repetido en
  el padrón, el empate que no se resuelve, y el partner que ya es de otro
  proveedor del SdG, que llega como un 23505 del `unique (empresa_id,
  odoo_partner_id)` y se traduce a «puede ser el mismo cargado dos veces»—.
- **Esto no destraba a los 40 que ya están en la lista sin CUIT.** El modal es
  para el proveedor que **no está**; los que el importador de la comparativa
  creó con el nombre y nada más se completan en `/compras/proveedores`. Lo
  único que ganan es que el cartel del ensayo pase a decir la verdad: que falta
  el CUIT, no el enlace.

No hizo falta ninguna migración. El diseño está en
[el spec](superpowers/specs/2026-11-23-compras-alta-de-proveedor-desde-el-presupuesto-design.md)
y el plan en
[el plan](superpowers/plans/2026-11-24-compras-alta-de-proveedor-desde-el-presupuesto.md),
con la lista de lo que **sólo se puede comprobar en la primera corrida real** —
el Odoo de local es staging y está congelado desde el 11/09/2026—. La primera
prueba va con un RI de **una sola empresa**, no con uno de AMBAS: si algo sale
mal, hay un partner que archivar y no dos.

## El CUIT que falta se avisa al elegir al proveedor (26/11/2026)

El circuito ya frenaba por esto: `armarOrdenes()` devuelve `sin cuit` y el
mensaje dice qué hacer. El problema era **cuándo** lo dice — al generar la orden,
o sea después de pedir los presupuestos, cargarlos, armar la comparativa y
aprobarla—. Medido el 23/11/2026: de los 45 proveedores cotizados en 180 días que
no llegan a una orden, **40 no tienen CUIT**.

Desde el 26/11/2026 el aviso aparece antes, en dos momentos y sin frenar nada:

- al **elegir al proveedor** en el formulario de presupuesto, como un renglón
  debajo del selector;
- al lado de su nombre en **los tres lugares donde se mira la comparativa** — la
  tabla, la matriz de decisión y las tarjetas del teléfono— con un `· sin CUIT`
  y el texto entero en el `title` (`MarcaSinCuit`).

Tres cosas que no se deducen del código:

- **No bloquea, a propósito.** A veces se cotiza para comparar y la compra
  termina en otro proveedor. El freno sigue donde el dato es imprescindible.
- **Un CUIT inválido avisa distinto que uno que falta.** La consecuencia es la
  misma —Odoo no lo reconoce— pero un dato ausente y uno mal tipeado no se
  buscan en el mismo lugar, y por eso `avisoDeCuit()` devuelve dos textos y la
  marca dice `· CUIT inválido`. El dígito verificador lo comprueba
  `cuitEsValido()`, que ya existía.
- **El `cuit` viaja en `ProveedorElegible` sin completar ningún campo.** Es el
  único dato de la ficha del proveedor que va al formulario y no se autocompleta
  en ningún lado: está sólo para poder avisar.

Al 26/11/2026 son **267 de 484** los proveedores sin CUIT, así que el aviso no es
un caso raro: es uno de cada dos. Por qué son tantos y por qué cargarlos no es
sólo cuestión de escribirlos está en la sección «El padrón tiene a la misma
empresa dos veces» de [ODOO-INTEGRACION.md](ODOO-INTEGRACION.md).

De ahí sale también la otra punta: **`/compras/proveedores/duplicados`**, la
pantalla de admin que fusiona las fichas de la misma empresa cargada dos veces
—105 grupos al 26/11/2026—, que es el camino para 111 de los CUITs que no se
pueden escribir. Se entra desde «Cargados dos veces», en la lista de
proveedores. Borra una fila del padrón, así que **se audita con `borrar`**, y lo
que hay que saber antes de tocarla —cuál queda la decide la planilla y no la
actividad, el orden de las cuatro escrituras, y las dos clases de choque— está
en la sección «La pantalla para fusionarlos» de ese mismo documento.

## El enlace de un proveedor con Odoo (04/12/2026)

`/compras/proveedores` dice, en cada fila, si el proveedor está enlazado con su
`res.partner` de Odoo, deja filtrar por eso y tiene dos acciones: **«Buscar enlaces en
Odoo»**, que corre el cruce masivo por CUIT, y **«Enlazar con Odoo»**, que
enlaza uno a mano. Las dos son sólo para admin del núcleo. El diseño está en
[el spec](superpowers/specs/2026-12-03-compras-enlazar-un-proveedor-con-odoo-design.md)
y el plan en
[el plan](superpowers/plans/2026-12-03-compras-enlazar-un-proveedor-con-odoo.md).

Medido el 03/12/2026, de 333 proveedores hay 130 enlazados (221 filas en
`proveedores_odoo`, porque un proveedor puede tener un partner por empresa) y
**203 sueltos**: 63 con un CUIT que sí está en Odoo, 20 con un CUIT que no está y
120 sin CUIT. Ninguno de los 221 enlaces guardados estaba roto: lo dio
`comprobar-enlaces-de-odoo.mts` corrido desde un checkout local, contra el Odoo
de staging, y para esta tabla sí se puede afirmar porque `res.partner` es dato
maestro y es el mismo en las dos instancias —con órdenes de compra y facturas
no valdría, ver más abajo—.

Tres cosas que no se deducen del código:

- **El cruce masivo ya existía y no tenía pantalla, y por eso había 63
  proveedores sueltos.** `/api/odoo/proveedores/enlazar` estaba escrita, probada y
  cerrada con `es_admin_check`, pero ninguna pantalla la llamaba: sólo se podía
  disparar con un `curl` contra producción. No era un defecto del cruce sino una
  máquina sin botón, y Garelli —el ejemplo con que se arrancó— se enlazaba solo
  apenas alguien lo apretara. Esto además **no se puede correr desde un checkout
  local**: leería el Odoo de staging y escribiría sus ids en la base de
  producción.
- **202 de los 203 sueltos no declaran de qué empresa son, y por eso el modal la
  pregunta.** El único que la declara es Garelli, el ejemplo elegido, que es
  justo la excepción. Un `res.partner` es de una empresa y la clave de
  `proveedores_odoo` es `(proveedor_id, empresa_id)`, así que sin saberla no hay
  dónde guardar el enlace. Lo que la persona contesta se guarda también en
  `proveedores` —con `empresaParaGuardar()`, y **nunca pisando una declaración
  que ya esté**—, para no tener que contestarla otra vez.
- **El CUIT del partner no se copia al proveedor si ya es de otro.** Copiarlo
  crearía el primer CUIT repetido del padrón —hoy hay cero—, y con eso se apaga
  el cruce de los dos proveedores, porque `cuitRepetidoEnSdG` frena justo ese
  caso. Es una propiedad frágil y no una garantía, y éste es el camino por el
  que dejaría de cumplirse. Si el proveedor no tiene CUIT y nadie más lo tiene,
  sí se copia: es lo que destraba a los sueltos sin CUIT.

Y cuatro que salieron de implementarlo y no se pueden reconstruir después:

- **`enlazado_a_mano` es lo que separa una decisión de una regla.** Migración
  `20261204085232`. El enlace a mano puede hacerse, con confirmación, con un CUIT
  que no coincide con el del partner; sin una marca, el cruce masivo lo
  reescribiría y `comprobar-enlaces-de-odoo.mts` lo contaría como «es otro» —el
  estado peligroso, el que lo hace salir con 1— para siempre, y un control que
  está siempre rojo no lo mira nadie. Con la marca, el cruce no pisa la fila (el
  resultado cuenta cuántas respetó en `respetadasAMano`) y el script la lista
  aparte como «hecha a mano» sin salir con 1. **No se usó `proveedores_odoo.cuit`
  en null como marca**: hoy habría funcionado, pero esa columna ya cargaba un
  sentido —con qué CUIT se hizo el enlace— y un lector futuro no podría
  distinguir los dos.
- **Y `proveedores_odoo.cuit` pasó a significar otra cosa: «el `vat` que tenía
  el partner al enlazar», y ya no «con qué CUIT se hizo el enlace».** Lo que lo
  cambió es el enlace a mano, donde el caso central es justamente enlazar con un
  CUIT que no coincide o que falta: ahí la fila se escribe igual, con el `vat`
  del partner, y el enlace no se hizo por ningún CUIT. El comentario de la
  columna sigue diciendo lo viejo y **no se corrigió a propósito**: las dos
  migraciones que la tocan ya están aplicadas y acá una migración aplicada no se
  edita, así que escribir una nueva sólo para un comentario cuesta más de lo que
  arregla. Lo que sí se corrigió es la **pantalla**, que decía «enlazado con el
  CUIT X» y afirmaba una coincidencia que podía no haber existido; hoy dice
  «CUIT en Odoo al enlazar». Es la misma sobrecarga de sentido que el párrafo de
  arriba argumenta para no usar `cuit IS NULL` como marca, por el otro lado: una
  columna que quiere decir dos cosas no se puede leer.
- **El `DELETE` de la ruta borra el enlace sea quien sea que lo haya hecho**,
  también uno que vino del cruce masivo y no de una persona. Desenlazar no
  pregunta por el origen: la marca protege de que el cruce pise, no de que un
  admin borre.
- **Correr `npx tsx scripts/comprobar-enlaces-de-odoo.mts` desde un checkout
  local da artefactos de staging, y hay que saberlo antes de leer su salida como
  un hallazgo.** Lee los enlaces de la base de **producción** contra el Odoo de
  **staging** del `.env.local`. Medido el 04/12/2026: los proveedores dan **221
  de 221 coincidiendo** —`res.partner` es dato maestro y es el mismo en las dos
  instancias— mientras las órdenes de compra y las facturas dan **58 «es otro» y
  5 que no existen**, porque el dato transaccional sí diverge. **Ninguno de esos
  dos números es un hallazgo.** El control sólo dice la verdad corrido contra el
  Odoo que esa base usa de verdad.

### Lo que sólo se puede comprobar después de desplegar

Nada de esto se vio funcionando, porque está detrás del login y los ids de Odoo
son los de la instancia conectada. La migración `20261204085232` **ya está
aplicada**: se comprobó contra producción por PostgREST el 04/12/2026, con un
`select` que nombra `enlazado_a_mano` y contesta bien. Lo que contesta si está
aplicada no es la memoria de nadie sino el catálogo —el archivo es
idempotente—. Iba antes del código, y conviene decir bien **cuál** `select` la
nombra, porque de eso depende qué se ve roto: son los de las **dos rutas del
cruce**, el del `DELETE` del enlace y el del script de control. El de la lista
(`page.tsx`) **no** la nombra, así que sin la columna la pantalla de proveedores
se vería perfecta mientras «Buscar enlaces en Odoo» muere con un `42703` de
PostgREST. Vale para quien la vea en otra base. Ese día había
**221 filas y las 221 con `false`**: el botón no se apretó nunca, así que el
mecanismo entero sigue sin ejercitarse con datos reales.

Después, **una persona** enlaza a mano uno de los 120 sin CUIT —eligiendo la
empresa y confirmando que el CUIT no coincidía— y mira las cuatro
consecuencias, que es donde están todas las decisiones de este trabajo:

1. hay una fila en `proveedores_odoo` con `enlazado_a_mano = true`;
2. el proveedor quedó con su CUIT y su empresa en el padrón;
3. hay una fila en `auditoria` con `corregir`, el par de valores y quién fue;
4. `npx tsx scripts/comprobar-enlaces-de-odoo.mts` lo lista como «hecha a mano»
   y **sale con 0** —corrido contra el Odoo de producción, no el de staging—.

Y la que cierra el círculo: apretar de nuevo **«Buscar enlaces en Odoo»** y verificar
que **ese enlace no se movió** y que el resultado lo cuenta en `respetadasAMano`.

## La fecha de pedido y la fecha estimada (17/12/2026)

Hasta acá `/mis-pedidos` sólo sabía mirar lo que espera a Compras. Un pedido
que pasaba a `PEDIDO` desaparecía de los chips y quedaba indistinguible de uno
recibido: el circuito se cortaba justo donde empieza a depender del proveedor.
Y no se podía arreglar sólo con una franja más, porque el dato con el que se
mide esa mitad **no se cargaba nunca**.

Medido antes de empezar, sobre la base de producción: 413 requerimientos en
`PEDIDO`; `fecha_pedido` **nula en los 2.386 requerimientos del sistema**;
`fecha_estimada_recepcion` cargada en 6 de esos 413 —de las 1.557 que hay en
la tabla, 1.546 son de RI ya recibidos y entraron importadas del libro de
seguimiento—; y `sheets_fila` no nula en 413 de 413, o sea que **todos
llegaron a `PEDIDO` por la planilla**. Eso último explica lo demás: el modal
que pide la fecha estimada existía desde octubre y nunca corrió, porque el
estado lo escribe la sincronización y no una persona apretando el botón.

### Tres cosas que no se deducen del código

**La fecha de pedido es el día en que el SdG se enteró, no el día en que se
pidió.** La planilla no tiene columna de fecha de pedido, así que cuando el
estado llega por ahí lo único que se sabe con certeza es cuándo se leyó. Y el
`date_order` de la orden de Odoo no ayuda a desempatar: lo escribe el propio
SdG con `fechaParaOdoo(contexto.ahora)` al crear la orden, así que es el mismo
número. Por eso **no hay regla de «la fecha de Odoo le gana»** —se habló de
ponerla y se descartó al medirlo—: serían dos nombres para el mismo dato.
`fechaDePedidoDeLaFila` **no pisa** lo que ya hay, así que una fecha cargada a
mano gana siempre.

**`fecha_estimada_recepcion` se exporta y las dos columnas nuevas no.** Es la
columna I del libro `SEGUIMIENTO DE COMPRA`, y por eso las dos puertas que la
escriben —el modal de «Registrar el pedido» y el formulario del seguimiento—
pasan por el `PATCH` de `/api/compras/requerimientos/[id]`, que llama a
`exportarSeguimiento()` sin condición. `observaciones_compra` y
`fecha_estimada_omitida_motivo` **no tienen columna allá y no hay que darles
una**: son contexto para quien pidió, no datos del libro, y agregarles columna
obligaría a que toda ruta que las toque exporte.

**El backfill no se puede repetir con efecto.** `scripts/fecha-de-pedido-desde-la-orden.mts`
escribe sólo donde `fecha_pedido` está en null, así que correrlo de nuevo no
encuentra nada y una corrección a mano nunca se pisa. Se aplicó el 17/12/2026
sobre **23 de los 413** —los que tenían orden de compra en Odoo—, y la fecha
sale de `created_at` de `compras_odoo_ordenes` y no de una lectura de Odoo,
porque el SdG escribe esa fila en el mismo request en que crea la orden.
Comprobado después: los RI en `PEDIDO` con `fecha_pedido` son exactamente los
que tienen fila ahí, 23 y 23.

### Las dos que van a verse raras y están bien

**390 pedidos quedan sin fecha de pedido, a propósito y para siempre.** No hay
de dónde sacarla: la planilla no la tiene y esos RI no llegaron a una orden de
compra. Se ordenan por antigüedad del requerimiento, que es el dato que sí
existe. Inventarles una sería enlazar al que se le parece, que es lo que este
sistema evita en todas partes.

**No hay ámbar en el reloj de la entrega.** Son tres tramos —sin fecha, en
fecha, atrasado— y el límite es duro. Un ámbar querría decir «llega pronto» o
«se pasó hace poco», y las dos cosas piden un corte que hoy **no se puede
medir**: no hay histórico de fechas prometidas contra fechas cumplidas,
justamente porque esta fecha no se cargaba. Cuando haya un año de datos se
podrá mirar si hay un tramo que valga la pena separar.

Y una tercera que conviene saber antes de tocar la pantalla: **el reloj de la
entrega es otro reloj y no el semáforo con otros cortes**. El semáforo mide
días esperando a Compras y es un degradé con cortes de 30 y 90 medidos; éste
mide una fecha prometida contra hoy. Son **poblaciones excluyentes** —lo que
espera a Compras y lo que espera al proveedor—, así que elegir en una franja
suelta la otra, los conteos de la entrega **no cruzan** con los otros siete, y
el botón del reporte desaparece con un tramo puesto: ese `.xlsx` es de lo
trabado en Compras.

## El informe mensual (19/12/2026)

`/compras/informes` lista los últimos doce meses y `/compras/informes/<año>-<mes>`
es el informe de uno: los indicadores, el gasto por área, por sector, por
empresa, el Pareto de proveedores, lo que entró de carbonilla y de envases, y
los tres bloques de texto que escribe una persona. Se baja en PDF con el
encabezado del informe de calidad. Reemplaza la planilla **ANÁLISIS MENSUAL
GESTIÓN DE COMPRAS** y el documento que se armaba encima de ella a mano.

**Se entra por dos puntas y hay que acordarse de las dos**, que es lo que
faltó acá: el acceso del tablero (`DashboardClient.tsx`, bloque «Más») y el
ítem del menú lateral, que vive en `NAV` de
[lib/core/nav.ts](../lib/core/nav.ts). Del 19 al 22/12/2026 esta pantalla
estuvo sólo en la primera, así que para quien navega por la barra —que es casi
todo el mundo— no existía. No lo atrapó nada: la ruta andaba, el acceso del
tablero andaba, `tsc`, el build y los tests pasaban, y ningún test preguntaba
por el menú. Ahora sí lo pregunta `lib/core/nav-compras.test.ts`. Y ahí la
`seccion` no es opcional: `puedeVerItem()` esconde de un permiso limitado todo
ítem que no la declare, así que olvidarla lo borra del menú justo para quien
más lo necesita como mapa.

### Facturas cargadas contra facturas recibidas (22 y 23/12/2026)

El informe lleva dos indicadores que miden **la misma cosa por dos caminos que
no se tocan**, y el dato es la diferencia entre ellos, no cada número suelto —
pero esa diferencia **no es la resta pelada**, y por qué no es lo primero de la
lista de abajo:

- **Facturas cargadas**: las que Odoo tiene con **fecha contable** en el mes
  (`account.move`, `move_type = in_invoice`, todo estado menos `cancel`). Es
  exactamente lo que el usuario mira en «Proveedores → Facturas» filtrando por
  fecha contable, con las dos empresas.
- **Facturas recibidas**: los archivos de la subcarpeta del mes en la carpeta
  de Drive donde se descargan.

Seis cosas que no se deducen del código:

**Las dos cuentas no miden el mismo conjunto, y restarlas en crudo acusa de un
error que no existe.** Es lo primero porque ya mordió, el día uno: el informe
restaba `recibidas − cargadas` y llamaba **«9 cargadas de más»** a la
diferencia. El usuario lo corrigió mirándolo: «no es que se cargaron de más,
sino que quedaron pendientes del mes anterior». Y tiene razón por construcción
— **Drive dice cuándo llegó el papel y Odoo a qué mes se imputó**, así que una
factura de octubre cargada en noviembre está de un lado y no del otro. La
comparación honesta descuenta primero el **arrastre**: `recibidas − (cargadas −
arrastre)`. Con los números de producción del 23/12/2026 —341, 332 y 9— da
cero, que es lo que él sabía y la pantalla negaba.

El arrastre **se mide, no se supone**: es el mismo dominio del mes más
`invoice_date < <primer día del mes>`, y vive en `dominioDeArrastre()`. Dos
cosas de ahí que hay que saber antes de tocarlo. **No agrega ninguna condición
más que la del papel** —tiene que ser un subconjunto exacto del total para que
`total − arrastre` signifique «las de este mes», y hay un test que lo fija
contando las condiciones—. Y **una factura sin `invoice_date` no cuenta como
arrastre**: Odoo traduce el `<` a SQL y un nulo no es menor que nada, así que
queda del lado del mes. No es un caso de laboratorio —noviembre tenía 4— y la
lectura es conservadora a propósito: el arrastre nunca queda inflado por una
fecha que nadie cargó, así que **es un piso y no una cuenta exacta**.

De ahí salen las tres cosas que puede decir el pie, en `contrasteDeFacturas()`:
**«coinciden con las del mes»**, **«N sin cargar»** —llegaron y nadie las
cargó, que es la señal que el indicador vino a dar— y **«N sin archivo»**, que
es lo que antes se llamaba «cargadas de más» y ahora significa algo: se
cargaron más facturas **del mes** que archivos hay, o sea un PDF que no quedó
guardado. Y **sin el arrastre no se resta nada**: un total sin él no alcanza
para comparar, así que Odoo devuelve las dos cuentas juntas o ninguna.

**`date` y no `invoice_date`.** `date` es la fecha contable; `invoice_date` es
la que trae impresa el papel del proveedor. Medido sobre noviembre de 2026 en
staging: **249 contra 239**. Las dos son ciertas, contestan preguntas distintas
y el conteo sale igual de prolijo con la equivocada — por eso el dominio vive
separado de la llamada, en `lib/compras/facturasDelMes.ts`, y tiene tests.

**Los borradores entran y las canceladas no.** La pantalla que mira el usuario
muestra los borradores: son facturas cargadas que contabilidad todavía no
cerró, y sacarlas daría menos de lo que él ve. Una cancelada no es trabajo
hecho. En noviembre eran 4 borradores y 0 canceladas.

**Las notas de crédito quedan afuera**, porque en Odoo son otra vista y él no
las cuenta. Eran 5 ese mes: meterlas movería el número sin que el informe lo
diga.

**Se cuenta todo archivo que no sea carpeta, no sólo los PDF.** Noviembre de
2026 tiene 328 PDF y 4 fotos, y las **332** son las que el usuario ya venía
poniendo a mano en su informe — una factura sacada con el teléfono es una
factura recibida igual. La carpeta madre además **no tiene sólo meses**: tiene
una carpeta `2025` con los meses de ese año adentro, una `FACTURAS DE SERVICIO
ELÉCTRICO` y PDFs sueltos, así que la del mes se busca por nombre exacto
(`NOVIEMBRE 2026`) y nunca por la que se le parece.

**Y `null` no es cero, en los dos lados.** Si Odoo no contesta, si falta la
variable o si el mes no tiene carpeta, la pantalla dice que no se pudo leer. Un
cero inventado al lado de «341 cargadas» se leería como un faltante de 341 que
no existe — es la misma decisión que el costo por equipo de Mantenimiento. Por
el mismo motivo la diferencia no se calcula si falta cualquiera de los tres.

Lo que esto **no** hace, a propósito: no empareja un archivo con una factura.
Los nombres los pone quien descarga —conviven `09-49342 LOGISTICA VW.pdf`,
`polcecal 21-12 - JUAN WEI.pdf` y `20180252763_001_00002_00003049 (1)
COPPERO.pdf`— así que cruzarlos sería «enlazar al que se le parece». El costo
de esa honestidad: un archivo duplicado suma como recibido.

Se comprueba con `npx tsx scripts/comprobar-facturas-del-mes.mts [AAAA-MM]`,
que lleva los números de referencia adentro y llama a las mismas funciones que
la pantalla. **Ojo con el lado de Odoo**: el `.env.local` apunta a staging, así
que ahí da 249 donde producción da 341. El lado de Drive sí es el real.


**Lo primero, para quien lo retome: ninguna pantalla se abrió todavía en un
navegador.** Está detrás del login, que es lo que
[CLAUDE.md](../CLAUDE.md) describe para casi todo el sistema. Lo que sí se
verificó, y vale decirlo con precisión porque es lo que separa lo comprobado de
lo supuesto: `npx next build` compila las tres rutas, `tsc` pasa, los 10.652
tests pasan, y lo que el server component ejecuta —`informeParaPantalla()`— se
corrió contra la base de producción, incluido un mes vacío. **Sin verificar
quedan el aspecto de la pantalla y el PDF**, que es lo que hay que mirar
primero al abrirla.

Se comprueba con `npx tsx scripts/comprobar-informe-de-compras.mts [AAAA-MM]`,
que corre **las mismas funciones** que la pantalla, no una copia.

### Las cinco cosas que no se deducen del código

**1. Un informe emitido se congela, y eso es el motivo de la tabla.** Medido el
18/12/2026: noviembre de 2026 da **$69.439.868** calculado hoy, y el PDF que se
publicó dice **$62.184.593**. No hay ningún error — se emitió antes de que seis
pedidos más se cerraran. Un informe con número de revisión no puede decir cosas
distintas según el día en que se abra, así que al emitirlo el cálculo entero se
guarda en `compras_informes_mensuales.calculo` y a partir de ahí eso es lo que
se muestra y lo que sale en el PDF. Volver a emitirlo **sube la revisión y no
pisa la anterior**: `Rev. 00` deja de escribirse a mano.

**2. Los números vienen de lo congelado y los textos del borrador, al revés uno
del otro.** Es deliberado y es lo que hace al informe estable sin volverlo
inmutable: lo que alguien está escribiendo para la próxima revisión se ve
enseguida, mientras los números de la revisión publicada no se mueven. La
asimetría vive en un solo lugar, `informeParaPantalla()`, que usan la pantalla y
la ruta — **duplicar esa regla en los dos es lo que después dice cosas
distintas según por dónde se mire el mismo informe**.

**3. Lo que distingue un borrador de una emisión es que `calculo` esté en null,
y no una columna `estado`.** Los dos checks de la tabla atan `revision = 0` con
`calculo is null` y con `emitido_el is null` por las dos puntas, así que un
borrador con números congelados o una emisión sin ellos no entran. El número de
revisión sale de contar las que hay: dos personas emitiendo a la vez chocan
contra el `unique (mes, revision)` y la segunda recibe un 409 — mejor un error
que dos revisiones con el mismo número.

**4. «El 80% del gasto se concentró en N proveedores» puede no tener N, y
devolver «10» ahí dice lo contrario de lo que pasa.** En noviembre de 2026 el
décimo proveedor llega a **77,3%** y **ninguno alcanza el 80%**: el gasto estuvo
*más* repartido, no menos. `proveedoresHastaEl80()` devuelve `null` en ese caso
y la pantalla escribe la otra frase. Es puro y lleva cinco tests, uno de ellos
exactamente por este caso.

**5. Los meses de la lista salen del calendario y no de la tabla.** Un mes sin
emitir no tiene fila, así que una lista armada desde la tabla dejaría afuera
justo el mes que hay que emitir.

### Tres diferencias contra el informe hecho a mano

Ninguna es un error del sistema ni de quien lo hacía; son definiciones que al
escribirlas en código hubo que elegir, y están en el docstring de
`informeMensual.ts`:

- **El envío de noviembre no son $8.573 sino $43.572,74.** El informe a mano vio
  un solo RI (el 2250, $8.572,73); hay tres más —2342, 2343 y 2344— con
  $11.666,67 cada uno, que es un flete de $35.000 repartido. Verificados uno por
  uno contra las pestañas de área: ninguno difiere.
- **La comparación se rotula sola.** El informe a mano decía «vs. Septiembre»
  mientras comparaba contra octubre. Acá el mes anterior se calcula y se nombra,
  así que no se pueden separar.
- **Un pedido ya `RECIBIDO` sigue contando como gestionado.** Es una decisión
  propia: lo contrario haría bajar el número del mes a medida que los pedidos se
  cierran, que es lo opuesto de lo que significa.

### Un permiso limitado ve sólo sus áreas (22/12/2026)

Desde el 22/12/2026 el informe tiene una **sección propia** en el catálogo de
`lib/core/access.ts`, así que un permiso de Compras limitado a secciones puede
incluirlo. Lo que ve entonces **no es el informe de la empresa**: se calcula
sobre las áreas que tiene en `usuario_areas_compras`, y la pantalla lo dice
arriba de todo.

**Antes de esto no había ningún agujero, y conviene saberlo para no
«arreglarlo» de nuevo.** La pantalla no mira `limitado` —se escribió antes de
que ese permiso existiera— pero el portón de `lib/supabase/middleware.ts` ya la
tapaba: las secciones de Compras son **de pantallas y no de áreas**, el acceso
es cerrado por defecto, y una ruta que no está en el catálogo no la cubre
ninguna. Medido con `decidirPorton()`, un limitado en `/compras/informes` salía
redirigido a su primera sección y la API le contestaba `prohibido`. O sea que
esto **abrió** algo que estaba cerrado; no cerró nada.

Cuatro cosas que no se deducen del código:

**1. El filtro va en la consulta y no sobre el resultado.** `informeDelMes()`
recibe las áreas y lee sólo esos RI. Recortar al final dejaría el gasto total y
las variaciones sumados sobre todas las áreas: dos números del mismo informe
que no cierran entre sí. **El mes anterior va con el mismo filtro**, porque
comparar las áreas de uno contra el total de la empresa da una variación que no
significa nada.

**2. A un limitado nunca se le sirve el informe congelado**, aunque el mes esté
emitido, y por eso su pantalla queda marcada como provisoria. El congelado se
calculó sobre todas las áreas y **desde su JSON no se puede recortar**: no trae
los RI de vuelta, así que el gasto total seguiría siendo el de la empresa.

**3. El Pareto de proveedores y el gasto por empresa se ocultan porque sobre un
subconjunto dicen otra cosa que su título.** «Los diez proveedores más grandes»
pasa a ser «los más grandes de lo mío» sin que el rótulo cambie, y quien lo lee
no tiene cómo notarlo. Es el mismo criterio por el que
`proveedoresHastaEl80()` devuelve null en vez de «10». **Carbonilla y envases
también se ocultan, pero por otro motivo**: no se filtran por área —son compras
de Calidad y sus números son de toda la planta—, así que dejarlos metería un
dato sin recortar dentro de un informe recortado, y la carbonilla es el renglón
más grande del mes.

**4. Un limitado sin áreas cargadas ve cero, no todo.** No hay un «todas»
implícito: filtrar por una lista vacía devuelve cero filas, que es lo correcto.
Lo contrario —saltear el filtro cuando la lista viene vacía— le abriría el
informe entero justamente a quien no tiene ningún área asignada, y eso no se
nota mirando la pantalla de alguien que sí las tiene. Es el control que lleva
el comprobador.

Se comprueba con `npx tsx scripts/comprobar-informe-recortado.mts`. Medido el
22/12/2026 contra producción, con un usuario de dos áreas: ve **66 RI y
$13.669.402** donde el informe entero dice **154 y $69.439.868**, sus áreas son
exactamente «Taller Vial» y «Almacén», y la carbonilla le queda en 0 contra las
822,24 t del entero.

**Hoy esto no le cambia nada a nadie: de los 9 grants de Compras, 0 tienen
secciones acotadas.** Se construyó para que el día que se otorgue uno, el
informe no haya que pensarlo de nuevo.

### El relleno que hizo posible todo esto (17/12/2026)

El informe no habría dado ningún número confiable sin el cambio del 17/12/2026
en la sincronización, que está en
[COMPRAS-SINCRONIZACION.md](COMPRAS-SINCRONIZACION.md): de los 154 RI de
noviembre, **41 tenían el costo en la planilla y nada en la base** —$33.024.213,
el 51% del gasto del mes— y los 41 tenían `editado_en_app`. Antes de eso, este
informe habría dicho la mitad.


### El documento copia el informe que se hacía a mano (24/12/2026)

El informe salió a producción con una estructura propia —«1. Alcance», «2.2
Estado de los pedidos», una tabla de áreas— y lo primero que dijo el usuario al
verlo fue que **el formato no se parecía en nada** al que venía armando. Y
tenía razón: no era una diferencia de estilo sino de contenido. El documento a
mano (`INFORME MENSUAL GESTIÓN DE COMPRAS. NOVIEMBRE 2026.pdf`, 13 páginas) **no
tiene una tabla de áreas: tiene un capítulo por área**, cada uno con su ficha,
sus sectores y su propio ranking de proveedores. Eso no se arregla moviendo
títulos.

La estructura de ahora es la del documento a mano: membrete, 1. Introducción,
2. Resumen ejecutivo en prosa, 2.1 la grilla de ocho indicadores, 2.2 el
consolidado por área con su fila TOTAL, 2.3 sector, 2.4 empresa, 2.5
proveedores, **3. Análisis por área** con un capítulo numerado por cada una,
3.x áreas de bajo volumen, carbonilla, envases, 4. Gastos de envíos,
5. Recomendaciones y 6. Nuevos proveedores.

Lo que no se deduce del código:

**El corte entre «capítulo» y «fila» es el 5% del gasto del mes, y es por
gasto y no por cantidad de RI.** Está en `UMBRAL_DE_ANALISIS`. No es
arbitrario: en noviembre de 2026 el informe a mano le dio capítulo a Taller
vial con **6** RI y dejó a «Otras» en la tabla chica con **15**, porque lo que
hace interesante a un área en un informe de compras es lo que gastó. Con ese
5% las analizadas dan exactamente las cuatro de ese documento —Mantenimiento,
Almacén, Taller vial y Laboratorio— y las chicas también. Si un mes ninguna
llega, no hay capítulos y todas caen abajo: es cierto, y es mejor que inventar
un mínimo que diría que un mes repartido estuvo concentrado.

**`RECIBIDO` cuenta como «pedidos» en el desglose.** La frase «63 RI
gestionados (39 pedidos + 1 aprobados + …)» es una suma escrita al lado de su
propio total, así que un estado sin rótulo se ve a simple vista: el paréntesis
no da. En noviembre no hubo ningún recibido —por eso el documento a mano pudo
escribir seis rótulos y cerrar igual—, pero el mes que haya uno, dejarlo afuera
rompe la cuenta sin que nada avise. Hay un test que recorre los ocho estados y
comprueba que los seis rótulos cubran los otros siete y que ninguno esté en
dos.

**El Pareto de un área se mide contra el gasto de esa área y no contra el del
mes.** Si no, el de un área chica no llegaría nunca al 80% y su propio título
—«80% del costo según Pareto»— diría cualquier cosa. Sale solo porque
`agrupadoPor()` calcula el total con las filas que recibe; lo que se hizo fue
exportarla, que antes era privada.

**«Ambas» es una categoría en la ficha del área y un reparto en la tabla 2.4.**
Son dos preguntas distintas y el informe a mano las contesta distinto: la tabla
de empresas reparte mitad y mitad para que las columnas sumen el total,
mientras que «Empresa con mayor gasto: Ambas $4.231.466» en Almacén nombra al
que más gastó, y repartir ahí daría un ganador que no existe.

**El membrete sale una vez y no arriba de cada página.** El PDF lo arma
`html2pdf` rasterizando una página de alto libre, así que no hay dónde saber
que cayó un corte para repetir la banda; un encabezado por página pide un
generador distinto, que es otro trabajo. Lo que sí se conserva es lo que el
membrete dice — y la revisión ya **no se escribe a mano**: el documento de
noviembre decía «Página 1 de 14» en un archivo de trece.

**Dos tablas del documento a mano no salen de ningún dato, y las carga una
persona.** Medido el 24/12/2026 contra producción: `calidad_movimientos` **no
guarda precio** y su `proveedor_id` está en null en los **44 camiones** de
noviembre, así que la carbonilla por proveedor con su $/ton no existe — el
total sí, y da **822,24 t**, que es exactamente lo que dice el PDF. Lo mismo
con envases: no hay precio unitario en `calidad_envases_movimientos`. Las
**salidas de almacén por sector** del punto 3.2.3, en cambio, son de
Inventario y no de Compras, así que ésa no está.

Las columnas para las dos existían desde la migración original
(`20261218094605`), que las llamó «las tres tablas sin fuente todavía», y la
ruta ya las aceptaba: lo único que faltaba era **dónde escribirlas**. Están en
[lib/compras/tablasAMano.ts](../lib/compras/tablasAMano.ts) y hay tres cosas
que no se deducen del código:

- **Las dos tablas se tratan distinto a propósito.** En envases el sistema
  sabe las cantidades —son movimientos—, así que precarga los renglones y la
  persona pone sólo el precio; pedirle la cantidad sería pedirle un número que
  el sistema ya tiene, y dos lugares diciendo lo mismo se separan. En
  carbonilla no puede precargar nada, porque si supiera quién trajo cada
  camión no habría tabla a mano.
- **Lo que justifica cargarla acá y no en un Word es que el sistema sabe el
  total.** Las toneladas salen de los movimientos aunque el precio no, así que
  lo cargado se contrasta con lo medido y se avisa que falta un camión. La
  tolerancia es **media tonelada**: los movimientos traen dos decimales y
  quien copia de un remito redondea, pero un camión promedia 18,7 t, que es el
  error que ese control existe para encontrar. Con la tabla vacía **no dice
  nada**, porque «faltan 822,24 t» arriba de una tabla en blanco es ruido el
  día que la pantalla se abre; y no sale en el PDF, porque es una ayuda para
  cargar y no un renglón del documento.
- **Un envase cargado a mano que el sistema no vio no se borra** —puede haber
  entrado sin movimiento—, y una fila sin nombre no se guarda, que es el
  renglón que alguien agregó y no llegó a completar. Al revés, la **cantidad**
  de un envase la manda siempre el sistema y nunca lo guardado: ése sí es un
  dato, y dejar que lo pise lo escrito a mano es cómo las dos cifras se
  separan sin que nadie se entere.

Y una diferencia de datos que conviene mirar: el código de envase `00014` da
**340 unidades** en el sistema donde el informe a mano escribió **150** para
BOLSÓN 1-40.

**Un cálculo congelado tiene la forma del día en que se emitió, y eso rompió
la pantalla el mismo día.** Diciembre se emitió a las 12:01 UTC del
24/12/2026 y unas horas más tarde el informe ganó los capítulos por área; al
abrirlo, `i.areas` era `undefined` y se caía la pantalla entera con un
`TypeError`, no la sección nueva. Es la contracara exacta de congelar: la
tabla existe para que una revisión publicada diga siempre lo mismo, así que
su JSON **no se migra** y el que lo lee es el código de hoy.

El relleno vive en [lib/compras/congelado.ts](../lib/compras/congelado.ts), en
un solo lugar y no como un `?.` por campo en la pantalla: el que agrega un
capítulo nuevo mira ese archivo, y el `?.` que se olvida no avisa hasta que
alguien abre una revisión vieja. Dos cosas que no se deducen del código:
**no recalcula** —volver a correr las cuentas para completar lo que falta
convertiría una revisión publicada en un número que cambia, que es justo lo
que la tabla impide—, y **pregunta por la presencia de la clave y no por su
contenido**, porque `areas` con las dos listas vacías es un resultado
legítimo —un mes repartido, donde ninguna llegó al umbral— y confundirlo con
un cálculo viejo le diría a quien mira que su informe está desactualizado
cuando está bien. Por eso la pantalla dice «esta revisión se emitió antes de
que el informe tuviera el análisis por área» en vez de mostrar el capítulo
vacío, que se leería como «este mes no tuvo áreas».

Se comprueba con `npx tsx scripts/comprobar-analisis-por-area.mts [AAAA-MM]`,
que lleva los números de referencia adentro y tiene dos controles que valen
para cualquier mes: que las áreas sumen el gasto del mes y que el desglose de
cada una sume sus gestionados. **Ojo con el gasto total**: da $69.439.868
donde el PDF dice $62.184.593, y está bien — seis pedidos se cerraron después
de que se emitiera, que es justamente por qué un informe emitido se congela.

**Lo que sigue sin verificarse: nadie abrió esta pantalla ni este PDF en un
navegador.** Está detrás del login. Lo que sí se verificó: `next build`
compila, `tsc` y el lint pasan, los 10.890 tests pasan, `revisar-responsive` da
ROMPE 0 y el informe de noviembre se calculó contra producción y se contrastó
número por número con el documento a mano.


## El seguimiento se había quedado con una quinta parte (24/12/2026)

`SEGUIMIENTO DE COMPRA` es de donde mira quien no entra al sistema, y el
24/12/2026, medido contra producción, le faltaba la mayor parte de lo que
tenía que mostrar: **de 558 pedidos abiertos, 106 tenían fila**. Sumando lo
recibido, **606 RI en `PEDIDO` o `RECIBIDO` no tenían `seguimiento_fila`**.

Lo que vuelve esto distinto de un atraso, y es lo que hay que entender antes
de tocarlo: **ninguno estaba en la cola.** `seguimiento_pendiente` tenía una
sola entrada en todo el sistema, y era de otra cosa («COMPRAS ALMACÉN: Fecha
de Aplicación (es una fórmula en la planilla)»). La cola reintenta lo que
falló alguna vez; a estos 606 nadie los intentó, así que no iban a escribirse
nunca. Un seguimiento incompleto que además no tiene pendientes **se ve sano
desde adentro**: no hay error que mirar.

**Ojo con qué columna se mira para saber si algo está en cola.** La de este
libro es `seguimiento_pendiente`. `sheets_pendiente` existe y es de otro
circuito; preguntarle a ella da **0 pendientes** y la respuesta parece
confirmar que todo está bien, que es justo la conclusión equivocada. Pasó
midiendo esto.

Se completa con `npx tsx scripts/completar-seguimiento.mts`, que sin
`--confirmar` lista y no escribe —escribir ahí es producción—, y acepta
`--dias`, `--limite` y `--respiro`. Tres cosas que no se deducen del código:

- **La caché compartida no es una optimización, es la corrección.**
  `ubicarFila()` avanza `ultimaTomada` en memoria, así que pasarle el mismo
  objeto de caché a toda la corrida es lo que hace que cada RI tome la fila
  siguiente. Sin ella, los 199 calculan la misma «primera fila libre» y se
  pisan entre sí.
- **Muchos de los que «no tenían fila» ya estaban en la planilla.** De los
  tres primeros que se escribieron, dos fueron a filas que ya existían —el
  1603 a la 2233 y el 1830 a la 2156— porque `ubicarFila()` busca el RI por su
  número en la columna A antes de tomar una libre. Lo que faltaba no era la
  fila sino el vínculo: la base había perdido el `seguimiento_fila`. Por eso
  esto **no infla la planilla** y correrlo dos veces no duplica nada.
- **La ventana se mide con el historial y no con `fecha_pedido`.** «Se marcó
  como pedido en las últimas dos semanas» da **208 RI** mirando
  `compras_historial` (el cambio de `estado_compra` a `PEDIDO` o `RECIBIDO`) y
  sólo **48** mirando `fecha_pedido`, porque ese campo está cargado en 68 de
  2.367 — es el día en que el SdG se enteró y casi nunca se completa. Cortar
  por ahí dejaría afuera 160 que sí se marcaron.

Lo que **no** hace y se decidió así: no borra ni reordena. La pestaña tenía
**2.267 filas de datos** contra 1.761 que la base reconocía como suyas, o sea
unas 506 de antes de que el sistema llevara el vínculo; ésas quedan. Borrar
habría perdido además la columna `MAIL_ENVIADO`, que la estampa un Apps
Script de la planilla y no existe en la base, así que no se puede reescribir.


## Integración con el resto del SdG

- **Proveedores viven en el núcleo**, no dentro de Compras. Mantenimiento ya
  guardaba el contratista de cada OT como texto libre; ahora
  `ordenes_trabajo.proveedor_id` apunta al mismo padrón, sin perder el texto
  original (mismo patrón que `equipo_raw` / `equipment_id`).
- **"Dónde se necesita"** es un catálogo propio (`compras_ubicaciones`) con las
  38 ubicaciones de la planilla. No se usan los `sectores` del núcleo porque
  son organizativos (Calidad, Finanzas) y no lugares físicos: ninguno cruza.
  Cada ubicación puede apuntar opcionalmente a un sector o a un equipo, y ese
  enlace vive en el catálogo, no en cada requerimiento — cuando se cargue la
  flota real hay que mapear 38 filas una vez, no 1825. `ubicacion_raw` conserva
  el texto original de la planilla como respaldo.
- **"Paga: Ambas"** se guarda como `empresa_id = null`, igual que
  `sectores.transversal` resuelve el "AMBOS" de Mantenimiento. Es habitual:
  pasa en más de un tercio de los RI.

## Puesta en marcha

Aplicar las migraciones en orden:

1. `015_nucleo_compras_enum.sql` — agrega `compras` al enum de módulos.
2. `016_nucleo_ajustes_compras.sql` — padrón de proveedores y funciones de permisos.
3. `017_compras_schema.sql` — tablas del módulo.
4. `018_compras_rls.sql` — políticas.
5. `019_compras_ubicaciones.sql` — catálogo de "dónde se necesita".
6. `020_compras_aprobar_explicito.sql` — aprobar exige estar en la lista.
7. `021_compras_alias_planilla.sql` — alias de cada aprobador en la planilla.
8. `022_compras_sheets_pendiente.sql` — qué quedó sin escribir en la planilla.
9. `023_compras_sin_valores_por_defecto.sql` — prioridad y quién paga sin default.
10. `024_compras_estado_aprobado.sql` — el estado `APROBADO` (va sola).
11. `025_compras_circuito_compra.sql` — asignación y aprobación de la compra.

**Hay que correrlas de a una**, no pegadas en una sola ejecución. La 015 tiene
una sola sentencia a propósito: Postgres no deja usar un valor de enum nuevo
hasta que su transacción commitee, y el editor SQL de Supabase corre cada script
en una transacción. Si 015 y 016 van juntas, falla con
`55P04: unsafe use of new value "compras"` — porque el cuerpo de
`puede_editar_compras()` menciona `'compras'` y se valida al crear la función.

Después, dar acceso al módulo desde `/administracion/usuarios`.

### Si la base ya tuvo el repo COMPRAS suelto

Antes de portarlo, Compras existió como app aparte
(`procedimientos-polcecal/COMPRAS`, hoy archivado). Si sus migraciones llegaron
a correrse en esta base, hay dos choques:

- `rol_actual()` allá devolvía `text` y leía de `app_users`; acá devuelve
  `user_role` y lee de `usuarios`. Postgres no deja cambiarle el tipo de
  retorno a una función existente, así que **la 002 falla** con
  `42P13: cannot change return type of existing function`.
- La tabla `proveedores` ya existe con `bigserial`, y la **015 falla** al
  intentar crearla con `uuid`.

Se resuelve con `supabase/limpiar-compras-standalone.sql`, que verifica que esas
tablas estén vacías antes de borrarlas. El histórico no se pierde: se recarga
desde el xlsx con el importador.

### Importar el histórico

```bash
node scripts/import-compras/import.mjs "C:/ruta/PEDIDOS DE COMPRA.xlsx" --dry-run
```

El `--dry-run` no escribe: informa cuántos registros fusionó, cómo quedaron los
estados y cuántas ubicaciones pudo resolver contra sectores y equipos. Sin ese
flag escribe usando `SUPABASE_SERVICE_ROLE_KEY`.

Es idempotente (upsert sobre `nro_ri`), se puede correr de nuevo.

Verificado contra la planilla real: 1825 RI, 9 áreas, 163 proveedores tras
unificar variantes de nombre (`MORC` y `MORC SRL` son uno solo).

## Sincronización con Google Sheets

Ver [COMPRAS-SINCRONIZACION.md](COMPRAS-SINCRONIZACION.md).

## Notas sobre los datos

- Fechas y montos del xlsx son celdas reales de Excel, no texto: la importación
  es exacta y no hay ambigüedad día/mes.
- Hay `FECHA DE REQUERIMIENTO` mal cargadas en la planilla (por ejemplo
  `3/16/16`). No se corrigen: se respeta el dato original.
- 40 requerimientos sin estado quedan como `PENDIENTE`.
- **El 68% de los RI está marcado `URGENTE`.** La prioridad perdió capacidad de
  discriminar; vale la pena revisar el criterio con los usuarios.

## Un pedido se le puede comprar a varios proveedores

Desde el 21/12/2026. Antes, `compras_requerimientos.proveedor_id` era una sola
clave foránea: un pedido tenía un proveedor y punto. Cuando la compra se
repartía, la única salida que le quedaba a quien cargaba era **crear un
proveedor que se llamara como la lista** — y eso se nota recién cuando alguien
pregunta cuánto se le compró a TORRACO y la respuesta está $58 millones corta.

Hoy los proveedores de un pedido viven en `compras_requerimiento_proveedores`,
una fila por proveedor **siempre**, incluso cuando es uno solo: si la tabla
valiera sólo para el caso raro, el caso raro sería el que nadie prueba.

**`proveedor_id` sigue existiendo y lo leen 119 archivos, pero es un reflejo**:
el único proveedor cuando hay uno, `null` cuando hay varios o ninguno. Ninguno
de esos 119 se tocó y ninguno puede mentir — muestran el proveedor cuando hay
uno y nada cuando son varios. Es la regla de siempre: mejor null que un enlace
equivocado, porque un enlace equivocado no se nota nunca.

### Cuatro cosas que no se deducen del código

**El primer tiempo se aplicó el 19/10/2026 y la tabla quedó dos meses sin que
nadie la escribiera.** Su `insert` dentro de la migración fue la única
escritura que hubo, así que era una foto de ese día: al 21/12 tenía 378 pedidos
afuera, entre el 20/08 y el 17/12. Eso es lo que invirtió el orden del segundo
tiempo — primero `scripts/filas-hijas-al-dia.mts` (379 filas, y deja 2.339 de
2.339), después el trigger. **Un reflejo calculado sobre una tabla incompleta
le borra el proveedor a los que falten, y lo hace en silencio.**

**El nombre se parte con la regla de todos o ninguno.** Se parte por coma sólo
si cada pedazo resuelve contra el catálogo; si alguno no resuelve, el texto
entero vale como un nombre solo. El caso que lo justifica no es teórico:
`claveProveedor()` saca los sufijos societarios, así que `"Torraco Pablo
Javier, S.A."` se partiría en `TORRACO PABLO JAVIER` y `""`. El pedazo vacío no
resuelve y la razón social queda entera. Medido el 21/12: los 22 nombres con
coma del catálogo eran los 22 listas, y **21 de los 22 se parten limpio**. El
único que no es `TORRACO, CT PROYECTOS`, porque `CT PROYECTOS` no figura en el
catálogo — y por eso es el único proveedor-lista que quedó activo. El día que
alguien lo cree, la sincronización parte ese nombre sola.

**El catálogo crecía solo, y ahí era donde.** Lo creaba
`asegurarProveedores()` al ver una combinación nueva en la planilla: de 19
nombres-lista el 19/10 a 22 el 21/12, ninguno cargado a mano. El partidor va
delante de esa creación, que es el punto exacto donde deja de crecer.

**Hay un tercer trigger que el diseño de octubre no tenía**, y es el que vuelve
reflejo a la columna de verdad: un `before update` que la pisa cuando el pedido
tiene filas hijas. Sin él la columna se puede seguir escribiendo a mano, y el
día que alguien lo haga sin tocar la tabla hija las dos formas dirían cosas
distintas y ganaría la que corrió última, sin que nada avise. Sólo pisa cuando
hay filas hijas, así que un pedido que nunca tuvo proveedor no se toca.

### Lo que sí hay que seguir escribiendo

La escritura de `proveedor_id` en el upsert de la sincronización **no sobra**.
El trigger es un `before update`, y en el INSERT de un pedido nuevo todavía no
hay filas hijas que mirar — se escriben después, porque antes no existe el id.
En un alta ésa es la única escritura que pone el valor; en un update el trigger
la pisa con lo mismo y queda de red.

### Lo que esto NO arregla

**Odoo.** `compras_odoo_ordenes` tiene `primary key (requerimiento_id,
empresa_id)`, que asume una orden por requerimiento y empresa; una orden de
compra de Odoo tiene **un** proveedor, así que un pedido repartido entre cuatro
necesita cuatro órdenes y hoy no entran. Sigue sin frenar a nadie porque
**ninguno de los 23 pedidos repartidos llegó nunca a Odoo** — pero la cola de
órdenes que podría toparse con eso pasó de 9 el 19/10 a 86 el 21/12. Es otro
riesgo y otro módulo.

**El monto.** Queda en null en 19 de los 21, y va a quedar así mucho tiempo.
**No se reparte en partes iguales**: un `$57.976.672` atribuido a TORRACO que
nadie verificó se lee igual que uno medido. Lo que gana el modelo no es saber
cuánto, es **saber que no lo sabe** en vez de contestar con un proveedor
inventado.
