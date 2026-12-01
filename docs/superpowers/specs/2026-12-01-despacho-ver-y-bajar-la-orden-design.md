# Ver y bajar la orden desde la Recepción del material

Acordado el 1 de diciembre de 2026. Cambio chico sobre el segundo frente de
Despacho, la [recepción de material](2026-09-11-despacho-recepcion-de-carbonilla-design.md).

## Por qué

Al cerrar una recepción se crea la orden de compra en Odoo y la pantalla muestra
el número en grande, porque es lo que el carbonillero se lleva anotado. Pero el
**papel** —el PDF oficial de Odoo, el mismo que sale de *Imprimir → Orden de
compra*— hoy no se puede conseguir desde el SdG: hay que entrar a Odoo. Quien
está en la balanza no tiene por qué hacerlo, y es justo el momento en que el
camión está esperando.

Compras ya baja ese papel para las órdenes de un requerimiento
(`/api/compras/requerimientos/[id]/odoo/pdf`). Esto es lo mismo para una
recepción.

## Qué se hace

Dos botones en la fila de una recepción **ya cerrada**: `Ver orden`, que abre el
PDF en una pestaña, y `Descargar`, que lo guarda. Los dos piden el mismo archivo
a una ruta nueva.

## Goles, no-goles, anti-goles

- **Gol:** que desde la balanza se pueda ver e imprimir el papel de la orden sin
  entrar a Odoo.
- **No-gol:** mostrar las líneas de la orden, su estado o su facturación dentro
  del SdG. Eso es lo que hace la pantalla de Compras, y acá no hay nada que
  decidir sobre la orden: ya está confirmada.
- **No-gol:** un enlace a Odoo. Se consideró y se descartó: pide sesión abierta
  allá y no se usa bien desde el teléfono, que es desde donde se mira la balanza.
- **Anti-gol:** que la pantalla deje de tener **un solo botón, el del próximo
  paso**. Es el criterio escrito de esa pantalla y la razón por la que no hay
  tres botones mientras el camión se pesa. Por eso los dos controles nuevos
  aparecen sólo cuando ya no hay próximo paso.

## Restricciones

- El PDF lo renderiza Odoo en el momento. **Medido el 01/12/2026 contra la base
  nueva: 8,2 s** para la `P02619` (41 KB). La ruta lleva `maxDuration = 60`, como
  la de Compras, y el botón tiene que decir que está trabajando.
- `pdfDeLaOrden()` ya existe y resuelve el camino raro —el compositor de correo—
  que está explicado en `lib/odoo/pdfDeOrden.ts`. No se vuelve a resolver.

## Approaches

| | |
|---|---|
| **Enlace a Odoo** | Descartado por el usuario: es ver la orden *allá*, no el papel. Pide sesión de Odoo y no sirve en el teléfono. |
| **Un `<a href>` a la ruta** | Descartado: la ruta contesta **JSON** cuando Odoo falla, así que un enlace común abriría una pestaña con `{"error":…}` en vez de decirlo en la pantalla donde se apretó. Es la misma razón por la que Compras va por `fetch`. |
| **`fetch` + blob, elegido** | Una sola ruta para los dos botones. El navegador decide por el tipo del blob y no por la cabecera, así que «ver» y «descargar» salen del mismo pedido sin tocar `descarga.ts`. El error vuelve como texto a la pantalla. |

## Las decisiones

**El id de la orden sale de la fila, nunca de la URL.** Compras recibe
`?orden=…` y tiene que validar que esa orden sea del requerimiento, porque un RI
puede tener varias. Una recepción tiene una sola (`odoo_purchase_order_id`), así
que la ruta la lee de la fila. Sin número en la URL no hay número que cambiar:
nadie puede bajar el papel de otra orden del grupo escribiendo otro id en la
barra de direcciones.

**Alcanza con lectura.** `tieneAccesoDespacho`, no `puedeEditarDespacho`: bajar
un papel que ya existe no cambia nada de este lado ni del otro. Es el mismo
criterio que la ruta de Compras.

**La pestaña de «Ver» se abre en el clic, antes del `await`.** Abrirla después
de que vuelve el PDF la bloquea el navegador, y ocho segundos después el clic ya
no cuenta como gesto del usuario. Si el pedido falla, esa pestaña se cierra y el
error se muestra en la pantalla.

**El nombre del archivo lo pone Odoo** (`Orden de compra - P02619.pdf`) y sale de
la cabecera `Content-Disposition`, no se arma acá. Esa lectura hoy está escrita a
mano dentro de `OrdenEnOdoo.tsx`; se saca a `lib/core/descarga.ts`, que es donde
vive la que la escribe, y queda con test.

**Una recepción sin orden no muestra los botones**, y si igual se pide la ruta
contesta 404 con un texto que lo dice. Pasa de verdad: una recepción que se cerró
y falló en Odoo queda con `odoo_error` y sin `odoo_purchase_order_id`.

## Lo que queda para quien lo implemente

El lugar exacto de los botones dentro de la fila y su estilo, mientras no sean
un botón primario —el primario es el del próximo paso y no tiene que competir
con éstos—.
