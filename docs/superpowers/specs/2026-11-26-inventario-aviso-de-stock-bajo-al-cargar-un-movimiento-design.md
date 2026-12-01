# Avisar que el stock quedó bajo al cargar un movimiento del pañol

**Fecha:** 2026-11-26
**Módulo:** Inventario (`/inventario/movimientos/nuevo`)
**Tamaño:** cambio chico — una función pura nueva, un campo más en la respuesta
de una ruta, y un modal que ya existe montado en una pantalla más.

## Qué se quiere y por qué

Cuando alguien carga una **salida** o un **ajuste** en el pañol y el stock queda
por debajo del mínimo, que el sistema lo diga en ese momento y ofrezca cargar el
requerimiento ahí mismo, con el formulario ya completo y el pedido entrando como
del área **Almacén**.

El momento es el punto. Hoy el faltante se descubre después, mirando
`/inventario/stock` o `/inventario/reponer` — dos pantallas que hay que
acordarse de abrir. Quien está parado en el pañol con el repuesto en la mano es
el único que sabe que se acabó, y es justo el momento en que tiene el código
delante.

## Lo que se midió antes de decidir (26/11/2026)

Estas cinco cosas son las que decidieron el diseño, y ninguna se deduce del
código:

1. **Estar bajo el mínimo no es la excepción en este pañol: es el estado
   normal.** De 1.213 artículos, **516 tienen faltante** y **550 están en cero o
   menos**. O sea que «quedó bajo el mínimo» no es una noticia rara: es casi la
   mitad del catálogo.
2. **Por eso el corte importa más que la pantalla.** Sobre las 296
   salidas+ajustes de los últimos 30 días, un aviso con la regla
   `stock_resultante <= stock_seguridad` salta **112 veces** (más de una de cada
   tres cargas, ~5 por día). Un aviso que sale una de cada tres veces se cierra
   sin leer, y a partir de ahí no existe.
3. **Más de la mitad de esos casos ya están pedidos.** De los 112, **59 son de
   artículos con un RI abierto**. Ahí lo que hay que decir no es «pedilo» sino
   «ya está pedido». Proponer un pedido duplicado es exactamente lo que el Apps
   Script de la planilla hace hoy, y por lo que seis códigos acumulan más de un
   RI.
4. **El corte elegido deja ~2 avisos por día.** Con `stock_resultante <
   stock_seguridad` **y sin RI abierto**: 43 en 30 días sobre 22 días con
   movimiento. Con 90 días de ventana da lo mismo (145 en 70 días, ~2,1/día), o
   sea que el número es estable y no un artefacto del mes.
5. **El camino que esto toca recién se está estrenando.** De los 5.100
   movimientos del kardex, **sólo 35 entraron por la app** y 31 son de las
   últimas dos semanas, todos de la misma persona. Los otros 5.065 vienen de la
   planilla y no pasan por acá. Dos consecuencias: el aviso no va a aparecer
   retroactivamente en ningún lado, y la costumbre que se forme ahora es la que
   queda.

Y una sexta, chica pero concreta: **hoy el RI precargado deja área y ubicación
vacías, y las dos son obligatorias** desde el 11/11/2026. La única persona que
carga movimientos en la app no tiene área en `usuario_areas_compras`, así que
hoy elige las dos a mano cada vez.

## Qué va a pasar

Después de registrar un movimiento, con el `stock_resultante` que devolvió el
RPC (el real, después de bloquear la fila — no el que el navegador tenía
cargado):

| Caso | Qué pasa |
|---|---|
| `tipo` es `entrada` | Nada. Igual que hoy. |
| El artículo no tiene mínimo cargado (`stock_seguridad = 0`) | Nada. |
| Quedó en el mínimo o arriba | Nada. |
| **Quedó abajo del mínimo y no tiene RI abierto** | **Cartel que tapa**, con `[Ahora no]` y `[Pedirlo]`. «Pedirlo» abre el formulario de RI ya completo. |
| Quedó abajo del mínimo y **ya tiene un RI abierto** | **Sin cartel.** Lo dice la tarjeta de «Registrado»: qué quedó, y cuál es el RI y de cuándo. |
| Quedó abajo pero no se pudo comprobar si está pedido | **Sin cartel.** Lo dice la tarjeta, aclarando que no se pudo comprobar. |

El cartel:

```
┌──────────────────────────────────────┐
│ ⚠️  Quedó bajo el mínimo             │
│                                      │
│ BULON 1/2 - 2" quedó en 2, con un    │
│ mínimo de 10. No tiene ningún        │
│ pedido en curso.                     │
│                                      │
│          [ Ahora no ]  [ Pedirlo ]   │
└──────────────────────────────────────┘
```

Y el formulario que abre «Pedirlo» viene con: descripción, código,
**cantidad = el stock de seguridad**, detalle («Reposición de stock. Había 2 de
un mínimo de 10.»), **área = Almacén** y **ubicación = Pañol**. Todo editable
antes de enviar: esto propone, no decide.

## Las decisiones, y por qué

**El aviso sale después de registrar, nunca antes.** El material ya salió del
pañol; frenar la carga no lo devuelve, y la planilla manda —su stock es una
fórmula sobre el kardex—, así que negarse acá tampoco impediría nada. Es la
misma decisión que ya tomó `avisoDeStockNegativo`: «no bloquea, avisa». El
formulario además ya muestra «Queda en N» en vivo mientras se escribe la
cantidad, así que el número no es una sorpresa: lo que agrega el cartel es el
mínimo y el camino al pedido.

**El corte es `stock_resultante < stock_seguridad`, estricto, y no `<=`.** Es
literalmente `faltante > 0`, que es la columna generada de `inventario_articulos`
y lo que las otras tres pantallas llaman «falta». Con `<=` el formulario
llamaría «bajo» a un artículo que `/inventario/stock` muestra como normal, y dos
definiciones de lo mismo en un módulo se separan sin que nadie lo note. El precio
medido de la coherencia son los 17 casos de los últimos 30 días que quedan
exactamente en el mínimo y no avisan.

**Sin mínimo cargado no hay aviso.** 395 de 1.213 artículos tienen
`stock_seguridad` en 0. Sin mínimo no hay contra qué comparar; inventar un corte
—«avisá si queda en 0»— sería adivinar un dato que nadie cargó, y es lo mismo que
el resto del sistema resuelve dejando en null en vez de enlazar al que se le
parece.

**El caso «ya está pedido» no interrumpe.** Un cartel que tapa existe para que
alguien decida algo; acá no hay nada que decidir, el pedido ya está hecho. Es la
misma regla que gobierna los avisos al instante del sistema («nada avanza hasta
que decida»), aplicada por omisión. Y son más de la mitad de los casos: si
interrumpieran, el aviso valdría la mitad y molestaría el doble.

**La regla se calcula en el servidor, no en la pantalla.** Igual que
`stock_negativo`. El cliente tiene el `stock_seguridad` del artículo pero no sabe
si hay un RI abierto, y sobre todo: una pestaña vieja tiene un stock de hace
horas. El número que decide es el que devolvió el RPC.

**El área y la ubicación se precargan sólo por este camino**, no en
`/inventario/stock` ni en `/inventario/articulos`. Un movimiento del pañol **es**
una reposición del Almacén por construcción, igual que un repuesto que falta para
una OT es un pedido de Mantenimiento —el precedente que ya usa `ValoresIniciales.areaId`—.
Desde el stock o el catálogo, en cambio, alguien puede estar mirando la lista
desde una oficina y pidiendo para su propia área: ahí precargar sería adivinar,
que es justo lo que el docstring de esa prop prohíbe. Las dos pantallas podrían
sumarse después si se decide que también son reposición; es un renglón.

**El pedido se arma con `altaDeReposicion()`, que ya existe.** La cantidad es el
stock de seguridad y no el faltante, porque se compra por lote —medido: ninguno
de los pedidos reales pidió la diferencia exacta—. No se duplica esa regla acá.

## Lo que esto NO es

- **No es un aviso en la campana ni un push.** Eso ya existe para lo que se
  acumula. Acá lo único que importa es el instante en que la persona tiene el
  artículo en la mano, y un push media hora después llega cuando ya cerró el
  pañol.
- **No frena ni rechaza el movimiento.** Nunca.
- **No alcanza a las salidas que entran por la planilla**, que hoy son el 99%.
  Esto vive en el formulario del SdG. No es una limitación a arreglar: la
  planilla no tiene dónde poner un cartel.
- **No crea ningún RI solo.** Siempre lo confirma una persona en el formulario
  de Compras, con todos los campos editables.
- **No toca `/inventario/reponer`**, donde la regla es la otra —lo ya pedido va
  a un grupo sin botón—. Esa lista propone sobre todo el catálogo; ésta reacciona
  a un movimiento concreto.

## Qué sería un fracaso

Que a los dos meses la persona cierre el cartel sin leerlo. Eso pasa si el corte
quedó flojo, y el número a vigilar es ~2 por día: si sube a 5 hay que volver acá
y no agregarle texto al cartel.

El otro fracaso, más silencioso: que empiecen a entrar RI duplicados del pañol.
Por eso el caso «ya está pedido» no ofrece pedir.

## Las piezas

| Dónde | Qué |
|---|---|
| `lib/inventario/movimiento.ts` | `avisoDeStockBajo(...)`, pura, al lado de `avisoDeStockNegativo`. Decide los tres casos y arma los textos. Con sus tests. |
| `app/api/inventario/movimientos/route.ts` | Lee `stock_seguridad` (ya consulta esa tabla por `descripcion`) y el RI abierto del código; devuelve `stock_bajo`. |
| `lib/inventario/reponer.ts` | Se reusan `pedidosAbiertosPorCodigo()` / `estaAbierto()` / `riAbiertoDe()`. Sin cambios. |
| `app/(app)/inventario/movimientos/nuevo/page.tsx` | Carga `compras_areas`, `empresas` y `compras_ubicaciones` (como ya hace `/inventario/stock`) y resuelve por nombre exacto los ids de «Almacén» y «Pañol». Si alguno no está, va vacío y se elige a mano. |
| `app/(app)/inventario/movimientos/nuevo/NuevoMovimientoClient.tsx` | El `useConfirm()` después de guardar, el texto en la tarjeta de «Registrado», y el `NuevoRequerimientoModal`. |

El `ConfirmProvider` ya está montado para todo Inventario desde
`app/(app)/inventario/layout.tsx` (14/10/2026), así que no hay nada que montar.

## Lo que queda a criterio de quien lo implemente

- La redacción exacta de los textos, mientras digan el número que quedó, el
  mínimo, y —en el caso ya pedido— el número de RI y hace cuántos días.
- Si el texto de la tarjeta va adentro del bloque de «Registrado» que ya existe
  o en uno aparte abajo.
- Cómo se arma la consulta del RI abierto, mientras use `estaAbierto()` y no
  reescriba la definición de «abierto».
