# El informe mensual de Compras — qué es hoy y qué podría hacer el sistema

Estudio previo, del 17/12/2026. **No es un diseño acordado todavía**: es lo que
se midió antes de proponer uno, y sobre todo el agujero que hay que decidir
qué hacer con él antes de escribir una línea de código.

Las tres fuentes estudiadas:

| | |
|---|---|
| El informe terminado | `INFORME MENSUAL GESTIÓN DE COMPRAS. NOVIEMBRE 2026.pdf`, 14 páginas |
| El Doc que lo arma | `1GjY2lj0_T5SpSMxrycQE5AcmZSAcKN87W0UFkKRIXhI` |
| La planilla de indicadores | `ANÁLISIS MENSUAL GESTIÓN DE COMPRAS`, `1tx7cmhsuNiUGhGLKqLGuxWlmxUJpaXY6nisRQYho1cg` |

La planilla está compartida con la cuenta de servicio, así que se lee desde
local con `GOOGLE_SERVICE_ACCOUNT_JSON`.

## Cómo se arma hoy

La planilla de análisis **no tiene datos propios**: cada pestaña arranca con un
`QUERY(IMPORTRANGE(...))` contra el master de Compras
(`1hnfYHaWBprT9UGOETSoQ9GQCl3B1ZezPr5FPbCrUO80`), acotado por dos celdas de
`Base` —`A3` y `A5`, el desde y el hasta del mes—. Cambiar esas dos fechas es
"correr el informe de otro mes".

Veinte pestañas, de las cuales **once están vivas** (`Base`, `Mantenimiento`,
`Almacén`, `Taller vial`, `Laboratorio`, `Otras`, `Análisis por sector`,
`Envases`, `Carbonilla`, `Distribución`, `Seguimiento`) y nueve quedaron
congeladas en abril de 2026 (`PEDIDOS DE COMPRA`, las siete `RI <ÁREA>`,
`Pendientes del mes`). Las congeladas no alimentan nada del informe actual.

Las cuentas que importan, sacadas de las fórmulas y no de los resultados:

- **RI gestionados** es un texto armado con `COUNTIF` sobre el estado:
  `*PEDIDO*` + `*APROBADO*` + `*EN PROCESO*` + `*PARA COMPRAR*` + `*EN ESPERA*`
  + los que tienen RI y **no** tienen estado, que son los que el informe llama
  "stand by".
- **RI pendientes de cierre** es `EN PROCESO (COMPARATIVA)` + `APROBADO` +
  `PARA COMPRAR (NICO)` + `PARA COMPRAR (MAXI)`, dividido por el total.
- **Tasa de aprobación** es `APROBADA (NICO)` + `APROBADA (MAXI)` +
  `APROBADA (COMPRAS)` sobre el total.
- **El Pareto de proveedores** es `QUERY ... group by proveedor order by
  sum(costo) desc limit 10` y un acumulado celda a celda. "80% del costo" es el
  título, no un corte: se listan los diez primeros y se imprime hasta donde
  llegue.
- **El mes anterior** (`N5` de `Base`, y el `K6`/`L6` de cada área) está
  **escrito a mano**: `=69974666`. Nada lo trae.

## Lo que el sistema puede reproducir, medido contra noviembre de 2026

| Dato del informe | Fuente en la base | Resultado |
|---|---|---|
| 154 RI gestionados | `compras_requerimientos` por `fecha` | **exacto** |
| 0 RI denegados / 4 denegadas | `estado_aprobacion` | sale, con un matiz (abajo) |
| Reparto por área, sector, empresa | `compras_areas`, `compras_ubicaciones`, `empresas` | **la estructura sale entera** |
| Ranking de proveedores | `proveedor_id` | sale |
| $8.573 de gastos de envío | `costo_envio` | **exacto** ($8.572,73) |
| 822,24 t de carbonilla | `calidad_movimientos`, `tipo = 'entrada'` | **exacto** |
| Envases comprados | `calidad_envases_movimientos` | las cantidades salen (30.600 / 1.000 / 150) |
| **$62.184.593 de gasto total** | `costo_iva` | **NO: la base tiene $31.666.678** |
| 342 facturas cargadas | `facturas_proveedor` | **no: la tabla tiene 4 filas en total** |
| 332 facturas recibidas | `facturacion_correo` | **no: 130 en noviembre** |
| Salidas de almacén por sector | `inventario_movimientos` | **no coincide con ningún mes** |
| $/ton de carbonilla por proveedor | — | **no está**: `proveedor_id` en null en las 9 entradas |
| $/u ponderado de envases | — | **no está**: no hay columna de precio |
| Tiempo en pañol (pestaña `Seguimiento`) | `fecha_aplicacion` | **no está**: 0 filas cargadas en toda la base |

## El agujero que decide todo: falta la mitad de la plata

De los 154 RI de noviembre, **113 tienen en la base el mismo costo que la
planilla, 0 discrepan, y 41 tienen costo en la planilla y nada en la base**.
Esos 41 son **$33.024.213 de los $64.690.891 del mes: el 51%**.

La causa no es una coincidencia: **los 41 de 41 tienen `editado_en_app = true`**.
Es la marca que la 027 pone cuando alguien toca el RI en el SdG, y que hace que
la sincronización no vuelva a pisar su estado, su proveedor ni sus costos. El
patrón se ve en cada caso: el estado de la planilla va **más adelante** que el
de la base —`PEDIDO` allá, `EN_COMPARATIVA` acá—. O sea que alguien aprobó la
comparativa en el sistema, y después Compras cerró el pedido escribiendo el
costo **en la planilla**, donde el sistema ya no lo lee.

La protección está bien: existe para que la planilla no revierta una compra ya
gestionada (quince pasaron de `PEDIDO` a `SIN_INICIAR` en una sola corrida, por
eso se escribió). Lo que no está previsto es el caso inverso, que es el que
ahora manda.

**Y empeoró de golpe en noviembre**, que es justo el mes del informe:

| Mes | RI | Con costo | `editado_en_app` | Editados y **sin** costo | Suma en la base |
|---|---|---|---|---|---|
| agosto | 180 | 147 | 123 | 20 | $52.186.141 |
| septiembre | 129 | 104 | 66 | 18 | $121.501.116 |
| octubre | 182 | 150 | 99 | 7 | $77.705.630 |
| **noviembre** | **154** | **55** | **89** | **73** | **$31.666.678** |

De 7 a 73 en un mes. El propio informe nombra la razón en 3.1.3: *«Esto se debe
al cambio de gestión del área»*. Alguien trabaja distinto desde noviembre, y el
espejo dejó de alcanzar.

**Mientras esto siga así, un informe generado por el sistema diría que Compras
gastó la mitad de lo que gastó.** No hay texto ni gráfico que arregle eso.

## Lo otro que el informe hace y los datos no

Tres cosas del PDF de noviembre que no son un cálculo y que conviene separar
antes de prometer "las conclusiones las escribe el sistema":

- **Lo que no está en ningún dato.** «no se contó con los proveedores MEMBRANEX
  y KATHERINE», «pese a las intensas lluvias», «se debe al cambio de gestión
  del área», «un ahorro del 13,3% comparado con proveedores locales», la lista
  entera de nuevos proveedores y las tres recomendaciones. Un modelo que tenga
  que llenar esos párrafos los va a inventar, y van a sonar igual de bien.
- **Lo que el PDF dice de dos maneras distintas.** La tarjeta 2.1 compara con
  octubre pero se rotula «vs. Septiembre»; la tabla 2.2 dice «Var. vs.
  septiembre» y el 3.1 «Gasto total + IVA (octubre)». Y Mantenimiento aparece
  como `39 pedidos + 1 aprobados + 2 en proceso + 21 para comprar` en la tabla
  2.2 y como `39 + 4 + 2 + 18` en el 3.1 — el mismo RI contado dos veces con
  distinto corte. Eso lo arregla generarlo.
- **La planilla ya no da los números del PDF.** Hoy `Base` dice $64.690.891 y
  Mantenimiento $11.759.273, contra los $62.184.593 y $9.252.976 del informe
  publicado: los RI siguieron cerrándose después del cierre. Un informe mensual
  del sistema tiene que **congelar el mes** cuando se emite, no recalcularlo
  cada vez que alguien lo abre, o dos personas que lo miran en días distintos
  leen números distintos.

Hay además un desfase de período que conviene mirar: las pestañas `Distribución`
y `Seguimiento` están acotadas **del 1/10 al 1/11**, así que los «retiros por
sector» que el informe de noviembre publica en 3.2.3 son de octubre.

## Precedente en el repo

Trituración ya tiene su informe mensual reproducido tabla por tabla
(`lib/trituracion/informeMensual.ts`), con el mismo método: leer las fórmulas
reales de la planilla en vez de adivinarlas de los resultados, y dejar escrito
cifra por cifra qué coincide y qué no. Se entrega como `.xlsx` desde
`/trituracion/informes`. Cantera y Taller Vial exportan igual.

Este informe es distinto en una cosa: es un **documento de prosa con gráficos**
y encabezado de calidad («Vigencia · Rev. 00 · Área - Compras · Página X de
14»), no una planilla. Dónde se entrega es una decisión abierta.

## Lo que hay que decidir antes de diseñarlo

1. **El costo.** O se destraba el espejo (que Compras cargue el costo en el
   SdG, o que la sincronización deje pasar el costo aunque el RI esté editado),
   o el informe arranca con un bloque de conciliación que diga cuánto del mes no
   llegó —como hace `/mantenimiento/costos` con Odoo—. Sin una de las dos, el
   número miente.
2. **Dónde sale el informe**: una pantalla del SdG con descarga, un `.xlsx` como
   Trituración, o un Google Doc escrito desde la plantilla.
3. **Qué escribe el modelo y qué escribe una persona.** La propuesta sensata es
   que el sistema redacte sólo lo que se deduce de los números —variaciones,
   concentración, qué subió y qué bajó— y que las observaciones por área, los
   nuevos proveedores y las recomendaciones sigan siendo campos que alguien
   llena, arrastrando el texto del mes anterior.
4. **Las fuentes que hoy no existen**: el precio de la carbonilla por proveedor,
   el precio ponderado de envases y el conteo de facturas. Si esas tres tablas
   del informe tienen que salir solas, hay que cargarlas en algún lado primero.
