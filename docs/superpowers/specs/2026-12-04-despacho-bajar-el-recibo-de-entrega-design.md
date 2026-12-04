# Bajar el recibo de entrega de una recepción

**04/12/2026 · diseño corto**

## Qué se pidió

Que la recepción del material deje bajar también el **recibo de entrega**, el
papel que en Odoo sale por *Orden de compra → Recepción → Imprimir → Recibo de
entrega*.

Hoy `/despacho/recepciones` deja bajar un solo papel: el PDF oficial de la
**orden de compra**, con los botones «Ver orden» y «Descargar»
([spec del 01/12](2026-12-01-despacho-ver-y-bajar-la-orden-design.md)). El
recibo de entrega es el otro documento del mismo camión, y hasta ahora había
que entrar a Odoo a buscarlo.

## Lo que se midió antes de diseñar

Todo contra el Odoo de staging el 04/12/2026, leyendo, y contra la base de
producción por PostgREST.

**Cuál es el reporte, sin ambigüedad.** `stock.picking` tiene **ocho** reportes
en esa base, y leídos en castellano —que es como los ve quien aprieta
*Imprimir*— son: «Operaciones de recolección», «Paquetes», «Recibo de
devolución», **«Recibo de entrega»**, «Remito autoimpresor», dos «Remito
preimpreso» y «Reporte de recepción». El que se pidió es el cuarto,
`stock.report_deliveryslip`, id 364. Vale anotar el número de ocho: con tres
nombres que empiezan con «Remito» y dos idénticos entre sí, «el del remito» no
habría identificado ninguno.

**Y es el único alcanzable, lo que no es casualidad.** El PDF se consigue por
el compositor de correo (ver abajo), así que hace falta una `mail.template`
sobre `stock.picking` que lleve el reporte adjunto. Hay **una sola** —la 18,
«Shipping: Send by Email»— y lleva **exactamente** `stock.report_deliveryslip`.
O sea que el documento que se pidió y el único que se puede sacar son el mismo.
Si alguien en Odoo le saca el informe a esa plantilla, esto deja de andar, y el
error lo va a decir con todas las letras.

**El camino funciona, probado de punta a punta.** Sobre el remito
`WH/IN/02341` (orden P02623, BRUZZONE JUAN ALBERTO) salió
`Recibo de entrega - BRUZZONE JUAN ALBERTO - WH/IN/02341.pdf`, 39.800 bytes,
`%PDF-` de verdad, en **6,1 s**. Y sin efectos: el `write_date` del remito
quedó en `2026-12-01 12:32:45` antes y después, y los mensajes del chatter en
3 y 3. No se mandó ningún correo.

**El remito ya lo guarda el sistema.** `despacho_recepciones.odoo_picking_id`
existe desde la migración del 11/09/2026 y lo escribe el cierre de la recepción,
que es el que valida el remito en Odoo. No hay que ir a buscarlo a `origin` ni
cruzar por la orden.

**Cuántas recepciones lo mostrarían hoy: una.** En producción hay **una sola
recepción cargada**, la del 04/12/2026, y tiene orden y remito validado. El
módulo recién se está empezando a usar, así que no hay historia de la que sacar
proporciones: lo que se puede afirmar es que el caso que existe funciona, no que
«el 90% lo va a ver».

## Objetivos

- Que desde la fila de una recepción cerrada se baje el recibo de entrega, el
  de Odoo, sin entrar a Odoo.

## No objetivos

- Verlo en una pestaña. Se pidió **descargar**, y es lo que se hace.
- Guardar el PDF en ningún lado. Se pide a Odoo cada vez.
- Tocar la orden de compra, el remito o el cierre de la recepción.

## Anti objetivos

- **Escribirle algo a Odoo.** El compositor es un modelo transitorio y el
  adjunto se borra; el remito no se toca. Si esto terminara moviendo stock o
  mandando un correo, está mal aunque el PDF salga.
- **Generar un PDF parecido de este lado.** Es el mismo argumento que ya cerró
  la orden de compra: es el papel que ve el proveedor, y uno hecho acá sería
  otro documento con la misma pinta.
- **Un botón que aparezca cuando el papel no existe.** Una recepción sin remito
  validado no tiene recibo, y ofrecerlo sería prometer un archivo que va a
  fallar.

## Restricciones

- Odoo tarda unos segundos en renderizar (6,1 s medidos acá, 8,2 s la orden el
  01/12): la ruta necesita `maxDuration` largo y la pantalla tiene que decir que
  está trabajando.
- La pantalla se usa con un camión esperando en la balanza. El código ya tiene
  escrita la regla de pocos botones por fila.
- En un teléfono el ancho útil son 343 px.

## Approaches

**Cómo se saca el PDF.** No hay alternativas reales: las tres puertas obvias
—`_render_qweb_pdf` por RPC, `render_qweb_pdf`, y `/report/pdf/` con sesión
web— están cerradas para un cliente con API key, y eso está medido y escrito en
[lib/odoo/pdfDeOrden.ts](../../../lib/odoo/pdfDeOrden.ts) desde septiembre. La
única que abre es el compositor de correo. Generar el PDF acá queda descartado
por el anti objetivo de arriba. Así que esto **reusa el motor que ya existe**,
no elige entre caminos.

**Dónde va el botón.** Tres formas, y la eligió el usuario el 04/12/2026:

1. **Un solo botón, sólo descargar** — *elegida*. Quedan tres botones en la
   fila: «Ver orden» · «Descargar» · «Descargar recibo». Es lo que se pidió
   textualmente y suma uno solo.
2. Ver y descargar, como la orden. Cuatro botones por fila, cinco si esa
   recepción además falló al stock. Se descartó por la regla de los pocos
   botones y por los 343 px.
3. Un botón «Papeles» que abre un panel con los dos documentos. Vuelve a un
   botón por fila y es el más ordenado en el teléfono, pero reacomoda algo que
   ya funciona y agrega dos clics a lo que hoy es uno.

## El diseño

**1. El motor se separa del uso.** `lib/odoo/pdfDeOdoo.ts` nuevo: recibe el
modelo y el nombre del reporte y devuelve el PDF. Se lleva el docstring que
explica por qué el camino es tan raro, porque es del mecanismo y no de las
compras. `pdfDeOrden.ts` conserva lo que es de la orden —`confirmarLaOrden`,
`estadoDeLaOrden`, `estadosDeLasOrdenes`— y `pdfDeLaOrden()` queda como una
llamada al motor. Es una decisión del builder, no algo que se haya pedido: lo
que la obliga es que el nombre del archivo dejaría de ser cierto.

Los dos mensajes de error del motor nombran hoy «la plantilla de compras». Al
generalizarlo, **cómo se arregla lo pasa quien llama**: un error que manda a
revisar la plantilla equivocada es peor que uno genérico.

**2. `pdfDelRemito(pickingId)`** con `stock.report_deliveryslip`, en
`lib/odoo/pdfDeRemito.ts`.

**3. Ruta `GET /api/despacho/recepciones/[id]/remito`**, hermana de la del PDF
de la orden y con sus mismas tres decisiones: **el id del remito sale de la
fila y nunca de la URL** —sin número en la barra de direcciones no hay número
que cambiar, y ésa es la autorización—; **alcanza con permiso de lectura**
(`tieneAccesoDespacho`), porque bajar un papel que ya existe no cambia nada de
ningún lado; y el error vuelve como **JSON con lo que dijo Odoo sin traducir**,
que es lo que deja que el texto aparezca donde se apretó el botón.

Una recepción sin `odoo_picking_id` contesta 404 diciendo que todavía no tiene
remito validado. Pasa de verdad: un cierre puede crear la orden y fallar al
validar, y ahí queda `odoo_error` y el remito en null.

**4. El botón «Descargar recibo»**, condicionado a `odoo_picking_id` y **no** a
`odoo_purchase_order_id`. Que la condición sea ésa es la mitad del punto 3 del
lado de la pantalla.

**5. La clave del «Generando…» pasa a llevar qué documento es.** Hoy es
`{ id, que }` con `que: "ver" | "bajar"`. Con dos descargas en la misma fila,
`sigueSiendoMio` no distingue la orden del recibo: apretar uno encendería el
cartel en el botón del otro, y el `finally` del primero que vuelva apagaría el
del otro. Pasa a `{ id, que, doc }` con `doc: "orden" | "recibo"`.

El recibo va siempre por `que: "bajar"`, así que nunca toca los dos mensajes de
`destinoDelPdf` que nombran «la orden». Es cierto hoy y deja de serlo el día que
alguien le agregue un «Ver recibo»: ahí esos textos hay que parametrizarlos.

**6. El nombre del archivo trae barras.** `Recibo de entrega - BRUZZONE JUAN
ALBERTO - WH/IN/02341.pdf`, porque el remito se llama `WH/IN/02341`. Los PDF de
órdenes —`Orden de compra - P02619.pdf`— nunca tuvieron una.

`nombreAscii()` ya las reemplaza y ya tiene su test, así que esto **no es un
agujero**: dicho al revés sería inventar un defecto que no existe. Lo que falta
es el ida y vuelta con el nombre de verdad —que `nombreDeLaCabecera()` lo
devuelva entero, barras incluidas, leyendo el `filename*`— porque ése es el
nombre con el que el archivo queda guardado y es lo que la pantalla usa. Va con
su test, con el nombre medido y no uno inventado.

## Lo que queda a quien lo construya

- Si el `finally` que borra el adjunto en Odoo se pierde en la generalización,
  cada descarga deja un PDF colgado en el Odoo del grupo. Ya está resuelto en el
  código que se mueve; el riesgo es moverlo mal. Probándolo acá se vio en vivo:
  un script que se cayó entre leer el adjunto y borrarlo dejó el 23710 colgado
  en staging, y hubo que ir a borrarlo a mano.
- Nada de esto se audita, por lo mismo que la orden: bajar un papel no es una
  acción irreversible.

## Cómo se comprueba que funcionó

Desplegado, en una recepción cerrada: el botón «Descargar recibo» baja un PDF
que se llama «Recibo de entrega …» y adentro dice lo mismo que *Imprimir →
Recibo de entrega* en Odoo. Y en Odoo, que el remito no sumó ni un mensaje en
el chatter.
