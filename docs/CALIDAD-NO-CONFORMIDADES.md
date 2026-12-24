# Calidad — No conformidades

El registro de lo que salió fuera de límite, por las dos puntas: lo que
encuentra el laboratorio midiendo, y lo que reclama un cliente.

Vive en `app/(app)/calidad/no-conformidades`, `lib/calidad/noConformidades` y
`app/api/calidad/no-conformidades`.

- Diseño: [spec](superpowers/specs/2026-12-24-calidad-no-conformidades-design.md)
- Plan: [plan](superpowers/plans/2026-12-24-calidad-no-conformidades.md)

---

## Lo primero: una no conformidad es superar un límite. Siempre

Es la frase del usuario y conviene no perderla, porque es lo que separa este
módulo de la estadística que vive al lado:

> todas las muestras van a tener un desvío estándar, pero eso no lo hace no
> conforme, la no conformidad depende siempre de superar los límites

**El desvío estándar no es un desvío.** Es dispersión, lo tienen las 240
muestras cargadas, y está en `/calidad/ensayos/indicadores` desde el punto 2.
Una no conformidad es otra cosa: un valor contra un límite que alguien cargó.

De ahí sale casi todo lo demás. En particular: **sin límite cargado no hay
fuera de límite, por alto que sea el número.** Medido el 24/12/2026, hay **9
límites cargados sobre 93 pares (producto, determinación) que tienen dato**, o
sea menos del 10 %. El caso normal es que el producto no tenga ninguno, y ahí
el sistema no registra nada. Un valor absurdo no es un desvío si nadie dijo
contra qué.

Por eso el encabezado del listado dice **dos** números y no uno: cuántas
abiertas y **cuántos productos no tienen ningún límite cargado**. Un registro
vacío puede querer decir dos cosas muy distintas —que todo salió bien, o que
no hay contra qué medir— y sin el segundo número se lee siempre como la
primera.

## Una muestra es UNA no conformidad, aunque se vayan tres tamices

También del usuario, sobre la granulometría:

> es un desvío, porque lo que se desvía en si es la granulometría de la
> muestra. con un solo tamiz que se vaya de límite, ya sería un desvío

Así que `descripcion` lleva todo en una línea —`Retenido #50: 5 (máx 3) ·
Acumulado #200: 38,2 (máx 37)`— y la tabla tiene un **`unique` sobre
`muestra_id`**. Lo arma `resumenDelDesvio()` de
[lib/calidad/noConformidades/desvio.ts](../lib/calidad/noConformidades/desvio.ts).

**Ese unique es común y no parcial, y eso no es cosmético**: es el destino del
`ON CONFLICT` del upsert que abre la fila, y un índice parcial no sirve para
eso. Es la trampa #2 del [README de migraciones](../supabase/migrations/README.md),
que ya mordió dos veces en este repo.

## Interna y externa son la misma cosa por dos lados

> una queja sería una no conformidad pero externa, así que es lo mismo

Una tabla, una columna `origen`. Lo que cambia es cómo nace y en qué se ancla:

| | `interna` | `externa` |
|---|---|---|
| Quién la encuentra | el laboratorio, midiendo | el cliente |
| Cómo nace | **sola**, al cargar o corregir la muestra | la carga una persona |
| Se ancla en | `muestra_id` (obligatorio) | `cliente` (obligatorio) |
| Se cruza con los ensayos | ya **es** un ensayo | por producto y fecha, ±3 días |

**Una interna no se decide: se calcula.** No hay botón de «marcar como no
conforme» en la carga de muestras, porque no hay nada que opinar — la muestra
superó un límite o no. Lo hace `abrirLaNoConformidad()` de
[registrarElDesvio.ts](../lib/calidad/noConformidades/registrarElDesvio.ts),
que llaman el POST y el PATCH de muestras.

**Nada se recalcula ahí.** Sale de `evaluarMuestra()`, la misma función que
pinta de rojo el listado de ensayos y el formulario de carga. Si esto hiciera
su propia cuenta habría dos criterios de «fuera de límite» y el registro
podría contradecir a la pantalla donde se cargó la muestra.

## Tres cosas del alta automática que no se deducen del código

**`ignoreDuplicates` es la mitad que importa.** Corregir una muestra que ya
tenía registro **no lo pisa** —se perdería el `que_se_hizo` que alguien
escribió— y tampoco abre uno segundo.

**Una muestra que se corrige y queda adentro conserva su registro.** Pasó de
verdad; borrarlo sería decir que no pasó. Se cierra, no se borra.

**Y lo que eso cuesta, que conviene saber antes de tocarlo**: como el upsert
nunca actualiza, corregir una muestra **no corrige la no conformidad que esa
muestra abrió**. Tres casos concretos:

- Se cierra la N° 12 por «Humedad: 38,2 (máx 37)»; después se corrige la
  muestra y la humedad real era 50. El registro queda cerrado afirmando 38,2,
  y **el desvío grande no existe para el conteo del mes**. Es el que más
  duele de los tres.
- Un error de tipeo en el número queda fosilizado en la `descripcion`, aunque
  la muestra ya se haya corregido. La única salida es borrar la no
  conformidad, que sí se audita.
- Si la corrección cambia el `producto_id`, la fila queda bajo el producto
  viejo y el filtro por producto del listado la esconde.

Son consecuencias conocidas de preferir no pisar nunca un `que_se_hizo`
escrito a mano. Si alguna empieza a molestar, el arreglo no es sacar
`ignoreDuplicates` —eso pisaría la intervención— sino actualizar sólo
`descripcion` y `producto_id` cuando la no conformidad siga abierta.

**`detectada_el` es la fecha de la muestra y no la de hoy.** El desvío pasó el
día que se midió. Con la fecha de carga, una muestra vieja corregida hoy
contaría en el mes equivocado.

## No hay backfill, y eso es a propósito

Cuando se carguen los límites que faltan —hoy 9 de 93— muestras ya guardadas
van a pasar a estar fuera de límite. Crearles la fila a todas de golpe metería
al registro decenas de no conformidades abiertas que nadie miró, y un registro
que nadie leyó la primera vez no se lee nunca más.

En vez de eso, el listado lleva un bloque **«N muestras fuera de límite sin
registro»** con un botón por fila. El dato existe sin guardar nada: el «fuera
de límite» ya se calcula en vivo. Lo contesta `muestrasFueraSinRegistro()` de
[consultas.ts](../lib/calidad/noConformidades/consultas.ts), y el botón llama a
`/api/calidad/no-conformidades/desde-muestra`, que usa **la misma función que
el alta automática**: una muestra que no está fuera de límite no abre nada por
más que se apriete.

## Los tres campos de la queja son texto suelto, y está medido

`cliente`, `remito` y `fecha_carga` no son enlaces a nada. La pantalla lo dice
con todas las letras —«se guardan como referencia; hoy no se cruzan con
Despacho»— para que nadie los tipee con cuidado esperando que el sistema
encuentre el despacho.

Lo que se midió el 24/12/2026 contra la base de producción:

- **Despacho dejó de cargarse el 01/10/2026.** Órdenes de carga: 242 en julio,
  355 en agosto, **402 en septiembre, 1 en octubre, 0 desde entonces**. Total
  1.998 filas, de 2026-04-15 a 2026-10-01. Los ensayos arrancan el 07/10, así
  que **no hay un solo día en común**: cruzar contra Despacho hoy no devuelve
  nada, siempre.
- **El remito está cargado en 1 de 1.998 órdenes** (`odoo_picking_name`, 0,1 %).
  El campo `numero` es el N° del talonario (14221), que es otra cosa.
- **`cliente_raw` tiene 487 formas distintas** para alrededor de cien clientes:
  *Saint Gobain* 173 y *saint* 40; *Techflex* 62 y *techflex* 54.
- **`producto_raw` tiene 218 formas** —*Filler a granel* 438, *filler a granel*
  277— y no son los 23 productos de ensayos.

Es la regla de siempre en este repo: **enlazar al que se le parece es peor que
dejar en null.** Un enlace equivocado no se nota nunca.

**Hay una decisión del usuario pendiente detrás de esto**: si Despacho se
vuelve a cargar. Si vuelve, el cruce por remito pasa a ser posible y vale
revisarlo.

## La ventana es de ±3 días, no del día exacto

Lo único que **sí** se cruza es el producto, porque ahí los dos lados son el
mismo catálogo: las muestras de ese producto alrededor de esa fecha.

Y no es el día exacto. Medido el 24/12/2026 sobre el período 07/10 a 17/12 (62
días sin domingos):

| Producto | Muestras | Días con muestra | Cobertura | Hueco más largo |
|---|---|---|---|---|
| Cal | 51 | 41 | 66 % | 7 días |
| Filler 2 | 43 | 42 | 68 % | 7 días |
| Filler 1 | 43 | 39 | 63 % | 8 días |
| Calcio 0-2 | 37 | 34 | 55 % | 11 días |
| Despacho a Kartonsec | 20 | 16 | 26 % | 14 días |

**Con el día exacto, una de cada tres quejas no encuentra nada**, y «no hay
muestra ese día» se lee como «no se ensayó», que no es lo mismo que «no se
ensayó ese día pero sí el anterior». Con ±3 quedan unas tres muestras: una
lista corta de leer que tapa casi todos los huecos. Vive en
[muestrasCercanas.ts](../lib/calidad/noConformidades/muestrasCercanas.ts), y
**la pantalla escribe el rango** (`del 07/11/2026 al 13/11/2026`): un listado
que no nombra su ventana invita a leerlo como «todas las muestras del
producto».

Y **sin producto elegido no se muestra una lista vacía**: se dice «elegí un
producto para ver los ensayos de esos días». Una lista vacía afirma que no
hubo ensayos, que es una respuesta; la verdadera es que nadie preguntó.

## El SdG no avisa nada de esto, y el porqué importa

**No hay push ni correo automático en este módulo.** El criterio de
[lib/core/avisoAlInstante.ts](../lib/core/avisoAlInstante.ts) pide tres cosas,
y acá fallan dos:

1. **Una persona nombrada esperando** — no hay lista de responsables de una no
   conformidad, como sí la hay en `compras_aprobadores`. ❌
2. **Nada avanza hasta que decida** — el laboratorio sigue trabajando igual. ❌
3. **Acaba de pasar** — sí. ✓

Lo que sí hay es un **botón de compartir**, que fue lo que pidió el usuario:

> podría agregarse un botón que permita compartir el desvío por mail, a
> decisión del usuario

Muestra el texto tal cual va a salir antes de mandarlo, como
`/rrhh/correo-novedades`, y quien aprieta elige los destinatarios. Si
`estaConfigurado()` da false, la pantalla lo dice en vez de ofrecer un botón
que falla al apretarlo.

**Ver el texto pide acceso; mandarlo pide `puede_editar_calidad`.** Mandar
sale del sistema, con el cuerpo de la no conformidad adentro y la firma del
SdG abajo; que eso pidiera menos permiso que cerrarla estaba al revés. La
excepción de la carga de quejas —que sí la hace cualquiera con acceso— es para
**anotar** lo que un cliente reclamó, no para mandar correo en nombre de la
empresa.

Y los destinatarios no van tal cual vienen: pasan por
[destinatarios.ts](../lib/calidad/noConformidades/destinatarios.ts), que
revisa la forma, saca repetidos y pone un tope de 10. El tope no es contra un
ataque —quien llega ahí tiene sesión— sino contra pegar una lista entera sin
querer. **Qué dominios pueden recibir lo sigue decidiendo el Apps Script**,
que es el que tiene la lista: repetirla acá serían dos listas que se van a
separar.

**Y el correo de respuesta al cliente lo manda otro**, también del usuario:
«estoy de acuerdo con registrar si hubo una respuesta pero el correo lo manda
otro». Por eso `respondida_el` es una fecha que alguien anota y no un envío.

## Qué se audita acá y qué no

Sigue la línea de `seguridad-higiene/condiciones/[id]`, que es el caso más
parecido del sistema: **lo que `auditar()` cubre en este repo es lo que no
tiene vuelta atrás**, no todo lo que parece importante.

**Cerrar NO se audita** —mientras no destruya nada—. Escribe `que_se_hizo`,
`cerrada_el` y `cerrada_por`: tres datos nuevos, y se deshace reabriendo.

**Pero cerrar con un `que_se_hizo` distinto del que había sí se audita, igual
que corregirlo.** La regla es una sola y vive en
[intervencion.ts](../lib/calidad/noConformidades/intervencion.ts), porque las
dos ramas del PATCH la necesitan. Que viviera sólo en la de corregir fue un
bug encontrado en la revisión: el mismo destrozo dejaba rastro apretando
«Guardar» y no apretando «Cerrar».

Y **no se puede cerrar una ya cerrada**: volvería a estampar `cerrada_el` y
`cerrada_por`, que son justo los dos campos cuya permanencia es el argumento
para no auditar el cierre. Si ese argumento se cae, la decisión de no auditar
se cae con él.

**Las tres que sí:**

- **Reabrir** borra `cerrada_el` y `cerrada_por`, que son el único lugar donde
  quedaba cuándo se cerró y quién. Es el reverso exacto del argumento de
  arriba: cerrar se deshace **porque** reabrir no.
- **Corregir un `que_se_hizo` que ya tenía texto.** Es la intervención que
  alguien escribió, no hay historial de versiones, y pisarla la pierde.
  Escribirla por primera vez no entra: no destruye nada.
- **Borrar.** Se lleva la fila entera y **no hay archivo de origen en ningún
  bucket**, a diferencia del cuaderno de un contratista: la fila de `auditoria`
  es lo único que queda. Por eso lleva adentro el número, el origen, la
  descripción, el cliente y el remito.

En los tres, el registro va **antes**: si no entra, no se hace.

## Dos contratos que nada comprueba

**La policy y el POST dicen cosas distintas, a propósito.** La tabla exige
`puede_editar_calidad()` para escribir, que es el piso del módulo; el POST de
una queja gatea con `tieneAccesoCalidad()` y usa el cliente admin, porque el
pedido decía que la carga **cualquiera con acceso a Calidad** —esta pantalla
existe como soporte a Ventas, y quien vende tiene que poder anotar el reclamo
que recibió—. La policy es el piso; la ruta lo abre para este caso. Quien le
hable a la tabla sin pasar por la ruta se topa con la policy.

**`on delete restrict` sobre `muestra_id`.** Borrar una muestra que tiene no
conformidad dejaría un registro que afirma un desvío sin el dato que lo
probaba. Postgres lo frena con un `23503` que nadie entiende, así que el DELETE
de muestras lo traduce **con el número adentro**: «No se puede borrar: esta
muestra tiene una no conformidad registrada (N° 12)». El número es lo único
que deja encontrar la fila para cerrarla o borrarla primero.

## Las dos respuestas que las pantallas de Ensayos tienen que leer

Esto no está en `lib/calidad/noConformidades` sino en las dos pantallas
viejas, y **las dos lo tenían roto** hasta la revisión del 24/12/2026:

- **El `aviso`.** El POST y el PATCH de muestras devuelven `{ aviso }` cuando
  la muestra se guardó pero su no conformidad no se pudo registrar. Es un
  aviso y no un error —la muestra está guardada—, así que no puede volver por
  el camino del error. La carga lo pasa a la ficha en el `?aviso=` y la ficha
  lo muestra arriba. Si nadie lo lee, **la mitad automática del módulo puede
  estar sin registrar nada durante semanas** sin que ninguna pantalla lo diga:
  es exactamente lo que pasaba, y es la regla de siempre —un fallo que no se
  distingue de un éxito no es un registro—.
- **El 409 del borrado.** El botón «Borrar» de una muestra tiene que mirar
  `res.ok`. Navegar igual dejaba al usuario creyendo que borró, viendo la fila
  en el listado, y concluyendo que el listado está desactualizado.

## El tercer lado del mismo problema: `r.json()` sin guarda

Lo encontró abrir las pantallas en un navegador, que es lo único que podía
encontrarlo: no lo ve `tsc`, ni la suite, ni el build, ni ninguno de los seis
scripts.

**Con la sesión vencida el proxy redirige al login, `fetch` sigue el redirect,
y la respuesta llega `ok`, 200 y HTML.** Ahí `await r.json()` tira
`SyntaxError: Unexpected token '<'`; como el `await` estaba suelto, la promesa
queda rechazada sin que nadie la agarre y el `setGuardando(false)` que venía
después **no corre nunca**. El botón se queda en «Guardando…», deshabilitado y
sin mensaje: para quien lo usa, el sistema se colgó.

Los cuatro handlers de este módulo pasan por
[leerLaRespuesta.ts](../lib/calidad/noConformidades/leerLaRespuesta.ts), que
separa los dos casos a propósito —«se cerró la sesión» se arregla recargando y
«el servidor contestó 502» no— y **conserva el cuerpo en el error**, porque
`validar()` manda `problemas` con la lista entera y quedarse con el primero
tiraría justo lo que esa decisión del repo compró.

**Lo que esto NO arregla, y es lo que hay que saber: son 157 archivos de
`app/` con el mismo `await r.json()` suelto**, medido el 24/12/2026. O sea que
es la convención de la casa y no algo que este módulo haya roto; el ayudante
vive acá y no en `lib/core/` por eso mismo, y es el candidato a promover el día
que ese trabajo se haga.

## Lo que sólo se puede comprobar en la primera corrida real

Lo verificado hasta acá es: los tests puros (46), `tsc`, el build completo con
las seis rutas nuevas y `revisar-responsive`. Lo que **no** se pudo comprobar,
porque la migración la corre una persona a mano:

- que el `onConflict: "muestra_id"` del upsert no duplique ni pise —lo resuelve
  Postgres del otro lado del cable, y ningún test de este repo lo alcanza—;
- que el `23503` del DELETE llegue con ese código y el mensaje salga en
  castellano;
- las tres pantallas en un navegador, incluido a 375 px.

Son lo primero que hay que mirar cuando esto se use por primera vez.

**Y hay una ventana entre el push y la migración.** El deploy es automático y
el SQL lo corre una persona, así que mientras la tabla no exista: la pantalla
`/calidad/no-conformidades` da 500 —a propósito: mostrar un registro vacío
sería peor—, la tarjeta del tablero dice «—» en vez de un número (`contar()`
devuelve null y `n()` lo dice), y **una muestra fuera de límite se guarda
igual pero la ficha avisa que no se pudo registrar**. Eso último es raro hoy
—con 9 límites cargados, 1 de 240 muestras está fuera— pero es visible. Lo
ordenado es correr la migración antes de que el deploy llegue a producción.
