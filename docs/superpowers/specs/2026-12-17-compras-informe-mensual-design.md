# El informe mensual de Compras lo arma el sistema

Diseño acordado el 17/12/2026. El estudio previo —cómo se arma hoy, qué fórmula
hay detrás de cada indicador y qué se midió contra noviembre de 2026— está en
[docs/COMPRAS-INFORME-MENSUAL-ESTUDIO.md](../../COMPRAS-INFORME-MENSUAL-ESTUDIO.md)
y no se repite acá.

## Qué se quiere

Hoy el informe mensual de Compras se arma a mano en dos pasos: una planilla de
veinte pestañas (`ANÁLISIS MENSUAL GESTIÓN DE COMPRAS`) que importa el master
con `QUERY(IMPORTRANGE())` y calcula los indicadores, y un Google Doc donde una
persona acomoda las tablas, los gráficos y escribe el texto. Son catorce páginas
con encabezado de calidad —«Vigencia · Rev. 00 · Área - Compras · Página X de
14»—, y sale una vez por mes.

Se quiere que lo arme el sistema: `/compras/informes/<año>-<mes>`, con las
tablas y los gráficos en pantalla y un PDF descargable, y con el texto que se
deduce de los números ya escrito.

## Las tres decisiones que lo gobiernan

**1. El costo se destraba en la sincronización, no se informa como faltante.**
De los 154 RI de noviembre, 41 tienen costo en la planilla y nada en la base
—$33.024.213, el 51% del gasto del mes— y los 41 de 41 tienen
`editado_en_app`. Se arregla ahí y no en el informe, porque el agujero no es
del informe: ese costo también le falta a Facturación, a las órdenes de Odoo y
a `/compras` entera.

**2. Sale como pantalla del SdG más PDF.** No como `.xlsx` —que es el
precedente de Trituración, Cantera y Taller Vial— porque esto es prosa con
gráficos y no una planilla, y no como Google Doc escrito por API porque es
bastante más trabajo por el mismo resultado.

**3. El sistema escribe sólo lo que se deduce de los números.** Las
observaciones por área, los nuevos proveedores y las recomendaciones siguen
siendo campos que llena una persona, arrastrando lo del mes anterior.

## Parte 1 — que el costo llegue

### La regla: rellenar y nunca pisar

Hoy un RI con `editado_en_app` se saltea **entero** (`continue` en el bucle de
`importarDesdeSheets`). Pasa a fusionarse campo por campo con una regla
asimétrica: **un valor viaja de la planilla al RI editado sólo si acá está
vacío y allá tiene valor**. Alcanza a tres columnas —`costo_iva`,
`costo_envio`, `proveedor_id`— y a `estado_compra` con una guarda aparte.

Por construcción eso no puede revertir nada: no hay valor que perder. Pero «por
construcción» no es una medición, así que está
`scripts/ensayo-relleno-de-costos.mts`, que lee el master y la base y dice qué
tocaría sin escribir nada. **Llama a la función de verdad** —y al indexador de
columnas, al parseo de números y a la traducción de estados de la
sincronización— en vez de repetir la regla: la primera versión tenía su propia
copia, se salteó tres pestañas enteras por buscar las columnas a mano y dio
64 RI y $14,1 M donde la regla real da otra cosa.

### Lo que el ensayo midió, el 17/12/2026

Sobre los 1.939 RI marcados, de los 2.511 de la base:

| | |
|---|---|
| RI que el relleno tocaría | **113** |
| costo que entra | 78 RI, **$41.153.840** |
| envío que entra | 13 RI |
| proveedor que entra | 70 RI |
| estado que avanza | 70 RI |

Repartido por mes: 2 en junio, 2 en julio, 25 en agosto, 20 en septiembre, 1 en
octubre y **63 en noviembre** ($33.024.213). O sea que esto no reescribe la
historia: arregla sobre todo el mes que se rompió.

### El estado necesita su propia guarda, y el número lo prueba

`estado_compra` nunca está vacío, así que «rellenar si está vacío» no sirve: la
regla es **sólo si avanza** en el orden en que avanza el trabajo
(`SIN_INICIAR` → `EN_COMPARATIVA` → `PARA_COMPRAR` → `APROBADO` → `PEDIDO` →
`RECIBIDO`), y `EN_ESPERA` y `DENEGADO` quedan fuera del orden y no entran por
ningún lado.

Esto no es una precaución teórica. Medido: **la planilla está atrás del sistema
en 1.806 RI y adelante en 70**. Los 1.806 son casi todos `PEDIDO` allá contra
`RECIBIDO` acá, y el motivo es que **recibir es una acción del SdG** —Despacho
cierra la recepción, valida el remito en Odoo— y la planilla nunca se entera.
Sin el `>`, una sola corrida desharía 1.806 recepciones: es exactamente el
accidente de los quince `PEDIDO → SIN_INICIAR` por el que se escribió
`editado_en_app`, multiplicado por cien.

Los 70 que sí avanzan son todos `EN_COMPARATIVA → APROBADO` o
`EN_COMPARATIVA → PEDIDO`, y casi todos traen proveedor y costo en la misma
fila. Es el flujo real: alguien aprobó la comparativa acá, Compras eligió
proveedor y cerró el pedido allá.

### Lo que esto NO hace

- **No le saca la marca a nadie.** `editado_en_app` se sigue poniendo y sigue
  protegiendo todo lo demás: prioridad, empresa, equipo, solicitante, la
  comparativa enlazada. Lo único que deja de hacer es tapar un hueco.
- **No crea órdenes de compra en Odoo por los 70 estados que avanzan.** El
  disparador mira transiciones, y estos RI vienen de una corrida que los
  salteaba: dispararlo ahora crearía setenta órdenes de golpe por compras que
  ya se hicieron. La primera corrida va con el enganche de Odoo apagado para
  las filas que entran por relleno, y de ahí en más una transición rellenada
  es una transición como cualquier otra.

## Parte 2 — el informe

### Qué secciones lleva y de dónde sale cada una

Las trece del PDF de noviembre, con su fuente:

| § | Sección | Fuente |
|---|---|---|
| 1 | Introducción | texto fijo |
| 2 | Resumen ejecutivo | generado de los números |
| 2.1 | Ocho indicadores clave | `compras_requerimientos` + facturas |
| 2.2 | Estado consolidado por área | `compras_areas` |
| 2.3 | Gasto por sector + Pareto | `compras_ubicaciones` |
| 2.4 | Gasto por empresa + torta | `empresas` / `paga_ambas` |
| 3.1–3.4 | Una por área grande | las mismas, filtradas |
| 3.5 | Áreas de bajo volumen | las mismas |
| 3.6 | Compra de carbonilla | `calidad_movimientos` |
| 3.7 | Compra de envases | `calidad_envases_movimientos` |
| 4 | Gastos de envío | `costo_envio` |
| 5 | Recomendaciones | lo escribe una persona |
| 6 | Nuevos proveedores | lo escribe una persona |

### Las definiciones se copian de las fórmulas, no se inventan

Salieron de leer la planilla con `valueRenderOption=FORMULA`, que es el mismo
método con el que se reprodujo el informe de Trituración:

- **RI gestionados**: los que tienen estado `PEDIDO`, `APROBADO`, `EN PROCESO`,
  `PARA COMPRAR` o `EN ESPERA`, **más** los que tienen número y no tienen
  estado, que el informe llama «stand by». El texto va igual que hoy:
  `63 RI gestionados (39 pedidos + 1 aprobados + …)`.
- **Pendientes de cierre**: `EN_COMPARATIVA` + `APROBADO` + `PARA_COMPRAR`,
  sobre el total. Es **otro corte** que el de arriba y por eso los dos números
  no cierran entre sí: el informe de noviembre los publica mal justamente por
  eso (ver abajo).
- **Tasa de aprobación**: `estado_aprobacion = APROBADA` sobre el total.
- **Pareto de proveedores**: los diez primeros por costo, con acumulado. «80%
  del costo» es el título y no un corte.

### Tres cosas que el informe hecho a mano hace mal y generarlo arregla

Están acá porque alguien va a comparar el primer informe generado contra el de
noviembre y va a encontrar diferencias:

1. **La comparación dice «vs. Septiembre» y compara con octubre**, en la
   tarjeta 2.1, en la columna de 2.2 y al revés en 3.1 («Gasto total + IVA
   (octubre)»). El mes anterior va a salir calculado y rotulado solo.
2. **Mantenimiento se cuenta distinto en dos páginas**: `39 pedidos + 1
   aprobados + 2 en proceso + 21 para comprar` en la tabla 2.2 y
   `39 + 4 + 2 + 18` en el 3.1. Es el mismo mes leído en dos momentos.
3. **Los «retiros por sector» de 3.2.3 son de octubre**, no de noviembre: las
   pestañas `Distribución` y `Seguimiento` están acotadas del 1/10 al 1/11
   mientras el resto de la planilla mira noviembre.

### El mes se congela al emitirlo

El informe **no se recalcula cada vez que alguien lo abre**. Hoy la planilla ya
no da los números del PDF publicado —$64,7 M contra $62,2 M, porque los RI
siguieron cerrándose— y eso en un informe de calidad con número de revisión es
un problema: dos personas que lo miran en días distintos leen números distintos.

Mientras el mes está abierto la pantalla muestra el cálculo vivo y dice que es
provisorio. Al emitirlo se guarda el resultado completo, con su fecha de
emisión y su revisión, y a partir de ahí eso es lo que se ve y lo que sale en el
PDF. Volver a emitirlo sube la revisión; `Rev. 00` deja de escribirse a mano.

### Lo que todavía no puede salir solo

Tres tablas del informe no tienen fuente en el sistema, y se cargan a mano en la
pantalla hasta que la tengan:

- **El $/ton de carbonilla por proveedor.** Las 822,24 toneladas de noviembre
  salen exactas de `calidad_movimientos`, pero las nueve entradas tienen
  `proveedor_id` en null y no hay columna de precio. Sale el total; el reparto
  por proveedor, no.
- **El $/u ponderado de envases.** Las cantidades salen exactas (30.600 /
  1.000 / 150); el precio no está en `calidad_envases_movimientos`.
- **Las facturas cargadas y recibidas.** `facturas_proveedor` tiene cuatro
  filas en toda la tabla y `facturacion_correo` dio 130 en noviembre contra las
  332 del informe. Hoy se cuentan a mano y van a seguir así.

Y una cuarta que directamente no existe: el **tiempo en pañol** de la pestaña
`Seguimiento` sale de `fecha_aplicacion`, que está en null en los 2.511 RI de la
base. Esa sección queda afuera del informe hasta que alguien cargue el dato.

## Parte 3 — el texto

El sistema redacta el resumen ejecutivo y el párrafo de cada área **sólo con lo
que sale de los números**: cuánto varió el gasto y los RI contra el mes
anterior, qué área o sector se llevó la mayor parte, en cuántos proveedores se
concentró el 80%, qué quedó pendiente de cierre y cuánto.

Lo que **no** escribe, y por qué: el informe de noviembre dice «no se contó con
los proveedores MEMBRANEX y KATHERINE», «pese a las intensas lluvias», «esto se
debe al cambio de gestión del área» y «un ahorro del 13,3% comparado con
proveedores locales». Nada de eso está en ningún dato. Un modelo al que se le
pida llenar esos párrafos los va a inventar, y van a sonar igual de creíbles que
los verdaderos — que es peor que dejarlos vacíos, porque el informe lo firma un
área y lo lee gerencia.

Así que las observaciones por área, los nuevos proveedores y las
recomendaciones son campos de texto de la pantalla. Arrancan con lo del mes
anterior cargado, porque la mitad se repite —el pañolero dedicado va tres meses
seguidos— y corregir un párrafo cuesta menos que escribirlo.

Si más adelante se quiere un borrador de esos campos, el camino es el del
cuaderno de PIPARO: `AI_GATEWAY_API_KEY`, el modelo en una variable, y lo
generado marcado como generado hasta que alguien lo confirme.

## Orden de trabajo

**Los cuatro pasos están hechos al 19/12/2026** y viven en main. El estado de
cada uno, y lo que quedó sin verificar, está en la sección `## El informe
mensual` de [COMPRAS.md](../../COMPRAS.md), que es el documento que hay que
leer antes de retomar esto — este spec queda como el diseño que se acordó, no
como el estado.

Lo único que falta mirar: **ninguna pantalla se abrió en un navegador**. El
aspecto y el PDF son lo primero al abrirla.

1. El relleno en la sincronización, con sus tests, y correr el ensayo antes y
   después. Es lo único que cambia datos y vale por sí solo.
2. Las cuentas del informe en `lib/compras/informeMensual.ts`, puras y con
   tests contra los números de noviembre que ya están medidos.
3. La pantalla y el PDF.
4. Los campos de texto y el congelado del mes, que necesita una migración.

## Lo que sólo se puede comprobar en la primera corrida real

- Que el relleno toque 113 RI y ni uno más, y que el total de noviembre pase de
  $31.666.678 a $64.690.891.
- Que ninguna de las 1.806 recepciones se deshaga.
- Que las setenta transiciones rellenadas no disparen órdenes en Odoo.
- Que el PDF salga con el encabezado de calidad en las catorce páginas: eso no
  lo prueba ningún test, y `html2canvas` no dibuja un nodo que no esté
  posicionado.
