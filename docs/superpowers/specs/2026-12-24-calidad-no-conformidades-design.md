# No conformidades de Calidad — lo que se fue de límite, y la queja del cliente

Diseñado el 24 de diciembre de 2026, a partir de los puntos 3 y 4 del pedido de
Calidad. Es el cuarto frente del módulo, después de envases, carbonilla y
ensayos.

## Qué es una no conformidad, y qué no

**Una no conformidad es una muestra que superó un límite. Siempre.** Esa es la
definición y la dio el usuario con todas las letras; acá queda escrita porque
es lo que evita el malentendido que ya estuvo a punto de pasar.

**El desvío estándar no es un desvío.** Son dos cosas con el mismo nombre en
castellano y significan lo contrario:

- El **desvío estándar** es dispersión: cuánto varían entre sí las muestras de
  un producto. **Todas las muestras tienen uno**, y tenerlo no las hace no
  conformes. Vive en `/calidad/ensayos/indicadores`, que es donde se mira el
  conjunto, y **no va en el reporte diario** — ese informe tiene una columna
  por muestra, ahí la dispersión de un conjunto no significa nada y además es
  el papel que sale de la empresa.
- Una **no conformidad** es un hecho puntual: esta muestra, este día, se fue de
  este límite.

Confundirlas haría que el registro se llene de filas que no son nada.

## Una muestra es una no conformidad, no una por tamiz

Con que **un solo tamiz** se vaya de límite, la muestra ya es no conforme. Y
una muestra que se va en tres mallas es **una** no conformidad, no tres: lo que
se desvió es la granulometría de esa muestra. El detalle de qué
determinaciones se fueron vive adentro del registro.

Si fueran tres, un ensayo malo aparecería tres veces en el listado y cualquier
conteo mensual mentiría por un factor que cambia con cada muestra.

## Las cinco cosas que se midieron, y que decidieron el diseño

Medidas el 24/12/2026 contra la base de producción.

### 1. Hoy sólo 8 de 93 pares (producto, determinación) tienen límite

O sea que **el registro nace dormido**: aplicado sobre las 223 muestras del
archivo, el único evento fuera de límite de toda la historia es el acumulado
#200 de la Cal del 09/12/2026.

Esto **no** es un problema del diseño y no hay que compensarlo: el usuario va a
cargar los límites. Pero sí decide dos cosas. Primero, que la pantalla tiene
que decir **cuántos productos no tienen ningún límite**, porque «0 no
conformidades» y «nadie cargó un límite» no se parecen en nada — es la misma
frase que ya está en el listado de ensayos. Y segundo, que la primera prueba
real de esto no puede ser hoy: hasta que haya límites, la mitad automática no
tiene con qué dispararse.

### 2. Despacho dejó de cargarse el 01/10/2026

**Ésta es la que cambia el pedido.** Las órdenes de carga van 242 en julio,
355 en agosto, **402 en septiembre, 1 en octubre y ninguna desde entonces**.
La última es del 01/10/2026 y son 1.998 en total.

Así que una queja cargada hoy **no tendría contra qué cruzarse**: entre la
última orden de carga y la primera muestra de ensayos (07/10/2026) no hay un
solo día en común. El cruce no es difícil, es que no hay datos de los dos lados
al mismo tiempo.

(Las **recepciones** de Despacho sí siguen vivas —la última es del
23/12/2026—, pero son entradas de proveedores: no sirven para una queja de un
cliente.)

### 3. Aunque Despacho volviera, el remito no está en el sistema

`odoo_picking_name` está cargado en **1 de 1.998** órdenes de carga (0,1 %). Lo
que la orden sí tiene es `numero`, que es el Nº preimpreso del talonario
—14221, 14208— y es otra cosa.

O sea que «buscá el remito tal» no se puede contestar aunque se retome la
carga, salvo que alguien empiece a guardar el remito.

### 4. El cliente y el producto de Despacho son texto libre, y no son los de Calidad

`cliente_raw` tiene **487 formas distintas** para lo que serán unos cien
clientes: *Saint Gobain* 173 y *saint* 40 son dos, *Techflex* 62 y *techflex*
54 también. `producto_raw` tiene **218 formas** —*Filler a granel* 438,
*filler a granel* 277, *Filler en Tolva* 116—.

Y lo más duro: **esos productos no son los de ensayos.** Lo que se despacha es
«Filler a granel»; lo que se ensaya es *Filler 1* y *Filler 2*, que son el
mismo material en dos líneas. *Despacho a Emapi* y *Despacho a Kartonsec*, del
lado de Calidad, no son productos sino destinos.

Enlazar eso automáticamente sería enlazar al que se le parece, que en este repo
es peor que dejar en null.

### 5. El cruce con las muestras sí funciona, pero con ventana y no con el día exacto

Acá los dos lados son el mismo catálogo, así que el cruce es directo. Lo que no
es obvio es la ventana. Los cuatro productos que se ensayan seguido tienen
muestra en el **55 % a 68 % de los días**:

| Producto | Muestras | Días con muestra | % de días | Mayor hueco |
|---|---|---|---|---|
| Cal | 51 | 41 | 66 % | 7 días |
| Filler 2 | 43 | 42 | 68 % | 7 días |
| Filler 1 | 43 | 39 | 63 % | 8 días |
| Calcio 0-2 | 37 | 34 | 55 % | 11 días |
| Despacho a Kartonsec | 20 | 16 | 26 % | 14 días |

Con el **día exacto**, una de cada tres quejas no encuentra nada — y «no hay
muestra ese día» se lee como «no se ensayó», que no es lo mismo que «no se
ensayó ese día pero sí el anterior». Con **±3 días** quedan en promedio unas
tres muestras, que es una lista corta de leer y tapa casi todos los huecos.

Por eso la ventana es ±3 días, **y la pantalla la dice**: un listado que no
nombra su ventana invita a concluir que ésas son todas las muestras del
producto.

## Lo que sale de ahí

**Los tres campos de la queja —fecha de carga, remito, cliente— se guardan como
texto que escribe laboratorio, y no se cruzan con nada.** Es exactamente lo que
el usuario ya aceptó para el cliente («lo completa laboratorio y lo comparte»),
extendido a los otros dos por lo medido arriba.

**Lo que sí se cruza es el producto contra las muestras**, que es la mitad que
contesta la pregunta que importa: *¿qué dio el ensayo del material del que se
quejaron?*

El cruce con los despachos queda escrito como lo que falta, no como lo que se
descartó: el día que Despacho se vuelva a cargar **y** empiece a guardar el
remito, se agrega. Nada de este diseño lo impide.

## Goals

- Que quede registro de toda muestra que se fue de límite, con qué se hizo al
  respecto y cuándo se cerró.
- Que una queja de un cliente entre por el mismo lugar, porque es lo mismo
  visto desde afuera.
- Que desde una queja se vea en un clic qué dieron los ensayos de ese producto
  por esos días.
- Que se pueda compartir una no conformidad por correo **cuando una persona lo
  decide**, no sola.

## Non-goals

- **Las consultas de clientes que no son quejas.** El usuario las sacó: «por
  ahora capaz no es necesaria esa sección». Una consulta no se investiga ni se
  cierra igual, y meterla obligaría a elegir el tipo antes de saber en qué va a
  terminar.
- **Mandar el correo de respuesta al cliente.** Se registra que se respondió;
  el correo lo manda una persona desde su casilla.
- **Una no conformidad interna sin muestra.** Hoy no se abre esa puerta.
- **Cualquier aviso automático**, ni push ni correo. Ver abajo.

## Anti-goals

Cosas que harían fracasar esto aunque funcione:

- **Que el registro se llene de filas que no son no conformidades.** Si entra
  cualquier cosa «a modo de registro», en tres meses nadie lo mira. La puerta
  es el límite.
- **Que una no conformidad se cierre sola, o que se pueda cerrar sin decir qué
  se hizo.** Un registro de cierres vacíos es peor que no tenerlo: afirma que
  se intervino.
- **Que una queja enlace a un despacho equivocado.** Ver la medición 4.

## Interna y externa: dónde se tocan las dos respuestas

El usuario dijo dos cosas que parecen chocar y no chocan:

- «¿Un desvío puede nacer sin muestra?» → **de momento no.**
- «Una queja sería una no conformidad pero externa, así que es lo mismo.»

Una queja de un cliente **no tiene muestra** —el material ya se fue— y sin
embargo es una no conformidad. La lectura que las junta: **la regla de «siempre
con muestra» es de la interna.** Es lo que la hace medible: una no conformidad
interna nace de un número que el laboratorio midió. La externa nace de que
alguien de afuera reclamó, y ahí lo que la ancla es la carga.

Por eso es **una tabla con dos orígenes** y no dos tablas: lo que se hace
después —investigar, intervenir, cerrar, compartir— es idéntico, y un listado
partido obligaría a mirar en dos lados para saber cuántos problemas hubo en el
mes.

## Approaches

Se consideraron tres maneras de construirlo.

**A. Dos tablas, una de desvíos internos y otra de quejas.** Descartada: el
ciclo de vida es el mismo y el 80 % de las columnas también. El costo aparece
en el primer informe mensual, que tendría que unir dos consultas y conciliar
dos numeraciones.

**B. Reusar `mensajes` (la mensajería interna) sobre la muestra.** Tentadora,
porque el hilo ya existe y ya manda correo al mencionado. Descartada: un hilo
no tiene estado, no se cierra, no se cuenta y no se filtra. «¿Cuántas no
conformidades abiertas hay?» no se contesta con mensajes. Pero el hilo **se
monta igual** sobre la no conformidad, que es para lo que sirve: la
conversación alrededor del registro.

**C. Una tabla con `origen`, estado abierta/cerrada, y el cruce por producto.**
**Elegida.** Es la que sostiene el listado único y el conteo mensual, y la que
deja que la queja y el desvío interno compartan la pantalla de resolución.

## El modelo

Una tabla nueva, `calidad_no_conformidades`:

| Columna | Qué es |
|---|---|
| `numero` | correlativo visible, `generated by default` |
| `origen` | `interna` \| `externa` |
| `muestra_id` | la muestra que se fue de límite. **Obligatoria en `interna`**, null en `externa` |
| `producto_id` | de qué producto habla. Se copia de la muestra en la interna; se elige a mano en la externa |
| `cliente`, `remito`, `fecha_carga` | **texto y fecha que escribe laboratorio**, sin cruzar (medición 2 a 4). Sólo en `externa` |
| `descripcion` | qué pasó, obligatorio |
| `detectada_el` | el día del hecho, no el de la carga |
| `que_se_hizo` | la intervención. Se puede escribir al abrir o después |
| `respondida_el` | cuándo se le contestó al cliente. Sólo `externa` |
| `estado` | `abierta` \| `cerrada` |
| `cerrada_el`, `cerrada_por` | |

Tres cosas de la tabla que no se deducen leyéndola:

- **`muestra_id` lleva un `unique` común y no un índice parcial.** Una muestra
  es una no conformidad y no dos; los null de las externas no chocan entre sí
  en Postgres, así que el unique pelado alcanza. Un índice parcial serviría
  igual para la unicidad pero **no como destino de `ON CONFLICT`** (trampa #2
  del README de migraciones), y la detección automática lo necesita.
- **`estado` es columna y no se deriva.** A diferencia de las condiciones de
  Seguridad e Higiene, donde el estado sale de dos fechas, acá cerrar es un
  acto con fecha y autor y no la consecuencia de otra cosa.
- **`muestra_id` va con `on delete restrict`.** Borrar una muestra que tiene
  una no conformidad abierta tiene que fallar y no llevarse el registro en
  silencio: lo que se midió mal es justamente lo que hay que poder mirar
  después.

## Cómo nace

**La interna nace sola.** Cuando se guarda o se corrige una muestra y queda
fuera de un límite, se crea la fila. El `ON CONFLICT` sobre `muestra_id` hace
que corregir dos veces la misma muestra no abra dos registros.

**No se hace backfill de las 223 muestras viejas.** Cuando se carguen los
límites, muestras ya cargadas van a pasar a estar fuera de límite, y crearlas
todas de golpe metería al registro decenas de filas que nadie miró y que
nacerían abiertas. En su lugar la pantalla muestra **«N muestras fuera de
límite sin registro»** con un botón por fila. El listado de ensayos ya calcula
ese «fuera de límite» en vivo, así que el dato existe sin guardar nada.

**La externa la carga una persona**, desde un botón propio.

## Cómo se avisa: no se avisa

**Ningún push, ningún correo automático.** Lo pidió así el usuario: «podría
agregarse un botón que permita compartir el desvío por mail, a decisión del
usuario».

Y es lo correcto por el criterio que ya está escrito en
`lib/core/avisoAlInstante.ts`: para interrumpir hace falta que haya una
**persona nombrada** esperando y que **nada avance** hasta que decida. Acá no
hay ninguna de las dos — una no conformidad la revisa Calidad cuando puede, y
no hay una lista de aprobadores. Un aviso instantáneo acá sería el cuarto
emisor con dos de tres condiciones, y el precedente de la Agenda es un
precedente y no un permiso.

El botón **«Compartir por correo»** copia el patrón de
`/rrhh/correo-novedades`: una persona ve el texto tal cual va a salir y elige a
quién mandárselo.

## Quién hace qué

Cualquiera con acceso a Calidad puede cargar una queja —lo confirmó el usuario:
la completa laboratorio—. Cerrar es de `edicion` para arriba.

Lo que se audita, siguiendo la regla del repo y el precedente de las
condiciones de Seguridad e Higiene: **cerrar**, **reabrir** y **borrar**.
Cerrar lleva `valor_anterior`/`valor_nuevo` porque es un `corregir` de estado;
borrar lleva adentro lo que la fila decía, porque acá —como en el CRM— no hay
archivo de origen en ningún bucket.

## Lo que queda para quien lo construya

- Si el hilo de mensajería se monta en esta primera vuelta o en la siguiente.
  `ENTIDADES[tipo].puedeVerlo` tendría que espejar la policy de SELECT de la
  tabla, que es un contrato que nada comprueba.
- La forma exacta del correo que arma el botón de compartir.
- Si el listado filtra por producto, por estado o por los dos.

## Lo que necesita una persona antes de que esto sirva

1. **Correr la migración** en el editor SQL de Supabase. Ningún agente puede.
2. **Cargar los límites.** Sin ellos la mitad automática no se dispara nunca y
   el registro queda sólo para quejas (medición 1).
3. Decidir si Despacho se vuelve a cargar, que es un problema más grande que
   este módulo y que apareció midiendo para él (medición 2).
