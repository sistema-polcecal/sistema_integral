# Compras — enlazar un proveedor con Odoo

**Fecha:** 03/12/2026
**Estado:** diseño acordado, sin empezar
**Pantalla:** `/compras/proveedores`
**Tabla:** `proveedores_odoo` (migración `20260903091434`)

---

## Qué se pide y por qué

El pedido textual fue: «Necesito un botón en Compras → Proveedores para enlazar
el proveedor con el odoo», y el caso concreto detrás: «Quiero anidar Garelli con
el ODOO».

Sin una fila en `proveedores_odoo` **no hay `partner_id`, y sin `partner_id` no
hay orden de compra posible**. O sea que un proveedor sin enlace es un proveedor
al que no se le puede comprar desde el SdG, por más que esté en el padrón y
tenga presupuestos cargados.

## El estado de hoy, medido

Medido el 03/12/2026 contra la base conectada (Supabase de producción y el Odoo
de `.env.local`, que es **staging** — ver «La trampa de las dos bases»):

| | |
|---|---|
| Proveedores en el padrón | **333**, todos activos |
| Enlazados | **130** (221 filas: 115 POLCECAL, 106 POLYSAN, **91 en las dos**) |
| Sin enlace | **203** |
| …de esos, con CUIT **que sí está en Odoo** | **63** |
| …con CUIT que **no** está en Odoo | **20** |
| …**sin CUIT** | **120** |
| Partners con `supplier_rank > 0` en Odoo | 670, con 453 CUIT distintos |
| Enlaces guardados que **siguen siendo válidos** | **221 de 221** |

Dos cosas que esa tabla dice y que son el cimiento de todo el diseño:

**Ningún enlace guardado está roto.** Los 221 apuntan a un partner que existe y
cuyo `vat` es el CUIT con el que se enlazó. No hay nada que reparar: lo que hay
es un padrón a medio enlazar.

**El padrón del SdG no tiene CUIT repetidos.** Cero grupos, y un solo CUIT con
el dígito verificador mal entre los 83 sin enlace. O sea que el freno
`cuitRepetidoEnSdG` del cruce masivo hoy no frena a nadie. Eso es una propiedad
frágil, no una garantía: ver «El CUIT que se copia puede crear el primer
repetido».

**Y casi nadie declara de qué empresa es.** De los 203 sin enlace, **202 tienen
`empresa_id` en null y `trabaja_con_ambas` en false**; el único que declara
empresa es Garelli. En el padrón entero son 92 de 333. Esto es lo que más forma
le da a la fase B y casi se nos pasa, porque **el ejemplo elegido es justo la
excepción**.

### Garelli es el caso fácil, y por eso es revelador

| | |
|---|---|
| SdG | `GARELLI JUAN CARLOS` · CUIT `20126968753` · POLCECAL · **0 enlaces** |
| Odoo | partner **876** · `GARELLI JUAN CARLOS` · vat `20126968753` · Polcecal S.A · activo, sin padre, `supplier_rank` 5 |

El CUIT es idéntico en los dos lados. **Nadie tiene que elegir nada**: el cruce
masivo que ya está escrito y probado lo enlaza solo. Garelli no está suelto
porque falte lógica.

### Por qué está suelto: el cruce masivo no tiene pantalla

`/api/odoo/proveedores/enlazar` existe, es `POST`, está cerrada con
`es_admin_check` y hace exactamente esto. **Ninguna pantalla del sistema la
llama** — se comprobó con `git grep` sobre `app/(app)`, `components` y `lib`:
las únicas menciones son comentarios en tests y en `partnerDeProveedor.ts`. Hoy
sólo se puede disparar con un `curl` contra producción, con una sesión de admin.

Ésa es la causa de los 63. No es un bug del cruce: es una máquina sin botón.

## Los tres caminos de enlace que ya existen

Importa enumerarlos porque **el anti-objetivo número uno es inventar un cuarto**.

1. **El cruce masivo** (`/api/odoo/proveedores/enlazar`). Lee los dos padrones,
   cruza por CUIT normalizado, nunca por nombre, y hace `upsert` por
   `(proveedor_id, empresa_id)`. Las reglas de qué fila va a qué empresa —y que
   el partner propio de la empresa le gana al compartido— viven en
   `filasParaGuardar()`, con tests. **No se toca.**
2. **El alta desde el presupuesto** (`/api/compras/proveedores/con-odoo`).
   Enlaza sólo cuando el enlace se **deriva** del CUIT que tipeó la persona, y
   lo acotan tres frenos. Lee Odoo y no le escribe.
3. **La generación de la orden de compra**, que es la única que **crea** el
   `res.partner` cuando no existe, porque ahí hay una compra de verdad detrás y
   la empresa ya está decidida.

## Objetivos

- Que Garelli —y los otros 62 que están como él— queden enlazados **sin que
  nadie elija nada**, con la máquina que ya existe.
- Que `/compras/proveedores` diga, por proveedor, **si está enlazado y a qué
  partner de cada empresa**. Hoy esa pantalla no lee `proveedores_odoo` en
  absoluto.
- Que exista una salida para los **140** que no se pueden derivar (120 sin CUIT
  + 20 cuyo CUIT no está en Odoo), decidida por una persona y registrada.

## No objetivos

- **No se crea ningún `res.partner` en Odoo.** Eso sigue siendo trabajo de la
  generación de la orden. Si el partner no está, la pantalla lo dice y ahí
  termina.
- **No se tocan las reglas del cruce masivo**: por qué CUIT enlaza, qué fila va a
  qué empresa, y que el partner propio de la empresa le gana al compartido
  (`cruzarProveedores()` y `filasParaGuardar()`, con sus tests). Sí se le agregan
  dos cosas que la fase B hace necesarias y que no cambian ninguna de esas
  reglas: **que no pise un enlace hecho a mano** y **que un 23505 no tire el
  lote entero**. Ver «Lo que la fase B le obliga a aprender al cruce».
- **No se reemplaza el alta desde el presupuesto.** Sigue siendo el camino del
  proveedor nuevo; esto es el camino del proveedor que ya está en el padrón.
- No se construye una pantalla de administración de Odoo. Esto vive en Compras.

## Anti-objetivos (qué haría fracasar esto aunque funcione)

- **Que el sistema enlace al que se le parece.** La regla del final de CLAUDE.md
  y el comentario de la migración `20260903091434` dicen lo mismo con ejemplos
  reales: «Casa Camino» es «PEDRO H. CAMINO S.R.L.», «Distribuidora Pueyrredón»
  es «GIACOMASSO MIGUEL ANGEL». Por nombre no se habrían encontrado nunca, y
  peor: se habrían encontrado otros. **Ninguna lista de candidatos viene
  preseleccionada ni ordenada por parecido de nombre.**
- **Que un enlace equivocado sea invisible.** Un enlace malo manda la orden de
  compra a otro proveedor y nada en el sistema lo nota. Por eso el enlace a mano
  se audita: la fila de `auditoria` es lo único que va a decir quién lo hizo.
- **Que se escriban ids de staging en la base de producción.** Ver abajo.

## La trampa de las dos bases

Un id de Odoo **no significa nada fuera de la instancia donde se leyó**. El
`.env.local` apunta a `polcecal-staging-42826803`; producción apunta a lo suyo,
y su `ODOO_DB` está encriptado en Vercel, o sea que desde acá no se puede leer.

Consecuencia dura, y es la razón por la que esto es un botón y no un script:
**el cruce no se puede correr desde local**. Leería staging y escribiría ids de
staging en la base de producción, que es exactamente lo que
`scripts/comprobar-enlaces-de-odoo.mts` existe para detectar. Todo enlace tiene
que nacer **dentro de la app, corriendo en producción**, donde Odoo es el que
corresponde. Los números de este documento son de staging y sirven para
dimensionar, no para decidir un `partner_id`.

## Aproximaciones consideradas

| | Qué es | Qué resuelve | Qué cuesta |
|---|---|---|---|
| **A** | Un botón que llama al cruce masivo que ya existe | Garelli y los 62 como él, por CUIT exacto, sin juicio humano | Nada nuevo: código ya escrito y probado. No toca los 140 |
| **B** | Enlace a mano, proveedor por proveedor | Los 140 que no se derivan, incluidos los 120 sin CUIT | Afloja «nunca por nombre», con una persona adelante |
| **C** | Las dos, A primero | Todo | Dos fases |

**Elegida: C, empezando por A.** Lo decidió el usuario. El orden importa y no
es cosmético: A saca 63 proveedores con riesgo cero y deja la pantalla ya
mostrando quién está enlazado y quién no, que es el contexto sin el cual B se
usa a ciegas. Si B se construyera primero, alguien enlazaría a mano los 63 que
el sistema podía resolver solo — y cada uno de esos es una oportunidad de
equivocarse que no hacía falta correr.

## El diseño

### Fase A — El botón del cruce masivo

En `/compras/proveedores`, visible sólo para **admin del núcleo**
(`esAdminDelNucleo(quien?.rol)`, que es la misma vara que ya usa «Fusionar» en
esa pantalla, y la misma que protege la ruta con `es_admin_check`).

Llama a `POST /api/odoo/proveedores/enlazar`, **sin tocar la ruta**. La ruta ya
devuelve todo lo que hace falta mostrar: `guardadas`,
`proveedoresEnlazados`, `enLasDosEmpresas`, `sinEnlazar`, `porMotivo`
(`sin cuit` / `cuit invalido` / `no esta en odoo`), `cuitRepetidoEnSdG`,
`empresaDesconocida`, `compartidoPisado`.

Lo que sí hace falta, y es la decisión de esta fase: **se muestra el resultado
antes de escribir.** Para eso ya está `GET /api/odoo/proveedores/preview`, que
es la mitad de sólo lectura del mismo cruce. El botón es de dos pasos —
«Buscar en Odoo» muestra el ensayo, «Guardar los enlaces» escribe —, por la
misma razón por la que existen dos rutas y no una con un parámetro.

El resultado se lee en castellano y nombra los motivos; un `sinEnlazar` alto no
es un error, es el padrón.

### Fase A — La pantalla dice si está enlazado

`app/(app)/compras/proveedores/page.tsx` pasa a leer `proveedores_odoo` con
`traerTodo()` y a pasarle a `ProveedoresClient` un mapa
`proveedor_id → [{ empresa, odoo_partner_id }]`.

En la fila de cada proveedor, un indicador de dos estados por empresa. En la
fila desplegada, el `odoo_partner_id` de cada empresa y el CUIT con el que se
enlazó (la columna `cuit` de la tabla está justamente para eso: «si mañana
alguien corrige un CUIT en cualquiera de los dos lados, esto dice qué se usó»).

Y un filtro nuevo junto a los de empresa y orden: **«sin enlace a Odoo»**. Con
203 de 333 sueltos, sin ese filtro la pantalla no se puede usar para esta tarea.

**«Sin enlace» quiere decir cero filas, y no «le falta una empresa».** La
tentación es contar como incompleto al que tiene una sola fila —son 39 de los
130 enlazados—, y no se puede: **esos 39 no declaran empresa**, así que el
sistema no sabe si una fila es todo lo que les corresponde o la mitad del
trabajo. Decirlo sería inventarlo. El indicador de la fila muestra lo que hay
—qué empresa sí y cuál no— y deja la conclusión a quien mira. Cuando la fase B
empiece a hacer declarar la empresa al enlazar, ese dato va a existir y ahí se
podrá agregar un filtro «enlace incompleto» que hoy no tiene sobre qué pararse.

### Fase B — Enlazar a mano

Botón **«Enlazar con Odoo»** en la fila desplegada, sólo para admin del núcleo.
Abre un `Modal`.

**Qué se busca.** La persona escribe un texto y la ruta busca en Odoo por
`name ilike` **y** por CUIT (`dominioPorCuit()`, que ya sabe de los CUIT con
guiones). Trae los candidatos con `active_test: false`, porque un archivado hay
que **verlo** para poder decir «está archivado» en vez de «no existe».

**La búsqueda NO se restringe a `supplier_rank > 0`.** Es tentador —es lo que
mira el cruce masivo— y está mal acá: un proveedor de verdad que nadie rankeó
todavía quedaría invisible y la pantalla diría «no está en Odoo», que es
exactamente el falso negativo que `partnerDeProveedor.ts` fue escrito para
evitar, y que termina en un `res.partner` duplicado que después no se borra. El
precio es una lista más larga y más peligrosa, y se paga con lo de abajo: se
muestra el rank, se exige un mínimo de tres caracteres y se cortan los
resultados en 50 diciendo que hay más.

**Qué se muestra de cada candidato**, sin orden de parecido y sin preselección:
nombre, `vat`, empresa, si está activo, si tiene padre (un `parent_id` puesto es
un contacto hijo — una dirección de entrega, no el proveedor) y `supplier_rank`.
Al lado, el CUIT del proveedor del SdG, para que la comparación sea visible.

**Y esos cuatro datos no son decorativos: dos frenan y dos avisan.** Nada aguas
abajo los vuelve a mirar — el `odoo_partner_id` va derecho a la orden de compra,
que es justo lo que `elegirPartnerDelEmisor()` y `filasParaGuardar()` cuidan en
el camino automático.

| Qué pasa | Qué hace el modal | Por qué |
|---|---|---|
| El partner es de **la otra empresa** | **Bloquea** | La orden saldría en la empresa equivocada. No es un juicio, es un error |
| El partner es un **contacto hijo** (`parent_id`) | **Bloquea** | Es una dirección de entrega. La orden quedaría a nombre de un domicilio |
| El partner está **archivado** | Avisa y pide confirmar | Puede ser el correcto esperando que alguien lo desarchive; decirlo es mejor que ocultarlo |
| El **CUIT no coincide** o falta | Avisa y pide confirmar, nombrando los dos valores | Es la excepción que el usuario decidió permitir, y el grueso del trabajo |

Un partner **compartido** (sin `company_id` en Odoo) sirve para cualquiera de
las dos empresas: no frena ni avisa.

**Por empresa, y casi siempre hay que preguntarla.** La tabla lleva
`(proveedor_id, empresa_id)` como clave y en Odoo un `res.partner` es de una
empresa. Si el proveedor declara empresa, el modal la usa: Garelli es POLCECAL y
nada más, así que es una sola elección. Pero **202 de los 203 sin enlace no
declaran ninguna**, así que ése es el caso normal y no el raro: ahí el modal
**pregunta de qué empresa es**, con las tres opciones del padrón (POLCECAL,
POLYSAN, ambas), sin ninguna preseleccionada.

Y lo que elija **se guarda en `proveedores`** —`empresa_id`, o
`trabaja_con_ambas` si dice las dos—, **nunca pisando una declaración que ya
esté**. Es el mismo gesto que el CUIT y por el mismo motivo: la persona está
contestando una pregunta que el padrón tenía vacía, y dejar la respuesta sólo en
`proveedores_odoo` obliga a volver a contestarla la próxima vez. Las dos columnas
son excluyentes por un check de la base; se escribe con `empresaParaGuardar()`,
que ya resuelve eso y lo tiene probado.

*(Decisión mía, no del usuario: él decidió lo del CUIT y esto es la misma forma.
Si preferís que el enlace no toque el padrón, se cae solo este párrafo.)*

**Confirmación cuando el CUIT no coincide.** Si el partner tiene `vat` y no es
el del proveedor —o si el proveedor no tiene CUIT— hay un paso de confirmación
que **nombra los dos valores**. Decidido por el usuario: se permite igual. Es el
único modo de destrabar los 120 sin CUIT, que son el grueso.

**Y le copia el CUIT al proveedor.** Si `proveedores.cuit` está en null y el
partner elegido tiene `vat`, se guarda ese CUIT en el padrón del SdG. **Nunca
pisa uno que ya esté.** El efecto buscado: el próximo cruce masivo encuentra a
ese proveedor solo, así que cada enlace a mano deja el padrón un poco mejor en
vez de dejar el enlace colgado de una decisión que nadie más puede revisar. Es
el mismo gesto que la razón social en el alta desde el presupuesto, con la misma
cautela: un valor que termina en un documento formal se escribe sólo cuando no
hay ambigüedad.

#### El CUIT que se copia puede crear el primer repetido

Hay un tercer freno a la copia, además de «está en null» y «el partner tiene
`vat`»: **que ese CUIT no sea ya de otro proveedor del padrón**.

Hoy el padrón tiene **cero** CUIT repetidos, y por eso el freno
`cuitRepetidoEnSdG` del cruce masivo no frena a nadie. Copiar un CUIT que otra
fila ya tiene crearía el primer grupo repetido — y `cruzarProveedores()`
entonces **se niega a enlazar a los dos**, informándolos. O sea que un enlace a
mano apagaría el camino automático de un proveedor que venía funcionando bien.
Es la peor forma de fallar que tiene este diseño: silenciosa, con el daño a un
registro que nadie tocó.

Así que si el CUIT ya está en el padrón, **el enlace se hace igual y la copia
no**, y la pantalla lo dice nombrando al proveedor que ya lo tiene — porque eso
es, además, la señal de que los dos pueden ser el mismo cargado dos veces, que
es para lo que existe «Fusionar» en esa misma pantalla. La comprobación es del
lado de la aplicación: la base no tiene un único sobre `proveedores.cuit` y no
va a frenarlo.

**Desenlazar.** Un `DELETE` de la fila, también sólo admin del núcleo. Existe
porque un enlace equivocado tiene que poder sacarse, y porque sin esto la única
forma de corregir sería borrar el proveedor.

#### Un enlace a mano queda marcado, y eso sí pide una migración

Ésta es la corrección más importante que trajo la revisión del diseño, y
contradice lo que este documento decía en su primera versión («no hace falta
migración»).

`scripts/comprobar-enlaces-de-odoo.mts` es **el control que distingue un
desastre de ids de staging de una decisión que alguien tomó a propósito**.
Prueba cada fila de `proveedores_odoo` comparando `proveedores.cuit` contra el
`vat` del partner, en vivo. Y clasifica como **ES OTRO** —el estado peligroso,
que hace salir al script con 1— tanto el CUIT distinto como el partner sin
`vat`.

El caso de la ficha sin CUIT **ya está contemplado**: lo cuenta aparte
(`sinCuitDeNuestroLado`) y lo informa como nota, no como falla. Y además deja de
existir en cuanto el enlace a mano copia el CUIT. Así que el agujero es más
chico de lo que parece, pero es real: **un enlace a mano donde los dos lados
tienen CUIT y no coinciden** —que es precisamente lo que el usuario decidió
permitir— deja ese control en rojo para siempre. Un control que está siempre
rojo no lo mira nadie, que es el mismo argumento por el que el lint y
`revisar-responsive` todavía no están en el CI.

Así que:

- **Una columna nueva en `proveedores_odoo`** que diga que esa fila la puso una
  persona (`enlazado_a_mano boolean not null default false`, o un `origen` con
  dos valores; lo elige quien escriba la migración). **La migración la corre el
  usuario a mano en el editor SQL de Supabase**, así que la fase B queda a la
  espera hasta que esté aplicada.
- **El script gana un cuarto estado.** Hoy son tres —coincide, no existe, ES
  OTRO—. El cuarto es «hecha a mano», se lista aparte con su proveedor y su
  partner, y **no hace salir con 1**. Eso conserva lo único que importa: que ES
  OTRO siga queriendo decir «esto se escribió contra otra base».
- **No se usa `proveedores_odoo.cuit` en null como marca.** Sería gratis —hoy
  ninguna de las 221 filas lo tiene en null— y está mal: esa columna significa
  «con qué CUIT se hizo el enlace», y hacerle significar además «lo hizo una
  persona» es la misma clase de error que `gut_orden` no siendo el puntaje. Un
  lector futuro no podría distinguir los dos sentidos.

#### Lo que la fase B le obliga a aprender al cruce

Las reglas de `cruzarProveedores()` y `filasParaGuardar()` no se tocan. Lo que
cambia está en la ruta `/api/odoo/proveedores/enlazar`, y son dos cosas que hoy
no pueden pasar y después de la fase B sí:

1. **No pisar lo que puso una persona.** El cruce hace un `upsert` ciego por
   `(proveedor_id, empresa_id)`. Sin esto, la próxima vez que alguien apriete el
   botón de la fase A, un enlace hecho a mano se reemplaza por el derivado del
   CUIT **sin dejar rastro**, porque el cruce no audita. Con la columna es un
   filtro: las filas marcadas a mano se sacan del conjunto a escribir y se
   cuentan en el resultado.
2. **Que un 23505 no tire el lote entero.** El índice único
   `(empresa_id, odoo_partner_id)` quiere decir que un partner es de un solo
   proveedor por empresa. Si alguien enlazó a mano el partner P al proveedor A,
   y el cruce quiere P para el proveedor B porque su CUIT coincide, el `upsert`
   choca — y como va de a lotes de 200, **se cae el lote completo y la ruta
   devuelve 500**. Hoy eso no puede pasar porque no hay CUIT repetidos; la fase
   B lo vuelve posible. La fila que choca se saltea y se informa con los dos
   nombres, que es la misma lectura que ya hace el alta desde el presupuesto:
   un 23505 ahí no es un error, es la señal de un duplicado.

**Las dos se auditan.** `modulo: "compras"`, `entidad: "proveedores_odoo"`,
`entidadId: proveedor_id`, `accion: "corregir"`, con `valorAnterior` y
`valorNuevo` (el `odoo_partner_id` de esa empresa, o null), y en `contexto` el
nombre del proveedor, la empresa, el nombre del partner en Odoo y si el CUIT
coincidía. `corregir` es el verbo del catálogo que corresponde: no es un acto en
una dirección sino el paso de un valor a otro, y por eso **necesita** el par.
El verbo ya existe, así que la auditoría no agrega nada a la migración.

### Qué escribe cada ruta

| Ruta | Supabase | Odoo |
|---|---|---|
| `POST /api/odoo/proveedores/enlazar` (ya existe, + los dos arreglos de arriba) | `proveedores_odoo` | lee |
| `GET /api/odoo/proveedores/preview` (ya existe, sin cambios) | nada | lee |
| `GET` candidatos (nueva) | nada | lee |
| `POST` enlace a mano (nueva) | `proveedores_odoo`, `proveedores.cuit` y `empresa_id`/`trabaja_con_ambas` si estaban vacíos, `auditoria` | lee |
| `DELETE` enlace (nueva) | `proveedores_odoo`, `auditoria` | nada |

Ninguna escribe en Odoo.

## Lo que queda a quien lo construya

- **El 23505 no es un error que mostrar crudo.** El índice único
  `(empresa_id, odoo_partner_id)` quiere decir que ese partner de Odoo **ya es
  de otro proveedor del SdG**. El alta desde el presupuesto ya resuelve esto
  bien: busca de quién es y lo dice por nombre, porque es **la señal de que éste
  es un duplicado del que ya está**. Se copia ese comportamiento.
- **Un Odoo caído no puede romper la pantalla.** `/compras/proveedores` tiene
  que seguir funcionando entera; lo que no se pudo leer se dice con lo que
  contestó Odoo, sin traducir.
- **`revisar-exportaciones`**: esto no escribe ninguna planilla, así que no
  agrega entradas. Hoy ese script da **ROMPE 1**, por `altaDeOS.ts`, que es
  ajeno a esta rama.
- **El orden de las fases no es negociable y la B está bloqueada.** La fase A no
  necesita migración y se puede desplegar sola; la B no arranca hasta que la
  columna esté aplicada en la base. Y entre el push y la migración hay una
  ventana: nombrar la columna nueva en un `select()` rompe lo que ya andaba, así
  que el filtro del cruce la lee recién cuando existe.
- **Qué se testea**: la elección de empresas destino según
  `empresa_id`/`trabaja_con_ambas`, la decisión de copiar o no el CUIT, y el
  armado del evento de auditoría. Son funciones puras en `lib/compras/` o
  `lib/odoo/`; las rutas y las pantallas no tienen tests en este repo.
- **El desplegable va `<Select>`**, y una grilla de tres columnas lleva
  breakpoint. El ancho de un campo va en un `div` que lo envuelva, no en el
  `className` del `input`.

## Cómo se comprueba que funcionó

**Fase A.** Desplegada, en producción: apretar «Buscar en Odoo», que el ensayo
diga alrededor de 63 enlaces nuevos, guardar, y que `GARELLI JUAN CARLOS` quede
con una fila para POLCECAL. El `odoo_partner_id` será el de la instancia de
producción, que **no tiene por qué ser 876** — ése es el de staging. Después,
`npx tsx scripts/comprobar-enlaces-de-odoo.mts` contra producción tiene que
seguir dando **cero ES OTRO**.

**Fase B.** Con la migración aplicada: enlazar a mano uno de los 120 sin CUIT
—eligiendo empresa, confirmando que el CUIT no coincidía— y comprobar las cuatro
consecuencias, que es donde están todas las decisiones de este diseño:

1. hay una fila en `proveedores_odoo`, marcada como hecha a mano;
2. el proveedor quedó con su CUIT y su empresa en el padrón;
3. hay una fila en `auditoria` con `corregir`, el par de valores y quién fue;
4. `comprobar-enlaces-de-odoo.mts` lo lista como «hecha a mano» y **sigue
   saliendo con 0**.

Y la prueba que cierra el círculo: apretar de nuevo el botón de la fase A y
verificar que **ese enlace no se movió**.
