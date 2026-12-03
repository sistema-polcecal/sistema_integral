# La recepción de Despacho mueve el stock de carbonilla

Diseño corto — 02/12/2026

## Intención y el porqué

El 01/12/2026 se terminó de configurar el ingreso de carbonilla por la
**recepción del material** en Despacho: diez proveedores en
`despacho_recepcion_proveedores`, con su producto de Odoo y su nombre de
planilla. El pedido es que ese camión **actualice el stock de carbonilla de
Calidad**, que espeja la planilla *GESTIÓN DE STOCK CARBONILLA POLCECAL
POLYSAN*.

**Ese circuito ya está escrito y nunca corrió.**
`anotarLaRecepcionEnElStock()` existe desde el 16/09/2026 y se revisó el
13/10: `pushRecepcion` lo llama después de confirmar la orden en Odoo y antes
de validar el picking, escribe la entrada en `calidad_movimientos` con el tipo
de carbón del carbonillero y el neto pesado, y **en el mismo paso** la exporta
a la planilla con el id del movimiento en la columna `K`. Nada de eso se toca.

Lo que falta no es el camino feliz: es **qué pasa cuando el camión no entra**.

## El estado medido

Contra la base de producción, 02/12/2026:

| | |
|---|---|
| `despacho_recepciones` | **0 filas** — el circuito nunca corrió para nadie |
| `calidad_movimientos` | 1.248: **1.246 `importacion`** (la planilla) y 2 `manual` |
| con `despacho_recepcion_id` | **0** |
| por tipo | entrada 738 · consumo 504 · **ajuste 7** (5 vegetal, 2 residual) |
| proveedores de recepción que llegan al stock | **8 de 10** |

Los dos que no llegan:

- **SOSA** — tiene carbonillero (`00008 SOSA`, partner 1120 de Odoo) pero con
  `proveedor_id` en null, y el proveedor del núcleo `SOSA`
  (`fd00deef-…`) no tiene vínculo en `proveedores_odoo`. Las dos puertas de
  búsqueda fallan.
- **CARBONELLA SRL (POLETTI)** — no tiene carbonillero. El proveedor
  (`2af4426c-…`) sí tiene dos vínculos de Odoo (partners 2625 y 1959, una por
  empresa), y **la planilla ya le tiene código: `00002`, VEGETAL** en
  `Listado articulos GRAL`.

## El agujero que abre «la recepción es la única entrada»

El usuario decidió el 02/12 que para esos proveedores **la recepción sea la
única entrada**: el sector deja de tipear esas entradas en la planilla.

Eso saca el colchón que hoy tapa un fallo. `desdeLaRecepcion.ts` promete, en
dos lugares, que *«el stock puede esperar a la próxima corrida del cron»* y
que *«lo va a levantar la sincronización»*. **Eso era cierto hasta el
13/10/2026** y hoy es falso: ese día `sincronizarCarbonillaConOdoo` se
reemplazó por `controlarContraOdoo`, que en su propio encabezado dice *«No
inserta ni borra nada»*. Desde entonces **no hay nadie que levante un camión
que no entró**.

Y el fallo tampoco deja rastro: el aviso que devuelve
`anotarLaRecepcionEnElStock()` se muestra una vez en la pantalla de la balanza,
vive en un `useState` de `RecepcionesClient`, y se va con el refresh. Mientras
el sector cargaba todo a mano en la planilla eso no importaba — el camión
entraba igual por la otra puerta. Con una sola puerta, ese camión se pierde y
el saldo queda bajo **sin que nada avise**.

Los motivos por los que puede no entrar, todos hoy silenciosos:

1. el proveedor no está declarado como carbonillero (el más probable: es el de
   Sosa y Carbonella);
2. la orden de Odoo tiene más de una línea (7 de 577 órdenes del año);
3. el `upsert` falla;
4. no se encuentra el movimiento recién guardado;
5. Odoo no contesta al leer la línea.

El sexto caso —falla la escritura en la planilla— **ya está cubierto**: queda
en `calidad_movimientos.sheets_pendiente` con lo que dijo Google sin traducir,
y la pantalla de Calidad lo reintenta. Los cinco de arriba no dejan nada,
porque el movimiento ni siquiera llegó a existir.

## Objetivos

1. Que ninguna recepción cerrada se quede afuera del stock **sin que nadie lo
   sepa**, y que se pueda reintentar.
2. Que Sosa y Carbonella entren.

## No-objetivos

- **No se toca el cron.** `controlarContraOdoo` sigue controlando y no vuelve a
  insertar. Devolverle la escritura es reabrir la puerta que se cerró en
  octubre.
- **No se construye un cruce por fecha, proveedor y cantidad.** Es justo el
  cruce que el diseño original descartó: en la planilla vieja corrió un camión
  tres días seguidos en noviembre de 2025.
- **No se toca la carga de consumos**: siguen entrando por la planilla, que
  para ellos sigue mandando.
- No se construye pantalla nueva en Calidad (ver Caminos).

## Anti-objetivo

Que el mismo camión entre dos veces. Un saldo inflado es peor que un saldo
corto, porque el corto se nota cuando falta material y el inflado no se nota
nunca.

## Restricciones

- **La migración la corre una persona** a mano en el editor SQL de Supabase.
  Nada que dependa de las columnas nuevas puede desplegarse antes.
- En carbonilla **manda la planilla** sobre el libro desde el 13/10/2026.
- El anti-duplicado disponible es el `odoo_purchase_line_id` y el id en la
  columna `K`. No hay otro.

## Caminos considerados

**A — Reintento en Despacho. (elegido por el usuario)**
Guardar el motivo en `despacho_recepciones`, mostrarlo en la lista al lado del
`odoo_error` que ya se muestra en rojo, y un botón «Reintentar stock».
Lo más barato: dos columnas, una ruta y un botón. En contra: lo ve quien cerró
la recepción, que no es quien puede arreglar el motivo más probable.

**B — Que el cron vuelva a insertar, acotado a recepciones sin movimiento.**
Se arreglaría solo. Descartado: reabre una puerta de escritura automática en un
libro donde manda la planilla, que es exactamente la decisión que se revirtió
el 13/10/2026 después de que recreara 33 entradas duplicadas.

**C — Bandeja en Calidad**, al estilo de `calidad_planilla_sin_reconocer` pero
del otro lado, con el botón para declarar el carbonillero y reintentar ahí
mismo. **Era mi recomendación**, porque el motivo más probable es un dato que
sólo Calidad puede arreglar y es Calidad quien cuida ese número. El usuario
eligió A: más chico y antes. Queda anotado que si los fallos se repiten, C es
la continuación natural y la migración de A le sirve igual.

## El diseño

**1. Dos columnas en `despacho_recepciones`.**

```sql
alter table despacho_recepciones
  add column if not exists stock_error    text,
  add column if not exists stock_error_en timestamptz;
```

Mismo par que `odoo_error` / `odoo_error_en` y que `sheets_pendiente` /
`sheets_pendiente_en`, por la misma razón: el texto es el de abajo **sin
traducir**, porque un diagnóstico que no se distingue de otro no es un
diagnóstico.

**2. `pushRecepcion` persiste el resultado.** Donde hoy sólo junta el aviso,
además escribe `stock_error` con el texto, o lo pone en null cuando el camión
entró. Null es «entró»; cualquier texto es «no entró, y esto dijo». Sigue sin
bloquear el cierre: hay un camión afuera esperando el papel.

**3. Una ruta de reintento: `POST /api/despacho/recepciones/[id]/stock`.**
Vuelve a llamar a `anotarLaRecepcionEnElStock()` con lo que la recepción ya
tiene guardado (`odoo_purchase_order_id`, `odoo_purchase_name`, `fecha`,
pesaje, `proveedor_id`) y actualiza `stock_error`. Es segura de repetir: el
upsert va con `onConflict: "odoo_purchase_line_id", ignoreDuplicates: true`, y
la exportación a la planilla sólo corre si `sheets_fila` está en null.
**No se audita**: no es irreversible y no pisa nada.

**4. El botón en la lista de recepciones.** Donde ya se muestra
`recepcion.odoo_error` en rojo, debajo, el `stock_error` con un botón
«Reintentar stock». Sólo aparece si hay error.

**5. Los dos comentarios que mienten.** En `desdeLaRecepcion.ts`, las dos
frases que prometen que el cron lo va a levantar se reemplazan por lo que
pasa de verdad desde el 13/10: queda anotado en la recepción y se reintenta
desde ahí. Un comentario que promete un paracaídas que no existe es peor que
no tener comentario.

**6. Los datos de los dos proveedores.** Es DML y se aplica por PostgREST:

- **Sosa**: `calidad_carbonilleros.proveedor_id = 'fd00deef-…'` sobre la fila
  `00008 SOSA` (partner 1120). No se crea nada.
- **Carbonella**: alta en `calidad_carbonilleros` con
  `codigo_planilla = '00002'`, `nombre_planilla = 'CARBONELLA SRL (POLETTI)'`,
  `carbon = 'vegetal'`, `proveedor_id = '2af4426c-…'`. El código y el tipo
  **salen de la planilla, no se inventan**: `Listado articulos GRAL` ya tiene
  `00002 CARBONELLA SRL (POLETTI) … VEGETAL`. El `odoo_partner_id` va 2625, el
  de Polcecal, que es la empresa de las recepciones.

## Lo que queda para quien construya

- Los textos exactos del botón y del cartel.
- Si el `stock_error` se muestra en la fila de la lista o también en el detalle.
- Cómo se ordena la lista cuando hay errores (hoy ordena por fecha; dejarlo).

## Dos cosas que este diseño NO arregla, dichas a propósito

**`CODIGOS_DE_AJUSTE` apunta al proveedor equivocado.**
`lib/calidad/planilla.ts` dice `vegetal: "00019"` y `residual: "00020"`, con un
comentario que dice que esos códigos *«no existen todavía»*. Ya existen, y son
otros: la planilla tiene **`00021 AJUSTE VEGETAL` y `00022 AJUSTE RESIDUAL`**,
mientras que **`00019` es GARIBALDI y `00020` es GARELLLI**, dos carbonilleros
vegetales. O sea que un ajuste escrito hoy por el SdG entra a la planilla como
una entrada de uno de esos dos proveedores. Hay 7 ajustes cargados, así que el
camino está vivo. **Es un bug real, ajeno a esta tarea, y se arregla aparte.**

**La costumbre.** El código no puede frenar a una persona que escribe a mano
una fila nueva en la planilla: el anti-duplicado sólo cubre al cron. Que esos
ocho proveedores dejen de cargarse a mano es un acuerdo con el sector, no una
línea de código. Si eso se quiere asegurar, el camino es un control en la
lectura de la planilla que avise cuando aparece una entrada a mano de un
proveedor que ya entra por recepción — y eso no está en este diseño.
