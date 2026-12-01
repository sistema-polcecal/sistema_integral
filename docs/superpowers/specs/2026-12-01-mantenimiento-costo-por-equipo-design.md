# Cuánto cuesta mantener cada máquina, por mes

Diseño acordado el 01/12/2026. Módulo: **Mantenimiento**.

## Lo que se pidió

> «Quiero saber cuánto me cuesta mantener cada máquina por mes. Discriminando
> repuestos, podés usar la cuenta contable para diferenciar.»

Antes se había pedido «cruzar la utilización de repuestos de Inventario con su
compra», y durante el relevamiento el pedido se afinó a éste. **La diferencia
importa**: cruzar consumo con compra es una pregunta de pañol; «cuánto cuesta
mantener la máquina» es una pregunta de costo, y la contesta la contabilidad.

## La decisión de fondo, y por qué

El SdG tiene tres caminos propios para llegar de un gasto a una máquina, y los
tres están rotos o incompletos. Medido el 30/11 y el 01/12/2026 sobre la base de
producción, ventana 27/11/2025 → 27/11/2026:

| Camino | Cobertura |
|---|---|
| Compras → máquina (por `compras_ubicaciones.equipo_id`) | **197 de 2.078 RI = 9,5 %** |
| Inventario → máquina (`inventario_movimientos.equipment_id`) | 633 de 3.232 salidas = 19,6 % |
| OT → repuestos → salida del pañol | `ordenes_trabajo_repuestos` tiene 42 filas, **0** con `articulo_id` y **0** con `movimiento_id` |

Y Odoo, en cambio, **ya lo tiene resuelto**:

- De 7.345 líneas de factura de proveedor posteadas en doce meses, **el 99,4 %
  lleva cuenta analítica**.
- Los planes analíticos **son los sectores** (CALCINACIÓN, MOLIENDA FILLER 1,
  EQUIPOS MÓVILES…) y las analíticas de adentro **son las máquinas**.
- La cuenta `5.2.1.01.220 Repuestos` mueve $353,4 M netos en el período, y **el
  85 % está imputado a una máquina**.

Esto no es un empate entre dos fuentes: es 9,5 % contra 85 % para la misma
pregunta. **La fuente del costo comprado es Odoo.** No hay segunda opción
razonable, y por eso no se discutió más de una.

### Lo que esto NO reemplaza

La ficha de un equipo (`/mantenimiento/equipos/[id]`) ya muestra un «Costo del
equipo» que arma [lib/mantenimiento/costoEquipo.ts](../../../lib/mantenimiento/costoEquipo.ts)
con tres patas. Medidas en la misma ventana:

| Pata | De dónde sale | Cómo anda |
|---|---|---|
| `materiales` | RI → `compras_ubicaciones` → equipo, `costo_iva` | **rota: 9,5 %**, $92,3 M |
| `terceros` | `ordenes_servicio.equipment_id`, `costo` | **buena: 244 de 283 OS**, $165,0 M |
| `manoDeObra` | `ordenes_trabajo` × `mantenimiento_tarifas_hora` | propia del SdG, Odoo no la tiene |

**Odoo reemplaza la pata rota y ninguna de las otras dos.** La mano de obra
propia no está en la contabilidad por máquina, y lo que se le paga a un tercero
cae en `5.3.1.01.080 Servicios Contratados`, que **no es una de las seis cuentas
elegidas**, así que no hay solapamiento con `terceros`.

**Y por eso se reemplaza, no se suma.** Un RI que termina en orden de compra
termina en una factura de Odoo imputada a esa misma analítica: sumar las dos
patas contaría el mismo repuesto dos veces. Ésta es la trampa principal del
diseño.

## Las seis cuentas

Las eligió el usuario el 01/12/2026, por código. Montos **netos de notas de
crédito** (ver más abajo), ventana 27/11/2025 → 27/11/2026:

| Código | Nombre | Facturado | A una máquina |
|---|---|---|---|
| `5.2.1.01.220` | Repuestos | $353,4 M | **$301,0 M — 85 %** |
| `601401000000` | Combustibles y lubricantes | $285,4 M | $47,7 M — 17 % |
| `114001000000` | Materiales e insumos | $269,3 M | $42,6 M — 16 % |
| `601608000000` | Mantenimiento y reparaciones | $38,0 M | $20,3 M — 53 % |
| `5.1.1.01.011` | Fletes y Acarreos | $1.833,1 M | $7,0 M — 0 % |
| `606010100000` | Herramientas | $4,6 M | $0,5 M — 10 % |
| | **Total** | **$2.732,3 M** | **$416,4 M — 15 %** |

Cuatro cosas medidas que no se deducen de la tabla:

- **Las seis existen en las dos empresas con el mismo código**, y las doce
  (seis × dos empresas) **pasan el filtro de `leerCuentasContables()`**: las
  doce son `account_type = "expense"` y ninguna está `deprecated`. Se comprobó
  explícitamente porque era el modo de fallar en silencio — si una cuenta
  quedara afuera del filtro, desaparecería de la pantalla sin un solo error.
- **Fletes aporta casi nada y va a ser una columna de ceros.** Es flete de
  producto, no de máquina: $1.833 M facturados y $7,0 M imputados a un equipo.
  Se deja porque el usuario la eligió, pero que se vea vacía es lo esperado y no
  un bug.
- **Combustible se imputa sobre todo al sector, no al equipo** (17 %). El
  $/máquina de combustible va a parecer bajo contra lo que realmente quema la
  máquina. No se corrige desde acá: se corrige imputando distinto en Odoo.
- **Sólo el 15 % de lo facturado en esas seis cuentas llega a una máquina.**
  Por eso la pantalla lleva un bloque de conciliación (abajo): sin él, quien
  conozca el total de Combustibles va a pensar que el número está mal.

**El monto va sin IVA** (`price_subtotal`). Las dos empresas son responsables
inscriptos, así que el IVA no es costo. Consecuencia que hay que decir en
pantalla: **este número no es comparable con el `costo_iva` de un RI**, que es
con IVA — son dos unidades distintas, y ésa es una de las razones por las que
los dos números nunca van a coincidir.

## Qué se construye

Una pantalla nueva, **`/mantenimiento/costos`**, con entrada en el menú de
Mantenimiento, gateada por `modulo: "mantenimiento"` como el resto.

### La grilla

Máquina × mes, con el total de las seis cuentas en cada celda. Por defecto:

- los **últimos doce meses calendario** como columnas, con selector de período;
- **sólo las máquinas con gasto** en el período (son 117, no 269);
- ordenada por total descendente, que es la pregunta «cuál me costó más».

Al abrir una fila, el **desglose por las seis cuentas**. Es la discriminación
que se pidió: Repuestos es una línea propia, no un subconjunto escondido adentro
de un total.

Densidad medida con las seis cuentas y la regla final: **116 máquinas, 396 de
1.508 celdas con plata (26 %)**, y **68 de las 116 aparecen en uno o dos meses**.
La grilla va a tener muchos huecos y eso es el dato, no una falla.

### El bloque de conciliación

Debajo de la grilla, para el período elegido: de $X facturado en las seis
cuentas, $Y llegó a una máquina, $Z quedó en una analítica que no es de máquina
—`PAÑOL`, `TALLER ELÉCTRICO`, `GRAL FILLER 1`— y $W no tiene analítica. Sale de
la misma consulta, no cuesta una llamada más, y es lo que hace que el 15 % de
arriba se lea como un dato y no como un error.

### En la ficha del equipo

`/mantenimiento/equipos/[id]` cambia su pata `materiales`: pasa a mostrar lo de
Odoo, con el desglose por cuenta, y dice de dónde sale. `terceros` y
`manoDeObra` no se tocan.

**Odoo no cubre todos los años.** Medido: la primera línea con analítica en esas
seis cuentas es del **02/01/2025**; 2024 tiene 5 líneas y $18.975, que es ruido.
La ficha hoy muestra `materiales` por año y para todos los años desde los RI.
Qué hacer con los años anteriores a 2025 está resuelto más abajo, en «Lo que
decidió el usuario».

Si Odoo no contesta, la tarjeta de costo **lo dice** en vez de mostrar cero, y
**no** cae de vuelta al número de RI: ese fallback reintroduciría justamente el
doble conteo que este diseño evita.

## Las tres reglas de emparejamiento, medidas

Esto es lo que más se corrigió durante el relevamiento, y es lo que hay que leer
antes de tocar [lib/facturacion/analiticaDelEquipo.ts](../../../lib/facturacion/analiticaDelEquipo.ts).

**1. Un código corto se traga a los largos, y por eso la regla de hoy se niega.**
`analiticaDelEquipo()` acepta que el nombre empiece con el código y siga con un
guión — lo que resuelve bien `EM1` contra `EM10`, pero **no** `PO-A1` contra
`PO-A1-07`. Medido: `PO-A1` matchea **46 analíticas** (todas sus `PO-A1-NN`),
`PO-C1` veinte, `PY-D1` ocho, y **diez códigos de equipo son prefijo-con-guión
de otro**: `PO-A1`, `PO-A2`, `PO-A3`, `PO-B1`, `PO-C1`, `PO-D1`, `PY-A2`,
`PY-B2`, `PY-C1`, `PY-D1`.

La función **no los enlaza mal**: ante varias candidatas devuelve el motivo y no
elige, que es la regla de «enlazar al que se parece es peor que dejar en null».
Así que el riesgo no es un número equivocado sino diez máquinas que no se pueden
medir — y hay que decirlo, no mostrarles $0.

Esto ya mordió durante la medición: una primera pasada con una regla suelta le
acreditó a cada planta la suma de sus propias máquinas **y además** contó cada
máquina aparte. Daba 66 máquinas y $465,7 M. La regla estricta da **116 máquinas
y ~$416,4 M**. Si alguien vuelve a medir esto y le dan 66, es este bug.

**2. La coincidencia exacta NO gana.** Esto se diseñó al revés y se corrigió el
mismo día; queda escrito porque es la trampa, no el descarte.

El diseño decía: si existe una analítica cuyo nombre **es** el código, elegir
ésa aunque haya otras que empiecen igual, y con eso rescatar `C1`, `C2` y `C3`
—241 → 244 equipos medibles, +$1,5 M—. **Está mal.** El equipo `C1` del SdG se
llama **«Compresor 1»**: su analítica es `C1 - COMPRESOR 1`, del plan
COMPRESORES, y el `C1` a secas es del plan CANTERA, que es otra cosa. La regla
elige el de la cantera y le acredita al compresor **$1.470.010** que no son
suyos, mientras la máquina que se quería medir tiene **$0** en las seis cuentas.
El «+$1,5 M» que parecía la ganancia **era** el error.

Es «enlazar al que se le parece es peor que dejar en null» disfrazado de
desempate exacto: el mismo texto nombra dos cosas distintas, y el código solo no
alcanza para saber cuál. Desempatarlo pide un enlace explícito guardado
—equipo → `analytic_account_id`—, que es otra tarea.

Quedan **13 ambiguos** —los diez prefijos de arriba, más C1, C2 y C3— y **15 sin
ninguna analítica**. Los 28 van en una lista aparte, «no se pueden medir», con
el motivo.

> El docstring de `analiticaDelEquipo.ts` decía «236 de 239 resuelven, ninguno
> se queda sin analítica, 3 ambiguos». Eso quedó viejo: hoy son **269 equipos
> activos, 241 resuelven, 13 ambiguos y 15 sin analítica**.

**3. Una clave con coma puede nombrar dos máquinas.** En Odoo 17 la clave de
`analytic_distribution` es `"148"` o `"148,302"` cuando la línea toca dos planes.
`Number("148,302")` es `NaN`, así que hoy esa plata se pierde. Medido: pasa en
**4 de 10.296 claves**, $107.187, y **una de las cuatro nombra dos máquinas**
(`PY-A1-05` + `PY-C1-03`, al 50 %).

Por eso la regla no puede ser «cada id se lleva el porcentaje entero»: en ese
caso esa línea se contaría dos veces. **El porcentaje se reparte en partes
iguales entre las máquinas de la clave.** Así la grilla suma lo mismo que el
bloque de conciliación. Es discutible y es $49 k, pero tiene que estar escrito y
tener su test.

## Las notas de crédito restan

Medido, y es el arreglo más caro de los que entran acá. En doce meses hay **59
líneas de nota de crédito** en las seis cuentas, y Odoo las guarda con
`price_subtotal` **positivo**: suman $55,2 M, de los cuales **$22,4 M están
imputados a una máquina**.

Sumarlas en vez de restarlas no infla el costo en $22,4 M sino en **$44,8 M**
—el doble, porque la factura original también está— sobre una base de $416 M:
cerca del **10 %**.

`dominioBase()` de
[lib/odoo/costoDelEquipoMovil.ts](../../../lib/odoo/costoDelEquipoMovil.ts) ya
incluye `in_refund` junto con `in_invoice` y suma `price_subtotal`, así que
**este error está vivo hoy** en el $/h de Destape.

La regla: **si el comprobante es `in_refund`, el monto va negado.** Se prefiere
negar `price_subtotal` antes que usar `balance` —que ya viene con signo— porque
`balance` está en moneda de la empresa y `price_subtotal` en la del comprobante,
y hay facturas en otra moneda (existe la cuenta `604002000000 Pérdidas por
diferencias de cambio`). Cambiar de campo cambiaría la unidad de todo lo que hoy
anda; negar el signo no.

Medido además: con la resta aplicada, **ninguna máquina queda con total
negativo** en el período.

## Un arreglo más que entra con esto

**El techo de 3.000 corta sin avisar.** `gastoAnaliticoDeEquipos()` pide
`limite: 3000` y lee **todas** las cuentas del período. En doce meses son 7.345
líneas. Comprobado contra Odoo: pedir 3.000 sobre 4.059 **devuelve exactamente
3.000, sin error**. Hoy no muerde porque Destape pide de a un mes (~610 líneas),
pero cualquier ventana anual perdería el 60 % del gasto en silencio. El docstring
de `llamar()` en [lib/odoo/client.ts](../../../lib/odoo/client.ts) dice hoy que
«un `limit` que no alcanza se nota»: **no se nota**, y esa línea se corrige.

**Se arregla paginando, y no se le cambia el alcance de cuentas.**
`gastoAnaliticoDeEquipos()` lee a propósito *todo* lo imputado a un equipo móvil,
porque eso es lo que Destape necesita para su $/h. Limitarlo a las seis cuentas
movería un número de Cantera que nadie pidió mover. El lector nuevo de esta
pantalla es **otra función**, en su propio archivo.

## Lo que decidió el usuario

**La ficha muestra `materiales` desde 2025 y nada antes.** Los años anteriores
no se rellenan con el número viejo de RI: se dice que la contabilidad no tiene
la imputación por máquina antes de esa fecha. El dato viejo no era mejor —
cubría el 9,5 % y estaba en otra unidad, con IVA—, era menos confiable **y no se
notaba**, que es exactamente lo que esta pantalla viene a arreglar. Un año en
blanco con su motivo dice la verdad; un año con el número viejo al lado de uno
nuevo nueve veces más grande hace creer que la máquina se disparó.

**`ordenes_servicio.costo` se carga sin IVA.** Así que las tres patas de la
ficha quedan en la misma unidad —neto— y la columna `Total` se puede seguir
sumando tal como está. No hay que netear nada ni sacar la columna. Lo que sí
sigue valiendo es el aviso de que ese total **no** es comparable con el
`costo_iva` de un RI.

## No-objetivos

- **No se toca Odoo.** Esto sólo lee: `search_read`, `search_count` y
  `read_group`. No crea ni modifica un asiento, una analítica ni una imputación.
- **No se arregla el enlace RI → equipo.** Que sólo 15 de 45 ubicaciones de
  compras estén atadas a un equipo es un problema de datos, no de código, y
  arreglarlo no cambia este número porque esta pantalla no lee de ahí.
- **No se intenta valorizar el consumo del pañol.** Es la otra pregunta, la del
  pedido original, y hoy no tiene con qué: `inventario_articulos` no tiene
  columna de costo, y derivar el precio de las compras alcanza a 197 de 434
  artículos consumidos.
- **No hay avisos ni push.** No hay umbral acordado para «esta máquina costó
  demasiado», y un aviso sin umbral medido es ruido.
- **No se convierte moneda ni se ajusta por inflación.** Sumar pesos de doce
  meses sirve para ordenar máquinas entre sí en un mes, no para comparar un mes
  contra otro. La pantalla no promete lo segundo.

## Decisiones menores, tomadas acá

- **El mes lo define `date`**, la fecha contable, que es por la que ya filtra
  `dominioBase()` y la que usan los informes de Odoo. `invoice_date` movería
  facturas de columna según cuándo se cargaron.
- **Los equipos inactivos entran.** Una máquina dada de baja en marzo igual
  costó plata en febrero, y filtrarla deja ese gasto sin contar en ningún lado.
  Es el mismo criterio que Disponibilidad.
- **Las seis cuentas son una constante del código**, no configuración. Una tabla
  nueva sería una migración, y acá las migraciones las aplica una persona a mano:
  convertiría un cambio de una línea en una entrega bloqueada. Si una de las seis
  no resuelve en alguna empresa, la pantalla **lo avisa** en vez de sumar menos.
- **La lectura de Odoo se cachea por período** en una función, no con ISR a nivel
  de ruta: la página está detrás de cookie y en el repo no hay un solo
  `revalidate` ni `unstable_cache`.

## Lo que queda a criterio de quien lo construya

- La forma exacta de la grilla en el teléfono. Son 343 px útiles y trece
  columnas no entran: va contenedor con scroll, y la regla de
  `grid-cols-1 sm:grid-cols-3` del repo aplica.
- Dónde exactamente cae la entrada en el menú de Mantenimiento.
- Si el detalle de una fila es un diálogo o una fila que se despliega.
- El nombre visible de la pantalla («Costos», «Costo por equipo»).

## Cómo se verifica

Casi todo está detrás del login, así que la verificación real es sobre funciones
puras, con vitest:

- el reparto de una línea entre analíticas, **incluida la clave con coma que
  nombra dos máquinas** — el esperado es mitad y mitad;
- que una línea de `in_refund` **reste**;
- la suma de las dos empresas para un mismo código de equipo;
- que `C1` **no** se resuelva solo: tiene una analítica en CANTERA y otra en
  COMPRESORES, y el equipo es el compresor;
- que `PO-A1` **no** se lleve las analíticas de `PO-A1-07`;
- el corte por mes;
- que un equipo sin analítica, o ambiguo, **no** devuelva 0 sino el motivo.

### Sobre dónde se midió

Todas las mediciones de Odoo de este documento salieron de
`polcecal-staging-42826803`, una copia de producción cuyo dato más nuevo es el
**27/11/2026**. Es una copia: leer de ahí no toca la contabilidad del grupo.
Los números de Supabase sí son de producción.

Dos cosas del `.env.local` local, que no afectan al deploy (Vercel tiene sus
propias variables) pero rompen cualquier script local: `ODOO_URL` quedó pegada
del navegador, con `/web#action=menu&cids=1` al final, y `ODOO_DB` apunta a la
rama `…-41401361`, que ya no existe. En Odoo Online la base se llama igual que
el subdominio.
