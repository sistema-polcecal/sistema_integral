# Ensayos de calidad — la columna que cambió de escala sin avisar

Diseñado y construido el 6 de octubre de 2026. Es el tercer frente del módulo
Calidad, después del [stock de envases](CALIDAD-ENVASES.md) y el
[stock de carbonilla](CALIDAD.md). El diseño está en
[docs/superpowers/specs/2026-10-06-calidad-ensayos-design.md](superpowers/specs/2026-10-06-calidad-ensayos-design.md)
y el plan en
[docs/superpowers/plans/2026-10-06-calidad-ensayos.md](superpowers/plans/2026-10-06-calidad-ensayos.md).
Acá quedan las decisiones y las trampas que no se deducen del código.

## Qué reemplaza

`Determinaciones 2026.xlsx`, el archivo del laboratorio: nueve hojas, 623
muestras entre el 06/11/2023 y el 05/10/2026. Cuatro determinaciones —humedad,
peso volumétrico, cal útil vial y granulometría— sobre ocho productos.

**No es una copia más prolija de ese archivo**, y conviene saber por qué antes de
tocar cualquier cosa acá.

## Las cinco cosas que se midieron, y que decidieron el diseño

**1. La misma columna cambió de escala a mitad de archivo, y el encabezado no.**
`Ret #100 (%)` está guardada como fracción con formato `0.00%` hasta marzo de
2026 —`0,089`, que en pantalla dice 8,90%— y como número pelado desde junio
—`2,5`, que dice 2,5%—. Un promedio sobre los tres años mezcla valores que
difieren en 100×, y **la única señal de en qué escala está cada celda es el
formato**, que no es un dato: es una decoración.

**2. Hay 27 filas con las dos escalas en el mismo renglón.** De febrero a mayo de
2026 en `Filler 1`, `B` y `D` ya están en número pelado mientras `C` y `E` siguen
en fracción. En la fila 118 la cuenta cierra exacta —`0,14 + 4,23 + 16,68 =
21,05`, que es lo que dice `E`— y eso confirma que no es una lectura rara.

**3. El acumulado no cierra contra sus partes en 32 filas.** La más clara es
`Filler 1` fila 178 (07/09/2026): `0 + 3,4 + 19,5 = 22,9`, y la celda dice
`21,9`.

**4. "No se midió" está escrito de seis formas.** 162 celdas no son números: `-`,
`-%`, `#DIV/0!`, vacío y espacios.

**5. El peso volumétrico se calculó con dos recipientes.** Once fórmulas
multiplican por 3 —333,3 cc— y dos hacen `×1000/330`. Un 1% de diferencia
sistemática entre hojas, y en las otras ~600 filas el número está tipeado a mano.
**El real es 330 cc.**

## La decisión que sale de ahí: no se guarda ningún porcentaje

Se guardan los gramos, los ml y los centímetros cúbicos. La humedad, los
retenidos, los acumulados y el g/l **se despejan al leer**, en
`lib/calidad/ensayos/`.

**Una columna no puede tener dos escalas si no existe como columna**, y los 32
acumulados que no cerraban dejan de ser posibles porque el acumulado deja de ser
algo que alguien pueda tipear. Es la misma regla que el neto de la recepción de
carbonilla (`bruto − tara`) y la producción del turno.

La única excepción es `calidad_ensayos_limites`, que guarda números **en la
unidad de salida**: por ciento de 0 a 100, y g/l para el peso volumétrico. Es el
único lugar del módulo donde vive un porcentaje, y por eso no hay con qué
confundirlo.

| Determinación | Qué se tipea | Qué devuelve |
|---|---|---|
| Humedad | `P recipiente`, `P inicial`, `P final` | `(inicial − final) / (inicial − recipiente)`, en % |
| Peso volumétrico | gramos y **volumen del recipiente** | `gramos × 1000 / cc`, en g/l |
| Cal útil vial | ml de ácido y peso de muestra | `ml × 0,037 / peso`, en % |
| Granulometría | peso de muestra y los retenidos **en gramos** | retenido % y acumulado % por malla |

**El volumen del recipiente y el peso de la muestra titulada van guardados**, no
son constantes del código. Vienen propuestos en 330 cc y 3 g, que es lo que se
usa hoy; dejarlos fijos haría que el día que se titule sobre 5 g el número salga
mal en silencio. Es, además, la única forma de saber con qué recipiente se midió
cada muestra — cosa que del archivo viejo ya no se puede recuperar.

## Tres cosas se muestran en vez de recortarse

Humedad negativa, peso inicial que no supera al del recipiente, y retenidos que
superan el peso de la muestra. Las tres salen del archivo real —el `#DIV/0!` de
`Despacho a Kartonsec` fila 27 es exactamente la segunda— y las tres se muestran
con el aviso al lado.

Es la regla de la producción negativa en Producción: **recortar esconde justo lo
que hay que corregir.** Por eso `ValorEvaluado` tiene `valor` y `problema` a la
vez, y `problema` acompaña al valor en vez de reemplazarlo.

## Cuántos tamices muestra el listado (07/10/2026)

El listado tiene cuatro columnas de acumulado —**#50, #100, #200 y #325**— y
cuáles de ellas se llenan **lo decide el producto**:

| Mallas declaradas | Productos | Qué muestra |
|---|---|---|
| `[50, 100, 200, 325]` | Filler 1, Filler 2, Cal, Despacho a Emapi, Despacho a Kartonsec | las cuatro |
| `[6, 7, 10, 12, 20, 50, 100, 200]` | Calcio 0-1, 0-2, 1-2 | **sólo #200** |
| `[]` | los de grupo `proceso` | ninguna |

**Los Calcios tienen #50 y #100 medidos y aun así no se muestran.** Es a
propósito: su juego arranca en #6 y lo que interesa de un Calcio es cuánto quedó
retenido en total, no el reparto entre los tamices finos. Mostrarle cuatro
columnas sería dar a entender que esos cuatro números significan lo mismo que en
un Filler, y no es así: el acumulado a #200 de un Filler es la suma de tres
tamices, y el de un Calcio es la de ocho.

**La regla se deduce de las mallas declaradas y no de una lista de nombres.** Un
producto que se tamiza hasta #325 es un fino y muestra las cuatro; el resto
muestra una. Si mañana se le agrega la #325 a un Calcio, el listado le abre las
cuatro columnas solo, que es lo que corresponde — si alguien se tomó el trabajo
de tamizarlo a 325, el reparto fino pasó a ser la pregunta.

Dos detalles que están en los tests y conviene no romper:

- **Lo decide el producto, no la muestra.** A una muestra de Filler a la que le
  falte cargar la #325 se le siguen mostrando las cuatro columnas, con el hueco
  a la vista. Decidirlo por lo medido convertiría una muestra incompleta en otro
  producto.
- **Nunca cae a la malla de al lado.** Si a un Calcio le falta la #200, la
  columna queda vacía en vez de mostrar la #100. Un número en la columna que no
  es, es el error que no se nota — la misma regla que *enlazar al que se le
  parece*.

De paso, esto arregla algo que el listado no podía mostrar: antes sólo se veía
el acumulado de la última malla, así que **un desvío en el acumulado de #100 no
se veía**, aunque el contador de "fuera de límite" sí lo contara. Los límites ya
se evalúan malla por malla (`evaluarMuestra`), así que ahora cada columna marca
su propio rojo.

## El reporte del día: una tabla por juego de tamices (08/10/2026)

`/calidad/ensayos/reporte` arma la planilla que calidad reparte —encabezados
verdes, una columna por muestra, los acumulados resaltados— y la baja en PDF.

**Una columna por muestra y no un promedio.** Los únicos que legítimamente
tienen dos muestras en un día son los despachos: puede entrar un camión al
mediodía y otro a la tarde. Promediar 0,5% con 3% da 1,75% y esconde que una se
fue — la dispersión es el dato. Las dos se distinguen por la observación de cada
muestra (*despacho mañana*, *despacho tarde*), que es donde eso ya se escribe.

**Y una tabla por juego de tamices.** Un Calcio tamiza desde #6 y un Filler
desde #50: meterlos en la misma tabla obliga a elegir entre perder las mallas de
uno o llenar de guiones las del otro. La primera tabla es la del formato de
siempre —sus cuatro mallas fijas— y después va una por cada juego distinto, con
sus propias filas. Medido contra el 07/10/2026: Filler 1, Filler 2 y Cal en la
primera, y el Calcio 0-2 en la suya con sus ocho mallas.

Dos detalles que no se deducen del código:

- **El corte lo decide lo que la muestra midió, no lo que el producto declara**,
  y es la diferencia con `acumuladosDelListado`. El listado muestra un producto
  por fila y le corresponde la forma del producto; el reporte muestra
  mediciones, y una medición con tamices que la tabla no tiene perdería números.
  A una muestra fina a la que le falte la #325 su juego le sigue cabiendo en el
  formato, así que entra ahí y esa fila queda con el guión a la vista.
- **En las tablas propias va un retenido por malla y un solo acumulado, al
  final.** No es una invención: es lo que calidad ya escribe cuando el juego es
  otro — los once bloques de la hoja `Calcio` y la tabla de `Otros` del 02/10
  anotan el retenido de cada tamiz y cierran con un `Ac #200`.

### La cal útil vial entra sólo el día que alguien tituló (19/11/2026)

El reporte cierra cada tabla con **peso volumétrico** y **humedad**, que son
filas fijas, y desde el 19/11/2026 lleva también **cal útil vial** — pero ésa
**no es fija**: aparece únicamente en la tabla donde alguna de sus muestras la
tituló. Hasta entonces el dato se cargaba, se guardaba y se calculaba, y el
reporte era el único lugar del módulo que no lo mostraba.

El porqué está medido, el 19/11/2026 contra producción:

| Determinación | Muestras con el dato |
|---|---|
| Humedad | 104 de 115 |
| Peso volumétrico | 68 de 115 |
| **Cal útil vial** | **3 de 115** |

Las tres son del producto **Cal**, y en cada uno de esos tres días las otras 5
o 6 muestras de la jornada no la tenían.

Con esos números una fila fija diría algo falso. El guión de la humedad
significa «hoy no se midió», que es información sobre algo que se mide casi
siempre; el de la cal útil, en una columna de Filler, Calcio o un despacho,
significaría «no corresponde» — y las dos cosas se escriben igual. Una fila
entera de guiones todos los días, en productos donde la determinación no va, es
la clase de renglón que enseña a no mirar ninguno.

Dos cosas más que no se deducen del código:

- **La bandera se mira sobre el valor calculado y no sobre el `ml de ácido`
  cargado.** Una titulación a la que le falta el peso de la muestra no da
  número —`calUtilVial` devuelve null con su problema— y agregar la fila por
  ella dejaría ese renglón de guiones que no tenerla fija evita.
- **La decisión es por tabla, no por reporte.** Si el que tituló fue un Calcio,
  que va en su propia tabla por tamizar desde #6, la fila entra ahí y la tabla
  del formato no la lleva.

El día que la cal útil se titule todos los días, esto se vuelve una fila fija y
el cambio es mover `FILA_CAL_UTIL` adentro de `FILAS_FINALES`.

**Falta el envío por correo.** El repo no tiene con qué mandar un mail propio:
lo único que manda correos es Supabase Auth, y sólo sus plantillas de acceso.
Hace falta un proveedor (Resend, o el SMTP de la casilla corporativa) y esa
decisión es del usuario.

## La curva de una muestra, y lo que no dice (05/11/2026)

`/calidad/ensayos/curva` responde la pregunta que ningún otro gráfico de
Ensayos contesta: **qué forma tiene esta muestra**. Indicadores dibuja cómo
cambia una determinación en el tiempo y obliga a elegir una malla por vez; acá
los tamices son el eje X, de un solo vistazo, y hay tres gráficos de la misma
muestra —retenido, acumulado y, desde el 11/11, pasante— que comparten una sola
selección de tamices. El diseño está en
[el spec](superpowers/specs/2026-11-05-calidad-curva-granulometrica-design.md) y
el plan en
[el plan](superpowers/plans/2026-11-05-calidad-curva-granulometrica.md); el
pasante y la descarga en Excel, más abajo, tienen los suyos.

Existe por un tamiz concreto: el de `#20` en 6,0 % de la muestra de `Calcio 0-2`
del 27/10/2026, cuando las otras dieciocho del mes andan entre 20 y 35. Un
tamiz puede no ser representativo en una muestra puntual, y quien la mira quiere
sacarlo y ver qué dice el resto. Para eso los tamices se prenden y se apagan.

**No hay migración ni nada que corra una persona**: la exclusión es cómo está
mirando el gráfico quien lo tiene abierto, no se guarda, y el enlace que se
comparte lleva el producto y la muestra pero no los tamices apagados.

Esta pantalla **no compara**: es una muestra por vez, a propósito, para que los
chips de abajo sean inequívocamente los de esa muestra.

### Dos riesgos asumidos, y los dos son de lectura

Ninguno de los dos es un bug ni se arregla con código sin cambiar lo que se
decidió. Están acá porque son lo único de la pantalla que puede inducir a error
y no se ven desde el código.

**1. Apagar un tamiz no hace lo mismo en los dos gráficos.** Apagar filtra filas
de lo que `granulometria()` ya calculó; **nunca recalcula un acumulado**.

- En **retenido**, apagar `#20` saca su 6,0 % y ningún otro punto se mueve: el
  dato sospechoso desaparece de verdad.
- En **acumulado**, no. El 41,6 % de `#50` **ya tiene sumado** ese 6,0, y lo
  mismo el 56 % de `#100` y el 66,4 % de `#200`. Apagar `#20` esconde su punto,
  pero lo que no convencía **sigue adentro de los tres de la derecha**.

Unir `#12` con `#50` es correcto —dice que el acumulado pasó de 0,9 a 41,6, que
es lo que se habría medido sin tamizar en `#20`—, pero se lee fácil como si el
tamiz sospechoso se hubiera ido de los dos gráficos. **Recalcular daría 35,6 %
en `#50`: un número que nadie midió**, y por eso no se hace; es la misma regla
que el resto del módulo, donde el valor no se transforma.

Se evaluó marcar el hueco —el punto en gris, o la curva original en punteado
detrás— y se decidió que no: el acumulado simplemente saltea el tamiz. La
punteada habría vuelto evidente el riesgo, y quedó afuera sabiendo eso; no es
un olvido. Lo único que hay es una línea de texto fija bajo el acumulado —esa línea la
decidió quien redactó el diseño, no salió de la conversación—. Si
alguna vez se contesta un reclamo con el acumulado de una muestra que tenía
tamices apagados, ésta es la explicación.

**2. El eje son las mallas que midió la muestra, y la pantalla no avisa cuando
falta una que el producto declara.** Una muestra de Filler 1 que no midió `#20`
dibuja cuatro puntos y cuatro chips y se ve perfecta, justamente porque le falta
algo.

Esto va **al revés** de `acumuladosDelListado()`, que muestra el hueco a
propósito (ver *Cuántos tamices muestra el listado*): ahí una muestra de un fino
sin la `#325` es una muestra incompleta, y se ve. Acá la curva muestra lo que se
midió y no dice qué no se midió; quien use la pantalla para contestar algo tiene
que saberlo.

Se decidió así porque el eje declarado no se puede usar, y está medido: de **79
muestras con granulometría, 19 midieron un juego distinto del que declara su
producto**, en las dos direcciones —a unas les falta una malla declarada, otras
midieron una de más—. La **`#325` está medida en 13 muestras y declarada por
ningún producto**, así que un eje armado con las mallas declaradas no podría
dibujarla nunca.

### Dos cosas que aparecieron construyéndola

- **`granulometria()` devuelve dos `problema` distintos y la pantalla los trata
  distinto.** «Falta el peso de la muestra tamizada» viene **sin mallas**: no
  hay chips que armar, y mostrar una fila vacía con tres gráficos en blanco no
  diría por qué, así que se muestra sólo el texto. «Lo retenido supera el peso
  de la muestra» viene **con mallas y con puntos**: se avisa en ámbar y **se
  dibuja igual**, porque es una muestra que se puede mirar y que hay que
  corregir —es la misma regla de las tres cosas que se muestran en vez de
  recortarse—. Por eso el eje del acumulado no se corta en 100.
- **No se dibujan los límites.** `limiteDe()` los resolvería casi gratis, pero
  hay **2 límites cargados en todo el sistema** y uno solo es granulométrico
  (`acumulado #200`, máximo 37, de un único producto): esa línea sería invisible
  en 19 de los 20 productos. Si se cargan límites de verdad, agregarlos es una
  tarea chica; la pantalla hoy no trae `traerLimites()`.

### El pasante y el Excel de la curva (11/11/2026)

Dos agregados a la misma pantalla: un tercer gráfico y un botón que baja un
`.xlsx` con la tabla de la muestra y una foto de los tres gráficos, para pegar en
un informe. El diseño está en
[el spec](superpowers/specs/2026-11-11-calidad-curva-pasante-y-excel-design.md) y
el plan en
[el plan](superpowers/plans/2026-11-11-calidad-curva-pasante-y-excel.md). No hay
migración. Lo que sigue es lo que el código no dice.

**El pasante es el espejo exacto del acumulado, y por eso va en su propio panel.**
`granulometria()` calcula el acumulado como `corrido / peso × 100`, así que el
pasante es `100 − acumulado` punto por punto (se calcula en `curva.ts`, redondeado
a dos decimales). Como línea más sobre el mismo gráfico serían la misma curva
dada vuelta —donde una sube, la otra baja lo mismo—; en paneles separados son las
dos lecturas habituales del ensayo. El redondeo no es cosmético: con `Calcio 0-2`
del 27/10, `100 - 66.4` da `33.599999999999994` en JavaScript y no `33.6`.

- **Puede dar negativo y no se recorta.** Con 50 g de peso sobre esa misma muestra
  (66,4 g retenidos) el acumulado llega a 132,8 y el pasante a −32,8. Es la
  muestra cuyos retenidos superan su propio peso, el caso que `granulometria()`
  ya se niega a recortar porque verlo es la única forma de corregirlo; por eso el
  eje Y del pasante lleva 0 como piso **mínimo** y no como valor fijo (si hay un
  negativo, el eje baja), igual que el del acumulado lleva 100 de techo mínimo.
- **El riesgo 1 de arriba vale también para el pasante, y para el archivo.**
  Apagar `#20` no cambia el pasante de `#50` (58,4 %, que ya descuenta el 6,0 de
  `#20`): el pasante tampoco se recalcula. Por eso la nota del acumulado **viaja
  en la hoja del Excel** cuando hay algún tamiz apagado, y no sólo en la pantalla:
  el archivo se va lejos de quien podía explicarlo.

**El Excel lleva una foto y no un gráfico vivo, y se eligió sabiendo lo que
cuesta.** La alternativa natural era un gráfico nativo atado a las celdas, y no
existe: `exceljs` **no tiene API de gráficos** —medido sobre el 4.4 del repo, la
palabra `chart` no aparece ni una vez en `index.d.ts`—, así que habría que
escribir el XML a mano o cambiar de librería. Sí sabe insertar imágenes
(`addImage`). Se eligió la imagen porque el archivo va a un informe ya escrito y
no a seguir trabajando los números. **El precio es que la foto y la tabla se
separan**: si alguien corrige un número de la tabla, el dibujo sigue mostrando el
anterior y nada avisa.

**Se abre con Excel de escritorio, y de eso depende todo el diseño.** Se
preguntó y se contestó así. **Google Sheets puede descartar las imágenes
flotantes al importar un `.xlsx`**, sin avisar, y entonces el archivo llegaría
sin el gráfico, que es el único motivo por el que se hace de esta manera. No se
verificó contra Sheets porque hoy no hace falta. **El día que alguien lo abra
ahí, hay que comprobar que el gráfico llega antes de prometerlo.**

**El servidor no puede saber si el PNG que recibe es el de esa muestra, y está
asumido.** La ruta valida lo que puede —que empiece con la firma PNG leyendo los
bytes, porque el `type` lo escribe quien manda el archivo, y que no pase de 1 MB
por imagen— pero no que el dibujo corresponda a los números: alguien con acceso a
Calidad puede mandar una imagen ajena y recibir un archivo con mediciones reales
y un gráfico que no les corresponde. Se asume porque el margen es chico: quien
tiene acceso a esos datos puede armar el mismo informe falso a mano en Excel en
treinta segundos, y este archivo no es un documento firmado ni una fuente de
autoridad, es una comodidad para no copiar números a mano. Lo que sí está
cubierto: **los números de la tabla no vienen del navegador**, la ruta los lee de
la base con `traerMuestra()`; del cliente llegan sólo los tamices apagados y las
imágenes, así que lo único falseable es el dibujo.

**La foto se saca en el navegador porque recharts no dibuja sin DOM.** Se probó
la vía que ahorraría la subida entera —dibujar el gráfico en el servidor con
`renderToStaticMarkup` y convertirlo con `sharp`— contra el recharts del repo
(3.10): sale **un `<div class="recharts-wrapper">` vacío de 127 caracteres, sin
una sola línea de SVG**, porque recharts dibuja en un efecto del lado del
cliente. Además `sharp` está en `devDependencies`, así que tampoco estaría
garantizado en producción. Lo que queda es rasterizar en el navegador con
`html2canvas` y subir los PNG a una ruta aparte; armar el archivo entero en el
navegador se descartó porque metería `exceljs`, cerca de un mega, en el bundle de
una sola pantalla.

**`html2canvas` no siempre levanta los fondos puestos con utilidades de
Tailwind, y acá se paga caro.** Un PNG con el fondo transparente, metido en una
celda de Excel, se ve negro o cuadriculado. Por eso el nodo que se fotografía
lleva su fondo y el color del título **en `style`**, y el blanco además se le pasa
a `html2canvas` como `backgroundColor`. La misma trampa ya estaba escrita en
`reporte/ReporteClient.tsx`; que esté en los dos lados es a propósito. Nada la
atrapa: las pantallas no tienen tests y el build pasa igual, así que sólo se ve
bajando un archivo y abriéndolo.

**Lo que la hoja decide, y que conviene no «arreglar» de buena fe:**

- **No avisa de las mallas que el producto declara y la muestra no midió**, igual
  que la pantalla (riesgo 2 de arriba). Se volvió a preguntar el 11/11, porque el
  argumento que hace viajar la nota del acumulado —el dato se va lejos de la
  pantalla que lo explicaba— vale igual acá, y pasa en 19 de 79 muestras. La
  respuesta fue dejarlo como está.
- **La fila del tamiz apagado va, marcada** —una columna que dice `Fuera` con
  todas las letras, para poder filtrar—. Sacarla dejaría un Excel sin rastro de
  que esa malla se midió, y dejarla sin marcar, un informe con una fila que el
  dibujo no tiene.
- **El problema de la muestra viaja y no bloquea la descarga.** «Lo retenido
  supera el peso de la muestra» queda escrito en la hoja y el archivo se baja:
  bloquearlo escondería justo la muestra que después genera un reclamo.

### Comparar varias muestras (19/11/2026)

La pantalla superpone **varias muestras** en los tres gráficos y en el Excel.
Nació con un tope de seis, que se sacó el 25/11/2026 —ver «Comparar ya no
tiene tope» más abajo—. Spec:
[2026-11-19-calidad-curva-comparar-muestras-design.md](superpowers/specs/2026-11-19-calidad-curva-comparar-muestras-design.md)
· plan:
[2026-11-19-calidad-curva-comparar-muestras.md](superpowers/plans/2026-11-19-calidad-curva-comparar-muestras.md).

**Lo que lo obligó todo, medido el 19/11/2026 contra producción:** de 106
muestras con granulometría en 8 productos, **4 productos tienen muestras que
midieron juegos de mallas distintos**. Filler 1 tiene tres juegos entre sus 21
muestras: 16 con `#20,50,100,200`, 4 con `#50,100,200,325` y 1 con
`#50,100,200`. Filler 2, Cal y Despacho a Kartonsec tienen dos cada uno. O sea
que comparar dos muestras del mismo producto **cruza con frecuencia una que
midió `#20` con otra que midió `#325`**, y el eje X —que era «las mallas que
midió *esta* muestra»— deja de alcanzar.

**El eje es la unión, y el hueco queda en `null`.** Las tres salidas que no se
tomaron, cada una por lo que inventa:

- **Interpolar** dibuja un punto en una malla que esa muestra no tamizó, con el
  mismo aspecto que los medidos. Es la regla de todo el sistema: enlazar al que
  se le parece es peor que dejar en null.
- **Poner cero** afirma «no quedó nada retenido ahí», que es una medición y
  falsa; en el acumulado además haría *bajar* la curva, que es imposible.
- **Cortar el eje a la intersección** esconde mediciones reales: con un Filler 1
  de cada juego la intersección es `#50,100,200`, y se perderían `#20` y `#325`,
  justo los extremos donde se ve si el material se fue a grueso o a fino.

Del lado de recharts eso es **`connectNulls={false}`**, que es la única línea de
`GraficosDeLaCurva.tsx` que sostiene la decisión entera: con `true` recharts une
los dos puntos vecinos y dibuja un tramo que cruza por encima de una malla que
nadie tamizó, indistinguible de un dato.

**Y el hueco se nombra.** Debajo de los gráficos hay una línea —«no todas
midieron los mismos tamices: … no midió #325»— que aparece sólo cuando las
elegidas no midieron lo mismo. **Da vuelta a medias la decisión del 05/11** de
no avisar de las mallas que faltan, y no es una contradicción: allá la malla
faltante salía de **lo que declara el producto**, un dato que la pantalla ni
recibe; acá la malla está en el eje **porque la midió otra muestra que está en
el mismo gráfico**, y una línea que se corta sin explicación se lee como un
error del sistema. Sigue sin avisarse de las mallas que el producto declara y
nadie midió.

**El tope es seis**, por dos cosas medidas: el producto más cargado tiene 23
muestras y superponerlas es ruido, y seis es lo que una paleta distingue
impresa en gris, que es donde termina el Excel.

**Se pueden cruzar productos, y sale del mismo mecanismo.** El selector de
producto filtra la lista, pero las muestras elegidas **sobreviven al cambio de
producto**. Así, armar un conjunto de un solo producto es el camino natural y
comparar Filler 1 contra Filler 2 —o Emapi contra Kartonsec, que parecen el
mismo material a dos clientes— no pide ninguna pantalla de más. El eje Y es
porcentaje del peso tamizado, así que no hay unidades que no se puedan
comparar. La etiqueta lleva el producto **sólo cuando el conjunto cruza más de
uno**: con un solo producto, el nombre repetido seis veces no distingue nada.

**El Excel pasó a formato largo: una fila por par (muestra, malla).** El motivo
es el mismo hueco. En formato ancho, una malla que esa muestra no midió sería
una celda vacía al lado de números reales, y **una celda vacía en una planilla
se lee como cero** — exactamente la medición falsa que la pantalla se cuida de
no dibujar. En largo esa fila no existe, que es lo que pasó. De paso la hoja no
se ensancha: con seis muestras mide lo mismo que con una.

**La URL acepta las dos formas.** `?muestras=a,b` es la nueva; `?muestra=a`
—la del 05/11— se sigue leyendo, porque ya hay enlaces de una muestra sola
dando vueltas y romperlos no tiene ninguna ventaja. Sin repetidos y topeada en
seis, porque la URL la escribe cualquiera.

**Y `?producto=` cambió de precedencia, que es la segunda regla del 05/11 que
esto da vuelta.** Antes mandaba el producto *de la muestra*; ahora manda
`?producto=` cuando es válido, y si no viene se abre en el de la primera
muestra elegida. Con varias muestras —y de productos distintos— no hay un
«producto de la muestra» que pueda mandar, y el selector tiene que poder
apuntar a otro para agregar una suya. Lo que se asume: mientras el conjunto sea
de un solo producto y el selector muestre otro, los chips no llevan nombre de
producto, así que la pantalla puede decir «Filler 2» arriba de un chip que dice
sólo «03/11/2026» y es de Filler 1. Se corrige en cuanto se agrega la segunda.

**Los seis colores no alcanzan, y eso está medido.** La primera paleta tenía el
verde y el naranja con un contraste de luminancia de **1,004**: el mismo gris
exacto, o sea dos curvas indistinguibles en la fotocopia del informe. Y no se
arregla eligiendo mejor: **una línea tiene que verse contra el fondo blanco**,
lo que la deja por debajo de una luminancia de 0,37, y seis valores en esa
banda no pasan de ~1,2 entre sí. Lo que separa de verdad es el **trazo**
(`TRAZOS_DE_LA_COMPARACION`), que no depende del tóner; el color es para la
pantalla. Las dos propiedades están fijadas con tests.

**Una muestra elegida que no tiene granulometría lo dice**, en la pantalla y en
la hoja. Es un camino normal y no un caso raro: el listado del producto trae
todas sus muestras, incluidas las cargadas sólo con humedad o peso volumétrico.
Sin ese aviso, el encabezado del Excel promete N muestras, la tabla entrega
menos y nada explica la diferencia — la misma celda muda que el formato largo
vino a evitar, por la otra puerta. Por lo mismo, un peso tamizado que falta
viaja como «—» y no como celda vacía. **No es lo mismo que una muestra sin
peso**: ésa sí midió y tiene su propio texto.

Lo que **no** cambió: apagar un tamiz sigue sin recalcular ningún acumulado y
lo apaga en las tres curvas y en todas las muestras —la razón para apagarlo es
del tamiz, no de la muestra—; no se dibujan límites; y los dos riesgos de
lectura del 05/11 y los dos del 11/11 siguen valiendo tal cual.

### Ampliar un gráfico (19/11/2026)

Cada uno de los tres paneles tiene un botón que lo abre en grande, en el
`Modal` compartido en modo sólo lectura. En la grilla de tres columnas un
gráfico mide ~287 px de ancho, y ahí una curva de seis muestras no se lee.

Dos cosas que no se deducen del código:

- **El modal dibuja una segunda copia del gráfico, y los tres paneles de la
  grilla siguen montados.** No es casual ni derroche: el botón del Excel
  rasteriza esos paneles por sus `ref`, así que agrandar uno *en su lugar*
  —escondiendo los otros dos— dejaría a `html2canvas` apuntando a nodos
  ocultos, y el informe saldría con la tabla bien y los tres cuadros vacíos
  **sin que nada avise**. La guarda del `svg.recharts-surface` tampoco lo
  atraparía: el nodo existe y su SVG también, sólo que no se ve.
- **El botón lleva `data-html2canvas-ignore`**, que es el atributo que
  `html2canvas` respeta al clonar el nodo (verificado contra el paquete
  instalado: `IGNORE_ATTRIBUTE`, usado en el recorrido de hijos). Sin eso, el
  control de la pantalla viajaría dentro de la foto y el informe tendría un
  cuadrito gris en la esquina de cada gráfico que nadie puede apretar.

En la vista ampliada la leyenda muestra la etiqueta entera; en la grilla se
corta en 26 caracteres, porque una observación de 40 por muestra envuelve
varias filas debajo de un panel de ~287 px.

Lo que **no** hace: no se salta de un gráfico a otro sin cerrar. Son dos clics
y no se midió que hagan falta menos.

### Bajar un gráfico como imagen (25/11/2026)

Cada panel —y la vista ampliada— tiene un botón que baja **ese** gráfico como
PNG. Antes el único camino era bajar el Excel y recortar la imagen de adentro.

Tres cosas que no se deducen del código:

- **Es el mismo camino del Excel cortado un paso antes.** La foto la saca
  `fotoDe()`, que comparten los dos botones: si cada uno rasterizara por su
  cuenta, la imagen que alguien pega en un correo podría dejar de ser la misma
  que la del informe. De ahí salen gratis el `scale: 4` y el fondo blanco
  explícito —un PNG transparente pegado en un correo oscuro se ve ilegible—.
- **La guarda del `svg.recharts-surface` vale igual acá.** Un clic mientras
  cargan los chunks `dynamic` de recharts fotografía el esqueleto gris, que es
  un PNG perfectamente válido. El `ref` existe desde el principio, así que
  preguntar por él no dice nada.
- **Conviene bajarla desde la vista ampliada.** El `scale: 4` sube la
  densidad, pero no desenvuelve un rótulo cortado: en la grilla la leyenda se
  corta en 26 caracteres y en el modal sale entera.
- **Y bajar desde el modal necesita un `onclone`.** `html2canvas` clona el
  documento entero en un iframe y respeta el `overflow` de los ancestros al
  pintar; el cuerpo del `Modal` es `overflow-y-auto` con `max-h-full`, así que
  un gráfico ampliado más alto que la pantalla —lo que pasa en cuanto la
  leyenda ocupa dos renglones— saldría **cortado por abajo, justo donde está
  la leyenda, y sin que nada avise**. El `onclone` suelta el recorte de los
  ancestros **en el clon**, nunca en la pantalla, y corre antes de que se midan
  los límites del nodo (verificado contra el paquete instalado:
  `onclone(documentClone, referenceElement)`). Para los paneles de la grilla
  no hace nada, porque no tienen ancestro que recorte.

El nombre lo arma `lib/calidad/ensayos/nombreDelArchivo.ts`, que **se mudó
desde la ruta del Excel** porque ahora lo necesitan los dos lados —el PNG no
pasa por el servidor—. De paso el día dejó de salir de un `toISOString()`, que
después de las 21:00 de Argentina fechaba el archivo mañana.

### Comparar ya no tiene tope (25/11/2026)

Hasta el 25/11/2026 se comparaban **seis** muestras. El tope se sacó, y lo que
importa es por qué se podía sacar.

La medición que lo justificaba sigue siendo cierta: una línea tiene que verse
contra el blanco, lo que la deja por debajo de 0,37 de luminancia, y seis
valores en esa banda no pasan de ~1,2 de contraste entre sí. **El color no
separa en papel; separa el trazo.** Lo que estaba mal era la conclusión: el
color y el trazo se indexaban **los dos con `i % 6`**, así que la séptima curva
repetía el par entero de la primera. Son dos ejes, y recorriendo el segundo una
vuelta más tarde que el primero —`TRAZOS[(i + floor(i / 6)) % 6]`— salen **36
pares distintos**. Las primeras seis quedan exactamente como estaban, porque
para `i` de 0 a 5 el término de la vuelta es 0.

Cuatro cosas que no se deducen del código:

- **El techo que queda es técnico y no de producto**: `MUESTRAS_QUE_SE_ACEPTAN`
  son 200, que es lo que entra en un `.in()` de PostgREST. Y tiene que ser
  técnico porque esto crece rápido: del 19 al 25/11/2026 las muestras con
  granulometría pasaron de 106 a 135, los productos que tienen alguna de 8 a 11
  y el más cargado de 23 a 28. Un tope de 40 se alcanzaría en dos semanas.
- **Un id mal formado pasó a ser peligroso, y por eso ahora se filtra.** Con
  las muestras traídas de a una, un id cualquiera no encontraba nada y la
  pantalla salteaba *esa* muestra. Con un solo `.in()`, Postgres rechaza la
  consulta entera con `22P02` y no vuelve **ninguna**: un enlace de tres
  muestras al que el chat le truncó el último id abriría la pantalla vacía sin
  un solo mensaje. `leerMuestrasPedidas` tira lo que no tiene forma de UUID,
  con la misma expresión que ya validaba la ruta del Excel.
- **Leer 200 muestras de a una serían 400 consultas.** La pantalla y la ruta
  usaban `traerMuestra` por id, con el argumento escrito de que «son seis como
  mucho». Hoy usan `traerMuestrasConRetenidos`, que son dos consultas. Y los
  retenidos van por `traerTodo()`: medido el 25/11/2026 son 4,9 mallas por
  muestra y 8 como máximo, así que 200 muestras dan entre 980 y 1.600
  renglones y PostgREST corta en 1.000 sin avisar — el síntoma sería que a las
  últimas curvas les faltan tamices, que se ve igual que una muestra que midió
  menos. Su `order` lleva `muestra_id` antes que `malla` para que paginar no
  repita ni saltee; comprobado contra producción con tandas de 50.
- **La leyenda dejó de ser la de recharts.** Aquélla se dibuja adentro del área
  del `LineChart`, que mide `h-64` fijo: con ocho entradas o más le come el
  alto al dibujo hasta dejarlo en nada. Ahora es markup propio
  (`LeyendaDeLaCurva.tsx`), **debajo del gráfico y dentro del panel** para que
  siga entrando en la foto, y **vive en otro archivo que no importa recharts**
  —importarla desde `GraficosDeLaCurva.tsx` traería los ~350 KB que el
  `dynamic` existe para evitar—. Su muestra lleva el trazo, y el chip de arriba
  también: sin tope, dos muestras pueden compartir color y distinguirse sólo
  por el trazo, y un punto de color las haría ver iguales justo donde se elige
  cuál sacar.
- **El único aviso sobre la cantidad es que se repita un par.** Pasadas las 36
  dos curvas quedan dibujadas idénticas, y eso es un hecho. Que doce
  superpuestas se lean con esfuerzo lo ve quien mira: un cartel diciéndolo
  sería opinión del sistema sobre el trabajo de quien compara.

### Elegir varias de una, con casillas (25/11/2026)

El selector de muestras era de **un valor**: agregar cinco eran cinco
desplegables abiertos y cinco viajes al servidor. Lo pidió el usuario el mismo
día que se sacó el tope, que es cuando empezó a doler: sin tope, comparar
veintiocho muestras eran veintiocho vueltas.

Hoy es un `MultiSelect` —el componente de la casa para *varios* valores, el
mismo de los filtros de los listados— con un botón **«Comparar»** al lado.
Cuatro cosas que no se deducen del código:

- **Lo tildado es estado local y por eso hay un botón.** `MultiSelect` avisa en
  cada tilde, que en un listado es correcto porque el filtro corre en el
  cliente y es gratis. Acá cada aviso sería un `router.push`, o sea una vuelta
  entera al servidor con sus dos consultas **por tilde**; y peor que lento,
  `elegidas` baja del servidor, así que mientras una navegación está en vuelo
  los tildes siguientes parten del conjunto viejo y se pisan entre ellos. Se
  junta todo en el componente y se aplica una vez. De ahí también la `key` que
  lo remonta con cada navegación: sin ella seguiría mostrando lo del producto
  anterior.
- **Muestra el producto entero, con las ya elegidas tildadas**, y no «lo que
  falta» como el desplegable viejo. Eso resuelve solo algo que antes había que
  cuidar a mano: que el «(n de m)» de la etiqueta se numere contra la lista
  entera del producto y no contra las que quedan —con tres muestras del mismo
  día, elegir una dejaba a las otras dos diciendo «(1 de 2)» y «(2 de 2)»
  mientras su chip decía «(1 de 3)»—.
- **Aplicar no puede tocar lo que el selector no ve**, que es lo que prueba
  `laEleccionQueQueda` (`lib/calidad/ensayos/eleccionDeMuestras.ts`). Lo
  elegido puede cruzar productos, y el selector muestra uno solo: destildar
  todo saca las de **este** producto y deja las otras donde estaban. Para
  sacar una de otro producto está la × de su chip, que es el único lugar que
  las ve.
- **Lo que ya estaba elegido no se mueve, y lo que entra lo hace en el orden
  del producto.** El orden decide el color y el trazo de cada curva
  (`parDeLaSerie`), así que reordenar al aplicar le cambiaría el color a una
  curva que nadie tocó, y ordenar por el orden de los tildes haría que dos
  personas que eligen lo mismo vean gráficos distintos.

### Comparar productos distintos, los del mismo juego de tamices (26/11/2026)

[spec](superpowers/specs/2026-11-26-calidad-curva-comparar-productos-del-mismo-juego-design.md).
Se pidió así: comparar Arena Chocolata con Arena caliza LN.

**Cruzar productos ya se podía** desde el 19/11 —los chips sobreviven al cambio
de producto, y la bajada de la pantalla lo dice—; lo que no había era **cómo
encontrar con qué producto vale la pena**. Hoy el selector lleva una casilla
debajo: «Sumar los otros N productos con el mismo juego de tamices (…)», con sus
nombres, y prendida lista también sus muestras, con el producto adelante en cada
etiqueta. Para Arena Chocolata suma **34 muestras de 4 productos**, Arena caliza
LN entre ellos.

Seis cosas que no se deducen del código:

- **El grupo sale del juego DECLARADO del producto y no del que midió cada
  muestra.** Medido el 26/11/2026: los 12 productos que declaran algo caen en
  **dos** juegos —`20·50·100·200` y `6·7·10·12·20·50·100·200`, seis cada
  uno— mientras que lo medido se abre en **cinco**, y **Filler 1 solo midió
  tres** (23 muestras, 4 y 1). Agrupar por lo medido lo pondría en tres grupos a
  la vez. Y lo que se perdería ya está resuelto: el eje es la unión, la malla
  que una muestra no midió queda en `null` y el hueco se nombra debajo de los
  gráficos.
- **El juego vacío no empareja con nadie.** 11 de los 23 productos no declaran
  mallas —ninguno tiene muestras con granulometría, así que no se pierde nada— y
  juntarlos sería emparejar «Caliza galpón» con «Acopio» por lo único que tienen
  en común, que es no haber dicho nada.
- **La casilla arranca prendida si lo elegido ya cruza el grupo**, y **no vive
  en la URL**: lo que se comparte es qué muestras se comparan, nunca cómo se
  llegó a elegirlas, y al volver se deduce sola. Sin eso, quien abre un enlace de
  dos productos vería un selector que dice una cosa y unos chips que dicen otra.
- **Sólo se nombran los productos del grupo que tienen alguna muestra.** Calcio
  1-2 declara el juego grueso y tiene cero: nombrarlo promete una curva que no
  existe.
- **Prender la casilla no es tildar** (`losTildesQueSiguen`): lo que ya se veía
  conserva lo que la persona decidió —si destildó algo sin aplicar, abrir el
  grupo no se lo devuelve— y lo que aparece recién arranca de lo que ya está
  elegido.
- **El grupo entero se lee siempre y la casilla no dispara una consulta.** El
  grupo más grande son 108 muestras de tres columnas, y una segunda vuelta al
  servidor por prender una casilla se nota más que esas filas. Como `delSelector`
  pasó a traer el grupo, **su largo ya no es cuántas tiene el producto elegido**:
  eso se cuenta aparte (`cuantasTiene`), o el cartel diría que Arena Chocolata
  tiene 37 muestras porque Calcio 0-2 tiene 25.

El desplegable de productos **no** se agrupa ni se filtra: elegir un producto
sigue siendo elegir cualquiera de los 23, y nada impide seguir cruzando juegos
distintos a mano. La casilla propone, no restringe.

Qué ofrecería la pantalla para cada producto se ve sin abrirla con
`npx tsx scripts/que-ofrece-el-selector-de-la-curva.mts`, que imprime lo
declarado, los juegos que de verdad midió cuando son más de uno, y qué suma la
casilla.

## La curva promedio de varias muestras (17/12/2026)

En `/calidad/ensayos/curva`, el botón **«Promediar las N elegidas»** junta lo
que esté elegido en **una sola curva**, que desde ahí se dibuja, se exporta y se
compara como cualquier otra — contra muestras sueltas y contra otros promedios.

**Se promedia el acumulado, y el retenido sale de restar acumulados.** No al
revés, y es el único punto del módulo donde elegir mal da un número muy
distinto sin ninguna marca. El acumulado de una malla es «cuánto quedó arriba de
este tamiz» y significa lo mismo haya tamizado la muestra cinco mallas o tres;
el retenido depende de **qué tamiz tenía encima**, así que si una muestra no
pasó por la #20, lo que esa #20 habría retenido se le suma a su #50. Promediar
retenidos entre juegos distintos suma dos veces el mismo material.

Medido el 17/12/2026 contra el libro entero:

| | Promediando el acumulado | Acumulando el retenido promedio |
|---|---|---|
| Calcio 0-2, `#20` | **30,73 %** | 48,40 % |
| Calcio 0-2, `#200` | **76,35 %** | 94,01 % |

Lo que corre la curva entera es **una muestra de 34**: la única que agrega la
`#18`. En Filler 1 son 4 de 40 con la `#325` y la diferencia es de 3,18 puntos;
en Filler 2, 6 de 41 y 3,83.

Y cuando todas midieron lo mismo **las dos cuentas dan exactamente igual** —el
promedio de sumas es la suma de promedios—, que es el caso normal y está fijado
con un test. O sea que esto no cambia nada en el caso común y evita el disparate
en el raro.

Tres cosas más que no se deducen del código:

- **Cada malla dice sobre cuántas muestras se promedió**, y la pantalla lo
  nombra cuando el grupo es disparejo. Un promedio disparejo **no se ve
  disparejo**: su línea llega de punta a punta como cualquier otra, y en un
  extremo puede estar sostenida por una muestra de cuarenta. Es el caso normal,
  no el raro.
- **Promediar consume la selección.** Las muestras dejan de dibujarse sueltas y
  pasan a ser el promedio. Es lo que permite armar dos promedios y compararlos
  —se junta el primero, se eligen otras, se junta el segundo— y lo que evita la
  pantalla de doce curvas donde una es el promedio de las otras once. Para
  comparar una suelta contra el promedio que la incluye, se la vuelve a elegir:
  el mismo id puede estar en los dos lados **a propósito**.
- **Un promedio vive en la URL y no en la base** (`?promedios=a.b.c_d.e`, punto
  entre ids y guión bajo entre grupos). No es una fila de ninguna tabla: es una
  pregunta que alguien armó eligiendo muestras, y guardarla sería inventar una
  entidad que habría que mantener cuando una de sus muestras se borra. El tope
  de ids se cuenta sobre **todo junto**, sueltas y promediadas, porque lo que
  limita es el `.in()`.

En el Excel el promedio entra como una muestra más, con su rango de fechas en
lugar de la fecha y «Promedio de N muestras» donde iría la observación. Los
números los vuelve a leer la ruta de la base, igual que con las sueltas: del
navegador llegan sólo los ids.

## La tabla de todas las determinaciones (17/12/2026)

`/calidad/ensayos/indicadores` tenía el resumen por producto con humedad, peso
volumétrico y cal útil, y **la granulometría —que es la mitad del trabajo del
laboratorio— no aparecía en ningún promedio**. De los 93 pares (producto,
determinación) con algún dato, 76 son de granulometría.

Ahora hay un renglón por determinación medida, con `n`, promedio, desvío
estándar, mínimo, máximo, el límite y cuántas veces se fue de él.

**«Fuera de límite» y «sin límite» son respuestas distintas y la tabla las
separa.** De esos 93 pares, **8 tienen un límite cargado**. Por eso en todo el
archivo hay un solo desvío —el acumulado #200 de la Cal del 09/12/2026— y leerlo
como «el proceso está bajo control» sería exactamente al revés: el 91 % de lo
que se mide no se compara contra nada. Una columna que dijera `0` en los 85
renglones sin límite **afirmaría que estuvieron adentro**, así que ahí va un
guión gris y el encabezado dice cuántos de cuántos tienen límite.

**El desvío estándar es lo que contesta «¿esto viene parejo?»**, que con un solo
evento fuera de límite en todo el archivo es la única señal que la tabla puede
dar hoy. Y da señal: el acumulado `#50` de Despacho a Kartonsec tiene un desvío
del 97 % de su promedio y el `#6` de Arena Lourdes del 83 %, contra el 29 % de
la humedad de Filler 1. Es **muestral (n−1)** y es `null` —un guión, no un
cero— con menos de dos valores: un cero diría que todas las muestras dieron lo
mismo, y con una sola no se sabe nada de la dispersión.

**Y el promedio se puede partir por materia prima**, que es lo que el campo del
17/12 vino a habilitar. Medido sobre el acumulado #200 de las 40 muestras de
Filler 1, los tres grupos marcados dan 29,55 · 28,08 · 33,20 contra 24,45 de las
31 sin marcar, y **el desvío de los marcados es la mitad** (2,10 y 3,16 contra
6,04): parte de la dispersión del producto entero era la diferencia entre
materiales, no la variación del proceso. Con cuatro muestras por grupo eso es
una señal y no una conclusión, por eso el `n` va pegado al número. **«Sin
especificar» es un grupo más y va último**: son 31 de las 40, o sea la mayoría,
y esconderlo dejaría creer que nueve muestras son todo lo que hay.

## La lista de productos no es el catálogo del núcleo

`productos` tiene las cosas físicas que se despachan. Acá *Filler 1* y *Filler 2*
son **el mismo material visto en dos líneas**, y *Despacho a Emapi* no es una
cosa: es un destino.

Enlazarlos sería la trampa contra la que avisa todo el sistema —*enlazar al que
se le parece es peor que dejar en null*— y el síntoma sería que el ensayo de una
línea aparece como el de la otra. **Eso no se nota nunca.**

`calidad_ensayos_productos` nace sembrada con los ocho de producción y diez de
proceso (caliza de galpón, arenas, chocolata, acopio, dolomitas), que en el Excel
se escribían con más nombres que materiales: `Caliza galpón` y `Caliza Galpones`,
`Arena caliza P3 limpia` y `Arena limpia`.

## Los límites nacen vacíos, y eso se ve

`calidad_ensayos_limites` arranca sin una fila. Mientras esté vacía **el sistema
no marca nada**, que es correcto y no es estar roto.

La diferencia está escrita en las dos pantallas, porque es la que se presta a
confusión: el listado dice *"sin límites cargados: nada se marca"* en vez de
*"0 fuera de límite"*, y la pantalla de límites dice, por producto, *"no tiene
límites cargados, así que ninguna muestra se va a marcar"*. Un listado sin nada
en rojo puede significar que todo salió bien o que nadie configuró nada, y esas
dos cosas no se parecen.

El retenido y el acumulado de la misma malla son **dos límites distintos**: un
retenido correcto en #200 con el acumulado alto es un problema de clasificación y
no de molienda.

## No hay planilla — pero sólo en las muestras del laboratorio

Las muestras son el primer frente de Calidad sin espejo a Google Sheets. **Para
ellas el SdG es el único lugar**, y no hay `sheets_fila` ni `sheets_pendiente` en
ninguna de las cuatro tablas de `calidad_ensayos_*`.

**Eso dejó de valer para «Ensayos» como pantalla el 03/12/2026**, y la frase vieja
—«no hay planilla ninguna»— decía de más desde entonces: `/calidad/ensayos/alimentacion`
escribe la planilla `Granulometrías alimentación F1 y F2` y
`calidad_alimentacion_ensayos` tiene su `sheets_pendiente`. Son dos frentes
distintos abajo de la misma entrada del menú y con la dirección al revés: en las
muestras no hay planilla, en alimentación **manda el sistema**. Ver
[Alimentación F1 y F2](#alimentación-f1-y-f2-03122026).

Conviene tenerlo presente porque el módulo tiene ahora las tres direcciones
conviviendo —en envases manda la planilla, en carbonilla manda la planilla desde
el 13/10/2026, en alimentación manda el sistema y en las muestras no hay
ninguna—, y suponer que un frente hereda la dirección del de al lado es justo el
tipo de cosa que se supone mal al retomarlo.

## Alimentación F1 y F2 (03/12/2026)

La granulometría de **lo que entra** a los molinos, en
`/calidad/ensayos/alimentacion`. El diseño está en
[docs/superpowers/specs/2026-12-02-calidad-alimentacion-f1-y-f2-design.md](superpowers/specs/2026-12-02-calidad-alimentacion-f1-y-f2-design.md)
y el plan en
[docs/superpowers/plans/2026-12-03-calidad-alimentacion-f1-y-f2.md](superpowers/plans/2026-12-03-calidad-alimentacion-f1-y-f2.md).

**No es un ensayo de producto, y se llama igual que uno.** En `/calidad/ensayos`,
«Filler 1» y «Filler 2» son **finuras** del producto terminado; acá son
**molinos**, y lo que se mide es la piedra que les entra. Por eso la pantalla
escribe siempre «molino Filler 1» y nunca «Filler 1» pelado, que es lo mismo que
ya hace `nombreDelMolino()` en `lib/produccion/molinos/formato.ts` por haberse
topado con la misma ambigüedad.

**Lo primero, para quien lo retome: esto no está en uso todavía.** La migración
`20261203103109_calidad_alimentacion.sql` **sí está aplicada** —comprobado el
04/12/2026 contra el catálogo de producción y no contra la palabra de nadie: las
dos tablas contestan 200 con **0 filas**—, pero `scripts/importar-alimentacion.mts`
**nunca se corrió**: su rama de escritura no se ejercitó nunca y el histórico
sigue existiendo **sólo en la planilla**. El orden del despliegue está
al final de esta sección y el paso 0 no es el último.

**Y cuántos son se mueve todos los días, así que ningún número de esta sección
vale sin su fecha.** Nadie le dijo todavía a quien carga en la planilla que deje
de hacerlo, de modo que el histórico crece mientras esto espera: eran **29 (15
Filler 1 · 14 Filler 2) el 03/12/2026** y son **31 (16 · 15) medido el
09/12/2026**. Lo que sigue lleva la fecha y el N de cada medición; con una de
otro día, lo que corresponde es volver a correr
`npx tsx scripts/importar-alimentacion.mts --simular` y no creerle a esta página.
Los números que salen del **fixture congelado** son la excepción y lo dicen: ésos
no cambian nunca, porque el fixture no se vuelve a leer de la planilla.

### El juego de tamices son pulgadas y mallas, y por eso no entra al catálogo

Un ensayo es un molino, una fecha, la muestra inicial en gramos y lo que quedó
retenido en **doce** tamices, todo en gramos: **ningún porcentaje se tipea**, el
`%` de cada tamiz es `gramos / muestra inicial` y se calcula.

| Tamiz | Abertura | Balde |
|---|---|---|
| `1"` · `7/8"` · `5/8"` · `1/2"` | 25,4 · 22,6 · 16 · 12,7 mm | Piedra |
| `3/8"` | 9,51 mm | **Binder** |
| `#4` · `#12` · `#20` · `#50` · `#100` · `#200` · `#325` | 4,76 a 0,044 mm | Arena |
| *(lo que pasa la `#325`)* | — | Arena |

**Los cinco gruesos son pulgadas y los siete finos son números de malla**, y eso
es lo que impide meter esto en el catálogo de Ensayos: `calidad_ensayos_productos.mallas`
es una lista de enteros donde un `1` quiere decir malla #1, y acá querría decir
una pulgada. Se guarda **la abertura en milímetros**, que es lo único que sirve
para los dos juegos; el rótulo vive en código (`lib/calidad/alimentacion/tamices.ts`)
porque los doce son objetos físicos y no se mueven. Por lo mismo esto **no tiene
curva granulométrica ni comparador**: su juego no es ninguno de los dos que
declara el catálogo.

**Los rótulos de la planilla no dicen dónde cortan de verdad**, y se conservaron
igual: dice «Arena (0 a 6mm)» y el corte real es el `#4`, 4,76 mm; «Binder (6 a
10mm)» es sólo el `3/8"`, 9,51 mm; «Piedra (mayor a 12)» arranca en el `1/2"`,
12,7 mm. No hay tamiz de 6 ni de 10 mm en el juego. Preguntado el 02/12/2026: son
los nombres que gerencia conoce de memoria, así que **la pantalla del SdG nombra
el tamiz y la planilla conserva sus rótulos** — queda la incomodidad de que el
sistema escriba un rótulo que su propia pantalla dice de otro modo, asumida a
propósito.

### Los seis números vigilan menos de lo que parece

Gerencia mira seis: piedra, binder y arena de cada molino. Reproducirlos era el
anti-goal del trabajo y se cumple — calculados desde los gramos crudos del
**fixture congelado** del 03/12/2026 (29 ensayos) dan **69,26 · 7,84 · 22,90**
para Filler 1 y **59,58 · 7,97 · 32,45** para Filler 2, contra los
`69,25 / 7,84 / 22,91` y `59,6 / 8,0 / 32,4` de la planilla; la diferencia mayor
es 0,048 y la tolerancia de **ese test** 0,05, que no se tocó para que pasara.
Esos seis no se vuelven a medir: el fixture no cambia.

**Esa tolerancia de 0,05 ya no es la de la importación**, y conviene no
confundirlas: la compuerta de `scripts/importar-alimentacion.mts` pasó el
09/12/2026 a comparar contra las celdas **sin formato** con tolerancia **0,01**
(`TOLERANCIA_SIN_REDONDEAR`). El porqué medido está en esa constante; en una
línea: la tablita de Filler 2 se muestra con un decimal y la de Filler 1 con dos,
así que contra lo que **se ve** el redondeo solo puede valer 0,05 —la tolerancia
entera— y el binder de Filler 2 ya daba 0,046.

**Pero la arena sale como complemento a cien**, y la tablita de la planilla suma
también el renglón del pasante. O sea que **los seis sólo vigilan de verdad
piedra y binder: un error en los siete tamices finos no los mueve.** La tabla por
tamiz existe como información y no como compuerta, y por eso la importación
imprime además el promedio tamiz por tamiz. Saber esto es lo que impide confiar
en «los seis coinciden» como si fuera un control del tamizado entero.

**Y de ahí sale la línea que la pantalla lleva debajo de los seis desde el
09/12/2026**: cuántos de los ensayos promediados de cada molino tienen algo para
revisar. El motivo es el mismo y es aritmético: la arena es el complemento, así
que los tres números de un molino **suman cien siempre** y por eso no pueden
delatar un ensayo que devolvió más gramos de los que se le dieron. **No es que
ese ensayo los deje quietos**: medido el 09/12/2026 sacando de a uno contra la
planilla viva (16 ensayos de Filler 1, 15 de Filler 2), el de Filler 1 del
23/09/2026 (pasante −7,95 %) mueve los tres números del molino 0,97 / 0,02 /
0,96 puntos y el de Filler 2 del 17/11/2026 (pasante −0,30 %) los mueve
1,18 / 0,71 / 0,47 — un punto es lo que alguien actuaría. La tabla de cada molino lo marcaba columna por
columna y los seis lo promediaban sin una palabra: la única superficie que mira
gerencia era la única incapaz de decirlo. **Es procedencia y no un límite**: sin
color, sin ícono y sin alerta, porque se pidió que estos números no se comparen
con nada. Lo que cuenta es el mismo `problema` que `repartoDe` ya calcula para la
tabla, así que no hay una segunda definición que pueda desviarse de la de abajo.
Que llegue al HTML lo fija `lib/calidad/alimentacion/seisDibujados.test.ts`, que
dibuja la pantalla — el defecto gemelo (texto bien calculado y nunca dibujado) ya
había pasado en este módulo con el `detalle` de la franja.

**Los botones de cada columna actúan sobre el ensayo de esa columna, buscado por
`c.id`.** Hasta el 09/12/2026 la columna se dibujaba desde `tabla.columnas` y los
botones se cableaban desde un segundo arreglo filtrado en el componente, unidos
sólo por el índice; hoy coinciden y nada obliga a que sigan coincidiendo, y el
día que no, no hay error: «Borrar» se lleva el ensayo de al lado del que nombra
el botón. Llevan además un `aria-label` con el molino y la fecha, que es lo que
vuelve comprobable —en el HTML y no en un comentario— que son el mismo.

**Y el residuo de Filler 1 no era redondeo: la planilla tiene una fórmula mal
arrastrada.** Reproducido de forma independiente por dos agentes leyendo las
fórmulas con `valueRenderOption=FORMULA`: las doce celdas `G7:G18` —la fecha
13/07/2026 de Filler 1— dicen `=F7/$D$5`, o sea que dividen por **la muestra
inicial de la fecha anterior** (`D5` = 300,2) en vez de por la suya (`F5` =
299,74). Barridos los 37 renglones del libro, son las únicas doce cuyo
denominador no es el de su propia columna. Corre los cuatro tamices de piedra
0,0012 + 0,0020 + 0,0016 + 0,0022 = **0,0070** (medido el 03/12/2026 sobre 29
ensayos), que es exactamente el residuo que no cerraba. **El número del sistema
es el correcto y el de la planilla no.** Con las celdas sin redondear, Filler 2
coincide a cuatro decimales.

Ese residuo **se achica solo con cada ensayo nuevo**, porque es el promedio de
todas las fechas del molino y la mala es una: medido el 09/12/2026 sobre 31
ensayos da 0,0012 + 0,0019 + 0,0015 + 0,0020 = **0,0066** en piedra y 0,0073 en
arena, que es el máximo de la corrida. Es también el motivo por el que la
compuerta de la importación no puede ser 1e-6: se negaría todos los días por un
defecto de la planilla que no es nuestro y que desde el SdG no se arregla.

**Hay además una diferencia de política que todavía nadie decidió**, y conviene
no dejarla pasar como un defecto: para un tamiz que alguien no pesó, la planilla
lo cuenta como **0 %** (`=g/muestra` sobre una celda vacía da cero y entra al
`AVERAGE`) y `promedioSimple` lo **deja afuera** del promedio de ese tamiz.
Medido el **09/12/2026 sobre 31 ensayos** (16 Filler 1 · 15 Filler 2), que es la
foto contra la que conviene decidir:

| Tamiz | Planilla | Nuestro | Diferencia | Fechas sin pesar |
|---|---|---|---|---|
| `#12` de Filler 1 | 3,3789 | 3,6044 | 0,2255 | 1 |
| `#325` de Filler 1 | 0,1003 | 0,1459 | 0,0456 | 5 |
| **`#12` de Filler 2** | **8,4382** | **9,0410** | **0,6027** | **1** |
| `#325` de Filler 2 | 0,2110 | 0,3165 | 0,1055 | 5 |

La más grande sigue siendo `#12` de Filler 2 y sigue saliendo de **una sola
fecha** sin pesar. (El 03/12/2026, sobre 29 ensayos, las mismas cuatro daban
3,1193 contra 3,3425; 0,1070 contra 0,1459; 8,3778 contra **9,0222**; y 0,2261
contra 0,3165: se mueven con cada carga, así que la decisión conviene tomarla
contra una medición del día y no contra esta tabla.)

**No toca a los seis** —caen todos en arena, ver abajo—, pero el promedio por
tamiz que muestra el SdG **no es el de la planilla**, y eso se ve. Está escrito
acá porque es una decisión del usuario sin tomar y no un error: cuál de las dos
cuentas quiere, no lo contesta el código. Se vuelve a medir con
`npx tsx scripts/importar-alimentacion.mts --simular`, en el bloque «Promedio
tamiz por tamiz».

### Vacío y cero son distintos, y hoy las celdas vacías caen todas en Arena

Medido el 03/12/2026 sobre los 29 ensayos de la planilla: **12 tienen algún cero
explícito** —casi todos en `7/8"`, donde no quedó nada retenido— y **8 tienen
alguna celda vacía**: seis sólo en `#325` y dos en `#12` y `#325`, **diez celdas
en total**. La planilla las trata igual. No son lo mismo: un cero dice «se tamizó
y no quedó nada», un vacío dice «no se pesó».

(El conteo de vacías se movió: el 09/12/2026, sobre 31 ensayos, el `--simular`
informa 1 fecha sin pesar en `#12` y 5 en `#325` **de cada molino**, o sea **doce
celdas**. Los ceros explícitos no se volvieron a contar. Lo que no se movió es la
conclusión del párrafo de abajo, que es lo único que decide algo: las vacías
siguen cayendo todas en `#12` y `#325`.)

`retenido_g` guarda `null` para el vacío y `0` para el cero; las doce filas de
`calidad_alimentacion_retenidos` existen siempre, así que «qué tamices tiene este
ensayo» nunca es una pregunta. En pantalla un vacío se dibuja `—` y un cero
`0,00`.

**Y eso hoy no mueve ningún número, por una razón que hay que saber antes de
confiar en ella:** las celdas vacías están todas en `#12` y `#325`, que caen en
**Arena**, y el pasante —que absorbe lo que no se pesó— también. Mover gramos
entre dos casillas del mismo balde no cambia el balde. **El día que aparezca un
vacío en los cinco gruesos, sí movería los seis**, y lo haría en silencio: por
eso la diferencia se guarda aunque hoy no cambie nada.

### Cuatro ensayos no cierran, y entran igual

El pasante se despeja como `(inicial − Σ retenidos) / inicial`. La importación
señala todo ensayo con pasante **menor a 0 o mayor a 10 %** —umbral de reporte,
no compuerta— y en la planilla son cuatro (medido el 03/12/2026 sobre 29 ensayos
y **vuelto a medir el 09/12/2026 sobre 31**: siguen siendo estos cuatro y con los
mismos números):

| Molino | Fecha | Inicial | Σ retenidos | Pasante | Qué parece |
|---|---|---|---|---|---|
| Filler 1 | 23/09/2026 | 373,17 g | 402,84 g | **−7,95 %** | 29,67 g de más: hay un retenido mal tipeado. Físicamente imposible |
| Filler 1 | 07/08/2026 | 305,42 g | 127,03 g | **58,41 %** | que casi el 60 % de la muestra pase la `#325` no es creíble en alimentación de molino |
| Filler 1 | 08/07/2026 | 200,41 g | 178,11 g | **11,13 %** | apenas sobre el umbral |
| Filler 2 | 17/11/2026 | 367,40 g | 368,49 g | **−0,30 %** | 1,09 g de más: puede ser redondeo |

**Son cuatro y el spec dice tres**: su tabla dejó afuera el del 08/07, que está
igualmente fuera del rango que ese mismo párrafo declara (0,16 % a 4,92 %). Manda
la medición, que es la del script. **No se corrigen**: son datos del laboratorio
y el SdG no inventa. Se importan tal cual y **la pantalla los señala**, con el
pasante negativo mostrado con su signo —el mismo criterio que la humedad negativa
de Ensayos, donde recortar a cero escondería justo lo que hay que corregir—.

Vale al lado otro dato que no cambia nada de lo construido pero sí cómo se lee el
promedio: **los seis promedian cosas muy dispersas.** La arena de Filler 1 va de
8,42 % (23/09) a 69,73 % (07/08); sacando sólo el ensayo del 07/08 el promedio
pasaría de 22,90 % a **19,56 %**. Los cuatro números salen de correr `losSeis` y
`repartoDe` sobre el **fixture congelado**
`lib/calidad/alimentacion/fixtures/ensayos-2026-12-03.json`, que son los quince
ensayos que Filler 1 tenía el 03/12/2026 —hoy son dieciséis, así que el promedio
de la pantalla ya no es ése; éstos no se vuelven a medir porque el fixture no
cambia—. **El 19,56
estuvo escrito «~17,7» hasta el 09/12/2026**, y queda anotado porque el modo de
falla es el del repo entero: los otros tres de esa oración estaban bien
medidos, así que nada le decía al lector cuál desconfiar. El promedio no se
cambia —reproducirlo es el anti-goal— pero la pantalla muestra **cuántos ensayos
lo forman** al lado, que es lo mínimo para que un promedio de quince no se lea
como una medición.

### Nada de la planilla se escribe en código, y la historia son seis días

Es la regla que gobierna todo el módulo y no es una preferencia estética.

La primera versión del medidor traía el ancho de cada bloque escrito a mano
(`hasta: 28` y `hasta: 26`), exacto el 26/11/2026. Alguien cargó un ensayo en
cada molino y el 02/12 el script **seguía informando catorce y trece, sin un
error y sin un hueco**, salteándose justo el ensayo más nuevo. En esos **seis
días** se vencieron además el mapa de columnas del spec (`AL:AN` pasó a `AN:AP`),
el conteo de ensayos y los seis números. Es el mismo modo de falla que el
promedio ponderado que este trabajo vino a matar, cometido por el medidor.

Entonces **todo lo que la planilla puede mover se deriva al leerla**
(`lib/calidad/alimentacion/planilla/leer.ts`):

| Qué | De dónde sale |
|---|---|
| Dónde arranca cada bloque | la celda de la columna `A` que dice el nombre del molino |
| Cuántas fechas tiene | se avanza de a dos columnas desde la `B` mientras el renglón `Fecha:` traiga una fecha |
| Dónde arranca el resumen | **la columna del rótulo `Malla (mm)`**, no la primera después de la última fecha |
| Hasta dónde llega | `anchoResumen`, contado mientras el renglón de encabezados traiga algo |
| Dónde está la tablita de los seis | el rótulo `Tamaño aproximado`, en la columna que esté |
| Qué fila es cada tamiz | la columna `A`, que trae los doce rótulos |

Lo único escrito en código son **los doce tamices y sus aberturas**. Y el test no
lleva los seis números de hoy: lleva un **fixture congelado** —los 29 ensayos tal
como se leyeron el 03/12/2026, en `lib/calidad/alimentacion/fixtures/ensayos-2026-12-03.json`—
con sus seis esperados al lado. Ese literal es legítimo porque el fixture no
cambia nunca; **no se vuelve a leer de la planilla**. Quien verifica contra la
planilla viva es la importación, que no tiene literales.

Dos consecuencias de la misma regla que ya mordieron:

- **El rango acotado es la misma trampa por otra puerta.** El medidor leía
  `A1:BZ60`: las columnas de más allá sencillamente **no llegan a la grilla**, así
  que el renglón de fechas «termina» ahí y `leerElLayout` devuelve un bloque
  truncado con cara de sano. Hoy la pestaña se lee **entera, por su nombre pelado
  y sin rango** —con espacios y acento, comprobado contra la planilla real—.
- **Las filas van en base 1 y las columnas en base 0**, que es lo que esperan
  `escribirBloque` y `letraDeColumna`. No es un detalle: `letraDeColumna` es
  0-based y el 21/10/2026 un script le pasó un `6` creyendo que era la F, escribió
  en la G y dejó seis OT diciendo «EQUIPO: Planta filler 1».

**Un dato roto de la planilla que no se arregló:** los rótulos `7/8`, `5/8`,
`1/2` y `3/8` de la columna A están guardados como **serial de fecha** —alguien
los tipeó y Google los leyó como 7 de agosto, 5 de agosto y así; sin formato
vuelven 46241, 46239, 46054 y 46237—. Por eso los rectángulos del redibujo
arrancan en la columna B y no tocan la A. La importación **exige los doce rótulos
esperados en orden** y, si un bloque no los cumple, no entra y se imprime la fila
con su contenido: no se decodifica un serial. Corregirlo es de quien carga.

### Lo que el SdG escribe, y en qué orden

Después de cada alta, edición o borrado se **redibujan los dos bloques enteros**,
sus resúmenes y la tablita, como **valores y sin ninguna fórmula**: eso es lo que
hace que una fecha no pueda volver a quedarse afuera de un promedio, que es el
defecto que motivó el trabajo. Nunca un delta.

- **`USER_ENTERED`, la fecha como serial (`serialDelDia`) y los números como
  número.** Los porcentajes van como **fracción** (0,2291 y no 22,91), medido
  leyendo la planilla con `sinFormato: true`: las celdas ya tienen formato de
  porcentaje y la fórmula que se reemplazó devolvía fracción. Equivocarlo
  multiplicaba por cien cada porcentaje de la planilla.
- **Se lee con formato**, que es el modo contra el que está escrito el lector
  (`1.234,5` de es-AR, `8/7/2026` en d/m). El riesgo asumido, dicho: si alguien le
  cambia el locale a la planilla, las fechas pasarían a leerse m/d y los números
  con el punto y la coma al revés, **los dos en silencio**.
- **Los dos resúmenes se alinean, y eso mueve columnas una vez.** Hoy cada
  resumen está pegado a su última fecha, así que flotan. `dibujar.ts` calcula
  **una sola** `columnaResumen` para los dos bloques, sobre el más largo
  (`1 + 2 × max(ensayos) + 2`), de modo que **la primera redibujada corre el de
  Filler 1 dos columnas a la derecha y el de Filler 2 cuatro.** Son los dos y no
  uno — este renglón decía sólo Filler 1, que es el que menos se mueve. El salto
  de dos y cuatro es lo estable; **las columnas concretas se corren con cada
  carga**, así que van con su fecha:

  | Medido | Ensayos | Resumen de Filler 1 | Resumen de Filler 2 | Los manda a |
  |---|---|---|---|---|
  | 03/12/2026 | 15 · 14 | 31 (`AF`) | 29 (`AD`) | 33 (`AH`) |
  | 09/12/2026 | 16 · 15 | 33 (`AH`) | 31 (`AF`) | 35 (`AJ`) |

  Y de ahí sale lo otro que hay que mirar esa primera vez: **el ensayo que lleva
  a Filler 2 a una fecha más cae justo sobre el `Malla (mm)` de su propio resumen
  viejo**, una celda que nunca tuvo formato de fecha. Es una decisión del
  constructor y no del usuario. (La columna concreta también se corre: era la 29
  el 03/12 y es la 31 el 09/12.)
- **El orden de las escrituras no es prolijidad: primero el rectángulo que sólo
  borra, después el resto de derecha a izquierda.** `leer.ts` encuentra el resumen
  y la tablita **por su rótulo** y gana el de más a la izquierda, así que un corte
  en el medio con la tablita vieja sin blanquear deja los seis números **de antes
  con cara de actuales** — medido sobre la grilla real agregando un ensayo por
  molino, **cinco de los nueve prefijos devolvían 69,25 de piedra cuando la cuenta
  nueva da 68,11**. Y el cuerpo de un bloque se rellena hasta la columna anterior
  al resumen nuevo, o sea que **borra el `Malla` viejo**: con el cuerpo primero,
  un fallo en el medio deja la planilla sin un solo `Malla` y **todas las
  redibujadas siguientes se niegan**, hasta que una persona retipee un rótulo que
  nada le dice. La regla que sale de ahí: **la escritura que saca un ancla vieja
  es la que pone la nueva.**
- **`asegurarColumnas()` antes de escribir.** Google rechaza el `batchUpdate`
  **entero** si una celda cae fuera de la grilla, así que va siempre. **Pero
  sigue sin tener nada que hacer**, y el empate se repite: medido el 03/12/2026,
  con 15 y 14 ensayos el dibujo pedía 42 columnas (`AP`) y la pestaña tenía 42;
  medido el **09/12/2026**, con **16 y 15**, pide **44** (`AR`) y la pestaña
  tiene 44. O sea que **el umbral que este renglón anunciaba ya se cruzó** —el
  bloque más largo llegó a 16 fechas, `columnaResumen` pasó a 35 (`AJ`)— y la
  pestaña creció con él, así que el empate no era una propiedad sino una
  coincidencia que se renovó. Lo que queda en pie es lo otro: el día que esto
  importe va a ser **una carga común y no la puesta en marcha**, y ahí es donde
  hay que mirar si un `batchUpdate` se rechaza entero. (Las dos mediciones del
  ancho presente son el ancho de la fila más larga que devuelve la lectura de
  valores, no `gridProperties`: coinciden con lo que midió el spec, pero no lo
  prueban.)
- **El formato de las celdas nuevas se documenta y no se programa.** Las columnas
  que el redibujo coloniza no traen el formato de lo que se escribe ahí, así que
  en la primera corrida una fecha podría verse `46212` y un porcentaje `0,2291`.
  Para la vuelta es inofensivo en las fechas (`fechaDeSheets` acepta el serial) y
  **no en la tablita**: `leerLosSeisDeLaPlanilla` saca el `%` y lee el número, así
  que una celda con formato da 45,08 y una sin formato 0,4508 — **un factor de
  cien, en silencio, justo en el camino que verifica el sistema contra la
  planilla**. Nadie pudo comprobar el renderizado de Google desde acá, así que no
  se agregó código sobre una hipótesis: se formatea a mano una vez, si pasa.
- **No hay cron nuevo**, y el argumento es que **el dibujo es idempotente y
  completo**: cualquier escritura posterior que funcione se lleva encima todo lo
  que falló antes. Un fallo no pierde un dato, lo demora. Eso es lo que mantiene
  las diez ranuras de `vercel.json` separadas contra el límite de 60 lecturas por
  minuto de Sheets.

En `scripts/revisar-exportaciones.mjs`, `planilla/escribir.ts` y `redibujar.ts`
van **`delega`** y las tres rutas **`cola`**. Se escribió `cola` primero y estaba
mal: `cola` quiere decir que el módulo anota él mismo, que es la premisa por la
que el script no propaga desde un `cola`, así que la ruta que lo llama nunca se
contaría como escritora y nadie le preguntaría qué la protege — el hueco exacto
por el que se creó ese script.

### El freno: la planilla no puede tener una fecha que el sistema no tenga

Antes de dibujar se leen las fechas que la planilla tiene ahora. Si alguna no está
en la base **no se escribe nada** y se la nombra. Es un solo freno y **cubre dos
peligros**:

- **El ensayo tipeado a mano después del corte.** Elegido por el usuario sobre
  las otras dos opciones —pisarlo callado o importarlo solo—. La necesidad está
  medida: entre el 26/11 y el 02/12/2026 aparecieron dos ensayos tipeados a mano.
- **La planilla dibujada desde una tabla vacía.** El deploy es automático y la
  migración la corre una persona, así que entre «migración aplicada» e
  «importación corrida» una carga redibujaría los bloques desde cero y **borraría
  todo el histórico, que hoy sólo existe ahí** (31 ensayos medidos el
  09/12/2026). Con el freno, esa escritura se niega sola y nombra las fechas que
  no reconoce. **Un procedimiento no alcanzaba; esto sí** — y es el estado en el
  que el módulo está hoy.

Es la misma familia que `laPlanillaEncogio()` de `lib/core/sheets.ts` y el tope de
50 filas de `borradoDeEspejo.ts`. **Lo levanta `puedenSacarse`, y sólo
para la fecha que la operación acaba de sacar** —el borrado de un ensayo o el
cambio de su fecha, con `useConfirm()`—: el reintento no pasa ninguna, así que
nunca lo levanta, y una fecha que está únicamente en la planilla sigue trabando y
se nombra. Quién puede levantarlo se decide en un solo lugar,
`lib/calidad/alimentacion/redibujar.ts`. (Hasta el 09/12/2026 este párrafo
nombraba un `confirmar_encogimiento` que **ninguna ruta pasa y que no existe en
el árbol**; el que levanta el freno es `puedenSacarse`. `confirmarEncogimiento`
es una opción de `redibujarLaPlanilla` que hoy sólo pasan sus tests, y su propio
docstring lo dice.)

### Un bloque sin ninguna fecha deja las dos pestañas sin poder redibujarse

Es lo más peligroso de todo el módulo y no se deduce de ninguna línea.
`leerElLayout` **rechaza un bloque con cero fechas**, y tiene que hacerlo: una
planilla recalculando devuelve celdas vacías indistinguibles de un bloque vacío,
que es lo que el 13/10/2026 puso una OT nueva encima de la fila 623. Pero eso
quiere decir que **si alguien se queda sin ninguna fecha en un bloque, se caen los
redibujos de los dos molinos** —no del suyo— hasta que una persona vuelva a
escribir una fecha a mano, cosa que nada le dice.

El camino para llegar ahí existía y era un consejo de la propia pantalla: el
freno le decía a la persona que sacara de la planilla las fechas que sobran,
correcto salvo cuando son **todas** las que ese bloque tiene. **La pantalla tardó
cuatro rondas en dejar de recomendarlo**, y lo que lo cerró no fue más texto sino
que el consejo saliera del mismo cálculo que detecta el bloque vaciado. Hoy lo
sostienen **tres** invariantes, asertadas sobre **59.136 estados** por un barrido
exhaustivo contra la función de verdad, con cero violaciones:

- cuando el texto dice «sacarlos de la planilla», sacarlos deja a los **dos**
  bloques con al menos una fecha;
- cuando el redibujo contesta `ok`, los dos molinos tienen algún ensayo — lo que
  junto con el `aDibujar` de `dibujar.ts` quiere decir que **el redibujo del propio
  sistema no puede producir un bloque sin fechas**;
- **«escribir la fecha nueva encima de la vieja» no se ofrece nunca para un
  molino sin ensayos**, porque no hay ninguna fecha nueva que escribir. Es la
  tercera y la que importa para el párrafo de abajo: es exactamente la propiedad
  que se rompe si alguien da vuelta los dos frenos.

**Y el barrido diferencial es otra cosa**, corrida sobre el mismo espacio de
estados: compara la función de hoy contra la de `286e4912` y clasifica cada
diferencia, para poder decir qué cambió ese commit en vez de creerle a una tabla
escrita a mano. Son dos pasadas y no una, y confundirlas hace sonar a las
invariantes como un subproducto de la comparación.

**Y acá iba una trampa, cerrada el 09/12/2026**: el orden de los dos frenos en
`lib/calidad/alimentacion/planilla/escribir.ts` **es portante**, pero el
comentario de su encabezado lo justificaba por un motivo que ya no lo sostenía
—decía que es lo que mantiene el consejo peligroso lejos del bloque que quedaría
sin fechas, cuando de eso se ocupa el chequeo anidado adentro de la segunda rama,
que sobreviviría a un cambio de orden—. **O sea que ese comentario invitaba a un
reordenamiento «seguro» que reintroduce el bug.** Hoy dice lo que el orden
compra de verdad: darlos vuelta hace que un molino sin ensayos caiga en la rama
de sobrantes y se le ofrezca «escribir la fecha nueva» sin tener ninguna, que es
un defecto que ya se arregló una vez. El orden no cambió; el comentario sí.

Dos cosas más que son consecuencia de lo mismo:

- **Un molino al que se le borró el último ensayo no puede recibir uno nuevo** sin
  que una persona toque la planilla: sus fechas viejas traban el freno para
  siempre. Hoy el mensaje nombra las dos salidas manuales que existen; cerrarlo
  pide una decisión de diseño —un confirmar acotado, o un modo de lector para un
  bloque vacío a propósito— y no un arreglo de texto.
- **Qué dejaría el borrado a mano de una persona y qué dejaría el redibujo del
  sistema son dos preguntas distintas, y confundirlas costó una operación entera.**
  Lo segundo es sólo «¿a este molino le queda algún ensayo?». Mientras el freno
  miró lo primero, **corregir la fecha del único ensayo de un molino se negaba sin
  reintento** y los dos bloques quedaban congelados sin salida desde la app.

### Borrar un ensayo es irreversible en los gramos

El borrado se audita con `auditar()` y el verbo `borrar`, y el registro va
**antes** del borrado: si no entra, no se borra. Pero el contexto de esa fila
guarda molino, fecha y `muestra_inicial_g` **y no los doce retenidos**. Así que
«volver a cargar lo que decía» sólo se puede si la planilla todavía los tiene — y
desde el paso 5 del despliegue la planilla deja de ser una copia independiente,
porque el redibujo siguiente también los borra de allá.

### Lo que la pantalla dice cuando algo sale mal

Un fallo de escritura y una negativa del freno **no son lo mismo y no se cuentan
igual**: el fallo es Google diciendo que no pudo —se reintenta y se cura solo— y
la negativa es el sistema diciendo que la planilla tiene algo que él no tiene, que
**reintentar no arregla nunca**. Las dos prenden `sheets_pendiente`, el texto de
Google va **sin traducir**, y la franja de la negativa nombra las fechas y **se
queda sin botón**: ofrecer uno que no puede funcionar es peor que no ofrecer
nada.

Hay un caso más, que vale la pena conocer antes de tocar la ruta de edición: un
`PATCH` que guarda el encabezado y falla en los doce pesos dejaría **un ensayo
mezclado** —muestra inicial nueva con los gramos viejos da porcentajes falsos, en
la pantalla y en la planilla—. Sin transacciones en PostgREST, la ruta lee **las
dos mitades antes de tocar cualquiera** y repone las dos si algo falla; si ni eso
se puede, contesta 400 con los dos errores de base sin traducir y dice que no se
use «Probar de nuevo», que redibuja todo y lo publicaría. **Leer las dos mitades
y no sólo la que falló** es a propósito: un error del upsert **no prueba** que el
upsert no haya commiteado, y reponer sólo el encabezado sobre pesos nuevos es el
mismo mezclado al revés, anunciado como «no se cambió nada».

**La lección que vale más que cualquiera de esos textos**, y que queda acá porque
es la única que se transfiere: en esta rama **más de diez frases de cara al
usuario afirmaron algo que no pasa** —el registro las numeró hasta la novena y
después dejó de contarlas—, y **ningún test atrapó una sola**: las encontró todas
un revisor leyendo. Incluso un test escrito justamente para fijar que una frase
peligrosa ya no aparecía afirmaba algo cierto del único render que ejercitaba y
falso del estado, porque la misma pantalla la volvía a decir dos pasos después.
Lo que sí sirve está en `lib/calidad/alimentacion/secuenciaDelMolinoVaciado.test.ts`:
**recorrer los estados que una acción alcanza** —la respuesta, la franja al
recargar, el freno al reintentar— en vez de fijar un render.

### La importación de una sola vez

`scripts/importar-alimentacion.mts` lee la pestaña y escribe el histórico entero
—31 ensayos medidos el 09/12/2026—. **No es una ruta ni un cron**, nunca escribe
la planilla, y sin `--escribir` es una corrida en seco.

**La compuerta son los seis contra las celdas SIN formato, con tolerancia 0,01**
(`TOLERANCIA_SIN_REDONDEAR`): si difieren más que eso sale con 1 y dice «algo se
leyó mal: no sigas» — **esa tolerancia no se ajusta para que pase**. La
comparación contra las celdas **tal como se ven**, con 0,05, quedó de informativa
el 09/12/2026, y el cambio no es cosmético en ninguna de las dos direcciones: la
tablita de Filler 2 se muestra con un decimal y la de Filler 1 con dos, así que
el redondeo de la pantalla **solo** puede valer 0,05 —la tolerancia entera de esa
comparación— y el binder de Filler 2 ya daba 0,046 contra 0,0000 crudo, a 0,004
de abortar la corrida por un motivo de formato y sin nada que lo levante; por el
otro lado, 0,05 dejaba pasar sin nombrarlo un error real de 0,04 puntos en piedra
o binder. **La compuerta no es 1e-6 y no puede serlo**: la planilla arrastra mal
la fórmula de una columna y eso deja 0,0073 que no es nuestro (ver más arriba).

Y **si la tablita sin formato no se puede leer, el script sale con 1**: antes esa
comparación desaparecía sin una línea, que con la compuerta ahí sería escribir en
la base sin haber comparado nada. Es idempotente por `unique (molino, fecha)`.

- **Los gramos salen de la grilla CON formato, a propósito.** Medido el
  09/12/2026: con formato entran los 31 ensayos y desde la cruda entran **cero**,
  porque sin formato los rótulos de tamiz de la columna A llegan como seriales
  —`46241` donde dice `7/8`— y `problemaDeRotulos` descarta los dos bloques
  enteros, que es lo correcto. Los gramos coinciden a cuatro decimales, así que
  cambiarlo no ganaba nada.

- **Cómo se deshace: por id, y nunca por hora.** El script anota el id de cada
  ensayo que crea y al terminar —o al cortarse— imprime el `delete … where id in
  (…)`. No usa un reloj a propósito: `cargado_en` lo escribe el `now()` de la base
  y un reloj local adelantado haría que un `cargado_en >= '<hora>'` **no borre nada
  y no avise**.
- **Y el respaldo para el proceso que muere antes de imprimir** se imprime
  **antes** de escribir: `delete … where cargado_por is null`. Su seguridad
  descansa en un hecho verificado por las tres puntas —la columna es nullable sin
  default, el `POST` de la pantalla la llena **siempre** con `user.id` y es el
  único insert fuera del script, y el `PATCH` **nunca escribe `cargado_por`**
  —sí escribe `molino`, `fecha`, `muestra_inicial_g`, `observaciones` y los dos
  `actualizado_*`, que es lo que este renglón decía mal: lo que sostiene el
  respaldo no es que el `PATCH` toque poco sino que no toque **esa** columna—. La
  salvedad está dicha en la salida: **un ensayo importado y después corregido
  desde la pantalla sigue con `cargado_por` en null y también se borraría.**
- **Un ensayo a medio cargar no se esconde.** Antes de escribir se leen también
  los retenidos: uno que no tenga sus doce se nombra con su `delete` y el script se
  niega a seguir, en seco o no. Sin eso caería en «ya están» en la corrida
  siguiente, contado como éxito — un huérfano permanente que el rerun esconde.
- El control posterior compara **cada** `retenido_g` contra lo que se mandó, y no
  sólo los seis, justamente porque los seis no miran los tamices finos. Son doce
  por ensayo: 348 el 03/12/2026 con 29 ensayos y **372 el 09/12/2026 con 31**, y
  el script imprime el número de la corrida en vez de llevarlo escrito.

### Lo que falta de una persona, en este orden

0. **Avisarle a quien carga que deje de tipear en la planilla**, y esperar a que
   haya cargado lo último. **Es el paso cero y no el último**: entre el 26/11 y el
   02/12/2026 apareció un ensayo en cada molino. Uno tipeado después de la
   importación y antes de la primera escritura **lo borra el SdG sin saber que
   existió**.
1. **Sacar una copia de la pestaña** (`Archivo → Hacer una copia`). Es un minuto y
   es la única vuelta atrás que hay.
2. **Cargar `GOOGLE_SHEETS_ALIMENTACION_ID`** en Vercel y en los `.env.local` (ver
   [docs/VARIABLES-VERCEL.md](VARIABLES-VERCEL.md); la cuenta de servicio necesita
   **Editor**). Sin la variable el error **nombra la variable**, que es lo único
   que impide perder una tarde contra un 404 de Google.
3. La migración `20261203103109_calidad_alimentacion.sql` **ya está aplicada**.
4. **Correr `scripts/importar-alimentacion.mts --simular`**, mirar la salida
   entera, y recién entonces `--escribir`; verificar que los seis den contra lo que
   la planilla diga **en ese momento**.
5. **Recién entonces** dejar que el SdG escriba la planilla. Lo que sostiene este
   orden no es el orden sino el freno: una escritura disparada antes del paso 4 se
   niega sola.

Y dos cosas que hay que decirle al usuario cuando se despliegue, porque se ven:
**el ponderado va a cambiar de valor** —la fórmula de la planilla enumera celda
por celda y **deja una fecha afuera en los dos bloques**, que es el defecto que
originó todo esto; medido el 02/12/2026, el del `1"` de Filler 1 decía 28,15 %
sobre trece de las catorce fechas que había entonces, y el redibujo las incluye
todas— y **la primera escritura mueve los dos resúmenes a la columna 33 (`AH`)**,
una sola vez: el de Filler 1 dos columnas a la derecha y el de Filler 2 cuatro,
porque están pegados a su última fecha y la regla nueva los alinea. (En qué
columnas están se corre con cada carga: 31 y 29 el 03/12/2026, **33 y 31 el
09/12/2026**. La tabla de arriba las lleva con su fecha.)

### Lo que queda afuera de Alimentación a propósito

- **Límites y alarmas.** Preguntado explícitamente: *«No se comparan con nada,
  solo preciso los números.»* No se carga nada en `calidad_ensayos_limites`, no hay
  aviso en la campana, no hay push y no hay cron.
- **El promedio es sobre todo el histórico.** Se preguntó si una ventana de los
  últimos N tenía más sentido —el de Filler 1 mezcla julio con noviembre— y la
  respuesta fue que precisa los números como están. Si algún día se quiere una
  ventana, el lugar es `promedios.ts` y no la pantalla.
- **Arreglar los datos viejos.** Los cuatro ensayos que no cierran y los cuatro
  rótulos guardados como fecha son del laboratorio.

### Dónde está cada cosa de Alimentación

| | |
|---|---|
| Pantalla | `app/(app)/calidad/ensayos/alimentacion` — `AlimentacionClient.tsx`, `FormularioDeEnsayo.tsx`, `FranjaDeLaPlanilla.tsx` |
| Los doce tamices | `lib/calidad/alimentacion/tamices.ts` |
| De un ensayo a sus porcentajes y sus tres baldes | `lib/calidad/alimentacion/reparto.ts` — `repartoDe` |
| Promedio simple y ponderado, y los seis | `lib/calidad/alimentacion/promedios.ts` — `losSeis` |
| Lo que la pantalla decide (la franja, la tabla de un molino, la línea de procedencia de los seis, el ensayo de cada columna) | `lib/calidad/alimentacion/pantalla.ts` — `laFranja`, `tablaDeUnMolino`, `loQueHayQueRevisarEnLosSeis`, `elEnsayoDeLaColumna` |
| Que lo que se decide se **dibuje** | `lib/calidad/alimentacion/franjaDibujada.test.ts` y `lib/calidad/alimentacion/seisDibujados.test.ts` |
| Dónde está cada cosa en la planilla | `lib/calidad/alimentacion/planilla/leer.ts` — `leerElLayout`, `leerLosSeisDeLaPlanilla` |
| De los ensayos a los rectángulos de celdas | `lib/calidad/alimentacion/planilla/dibujar.ts` |
| La escritura, los dos frenos y el orden | `lib/calidad/alimentacion/planilla/escribir.ts` |
| Quién puede levantar el freno | `lib/calidad/alimentacion/redibujar.ts` |
| Validación de lo que llega | `lib/calidad/alimentacion/cuerpo.ts` |
| Rutas | `app/api/calidad/alimentacion/ensayos` (alta), `/ensayos/[id]` (editar y borrar), `/planilla` (reintentar) |
| La importación de una sola vez | `scripts/importar-alimentacion.mts` y `lib/calidad/alimentacion/importacion.ts` |
| Migración | `20261203103109_calidad_alimentacion.sql` |
| El contrato entre el que dibuja y el que lee | `lib/calidad/alimentacion/planilla/ida-y-vuelta.test.ts` |

## Las trampas que quedaron escritas en el código

- **El único de los límites sin malla necesita un índice parcial.** En Postgres
  dos filas con `malla` nula no chocan entre sí, así que
  `unique (producto_id, determinacion, malla)` no protege a humedad, peso
  volumétrico ni cal útil vial. Y como **un índice parcial no sirve como destino
  de `ON CONFLICT`**, la ruta de límites hace `select` y después `insert` o
  `update`, nunca un upsert.
- **El alta de una muestra escribe dos tablas sin transacción.** PostgREST no da
  transacciones multi-sentencia, así que si el `insert` de retenidos falla, la
  ruta **borra la muestra recién creada**. Una muestra sin sus retenidos se lee
  como una granulometría que dio cero.
- **Los retenidos se reemplazan enteros al corregir**, no fila por fila: una
  malla vieja que quedara suelta corre todos los acumulados de ahí para abajo.
- **El `CHECK` de las mallas no existe.** Validar que sean enteros positivos
  necesita `unnest`, y un `CHECK` de Postgres no admite subconsultas. Lo valida
  `normalizarMallas()`, en la ruta.
- **No hay único por `(fecha, producto_id)`.** 28 de las 29 fechas repetidas de
  la hoja `Cal` son dos muestras del mismo día, de verdad. El precio está
  asumido: dos filas idénticas no se pueden frenar.

## Dónde está cada cosa — de las muestras del laboratorio

**Esta tabla es la de las muestras y no la de la pantalla.** Desde el 03/12/2026
`app/(app)/calidad/ensayos` tiene abajo **Alimentación F1 y F2**, que vive en sus
propias carpetas y tiene su propia tabla: [Dónde está cada cosa de
Alimentación](#dónde-está-cada-cosa-de-alimentación). Lo que sigue no la nombra,
y leerlo como el inventario completo de `/calidad/ensayos` deja afuera un frente
entero — que es lo mismo que le pasó acá a «no hay planilla ninguna».

| | |
|---|---|
| Frente | `app/(app)/calidad/ensayos` (sin `/alimentacion`), `lib/calidad/ensayos`, `app/api/calidad/ensayos` (sin `/alimentacion`) |
| Las tres cuentas de una línea | `lib/calidad/ensayos/determinaciones.ts` |
| Retenidos y acumulados | `lib/calidad/ensayos/granulometria.ts` |
| La curva de una muestra, con los tamices apagados | `lib/calidad/ensayos/curva.ts` |
| La curva promedio de varias | `lib/calidad/ensayos/promedioDeCurvas.ts` — `promediarCurvas`; los grupos de la URL, en `promediosPedidos.ts` |
| Todas las determinaciones de un producto | `lib/calidad/ensayos/fichaDeDeterminaciones.ts` — `fichaDelProducto` y `porMateriaPrima` |
| Las filas del Excel de la curva | `lib/calidad/ensayos/hojaDeLaCurva.ts`, y la ruta `app/api/calidad/ensayos/curva/export/route.ts` |
| Qué muestras quedan al aplicar el selector | `lib/calidad/ensayos/eleccionDeMuestras.ts` — `laEleccionQueQueda` |
| Qué productos se pueden comparar entre sí | `lib/calidad/ensayos/juegoDeTamices.ts` — `losQueComparten` |
| Límites y la muestra evaluada | `lib/calidad/ensayos/limites.ts` — `evaluarMuestra` |
| Validación de lo que llega | `lib/calidad/ensayos/cuerpoDeLaMuestra.ts` |
| El juego de tamices | `lib/calidad/ensayos/mallas.ts` |
| Las lecturas | `lib/calidad/ensayos/consultas.ts`, todas con `traerTodo()` |
| El formulario, compartido | `app/(app)/calidad/ensayos/FormularioDeMuestra.tsx` |
| Pantallas | `/calidad/ensayos` (listado), `/nueva` (carga), `/[id]` (detalle), `/curva` (curva granulométrica por muestra), `/indicadores`, `/reporte`, `/productos` y `/limites` (admin). **`/alimentacion` no está en esta lista a propósito**: es el otro frente |
| Migración | `20261006110617_calidad_ensayos.sql` |

Las cuatro determinaciones se calculan **con las mismas funciones puras en el
servidor y en el cliente**: el listado las corre una vez en el Server Component,
y el formulario las corre mientras se tipea. Son puras, así que no hay dos
criterios de "fuera de límite" — quien carga ve el 0,91% al poner el tercer peso
y se da cuenta en el momento si se equivocó de columna.

## Lo que queda afuera a propósito

- **`Separadoras`** y **`Despachos cal fillerizada`**, las dos hojas que no son
  muestras de un producto. La segunda —cliente, toneladas de cal y de filler, y
  el porcentaje de la mezcla— se parece mucho más a las órdenes de carga de
  Despacho.
- **Los tres años de historia.** La pestaña arranca vacía. Las 1.064 celdas de
  333 filas anteriores a junio de 2026 están en la escala vieja y 27 de esas
  filas tienen las dos escalas en el mismo renglón, así que importarlas necesita
  una regla por época — y cualquier regla sería una interpretación de qué quiso
  decir cada número. Un histórico mal escalado es peor que no tenerlo: se grafica
  igual.
- **Los promedios como fila guardada.** `Calcio` tiene seis filas que son
  `=AVERAGE(...)` metidas entre las muestras. Acá el promedio se calcula al leer.
- **Certificados de calidad al cliente**, firma o aprobación del ensayo.

## Lo que falta de una persona

1. **Correr la migración** `20261006110617_calidad_ensayos.sql`.
2. **Cerrar los nombres de los diez productos de proceso**, que la migración
   siembra con los que salieron del Excel.
3. **Confirmar el juego de mallas de cada producto.** Los de proceso nacen sin
   ninguno, y la pantalla lo dice (*"sin juego habitual"*).
4. **Cargar los límites.** Hasta entonces nada se marca, y las dos pantallas lo
   dicen.

Los cuatro son de las muestras del laboratorio. **Alimentación F1 y F2 tiene los
suyos, y son otros cinco pasos en un orden que importa** —el paso 0 es avisarle a
quien carga que deje de tipear en la planilla—: están en
[Lo que falta de una persona, en este orden](#lo-que-falta-de-una-persona-en-este-orden).
