# SdG — Sistema de Gestión (Polcecal / Polysan)

Un ERP que unifica en una sola app lo que eran tres, sobre un núcleo de datos
compartido. **Next.js 16 + Supabase, desplegado en Vercel.** En producción:
https://www.polcecalpolysan.app

Trece módulos: **RRHH** (con **Remises** como submódulo), **Mantenimiento**,
**Compras**, **Inventario**, **Producción**, **Despacho**, **Facturación**,
**Cantera**, **Calidad**, **Taller Vial**, **Trituración**, **Seguridad e
Higiene** y **Ventas**. Cada uno vive en `app/(app)/<modulo>`, `lib/<modulo>` y
`app/api/<modulo>`.

El número y la lista salen de `MODULOS_ORDEN` en
[lib/core/access.ts](lib/core/access.ts), que tiene catorce entradas contando
`remises`: ahí está la cuenta de verdad, y de ahí se corrige ésta. Ya se
separaron tres veces —decía «Diez» y listaba nueve, después «Once» y listaba
diez sin Taller Vial ni Trituración, y después «Doce» sin Ventas—, así que si el
número y los nombres no coinciden, el que manda es el archivo.

**Producción y Calidad son dos cosas distintas y se confunden fácil**, porque las
carga la misma gente: Producción es el parte de fábrica por turno, y Calidad es
lo que ese sector lleva aparte —el stock de envases, el de carbonilla y los
ensayos del laboratorio—.

**Facturación se enlaza con el Odoo del grupo**, que es donde vive la
contabilidad de verdad. La regla que gobernaba ese enlace era **el SdG propone,
Odoo confirma**; desde el 11/09/2026, a pedido, el SdG **también puede postear**
el borrador que él mismo creó, con dos condiciones: que una persona lo confirme
explícitamente y que el total coincida con el comprobante. Lo que no cambió es
que **el SdG no inventa asientos**: postea el que creó desde una factura que
entró por el buzón, nunca uno armado a mano. Un asiento posteado es inmutable,
así que esa acción no se deshace desde el sistema — el detalle está en
[docs/FACTURACION.md](docs/FACTURACION.md).

Todo se escribe en **castellano**: nombres, comentarios, mensajes de pantalla y
de commit.

## Si el proyecto se está mudando de cuenta

[docs/TRASPASO.md](docs/TRASPASO.md), del 24/12/2026: qué viaja con `git` y qué
no —trece ramas que sólo existían en una PC, `.env.local`, los secretos de
Actions y la memoria de Claude, que vive en el disco y no en el repo—, en qué
orden copiarlo, y qué estaba hecho y qué faltaba ese día. Es una foto con
fecha: lo que dice del estado del código envejece; lo que dice de **qué no
viaja** no.

## Antes de retomar un módulo, leer su documento

No están para archivo: tienen las decisiones y las trampas que no se deducen del
código.

| | |
|---|---|
| Compras | [docs/COMPRAS-ESTADO.md](docs/COMPRAS-ESTADO.md) · [COMPRAS.md](docs/COMPRAS.md) · [COMPRAS-SINCRONIZACION.md](docs/COMPRAS-SINCRONIZACION.md) — semáforo y reclamo (12/11): la sección `## El semáforo de pedidos y el reclamo` de COMPRAS.md · [spec](docs/superpowers/specs/2026-11-12-compras-semaforo-y-reclamo-design.md) · [plan](docs/superpowers/plans/2026-11-12-compras-semaforo-y-reclamo.md). Tres cosas que no se deducen del código: **`EN_ESPERA` queda afuera del conjunto reclamable** —9 de los 10 pedidos más viejos estaban ahí, frenados a propósito, y sin excluirlos el primer reclamo se contesta con «ése está en espera»—; **el destinatario sale del grant explícito de `usuario_modulos` y nunca de `nivelEnModulo()`**, que le da `admin` a todo `admin_sistema` y metería a quien tiene `lectura` explícita; y **el orden por defecto no cambia, pero al filtrar por color sí** —los 11 rojos de Mantenimiento caían en las páginas 5 a 15 y la página 1 no tenía un solo punto de color— · la trazabilidad del repuesto (23/11): [spec](docs/superpowers/specs/2026-11-23-compras-trazabilidad-del-repuesto-design.md) · [plan](docs/superpowers/plans/2026-11-23-compras-trazabilidad-del-repuesto.md) y la sección `## De qué salida del pañol salió un repuesto` de MANTENIMIENTO-INTEGRACION.md. Lo que no se deduce del código: **esto sirve para el repuesto y no para el consumible** —la mediana son 2 salidas posteriores a una entrada y el máximo 454—, y **el día que se despliegue, las salidas que lista cada ficha van a decir todas «sin justificar»**, porque la ficha parte del artículo de la entrada y no del renglón de la OT, y 0 de 37 renglones de repuesto tienen artículo ni salida declarada: es la precondición y no un error —y no es una sección vacía, que se leería como rota— — alta de proveedor desde el presupuesto (24/11): la sección `## Dar de alta un proveedor desde el presupuesto` de COMPRAS.md · [spec](docs/superpowers/specs/2026-11-23-compras-alta-de-proveedor-desde-el-presupuesto-design.md) · [plan](docs/superpowers/plans/2026-11-24-compras-alta-de-proveedor-desde-el-presupuesto.md). Tres cosas que no se deducen del código: **el CUIT es obligatorio ahí y opcional en `/compras/proveedores`**, a propósito —ese camino existe para llegar a una orden de compra y el otro no; de los 45 proveedores cotizados que hoy no llegan a una, 40 no tienen CUIT—; **el alta lee Odoo y no le escribe** —enlaza si el partner ya está, y el `res.partner` nuevo lo crea la generación de la orden, cuando hay una compra de verdad detrás y la empresa ya la decidió el RI, porque el 40% de los RI son AMBAS y serían dos partners por alta—; y **`supplier_rank: 1` al crear no es cosmético**: el cruce masivo busca `[["supplier_rank", ">", 0]]` y sin eso el partner recién creado queda invisible y vuelve a figurar como «no está en Odoo». Esto **no** destraba a los 40 que ya están en la lista sin CUIT: el modal es para el proveedor que no está — buscar entre las comparativas bajadas (26/11): la sección `## Buscar entre las comparativas bajadas` de COMPRAS.md. Tres cosas que no se deducen del código: **se agrupa por artículo porque agrupar por pedido no mostraría nada** —de los 1.031 requerimientos cotizados, **1.002 tienen una sola cotización**, así que «la comparativa del pedido X» es casi siempre una fila sola; las mismas 1.078 cotizaciones caen en 840 artículos y 139 tienen dos o más—; **cotizaciones y pedidos no son lo mismo y la cabecera muestra los dos**, porque el artículo más cotizado tiene sus 9 cotizaciones en un solo RI (dos proveedores compitiendo: eso es una comparativa) mientras «Filtro aceite motor» tiene 8 en pedidos de siete meses (eso es historial) — son 139 artículos con 2+ cotizaciones contra 119 con 2+ pedidos, y por eso el filtro de repetidos mira `pedidos` y no `veces`; y **no reemplaza al histórico de la ficha del RI**, que mira `monto_conocido` —lo que la compra costó— mientras ésta mira lo que se cotizó, incluidos los proveedores a los que no se les compró, que son los que dejan comparar. Un artículo cotizado en dos monedas no lleva rango y lo dice: hay uno, y es justo el de las 9. Se ejercita con `npx tsx scripts/probar-buscador-de-comparativas.mts` — cargar la respuesta de un proveedor (26/11): la sección `## Cargar la respuesta de un proveedor` de COMPRAS.md · [spec](docs/superpowers/specs/2026-11-26-compras-carga-de-presupuestos-design.md) · [plan](docs/superpowers/plans/2026-11-26-compras-carga-de-presupuestos.md). Tres cosas que no se deducen del código: **la unidad de trabajo es la respuesta de un proveedor y no un pedido** —medido sobre 224, el 29% cubre más de un pedido (máximo 7) y sólo el 4% cruza más de un artículo—, por eso `/compras/presupuestos` elige proveedor, fecha y planilla una vez; **la columna `ID SISTEMA` se busca por nombre y nunca por letra**, porque las comparativas miden 16, 19 y 20 columnas y `REPUESTOS MÁQUINAS` ya usa la T para `EQUIPO` con datos adentro; y **la relectura dejó de borrar lo de `origen = 'app'`** (`.neq("origen","app")`), porque con el id en la planilla borrar la fila y saltear su eco hacía desaparecer el presupuesto del sistema. **La ruta no es idempotente** —un segundo envío inserta todo de nuevo y sólo la pantalla lo frena— y **`PresupuestoForm.tsx` conserva un `num()` que lee `"12.500"` como 12,5**: trampa viva, la decisión es del usuario — pasar varios pedidos a comparativa (27/11): la sección `## Pasar varios pedidos a comparativa de una vez` de COMPRAS.md. Tres cosas que no se deducen del código: **la planilla no se escribe entera en esa llamada y no es una omisión** —`reintentarPendientes` hace cinco pedidos por corrida con un segundo de respiro porque la cuota de Sheets es por minuto, y cada pase se lleva media docena de escrituras, así que el orden es **cola primero, escritura después**: `sheets_pendiente` queda puesto antes de tocar Google y cada exportación que sale bien borra el suyo—; **pasar un pedido a comparativa lo saca de la mano de la planilla para siempre** por el trigger de `editado_en_app`, y de los 62 que esperan hoy **60 no estaban marcados**, así que el cartel lo dice antes y no después; y **el historial se firma por tres condiciones y no por `usuario_id is null`** —4.032 de 4.180 filas no tienen autor porque las escribe la sincronización, así que cambiar el `eq` del PATCH por un `in` habría firmado **57 filas viejas**, 56 de ellas el registro de quién aprobó cada pedido—. Lo que no puede pasar no muestra casilla, con la regla en un solo lugar (`motivoPorElQueNoPasa`). Se ejercita con `npx tsx scripts/probar-pase-a-comparativa.mts` — el sistema sugiere qué comparativa enlazar (27/11): la sección `## El sistema sugiere qué comparativa enlazar` de COMPRAS.md. Tres cosas que no se deducen del código: **el docstring que decía «esto no se puede adivinar» era una suposición y se midió** —con 1.717 pedidos ya enlazados, la primera sugerencia acierta **76,4%** y la correcta está entre las tres **87,7%**—, pero **sugiere y no elige** porque una de cada cuatro veces la primera no es la buena y enlazar la planilla equivocada importa a este pedido los presupuestos de otro; **hay dos clases de sugerencia y la pantalla las separa** —la fuerte, «el mismo artículo ya se enlazó antes», acierta **95,9%** pero sólo contesta en el 23,2% de los pedidos, y sin la marca pesaría igual que una del 68%—; y **la señal del nombre del archivo es la única que alcanza a una planilla que nunca se usó**, que son el 12,8% de los enlaces y el techo duro de aprender del pasado. El área se probó y se descartó (18,5%). **No hay tabla nueva ni modelo**: lo que aprende es el historial de `comparativa_drive_id`, así que cada enlace mejora el siguiente y una corrección se aplica sola. Se mide con `npx tsx scripts/medir-sugerencia-de-comparativa.mts` — filtrar por estado y el reporte de lo trabado (01/12): la sección `## Filtrar por estado y el reporte de lo trabado` de COMPRAS.md · [spec](docs/superpowers/specs/2026-12-01-compras-filtro-por-estado-y-reporte-de-trabados-design.md) · [plan](docs/superpowers/plans/2026-12-01-compras-filtro-por-estado-y-reporte-de-trabados.md). Tres cosas que no se deducen del código: **el conjunto lleva siempre el `neq("estado_aprobacion", "DENEGADA")` también cuando se eligió un estado** —un pedido denegado no espera a Compras aunque su `estado_compra` siga diciendo `SIN_INICIAR`, y sin ese descarte el chip «Sin iniciar» cuenta 41 donde la franja de color cuenta 14—; **cada fila de chips cuenta sin aplicarse a sí misma** —con un estado puesto los de color dicen cuántos de ésos son viejos, y por eso `conLoQueEspera` y `conColor` son dos funciones y no una—; y **el reporte no excluye lo que ya llegó al pañol** aunque la pantalla lo sepa, porque un Excel que no suma lo mismo que los chips es peor que una columna que falta (hoy son 0 de 127). El control de que el filtro no se escribió dos veces es que las dos filas sumen igual: medido el 01/12/2026, 88+10+29 = 14+82+8+23 = **127** — el enlace de un proveedor con Odoo (04/12): la sección `## El enlace de un proveedor con Odoo` de COMPRAS.md · [spec](docs/superpowers/specs/2026-12-03-compras-enlazar-un-proveedor-con-odoo-design.md) · [plan](docs/superpowers/plans/2026-12-03-compras-enlazar-un-proveedor-con-odoo.md). Tres cosas que no se deducen del código: **el cruce masivo existía y no tenía pantalla**, y por eso había 63 proveedores sueltos con su CUIT en Odoo; **202 de 203 sueltos no declaran empresa**, así que el modal la pregunta; y **el CUIT del partner no se copia si ya es de otro**, porque crearía el primer repetido del padrón y apagaría el cruce de los dos. Y la trampa: **`comprobar-enlaces-de-odoo.mts` corrido desde local lee producción contra el Odoo de staging** y da artefactos (58 «es otro» en órdenes y facturas), no hallazgos — el informe mensual (19/12): la sección `## El informe mensual` de COMPRAS.md. Tres cosas que no se deducen del código: **un informe emitido se congela y por eso existe `compras_informes_mensuales`** —noviembre da hoy $69.439.868 y el PDF publicado dice $62.184.593, porque seis pedidos se cerraron después, y un informe con número de revisión no puede decir cosas distintas según el día en que se abra; volver a emitirlo sube la revisión y no pisa la anterior—; **los números salen de lo congelado y los textos del borrador**, al revés uno del otro, decidido en un solo lugar (`informeParaPantalla()`), porque duplicar esa regla es lo que después hace que el mismo informe diga cosas distintas según por dónde se mire; y **«el 80% del gasto se concentró en N proveedores» puede no tener N** —en noviembre el décimo llega a 77,3% y ninguno al 80, o sea que el gasto estuvo MÁS repartido, y devolver «10» dice exactamente lo contrario: `proveedoresHastaEl80()` contesta null y la prosa cambia—. Además, tres diferencias contra el informe a mano que son definiciones y no errores: el envío de noviembre son $43.572,74 y no $8.573 (hay tres RI más con un flete repartido), la comparación se rotula sola (el PDF decía «vs. Septiembre» comparando octubre) y un pedido ya RECIBIDO sigue contando como gestionado. **Ninguna pantalla se abrió todavía en un navegador**: compila, pasa tsc y los 10.652 tests, y se corrió contra producción lo que ejecuta el server component —incluido un mes vacío—, pero el aspecto y el PDF están sin ver. Y del 22/12, **un permiso de Compras limitado a secciones ve el informe recortado a sus áreas** (la subsección `### Un permiso limitado ve sólo sus áreas`): eso **abrió** algo que estaba cerrado y no cerró nada —el portón ya lo frenaba, porque las secciones de Compras son de pantallas y no de áreas, y lo que no está en el catálogo no lo cubre ninguna—. Tres cosas que no se deducen del código: **el filtro va en la consulta y el mes anterior lleva el mismo**, porque recortar al final deja el total y las variaciones sumados sobre todas las áreas; **a un limitado nunca se le sirve el congelado** —se calculó sobre todas las áreas y desde su JSON no se puede recortar—, por eso su pantalla queda provisoria; y **un limitado sin áreas ve cero y no todo**, que es el control que lleva `scripts/comprobar-informe-recortado.mts`: saltear el filtro con la lista vacía le abriría el informe entero justo a quien no tiene área. El Pareto y el corte por empresa se ocultan porque sobre un subconjunto dicen otra cosa que su título; carbonilla y envases, porque no se filtran por área — las facturas del mes (22 y 23/12), la subsección `### Facturas cargadas contra facturas recibidas` de COMPRAS.md. Lo que no se deduce del código y ya mordió el día uno: **las dos cuentas no miden el mismo conjunto, así que restarlas en crudo acusa de un error que no existe** — Drive dice **cuándo llegó el papel** y Odoo **a qué mes se imputó**, de modo que una factura de octubre cargada en noviembre está de un lado y no del otro. El informe decía «9 cargadas de más» y el usuario lo corrigió mirándolo: eran las que quedaron pendientes del mes anterior. La comparación descuenta primero el **arrastre** —el mismo dominio del mes más `invoice_date <` el día 1—, y con 341, 332 y 9 da cero. Dos cosas de ahí: **el dominio del arrastre no agrega ninguna condición más que la del papel**, porque tiene que ser subconjunto exacto del total para que `total − arrastre` signifique «las de este mes» (hay un test que cuenta las condiciones), y **una factura sin `invoice_date` no cuenta como arrastre** —un nulo no es menor que nada en SQL, eran 4 en noviembre—, así que el arrastre es un **piso** y no una cuenta exacta. Y **sin arrastre no se resta nada**: Odoo devuelve las dos cuentas juntas o ninguna, porque un total sin él no alcanza para comparar — la fecha de pedido y la fecha estimada (17/12): la sección `## La fecha de pedido y la fecha estimada` de COMPRAS.md · [spec](docs/superpowers/specs/2026-12-17-compras-fecha-de-pedido-y-estimada-design.md) · [plan](docs/superpowers/plans/2026-12-17-compras-fecha-de-pedido-y-estimada.md). Tres cosas que no se deducen del código: **la fecha de pedido es el día en que el SdG se enteró y no el día en que se pidió** —la planilla no tiene esa columna y los 413 pedidos abiertos llegaron por ahí; y **no hay regla de «la fecha de Odoo le gana»**, que se habló y se descartó al medirlo, porque el `date_order` de la orden lo escribe el propio SdG con `contexto.ahora`: serían dos nombres para el mismo número—; **`fecha_estimada_recepcion` se exporta** (columna I de `SEGUIMIENTO DE COMPRA`) y por eso las dos puertas que la escriben pasan por el `PATCH` del requerimiento, mientras que `observaciones_compra` y `fecha_estimada_omitida_motivo` **no tienen columna allá y no hay que darles una**; y **el backfill escribe sólo donde está en null**, así que correrlo de nuevo no encuentra nada y una fecha cargada a mano le gana — se aplicó sobre **23 de los 413**, los que tenían orden en Odoo, y se comprobó que los dos conjuntos coinciden. Dos que van a verse raras y están bien: **390 quedan sin fecha de pedido a propósito y para siempre** —no hay de dónde sacarla, y se ordenan por antigüedad del requerimiento—, y **no hay ámbar en el reloj de la entrega**, porque el corte pediría un histórico de fechas prometidas contra cumplidas que no existe justamente porque esta fecha no se cargaba. Y lo que hay que saber antes de tocar `/mis-pedidos`: **el reloj de la entrega es otro reloj y no el semáforo con otros cortes**, sobre una población excluyente de la suya, así que elegir en una franja suelta la otra, sus conteos no cruzan con los otros siete y el botón del reporte desaparece con un tramo puesto — un pedido a varios proveedores (21/12): la sección `## Un pedido se le puede comprar a varios proveedores` de COMPRAS.md · [spec](docs/superpowers/specs/2026-10-19-compras-un-pedido-a-varios-proveedores-design.md) · [plan](docs/superpowers/plans/2026-12-21-compras-varios-proveedores-segundo-tiempo.md). **`proveedor_id` ya no es un dato: es un reflejo** de `compras_requerimiento_proveedores`, el único proveedor cuando hay uno y null cuando hay varios. Los 119 archivos que lo leen no se tocaron y dejaron de poder mentir. Cuatro cosas que no se deducen del código: **la tabla hija existió dos meses sin que nadie la escribiera** —su `insert` del 19/10 fue la única escritura que hubo, así que era una foto con 378 pedidos afuera, y por eso el segundo tiempo arrancó por ponerla al día (`scripts/filas-hijas-al-dia.mts`, 379 filas, 2.339 de 2.339) y no por el trigger: un reflejo sobre una tabla incompleta borra el proveedor de los que falten, en silencio—; **el nombre se parte con la regla de todos o ninguno** —si un pedazo no resuelve, el texto entero vale como un nombre solo, porque `claveProveedor()` saca los sufijos societarios y `"Torraco Pablo Javier, S.A."` se partiría en dos; medido, **21 de los 22 nombres-lista se parten limpio** y el que no es `TORRACO, CT PROYECTOS`, el único proveedor-lista que quedó activo—; **el catálogo crecía solo en `asegurarProveedores()`**, de 19 nombres-lista el 19/10 a 22 el 21/12 sin que nadie cargara uno, y el partidor va delante de esa creación; y **el `before update` que pisa la columna no estaba en el diseño de octubre** y es lo que la vuelve un reflejo de verdad: sin él se sigue escribiendo a mano y gana el que corre último. Lo que **no** arregla: **la PK de `compras_odoo_ordenes` sigue sin poder expresar un pedido repartido** —no frena a nadie porque ninguno de los 23 llegó a Odoo, pero la cola pasó de 9 órdenes a 86— y **el monto queda en null en 19 de 21 y no se reparte en partes iguales**, porque lo que gana el modelo no es saber cuánto sino saber que no lo sabe — el seguimiento se había quedado con una quinta parte (24/12): la sección `## El seguimiento se había quedado con una quinta parte` de COMPRAS.md. De **558 pedidos abiertos, 106 tenían fila** en `SEGUIMIENTO DE COMPRA`, que es de donde mira quien no entra al sistema, y **606 RI de `PEDIDO`/`RECIBIDO`** no tenían ninguna. Lo que lo vuelve distinto de un atraso: **ninguno estaba en la cola** —`seguimiento_pendiente` tenía una sola entrada en todo el sistema y era de otra cosa—, así que no iban a escribirse nunca y desde adentro se veía sano. Y la trampa que muerde al medirlo: **la columna de cola de este libro es `seguimiento_pendiente` y no `sheets_pendiente`**, que es de otro circuito y contesta 0, o sea que confirma lo contrario de lo que pasa. Se completa con `npx tsx scripts/completar-seguimiento.mts` (sin `--confirmar` lista y no escribe). Tres cosas que no se deducen del código: **la caché compartida es la corrección y no una optimización** —`ubicarFila()` avanza `ultimaTomada` en memoria, y sin ella los 199 toman la misma «primera fila libre» y se pisan—; **muchos de los que «no tenían fila» ya estaban en la planilla** y lo que faltaba era el vínculo, porque `ubicarFila()` busca por número de RI en la columna A antes de tomar una libre (de los tres primeros, dos fueron a filas que ya existían), así que esto no infla la planilla ni duplica al correrlo dos veces; y **la ventana se mide con `compras_historial` y nunca con `fecha_pedido`**, que da 208 contra 48 porque ese campo está cargado en 68 de 2.367. No borra ni reordena: las ~506 filas que la base no reconoce quedan, y borrarlas perdería `MAIL_ENVIADO`, que lo estampa un Apps Script y no existe en la base — el documento copia el informe que se hacía a mano (24/12): la sección `### El documento copia el informe que se hacía a mano` de COMPRAS.md. Lo que el usuario dijo al verlo —«el formato no es para nada igual»— no era estilo: el documento a mano **no tiene una tabla de áreas, tiene un capítulo por área**, con su ficha, sus sectores y su propio Pareto. Tres cosas que no se deducen del código: **el corte entre capítulo y fila es el 5% del gasto del mes y va por gasto y no por cantidad de RI** —en noviembre el informe a mano le dio capítulo a Taller vial con 6 RI y dejó a «Otras» con 15, y con ese 5% las analizadas dan exactamente sus cuatro—; **`RECIBIDO` cuenta como «pedidos» en el desglose**, que es una suma escrita al lado de su propio total, así que un estado sin rótulo se ve a simple vista —en noviembre no hubo ninguno, por eso el documento a mano cerraba igual—; y **el Pareto de un área se mide contra el gasto de esa área**, si no su propio título dice cualquier cosa. Dos tablas del documento a mano **no salen de ningún dato y las carga una persona** —carbonilla por proveedor con su $/ton, porque `calidad_movimientos` no guarda precio y los 44 camiones de noviembre tienen `proveedor_id` en null, y el $/u ponderado de envases—: las columnas existían desde la migración original y lo que faltaba era dónde escribirlas (`lib/compras/tablasAMano.ts`). Tres cosas de ahí: **en envases el sistema precarga la cantidad y la persona pone sólo el precio**, y la cantidad la manda siempre el sistema aunque lo guardado diga otra cosa, porque ése sí es un dato; **en carbonilla no precarga nada** —si supiera quién trajo cada camión no habría tabla a mano— pero **sí sabe el total**, así que contrasta lo cargado con las 822,24 t medidas y avisa si falta un camión, con media tonelada de tolerancia y callado mientras la tabla está vacía; y ese control **no sale en el PDF**, que es un documento y no una pantalla de carga. Se comprueba con `npx tsx scripts/comprobar-analisis-por-area.mts`, que lleva adentro los números de noviembre y dos controles que valen para cualquier mes: que las áreas sumen el gasto del mes y que el desglose de cada una sume sus gestionados |
| Mantenimiento — OT encadenadas | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## Las OT encadenadas` · [spec](docs/superpowers/specs/2026-11-12-mantenimiento-ot-encadenadas-design.md) · [plan](docs/superpowers/plans/2026-11-12-mantenimiento-ot-encadenadas.md). Una OT que al cerrarse genera la siguiente: cambio de martillos → rotación × 3 → cambio, en cuatro molinos y rompedoras. Tres cosas que no se deducen del código: **el estado son dos campos y un corte** —`desde` y `vuelta_desde`, y sólo cuentan las OT creadas en `desde` o después—, y sin ese corte reiniciar un ciclo vuelve a crear la orden recién cancelada sobre piezas nuevas, que es el anti-objetivo producido por el mecanismo que existía para evitarlo; **lo mueven tres puntas y nada más** (la madre al cerrarse, el botón de reinicio, la carga inicial), así que sin eso el ciclo se detiene para siempre después del primer cambio; y **la cara es la vuelta más uno**, que no es una convención elegida sino lo que dicen 63 de las 248 OT medidas —aparecen la 2ª, la 3ª y la 4ª, nunca la 1ª y nunca una 5ª—. El ciclo **apunta a `mant_tareas_preventivas`** en vez de copiar los nombres: el día que ese catálogo genere planes, una tarea que un ciclo maneja no se genera dos veces. Y los cuatro nacen **sin punto de arranque**: desde el 13/11/2026 **arrancan solos con el primer «Cambio de martillos» que se cierre a partir del día en que se configuraron**, que es la única parte del mecanismo donde el texto de una descripción decide algo —la versión anterior pedía cuatro fechas tipeadas, y un ciclo sin arrancar no genera órdenes, así que nada se atrasa y `mant-atrasadas` no puede avisarlo: se habría desplegado dormido—. **Mira hacia adelante y nunca hacia atrás**: arrancando del último cambio histórico, los cuatro nacían con su primera rotación atrasada 7, 21, 21 y 3 días, y Filler 2 —que está en 4ª cara— pediría rotar a la 2ª. Se ve sin esperar con `npx tsx scripts/que-haria-el-ciclo.mts`. **Funciona: medido el 17/11/2026**, Filler 1 y Filler 2 arrancaron solos con los cambios del 14 y del 15/11 y generaron las OT 3096 y 3097, las dos en la planilla y sin pendiente de exportación; el cambio de Filler 2 venía escondido en «Se desatora rompedora (Por corte de energía) **y se realiza cambio de martillos**». Y ahí se vio el límite de mirar sólo hacia adelante: **un equipo configurado a mitad de ciclo espera hasta el final de su ciclo**, así que Planta 0-2 —cambiada el 31/10, o sea antes de configurarse, y sin rotar desde entonces— se cargó a mano (`desde` 31/10, `vuelta_desde` 0) y nació su OT 3111 en ATRASADO con fecha 10/11, que es la verdad. Hidratación sigue sin arrancar **y está bien**: llegó a la 4ª cara el 14/11, así que lo que le toca es un cambio y es justo lo que el ciclo espera. **La trampa de medir esto a mano**: el 13/11 el análisis dio 2ª cara para Hidratación porque la rotación a 3ª del 12/11 todavía no había llegado por el `IMPORTRANGE`, y cargarla con ese dato habría pedido rotar algo ya rotado — el ancla válida es **la última rotación**, nunca el último cambio, y el dato tarda entre 3 y 53 h en asentarse. **Y el 24/11/2026 se rompió: Hidratación generó 426 OT de «Cambio de Martillos» en cuatro días, de la 3166 a la 3594, una cada diez minutos.** `laUltimaEnRango` ordenaba por `ciclo_vuelta` ascendente, y **la vuelta 0 no es el principio de la lista sino el final del ciclo**: la madre recién creada ordenaba primera, «la última» seguía siendo la hija 3 cerrada, y cada corrida volvía a decidir «crear la madre» sin ver la que ya existía. La otra mitad, que lo volvía permanente: `elCorteQueSigue` exige que la última **sea** la madre para mover el corte, así que el corte tampoco se movía nunca. Hoy el lugar de la madre se calcula contra **la hija más alta que haya** y no contra `repeticiones`, que se edita en el catálogo. **Ningún test lo podía ver porque todos pasan UNA sola OT** —con una sola la madre es la última por falta de competencia—, y el monitor de salud estuvo en verde todo el tiempo: vigila que el generador corra, no que lo que genera tenga sentido. Le tocó a Hidratación por ser el único que había completado sus tres rotaciones; los otros tres lo tenían esperando, PY-A1-05 a un cierre de distancia. Y el defecto vecino que éste tapaba, confirmado con un test antes de tocarlo: **una madre cerrada el mismo día que nació empata con el corte**, vuelve a ser la última y congela el ciclo para siempre — hoy queda fuera del rango la madre que fijó el corte. De la limpieza, dos cosas que valen para la próxima: **no se borra por rango de filas** —las 427 del bloque 272–698 de «Altas del sistema» incluían dos órdenes legítimas de otros equipos, las OT 3172 y 3176—, y **primero la planilla y después la base**, porque al revés la sincronización siguiente reimporta lo borrado y lo trae sin `ciclo_id`. Se conservó la 3166, que era la orden real. **Y el 03/12/2026 volvió, en chico y por la otra punta**: tres madres en Hidratación —la 3255, la 3296 y la 3298—, una por cada vez que alguien cerró la anterior. No fue una avalancha porque el guardrail funcionó: nace **una sola por vez**, así que lo que había era un lazo y no una tormenta —«cuando cierro la de las 3 rotaciones están hechas, se vuelve a abrir»—. La causa es que **el corte es un día y las OT nacen a una hora**: la hija 3 había nacido el 02/12 a las 13:32, el mismo día al que el corte se movió con el cierre de la madre de las 16:43, así que sobrevivía al recorte `created_at_app >= desde`; excluida la madre —que es lo correcto—, la última en rango volvía a ser la hija 3, y después de la hija 3 viene la madre. Hoy `laUltimaEnRango` excluye **todo lo nacido hasta la madre del corte**, por instante y no por día, y de las madres que empatan toma **la más nueva**: con la más vieja la duplicada queda en rango siendo una madre cerrada, o sea el congelamiento del defecto vecino por el otro lado. Dos cosas que valen para la próxima: **un ciclo así se ve sano mientras nadie cierre nada** —`que-haria-el-ciclo.mts` contestaba «espera a que se cierre la 3298», correcto y mudo; el lazo aparece recién preguntándole qué haría **si esa orden se cerrara**, que devolvía `crear vuelta 0` con la fecha exacta de la OT que ya existía—, y **esto arregla la decisión y no la pertenencia**, así que `lasQueSalenDelCiclo` sigue haciendo falta. Las madres de más se limpian cancelándolas **y** sacándolas del ciclo: cancelarlas sin eso deja el ciclo `trabado`, y cerrarlas registraría cambios de martillos que no se hicieron. **Hecho el 04/12/2026** —la 3296 y la 3298 canceladas con el motivo escrito y fuera del ciclo, que pasó a pedir la rotación 1 para el 05/12— y ahí se vio dónde esa receta se queda corta: **una madre de más que alguien volvió a registrar no se podía cancelar desde la pantalla**. La 3296 estaba `EN_PROCESO` **con** `fecha_cierre` (el estado «Parcial»), `CancelarOTModal` mandaba el pedido **sin** `fecha_cierre` con el comentario «cancelar nunca la pone, y la ruta rechaza si viaja» —y **la segunda mitad era falsa**: la ruta rechaza el cierre **guardado** y no la clave, porque su `elCierre` es el que la orden *va a* tener, así que `{estado: CANCELADA, fecha_cierre: null, justificacion}` es justo lo que la destraba—. Se cerró el mismo día con `elCuerpoDeLaCancelacion` (`lib/mantenimiento/cancelacion.ts`), que manda la clave **sólo si la pantalla vio un cierre**: la orden llega del listado, así que un cierre aparecido después se rechaza —correcto, esa pantalla nunca lo mostró— y uno que se fue manda `null` sobre un null. Lo que cuesta y por eso el modal lo avisa antes: mandar la clave prende `tocaElCierre` y **reescribe la celda W sin las observaciones**, que no se rearman porque viven en `mantenimientos_ejecuciones.observations` y la W lleva lo del último PATCH, que no es la última ejecución; medido, hoy el riesgo es nulo —1 OT en «Parcial» de 2.677 y 0 de las 26 con observaciones—. Vaciar el cierre se lleva además su justificación; las horas y los operarios quedan, porque el MTTR descarta todo lo que no es `CORRECTIVO` y nadie más los suma. Lo que **sigue** a mano es el evento de la agenda: `CANCELADA` no borra ninguno, y borrarlo en Google sin borrar la fila de `agenda_eventos` deja al barrido mandando un push de divergencia a cinco personas |
| Mantenimiento — la rotación que fue un cambio | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## La rotación que resultó ser un cambio` · [spec](docs/superpowers/specs/2026-11-26-mantenimiento-la-rotacion-que-fue-un-cambio-design.md) · [plan](docs/superpowers/plans/2026-11-26-mantenimiento-la-rotacion-que-fue-un-cambio.md). El botón **«Fue un cambio»** en una OT de rotación de un ciclo que no se puede cerrar porque lo que se hizo fue cambiar los martillos enteros: crea la OT del cambio ya cerrada y dentro del ciclo, cancela la rotación con el motivo escrito y la saca, mueve el corte y borra el evento. **No es el caso raro**: sobre 70 intervalos entre cambios, **60 tuvieron menos de las 3 rotaciones esperadas** y 21 tuvieron cero —cuenta rotaciones *registradas*, no hechas, pero las dos lecturas terminan igual—. Tres cosas que no se deducen del código: **la ruta mueve el corte ella misma y desengancha lo nacido desde el cambio**, porque `laUltimaEnRango` recorta por `created_at_app` y la madre nace hoy con un cierre en el pasado —dejárselo a `elCorteQueSigue` hace que el ciclo **recree la rotación recién cancelada**, o cree la vuelta siguiente ya atrasada, las dos en silencio; por eso el botón de la ficha del equipo sí puede mover el corte «a hoy» y éste no—; **no se pregunta ni el contratista ni las observaciones**, medido —de 74 cambios cerrados, 74 son INTERNO y cero tienen contratista, y las observaciones viven sólo en la celda W, que en una orden recién creada no se puede escribir y cuya cola **no las rehace a propósito**, así que el campo habría perdido lo escrito sin un solo error—; **el «por qué» sí se pregunta y es optativo** (26/11/2026, a pedido), y lo escrito **se suma al motivo automático y nunca lo reemplaza**, porque esa frase es la única que nombra la OT del cambio — las dos van a la misma celda X, así que el tope del campo lo calcula `loQueEntraDeMotivo` y no son los 1.000 de una nota; y **el evento de la rotación se borra a mano**, porque `CANCELADA` no borra ninguno: `laOTEstaCerrada` sólo hace que la agenda deje de moverlo. Eso **queda pendiente para la cancelación normal**, que sigue dejando su evento vivo. Y las horas van vacías si no se escriben, nunca el estimado del ciclo: la orden nace cerrada, así que ahí las horas dicen cuánto duró el trabajo |
| Mantenimiento — cancelar una OT | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## Cancelar una OT` · [spec](docs/superpowers/specs/2026-11-13-mantenimiento-cancelar-una-ot-design.md) · [plan](docs/superpowers/plans/2026-11-13-mantenimiento-cancelar-una-ot.md). El estado de la orden que **no se va a hacer nunca**, con justificación obligatoria. **La migración `20261116082742_…` ya está aplicada**, comprobado contra producción el 18/11/2026 leyendo el catálogo: la expresión de `gut_orden` dice `('REALIZADO', 'CANCELADA')`, la columna es `stored` y el índice `ordenes_trabajo_gut_orden_idx` —que el `drop column` se había llevado— volvió con `(gut_orden desc, ot_number desc)`. Los tres pedazos, que es lo que había que mirar: es `drop` + `add` + `create index`, así que el modo de fallo era quedarse a medias. Lo que arregla, por si alguien la ve en otra base: sin ella una cancelada conserva su +1000 en `gut_orden` y sube en el listado de OT en vez de correrse al final —y eso es el listado entero de `/mantenimiento/ordenes` y el Asistente, no un tablero GUT aparte, porque esa columna es el orden por defecto—. Cinco cosas que no se deducen del código: **`CANCELADA` reemplazó a `SUSPENDIDA`** en vez de sumarse, porque ese estado tenía **0 filas de 2.453** y dos palabras para «cerrada sin hacerse» es como se pudre un vocabulario; **la justificación no es una columna sino una nota** de `ordenes_trabajo_notas`, que ya exporta a la columna X —por eso no hizo falta migración para el motivo, y por eso una cancelada puede volver a justificarse—; **el motivo entra antes que el estado** por las dos puntas que cancelan (el PATCH de órdenes y el botón de reiniciar un ciclo), que es la regla de la auditoría de lo irreversible; **una cancelada no puede tener `fecha_cierre`** y el camino vivo que lo rompía era «Registrar el trabajo» con resultado **Parcial**, que deja la orden `EN_PROCESO` **con** fecha —la fecha que decide es `elCierreQueQueda()` de `cierreDeOT.ts`, la misma que miran las tres reglas del cierre, y no la del cuerpo—; y **la puerta de la planilla no se cierra, se detecta**: la columna M la edita gente a mano, así que una «Cancelada» sin motivo la informa `laCancelacionNoTieneMotivo` como divergencia del contraste, y si la consulta de notas falla el detector calla y lo dice en `canceladas_sin_revisar`. Del merge con `main` (17/11/2026), la trampa que ningún test podía ver: **el botón «reiniciar el ciclo» escribía `SUSPENDIDA`**, o sea la palabra que esta rama borró del vocabulario — iba cruda a la columna M, `estadoDeTexto` ya no la reconocía y la sincronización siguiente la devolvía como `POR_HACER`, **reviviendo la orden que el reinicio acababa de aparcar**. Hoy escribe `CANCELADA`. Lo gemelo en `cicloDeOT.ts`: la rama que miraba `SUSPENDIDA` quedó muerta y una cancelada caía en «esperar», congelando el ciclo para siempre |
| Mantenimiento — pegar un RI a un repuesto | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## Pegar un RI a un repuesto y cuánto de lo que viene es de cada OT` · [spec](docs/superpowers/specs/2026-11-13-mantenimiento-linkear-ri-y-descripcion-design.md) · [plan](docs/superpowers/plans/2026-11-13-mantenimiento-linkear-ri-y-descripcion.md). Se escribe el número de un RI sobre el repuesto de una OT y se elige su artículo del pañol; cada OT abierta lee cuántas de las que pidió están cubiertas por lo que viene. Tres cosas que no se deducen del código: **el reparto no se guarda, se calcula** (la más vieja primero, y el empate por número de OT: la única competencia real es 2896, 2897 y 2898, las tres con `fecha = 2026-10-26`), porque un libro guardado dejaría reservas que nadie limpia; **el link es global con artículo, y de ese renglón mientras no lo tiene —al elegirlo pasa a valer para el grupo—**, y agrupar sueltos por texto parecido se descartó a propósito —«grillas» está escrito de cinco maneras—; y **la cuenta mira sólo los RI pegados a mano, nunca los que el cruce adivina por nombre**, porque un falso positivo dejaría una OT leyendo «cubierta» por un pedido que no es suyo. Además el stock del pañol no descuenta y lo que viene es lo pedido menos lo recibido. **Cambiar o soltar el artículo se niegan con un 409 que nombra los RI que bloquean, los del artículo y los del renglón** (soltar por sí solo angosta el alcance, pero soltar y volver a elegir son el cambio en dos pasos): borrarlos se llevaría los que pegó otra orden, y un RI que Compras ya sacó de la planilla sigue bloqueando sin verse en otro lado. La migración `20261116082907` va antes del código y **ya está aplicada**, comprobado contra producción el 19/11/2026 leyendo el catálogo: están la columna `ordenes_trabajo_repuestos.articulo_id`, el `check` de un destino, los dos índices únicos —comunes, no parciales— y las tres policies envueltas en subselect, sin la de update, que es a propósito. La tabla tiene **0 filas**: la DDL está, pero nadie abrió la pantalla todavía, así que nada del mecanismo se ejercitó con datos reales. Y vale decir cómo se comprueba, porque dos veces se dio por pendiente leyendo sólo este renglón: el archivo entero es idempotente (`if not exists` / `drop policy if exists`), así que lo que contesta si está aplicada no es la memoria de nadie sino el catálogo |
| Mantenimiento — preguntarle a Compras por un repuesto | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## Preguntarle a Compras por un repuesto` · [spec](docs/superpowers/specs/2026-10-26-mantenimiento-preguntar-a-compras-design.md) · [plan](docs/superpowers/plans/2026-10-29-mantenimiento-preguntar-a-compras.md). Tres cosas que no se deducen del código: la conversación vive en `ordenes_trabajo_notas`, **la misma tabla que las justificaciones**, separada por `tipo` —así que para «por qué sigue abierta» hay que filtrar `tipo = 'JUSTIFICACION'`, porque la última fila puede ser una pregunta—; **«abierta» se calcula en TypeScript y nunca en SQL**, porque es una anti-unión que PostgREST no sabe expresar y escribirla allá sería una segunda definición separada de la que tiene los tests; y el conteo del resumen **lee con el cliente admin a propósito**, porque quien contesta está en Compras y no tiene Mantenimiento —medido: con su sesión la campana decía 0 sin error mientras el push decía 3— |
| Mantenimiento — programación del taller<br>**(en el menú: «Asignación RR.HH»)** | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## La programación semanal del taller` · [spec](docs/superpowers/specs/2026-10-22-mantenimiento-disponibilidad-y-turnos-design.md) · [plan](docs/superpowers/plans/2026-10-23-mantenimiento-programacion-del-taller.md). **Del 18/11/2026 las dos pantallas de programar llevan una pestaña «Mes»** (la subsección `### Y la otra mitad de programar: el mes de órdenes`): «Programación» (que es `/planificacion`) tiene Planes · Mes, y «Asignación RR.HH» (que es `/programacion`) tiene Semana · Mes. Es el mismo calendario del alta de una OT —mudado a `CalendarioDeOT.tsx`, que comparten las tres pantallas, con `MesDeOrdenes.tsx` al lado y no en ninguna de las dos carpetas, justamente porque los rótulos están cruzados— y desde ahí **se le corre la fecha a una orden**. Tres cosas que no se deducen del código: mover una OT **no es un update sino `postergar`** —planilla primero, `fecha_ejecucion_pendiente`, justificación obligatoria y auditoría—, con el mismo `PostergarOTModal` del listado y un `destino` de más; **el día en el que la grilla pinta una orden no es el día desde el que esa ruta cuenta** —la grilla usa la pendiente y `postergar` suma siempre sobre `fecha_ejecucion`, así que contar contra lo que se ve manda la orden a un día que nadie eligió, sin error y sin aviso—; y **la mayoría de las órdenes no se puede mover y es lo esperado** —medido el 17/11/2026: 17 de las 55 abiertas son del sistema, las otras 38 entraron por el formulario—, por eso cada una **dice por qué** en vez de quedarse sin botón. Sólo hacia adelante y hasta 90 días, que es lo único que la ruta sabe hacer. **Y del 19/11/2026 el mes de «Asignación RR.HH» lleva arriba de cada semana la rotación del taller, y desde el panel de un día se le ponen y sacan operarios a una orden** (la subsección `### Asignar operarios desde el mes`) · [spec](docs/superpowers/specs/2026-11-19-mantenimiento-asignar-operarios-desde-el-mes-design.md) · [plan](docs/superpowers/plans/2026-11-19-mantenimiento-asignar-operarios-desde-el-mes.md). **Sin migración**: `operario_1/2/3` ya existen y ya viajan a las columnas P, Q y R; lo que cambió es *cuándo* se escriben —hasta ahora sólo al cerrar—. Las dos mediciones que evitan rehacer el análisis: **lo pedido era un conteo y el conteo no servía**, porque sale constante —4 mecánicos · 3 electricistas · 1 lubricador las **nueve** semanas de noviembre y diciembre, y tampoco varía de lunes a domingo—, así que lo que se muestra es la rotación, que es lo que cambia; y **las tres posiciones del catálogo `operarios` son un hecho y no una preferencia del formulario** —1.223 menciones de 1.223 están en la columna que el catálogo les asigna, cero fuera—, por eso el panel escribe el nombre del catálogo tal cual y no inventa un formato propio, que el desplegable del cierre no ofrecería después. Cuatro cosas más que no se deducen del código: **los nombres no viajan por `/api/mantenimiento/calendario`** —esa ruta la abre cualquiera que vea Mantenimiento y manda sólo cuántos hay por oficio, así que hay una aparte, `/taller-del-mes`, con `esAdminMantenimiento`; por lo mismo la franja es una **prop de render** y no un `boolean`—; **la franja es el ciclo y el día es la verdad**, porque una pisada mueve a alguien un día y la franja habla de siete, así que sólo los cuenta y el turno del día lo resuelve `turnoDelDia` (se comprueba con `npx tsx scripts/comparar-franja-con-la-semana.mts`, que contrasta contra **el ciclo** de la pestaña «Semana» y no contra su grilla, que lleva las pisadas encima); **a una orden cerrada no se le asigna** —esos campos dicen *quién lo hizo*, y 643 de las últimas 1.000 los tienen— **y a una de arrastre sí**, con el turno y la falta del día que se mira y nunca del inicio de la orden; y **sacar sólo pega si la planilla se dejó escribir**, porque la cola se rearma desde la fila y ahí un vaciado no se distingue de un campo que nunca se llenó —arreglarlo pide una migración, y mientras tanto el modal dice lo que contestó Google, sin traducir—. Dos cosas que se cierran **con datos y no con código**: cargar a **Raúl Argentino López** en `mant_personal_taller` y desambiguar «Lucas» en el catálogo —hoy **7** de los 10 nombres resuelven contra el padrón, y hay un test que fija que el día que entren se resuelvan solos—. Lo segundo no es prolijidad: **LUCAS GALLASTEGUI es la única persona del padrón a la que ningún nombre del catálogo alcanza sin ambigüedad**, así que hoy no se le puede asignar nada. Y dos cosas de la semana que no se deducen del código: el cuadro entero se repite a las **6** semanas y no a las 2 ni a las 3 —son dos ciclos, de período 2 y de período 3—, y `francos` **entra al cruce por `fecha_descanso` y nunca por `fecha_tomado`**. Son dos cosas distintas y confundirlas fue el bug: `fecha_tomado` es el día en que alguien apretó el botón —los 56 francos tomados de antes del 26/10/2026 caen en tres fechas, y cruzar ésa pintaría 35 huecos un lunes—, mientras que `fecha_descanso` es el día que la persona no viene, que se carga al marcarlo y suele estar adelante. Los 56 viejos quedaron con `fecha_descanso` en null y **no abren hueco**: el sistema no sabe cuándo descansaron y decirlo es mejor que inventarlo. **Dos fotos del mismo dato, y la vieja contaba otra cosa:** el 26/10/2026 eran 56 de 217 —los *tomados*, no el total—; el 04/11/2026 son 259 francos: **200 `PENDIENTE`**, que todavía no tienen día y es lo correcto (`estaDeFranco` pide `TOMADO` y la fecha exacta), y **59 `TOMADO`**, de los cuales **56 son los viejos sin fecha**, **1 se tomó el 02/11 con su día** y **2 se tomaron el 02/11 sin día**. Se sabe, entonces, sólo que **dos francos tomados el 02/11 quedaron sin día** (medido el 04/11/2026); **qué camino los escribió no se sabe**, y que lo distinga haberse creado y tomado el mismo día es **una conjetura de dos casos, sin confirmar**; no se arregló (el detalle está en la sección de la programación del taller de ese documento) |
| Mantenimiento — el cuaderno de Piparo | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## El cuaderno de Piparo` · [spec](docs/superpowers/specs/2026-10-30-mantenimiento-cuaderno-de-piparo-design.md) · [plan](docs/superpowers/plans/2026-11-01-mantenimiento-cuaderno-de-piparo.md). Lo que no se deduce del código: **el modo de carga lo decide `proveedores.modo_de_carga`** y no el nombre ni un id —PIPARO en `cuaderno`, CANDIA en `parte_diario`—; **el costo vive en dos lugares que nadie ata** —`ordenes_trabajo.costo` y el texto de `REPUESTO UTILIZADO` en la planilla, donde 58 de las 380 OT de PIPARO ya traían el monto a mano— y **`costoEquipo.ts` no lo suma**, porque saltea toda OT con contratista; **septiembre de 2026 ya está cargado a mano** (29 OT, 28 el 01/09) y generarlo las duplica, así que hay un freno que se niega con un 409 y se levanta con `confirmar_duplicados`: **la primera prueba real no puede ser septiembre**; la columna I del master es derrame y no guarda lo que se le escribe, por eso al sumar horas a una OT existente se corrige en «Altas del sistema» (`corregirLaAlta`); `en_llave` **no es una columna**, y por eso una llave que nadie junta no se frena: el renglón que trae las 46 h sale solo como una OT de 46 h y los otros dos quedan pendientes; y **primero se juntan los renglones y después se confirma el sector**, porque confirmar saca al renglón de la propuesta de acumulación. Medido contra las diez fotos reales el 02/11/2026: el tier gratuito del AI Gateway **no incluye Sonnet 5** (403), así que se midió con `google/gemini-2.5-flash` y **eso no dice cómo lee el modelo que manda**; una página tardó 201 y 214 s en las dos corridas —el tope de la ruta es 240—, y un «= 18 Hs» salió como 1.845 horas sin ninguna marca —por eso `normalizarRenglones` marca dudoso todo renglón de más de 200 h, que es lo que ya no se pasa de largo. `AI_GATEWAY_API_KEY` tiene que estar en Vercel y `CUADERNO_MODELO` es opcional. **Un mes también puede entrar por un `.xlsx`** (03/11/2026), como alternativa a las fotos y no como otro modo: lo que dice de dónde vino no es una columna sino la extensión de la ruta (`esRutaDeExcel`). Procesa cinco columnas —**Tarea · Fecha Desde · Fecha Hasta · Hs · Precio ($)**, obligatorias sólo Tarea y Hs— y las busca **por el nombre del encabezado y no por la letra**, porque el mismo contenido ya se mudó de `K:O` a `A:E` en un día. **Una fila es una OT**: no hay nada que agrupar. El control es la fila de TOTALES contra la suma de las filas; si no da, los renglones entran igual y se dice la diferencia. `fecha_hasta` en null quiere decir «duró un día», no que falte. `lib/core/excel.ts` **no sirve** para leerlo porque aplana las celdas y pierde la diferencia entre un cero, una fórmula sin recalcular y un `#REF!`. Y dos cosas del 03/11/2026 que vinieron de ahí: **juntar no es el camino para generar una sola OT** —con el Excel 46 de 63 renglones salen solos, sin ningún grupo, y el único botón generaba los 46 de una—, así que la generación acepta `claves` y la barra de la selección tiene su propio botón; el filtro cae sobre **los grupos y no sobre los renglones**, o sea que elegir un renglón juntado saca su grupo entero y el cartel lo dice. Y **un renglón se puede sacar de la carga** (`cuaderno/renglones/[id]`, un `DELETE` aparte del que desagrupa), para la tarea que ya tiene su OT cargada a mano: borrar la fila **se audita con `borrar`**, y es el primer `borrar` que escribe una persona. Y del 03/11/2026, lo que hay que saber antes de tocar el texto de una OT: **la descripción dice sólo la tarea** —el contratista, la fecha de cierre y las horas tienen columna propia en el master (N, K, O) y desde una celda de prosa no se filtra ni se suma—, el costo sigue yendo en `REPUESTO UTILIZADO`, y **un grupo sale por su denominador común** (`cuadernoDescripcion.ts`): de los cinco grupos juntados de verdad, **cero tenían las tareas idénticas**, así que el plural cuenta como la misma palabra —pero «Nº1» y «Nº2» no se parecen nunca— y con menos de dos palabras en común se listan las tareas en vez de inventar un resumen. El problema de verdad ahí no era el texto sino que **esas columnas llegaban vacías**: el master recibe la fila por `IMPORTRANGE` y la generación lo intentaba a medio segundo de crear la orden. Medido el mismo día: 48 de 48 OT del cuaderno con K/M/N/O vacías contra **12 de 12 de `/api/mantenimiento/ordenes`, que sí reintenta, resueltas a los 21 s**. Ahora la generación drena con `after()`, **una pasada para toda la corrida** y con las esperas recortadas a lo que queda de `maxDuration` (`esperasQueEntran`) |
| Mantenimiento — el estado del trabajo en un aviso | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## Un aviso no termina cuando nace la OT` · **Anda desde el 17/11/2026 y el relleno nunca hizo falta**: aplicada la migración, la primera sincronización enlazó sola los 182 —los 182 sellos llevan la misma marca de tiempo— y el script quedó dando 0, porque los dos deciden con la misma función y la sincronización corre cada diez minutos. Medido el 18/11 sobre producción con las funciones de la pantalla: de 244 avisos, 210 «Cerrada», **11 con el trabajo abierto**, 13 sin orden y 10 con texto que no es un número. [spec](docs/superpowers/specs/2026-11-16-avisos-el-estado-del-trabajo-design.md) · [plan](docs/superpowers/plans/2026-11-17-avisos-el-estado-del-trabajo.md). Un aviso no termina cuando nace la OT: termina cuando esa OT se cierra, y hasta el 17/11/2026 las dos listas decían «OT #2814» para una orden cerrada hace tres semanas y para una atrasada desde diciembre. De 238 avisos, **13** tienen la orden abierta: encontrar esos 13 es todo el punto. Cuatro cosas que no se deducen del código: **`ot_enlazada_en is null` no separa los avisos en dos sino en tres** —17 enlazados a mano, **22 cuya OT nació del aviso** y 182 que traían el número sólo como texto de la planilla—, y la columna que distingue a los últimos es `ot_resuelta_en`, que escribe sólo la resolución automática; sin ella, vaciar la celda `OT ASIGNADA` dejaría huérfana una de esas 22 órdenes, que es **lo que `loQueImpideDesenlazar` se niega a hacer** con ese argumento escrito. **«Cerrada» lo decide `estado` y jamás la presencia de una fecha**: 220 de 2.489 OT están en `REALIZADO` sin `fecha_cierre`, así que leerlo al revés diría «abierta» sobre trabajo terminado. **`/mis-avisos` lee el estado por una ruta con cliente admin y no embebido**, porque `ordenes_trabajo` está cerrada con `mant_puede_ver()` y a 6 de los 14 usuarios el embebido les devolvería null en silencio —el embebido se había «verificado» con la `SUPABASE_SERVICE_ROLE_KEY`, que saltea RLS, así que esa prueba no valía—; `/mantenimiento/avisos` sí embebe, porque ahí sólo entra quien tiene el módulo. Y **nada de esto se exporta**: `OT ASIGNADA` sigue siendo la columna que escribe una persona, y el enlace se resuelve leyendo `ot_asignada` de la tabla y no de la fila de la planilla, que es lo que hace que respete sola a los avisos con la exportación pendiente |
| Mantenimiento — reprogramar una OT y el Análisis | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## La reprogramación de una OT y el Análisis (19/11/2026)` · [spec](docs/superpowers/specs/2026-11-19-mantenimiento-reprogramacion-y-analisis-de-ot-design.md) · [plan](docs/superpowers/plans/2026-11-19-mantenimiento-reprogramacion-y-analisis-de-ot.md). Cada corrimiento de la fecha de inicio queda como dato, y una pantalla de Análisis contesta la semana. **Lo primero, para quien despliegue: la migración `20261119113422_…` va antes del código y ya está aplicada** —comprobado contra producción el 02/12/2026 preguntándole a la base y no a la memoria: `mant_reprogramaciones_ot` contesta y `ordenes_trabajo.reprogramada_veces` vuelve en el `select`—. Este renglón dijo once días que no lo estaba, y la diferencia no es cosmética: la ruta del análisis nombra `reprogramada_veces` en un `select()` literal, así que sin la columna la pantalla nueva contesta 500 entera y el filtro «Ya reprogramadas» del listado rompe la consulta; la sincronización sí degrada sin romper. Lo que **no** cambió es lo otro: la tabla tiene **0 filas**, Postergar **nunca se usó** y nadie abrió la pantalla en un navegador. O sea que la DDL está y el mecanismo sigue sin ejercitarse con datos reales, que son dos cosas distintas y acá quedaron juntas en una sola frase. Tres cosas que no se deducen del código: **`reprogramada_veces` es una columna que mantiene un trigger** y no un `count` en vivo —el filtro tiene que correr sobre las 2.531 filas del lado de PostgREST, y un `!inner` no sabe expresar la unión de «ya se movió» con «necesita moverse»—, y ese trigger toma **`for no key update` y no `for update`**, que no es una preferencia: la foreign key ya tomó `for key share` sobre la fila de la OT, con la que `for update` choca, o sea que el candado «más fuerte» producía exactamente el deadlock que venía a evitar; **el historial registra las dos puntas —el botón y el cambio hecho en la planilla— pero un cambio en la planilla sobre una OT ya cerrada no genera fila** (`CERRADAS_PARA_REPROGRAMAR`, pedido así: «sólo las abiertas»), porque con **2.471 de 2.532 en `REALIZADO` —medido el 19/11/2026—** la edición más probable de esa columna es corregir la carga de algo ya hecho, y desde este lado llega igual que un corrimiento; y **el freno de la sincronización (`TOPE_DE_FILAS_POR_CORRIDA = 10`) descarta para siempre** —al revés que `borradoDeEspejo`, que el spec cita como precedente sin esa salvedad—: el upsert de la misma corrida iguala los dos lados, así que repetirla no recupera nada. **Y del merge con `main` (19/11/2026): el listado tiene ahora dos filtros que se parecen y no son el mismo**, «Que necesitan reprogramarse» y «Atrasadas» —que llegó desde la otra rama—. El segundo cuenta además el `ATRASADO` que escribió una persona en la planilla y respeta la ventana de `fecha_fin`; el primero pregunta por lo que hay que correr de fecha y mira sólo las fechas, con el mismo criterio de «abierta» (`CERRADAS`). Son dos preguntas distintas con respuestas casi iguales, así que **antes de tocar uno hay que mirar el otro**: `condicionDeReprogramacion` y `condicionDeAtrasada`, las dos en `lib/mantenimiento/` |
| Mantenimiento — OT atrasadas: el rojo y el aviso | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## Cuándo una OT está atrasada, y quién se entera` · [spec](docs/superpowers/specs/2026-11-19-ot-atrasadas-rojo-y-avisos-design.md) · [plan](docs/superpowers/plans/2026-11-19-ot-atrasadas-rojo-y-avisos.md). Una sola definición de «atrasada» en `lib/mantenimiento/alertas.ts`, el rojo en el calendario del mes y un cron de push. Cuatro cosas que no se deducen del código: **`proxima_fecha` está en null en las 2.531 filas**, y por eso la definición anterior contaba 21 donde las fechas dicen 34 —se decide con la fecha de ejecución—; **atrasada es que la ventana entera quedó atrás y no que el inicio haya pasado**, y la campana cambió de id (`mant-atrasadas-por-fecha`) porque el número es otro; **el rojo va de relleno y la especialidad al borde porque el rojo sobre los cinco rellenos da de 1,20:1 a 2,03:1**, bajo el 3:1 de WCAG para lo que no es texto, y el ámbar —el más alto— es el color de 20 de las 21 abiertas; y **el cron no sale los domingos**, así que el lunes recoge dos días hacia atrás y el sábado adelanta lunes y martes —por eso el título del sábado dice «en los próximos días» y no «en dos días»—. Le llega a **dos personas** (los `admin_sistema`, medido el 19/11/2026) y, como los otros crons de push, **no está en el `REGISTRO` de salud: si se muere, nadie se entera** |
| Mantenimiento — el costo de una máquina | [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md), sección `## El costo de una máquina sale de Odoo` · [spec](docs/superpowers/specs/2026-12-01-mantenimiento-costo-por-equipo-design.md) · [plan](docs/superpowers/plans/2026-12-01-mantenimiento-costo-por-equipo.md). `/mantenimiento/costos` dice cuánto costó cada máquina mes por mes, y la ficha de un equipo cambió su pata `materiales` para leer de lo mismo. Tres cosas que no se deducen del código: **la fuente es Odoo y no Compras porque los tres caminos propios están rotos** —Compras llega al 9,5 % de los RI (el cuello no es el código: de 45 ubicaciones de Compras sólo 15 están atadas a un equipo), Inventario al 19,6 % de las salidas y `ordenes_trabajo_repuestos` tiene 42 filas con 0 `articulo_id`, contra el 85 % de los repuestos que Odoo imputa a una máquina—; **se reemplaza la pata rota y no se suma**, porque un RI que termina en orden de compra termina siendo esa misma factura de Odoo y sumar las dos contaría el mismo repuesto dos veces —por eso tampoco hay fallback al número viejo cuando Odoo no contesta: ahí la ficha dice que no se pudo leer, que no es lo mismo que cero—; y **sólo el 15 % de lo facturado en esas seis cuentas llega a una máquina** ($416,4 M de $2.732,3 M), que es por qué la pantalla lleva un bloque de conciliación: sin él, quien conozca el total de Combustibles concluye que el número miente. Dos que van a verse raras y están bien: **Fletes es una columna de ceros** ($1.833,1 M facturados, $7,0 M a una máquina, porque es flete de producto) y el **combustible se imputa al sector en el 83 % de los casos**, así que su $/máquina parece bajo. Y los dos controles que importan, los dos sobre la cuenta de máquinas, que la ventana móvil no mueve: si alguien remide esto y le dan **66 máquinas y $465,7 M** en vez de **116 y ~$416,4 M**, el emparejamiento volvió a una regla suelta y cada planta se está llevando el gasto de sus propias máquinas **además** de que cada máquina se cuenta aparte — `PO-A1` matchea las 46 analíticas de sus `PO-A1-NN`, y **diez códigos de equipo son prefijo-con-guión de otro**. Y si dan **119**, volvió «la que se llama exactamente como el código gana», que se escribió el 01/12/2026 y se sacó el mismo día: parece el desempate obvio para los otros tres ambiguos —C1, C2 y C3— y es el error, porque **el equipo `C1` del SdG se llama «Compresor 1»** y su analítica es `C1 - COMPRESOR 1`, mientras el `C1` pelado es del plan CANTERA; elegir la exacta le acredita al compresor $1.470.010 de la cantera cuando esa máquina tiene $0. Es «enlazar al que se le parece» con otro nombre, y desempatarlo de verdad pide un enlace guardado equipo → `analytic_account_id`. Se comprueba con `npx tsx scripts/comprobar-gasto-de-mantenimiento.mts`, que lleva los dos números escritos adentro |
| RRHH | [docs/RRHH-ACTUALIZACION.md](docs/RRHH-ACTUALIZACION.md) · marcaciones desde Lenox: [spec](docs/superpowers/specs/2026-10-07-rrhh-marcaciones-desde-lenox-design.md) · [plan](docs/superpowers/plans/2026-10-07-rrhh-marcaciones-desde-lenox.md) — el correo de novedades del cierre del día (16/11 y 26/11): la sección `## El correo de novedades del cierre del día` de ese documento. Cuatro cosas que no se deducen del código: **sale de otra casilla** —`gestiondepersonas@polcecal.com`, que es una **segunda implementación del mismo Apps Script** con sus propias variables, porque una aplicación web se ejecuta como su dueño y el remitente no se elige desde el pedido—; **«novedad» es lo que se cargó ese día y no lo que pasa ese día**, que son dos preguntas distintas y el correo contesta las dos en secciones aparte, pero **sólo los movimientos lo disparan** —si la presencia disparara saldría todos los días, porque hubo alguien afuera los 46 días de 46—; **quién no viene se le pregunta a dos tablas**, `ausencias` y `vacaciones`, porque 23 de los 44 períodos no tienen ausencia (al 30/11/2026; eran 20 de 41 el 16/11, y suben solos mientras el arreglo no se despliegue) y son justo las licencias largas (37 de esos 46 días tenían una vacación en curso que el correo no nombraba, y 6 días el único que faltaba estaba de vacaciones); y desde el 26/11 **hay una segunda punta, `/rrhh/correo-novedades`**, donde una persona ve el correo tal cual va a salir y elige a quién mandárselo — las dos leen con `leerNovedadesDelDia()` y lo único que cambia es quién decide que salga, así que el texto se toca en un solo lugar |
| Disponibilidad y ausentismo | **Transversal, no es un módulo**: vive en `app/(app)/disponibilidad`, `app/api/disponibilidad` y `lib/rrhh/ausentismo`, y la ve cualquiera con sesión. La sección `## Disponibilidad y ausentismo` de [docs/RRHH-ACTUALIZACION.md](docs/RRHH-ACTUALIZACION.md) · [spec](docs/superpowers/specs/2026-10-29-disponibilidad-y-ausentismo-design.md) · [plan](docs/superpowers/plans/2026-10-29-disponibilidad-y-ausentismo.md). Desde el 16/11/2026, además, la sección `## Una vacación es una ausencia` de ese mismo documento · [spec](docs/superpowers/specs/2026-11-16-vacaciones-en-disponibilidad-design.md) · [plan](docs/superpowers/plans/2026-11-16-vacaciones-en-disponibilidad.md). Cinco cosas que no se deducen del código: **un período de vacaciones figura acá porque es una ausencia**, no porque Disponibilidad lea la tabla `vacaciones` —que no la lee, ni antes ni ahora—; hasta esa fecha RRHH tenía dos puertas para cargarlo y sólo una creaba la ausencia, así que **20 de 41 períodos eran invisibles** para esta pantalla, para la programación del taller y para los tres reportes, y 4 de ellos tocaban ese día o uno futuro. La liquidación, en cambio, **nunca estuvo ciega**: `recalcular.ts` lee `vacaciones` directo y la vacación le gana a la ausencia, así que no hay nada que arreglar ahí. Las otras cuatro: **el motivo no sale nunca del lado abierto** —`ausencias` se lee con el cliente admin, así que RLS no corre y el único permiso es el de la ruta; el `tipo` entra sólo para descartar la `TARDANZA` y se tira antes del JSON—, y por eso **la proyección se arma campo por campo y los tests preguntan sobre el JSON serializado**, que es lo único que llega del otro lado; **«agregado» no es anónimo cuando el grupo es chico** —un sector tiene UNA persona y, cruzando los dos endpoints abiertos, 42 de 78 celdas con motivo quedaban atribuidas a alguien, también en sectores de 9 y de 13, así que se sacó el desglose por motivo y quien no pasa el control ve sólo el total—; **los inactivos entran enteros** porque quien se fue en agosto igual faltó en marzo, y filtrarlos vuelve huérfanas sus ausencias sin avisar; y **la `TARDANZA` cuenta distinto según quién pregunta** a propósito —no abre hueco en disponibilidad, sí suma un día en el mensual—, lo que deja un canal residual conocido que hoy no filtra nada porque hay 0 tardanzas cargadas. Se comprueba con `npx tsx scripts/probar-rutas-de-disponibilidad.mts` |
| Agenda | **Transversal, no es un módulo** —no está en `MODULOS_ORDEN` y la ven los catorce—: vive en `app/(app)/agenda`, `lib/agenda`, `app/api/agenda` y `app/api/cron/agenda`. [docs/AGENDA.md](docs/AGENDA.md) · [spec](docs/superpowers/specs/2026-10-30-agenda-y-google-calendar-design.md) · [plan](docs/superpowers/plans/2026-11-02-agenda-y-google-calendar.md) · las OT que entran solas (04/11/2026): la sección `## Las OT que entran solas al calendario` de ese documento · [spec](docs/superpowers/specs/2026-11-04-agenda-ot-automatica-design.md) · [plan](docs/superpowers/plans/2026-11-04-agenda-ot-automatica.md) · **la vista de calendario** (04/11/2026: semana, día y lista —**no hay vista de mes**—, con una banda de alertas y un detalle en modal): la sección `## La vista de calendario` de ese documento · [spec](docs/superpowers/specs/2026-11-04-agenda-vista-de-calendario-design.md) · [plan](docs/superpowers/plans/2026-11-04-agenda-vista-de-calendario.md); lo que no se deduce del código: **en un teléfono la semana dibuja un solo día** —el ancho no llega al servidor, así que se dibujan las dos grillas y CSS esconde una—, **lo que se acomoda en columnas son pedazos de un día y no eventos** (un evento que cruza la medianoche se parte), y **la banda nombra también los pendientes**, lo que obliga a traerlos siempre sea de cuando sea. **Lo primero, para quien despliegue: la sección «Lo que sólo se puede comprobar en la primera corrida real» de ese documento** —la migración **ya está aplicada** (al 04/11/2026 hay dos eventos en producción) y la pantalla se abrió en un navegador **sólo con eventos de ejemplo y sin sesión**: `/agenda` con una sesión real y la base de verdad no la abrió nadie—, y de las OT automáticas, que **`20261104161017_ot_fecha_fin.sql` va antes del código** (si no, el alta de una OT falla en el insert *después* de escribir la planilla) y que **la columna de gente disponible no dice nada de los días anteriores a la fecha desde la que cada persona figura en el padrón**: `mant_personal_taller` estaba vacía el 04/11/2026 y **el 14/11/2026 tiene 8 filas, las 8 con `desde` = 09/11/2026** (4 mecánicos, 3 electricistas, 1 lubricador), así que un día posterior al 09/11 ya cuenta y uno anterior —que es el caso habitual, porque la mayoría de las órdenes tienen la ejecución anterior al alta— sigue sin decir nada. Y que **subcuenta ausencias**: de los francos sin `fecha_descanso`, 200 son pendientes (correcto), 56 son viejos que ya pasaron y 2 se tomaron el 02/11 sin día, no se sabe por qué, no se leyó el flujo de francos, y no se tocó desde la Agenda. Tres cosas que no se deducen del código: **el SdG manda y Google es el espejo, pero avisa en vez de pisar** (a diferencia de Producción con su planilla), y **divergencia son sólo borrado y movido**: los RSVP quedan afuera porque con cinco invitados por OT serían el cambio más frecuente y eso termina con la gente apagando las notificaciones; **un evento borrado en Google vuelve con 200 y `status: "cancelled"` y no con 404**, y un `PATCH` sobre uno borrado contesta 200 y lo deja borrado —resucitarlo pide `PUT` con `status: "confirmed"`—, y **en un `PATCH` omitir `attendees` es «no los toques» y en un `PUT` es «no hay»**, la asimetría que casi borra los cinco invitados de una OT; y **`aviso` no es `google_pendiente`**: uno es «algo que mirar» y el otro «falta escribir», y mandar un borrado fallido a la segunda hacía que el cron recreara un evento que se quiso borrar. Además, un evento con `ot_id` no se edita desde la Agenda y un evento divergido deja de moverse solo hasta que el dueño destrabe. **Del 04/11/2026, cuatro más que valen para quien toque las OT automáticas:** **el evento nace sólo si la fecha no pasó, y no es una restricción arbitraria** —de 780 órdenes en 90 días, 574 (73,6 %) tienen la ejecución anterior al alta, y de las 151 cargadas en el SdG 121 ya la tenían pasada al cargarlas: sin el freno, nueve de cada diez eventos serían del pasado y cada uno invitaría a cinco personas a algo terminado—; **el apilado agrupa por especialidad (misma gente) y se topea a las 20:00**, porque sin tope la undécima llega a las 24:30, `instanteDe` la rechaza y la orden queda sin evento y sin aviso, y **`yaTomados` se sacó a propósito**: el bucle no corre en una transacción, la segunda orden ya ve a la primera y adelantarla la contaba dos veces (08:00 y 11:00 en vez de 08:00 y 09:30); **«gente disponible» cuenta por día y no por turno**, porque los grupos A y B no pasan nunca por 8–16 y por turno daría cero mecánicos —1.764 de 2.410 órdenes— para siempre; y **el `aviso` de un evento de OT tiene cuatro escritores, cada uno limpia sólo lo suyo y el del borrado fallido gana siempre** (el cuarto, el del cierre no creíble, sí es de esa lógica y por eso `limpiable` no lo exceptúa, pero tampoco pisa un borrado guardado), porque es el único registro de un evento que quedó vivo en cinco calendarios. También: **`fecha_fin` vacía es «duró un día»**, sin backfill, y **`RAZON_DEL_PLAN` es un código de sistema que no va como fila en `mant_razones_de_postergacion`**, porque Configuración la ofrecería como opción manual. **Y del 13/11/2026: el evento de una OT se escribe con `sendUpdates=none` y el que crea una persona con `all`** —lo decide `avisaALosInvitados()` por si la fila tiene `ot_id`—, porque en ocho días 30 eventos de OT habían mandado **120 invitaciones**, 30 a cada una de `gerencia@`, `produccion@` y `nicolaslenzetti@`. **No se sacó ningún invitado ni se dejó de crear el evento**: sigue apareciendo en los cinco calendarios, sólo que llega sin avisar — y lo que esto **no** apaga es el recordatorio propio del calendario el día del evento. El parámetro de las cuatro funciones de escritura de `lib/core/calendar.ts` es **obligatorio y sin valor por omisión** justamente para que el próximo camino de escritura no herede una de las dos sin elegirla, que es como habían quedado las cuatro en `all`. **Y del 24/11/2026: el evento de una OT cerrada *antes* de su inicio pasa al día del cierre** (la sección `## La OT que se cerró antes de empezar` de ese documento) · [spec](docs/superpowers/specs/2026-11-24-agenda-ot-cerrada-antes-de-empezar-design.md) · [plan](docs/superpowers/plans/2026-11-24-agenda-ot-cerrada-antes-de-empezar.md). Tres cosas que no se deducen del código: **la excepción es sólo para el cierre anterior al inicio** —una cerrada normal sigue sin tocarse, y 168 de 986 `REALIZADO` no tienen `fecha_cierre`—; **el día lo decide `laFechaQueMandaEnElEvento` y las dos puntas de `seguirALasOT` la usan**, porque mover el evento y contar el hueco del apilado contra días distintos no da error ni aviso; y **un cierre a más de 365 días no mueve nada sino que avisa**, porque separa un año mal tipeado de un cierre adelantado de verdad (la OT 953, «2016» por «2026», es el único caso de 73). Medido el 24/11/2026 con `npx tsx scripts/que-eventos-se-moverian.mts`: la primera corrida mueve **siete** eventos, pero **el número no es la señal** —seis son del ciclo de martillos y crece—: lo que distingue un bug es que toda orden listada tenga `fecha_cierre` anterior a su inicio, y el script lo imprime. **Y del 01/12/2026: la OT que dura varios días aparece todos los días de su ventana** (la sección `## La OT que dura varios días` de ese documento) · [spec](docs/superpowers/specs/2026-11-30-agenda-ot-con-ventana-design.md) · [plan](docs/superpowers/plans/2026-12-01-agenda-ot-con-ventana.md). Una OT con `fecha_fin` posterior a su inicio es **un solo evento que se repite** —una fila y una `RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=n`, sin domingos—, y la columna nueva `agenda_eventos.repite_hasta` guarda el último día en que aparece. **La migración `20261201083602_…` ya está aplicada**, comprobado contra producción el 17/12/2026 leyendo la columna. Lo que sigue queda escrito porque es lo que evita, y porque dice qué mirar si alguna vez falta en otra base: sin ella un `select` de `repite_hasta` da `42703` y ahora hay `select`s que la nombran, así que sin ella la sincronización OT→Agenda se detiene entera, **`/agenda` —que ven los catorce— muestra su cartel de error con cero eventos** (el `or` de `traerEventos` también da `42703`) y mandar una OT al calendario deja de funcionar: degrada seguro, no corrompe, pero no corre—. Cuatro cosas que no se deducen del código: **el hueco horario se elige mirando todos los días de la ventana y no el primero** (una repetición no cambia de hora según el día), en dos pasadas cuyo orden sale del `order("id")` —entre dos filas nuevas es arbitrario pero estable, y una asentada no se mueve—; **el recordatorio propio de Google se apaga sólo en los repetidos pero viaja siempre explícito en todo evento de OT**, porque `sendUpdates=none` no lo apaga y mandar sólo el `false` dejaría sin recordatorio para siempre a una OT que deja de repetirse; **dos riesgos asumidos y sin detectar**: borrar o arrastrar **una** ocurrencia en Google no lo ve el detector (compara contra el maestro de la serie) y `postergar` no mueve `fecha_fin`, así que posponer más allá del fin colapsa la ventana a un día, en silencio; y **lo único que no se puede probar sin escribir en los calendarios de producción es que Google conserve el primer día cuando cae domingo y el `BYDAY` lo excluye** —latente: ninguna abierta con ventana empieza en domingo; el plan B está en el spec—. Se ve sin esperar, y antes de aplicar la migración porque no lee la columna nueva, con `npx tsx scripts/que-eventos-se-repetirian.mts`: el 01/12/2026 lista **tres** (3071, 3081 y 3208) y **el número no es la señal**, lo es el invariante que imprime (abierta, `fecha_fin` posterior al inicio, ventana de 90 días o menos) — **la casilla que no es un buzón del Workspace** (04/12/2026): la sección `## La casilla que no es un buzón del Workspace` de ese documento · [spec](docs/superpowers/specs/2026-12-03-agenda-casilla-sin-buzon-design.md) · [plan](docs/superpowers/plans/2026-12-04-agenda-casilla-sin-buzon.md). **Lo primero, para quien despliegue: la migración `20261204090526_agenda_casillas_sin_buzon.sql` va antes del código** —sin ella el cuarto paso del cron falla con `42P01` en cada corrida y `/administracion/usuarios` no marca a nadie, aunque lo dice en vez de callar—. Un usuario activo cuya dirección no es casilla de Google dejaba `agenda/canales` en rojo para siempre: **1.381 corridas seguidas, 9,6 días**, mientras los otros 17 canales se abrían perfecto. Cuatro cosas que no se deducen del código: **fallan las tres fases y la que detecta rápido es `barrido`, no `canales`** —a quien se va de la empresa le queda el canal vivo, así que `canalesARenovar` no lo devuelve hasta 48 h antes de vencer, y un arreglo hecho sólo en `canales` tardaría días en verlo—; **el denominador del portón es el padrón entero y nunca lo que esa corrida consultó**, porque `canales` le pregunta a Google por **una sola** casilla en una corrida normal y «fallaron todas las que consulté» sería 1 de 1: el recurso quedaría verde con la credencial rota, que es el anti-objetivo producido por el mecanismo que existe para evitarlo; **`esCasillaQueNoExiste` reconoce una sola firma** y las otras tres —`unauthorized_client`, `Invalid JWT Signature` y `Invalid grant: account not found`— tienen que seguir poniendo el recurso en rojo, porque alcanzan a todas las casillas; y **lo que ninguna fase alcanzó a mirar no se borra de la tabla**, porque el borrado mira `conBuzon` —«alguien la vio andar»— y no «no apareció en `sinBuzon`». El aviso `agenda-casillas-sin-buzon` **no lleva a la Agenda sino a `/administracion/usuarios`**, que es donde se arregla, y la salida es desactivar y crear de nuevo porque el email no se edita. Las tres puertas del alta lo comprueban antes, y **el `PUT` que reactiva es el que más fácil se olvida**: el cuerpo no trae `email`, así que lo que dispara la comprobación es el estado resultante |
| Mensajería interna | **Transversal, no es un módulo** —no está en `MODULOS_ORDEN`—: vive en `app/api/mensajes`, `lib/mensajes`, `components/HiloDeMensajes.tsx` y la bandeja `app/(app)/mis-menciones`, y se monta con una línea en la pantalla de una OT, un requerimiento de compra, una condición insegura o una tarjeta de Tareas. [spec](docs/superpowers/specs/2026-11-11-mensajeria-interna-design.md) · la sección `### mensajes: tres rutas, cinco handlers, ningún módulo` de [docs/API.md](docs/API.md) · para la OT, la sección `### Y abajo hay otra caja de texto que no es esto` de [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md). Cinco cosas que no se deducen del código: **un hilo es el par `(entidad_tipo, entidad_id)` y no una tabla** —`entidad_id` no tiene foreign key, como el de `auditoria`, así que un registro borrado deja el hilo huérfano **a propósito**: el hilo se abre igual y dice «el registro ya no está», porque lo que se habló sobre algo no deja de haber pasado cuando ese algo se borra—; **el que avisa en el momento es el correo y no el push, a propósito y al revés que el resto del sistema** —medido antes de empezar: el push llega a **1 de 14** personas y el correo a **14 de 14**, que lo tienen cargado las catorce; **no es un quinto emisor instantáneo y no pasa por `avisarAQuienDecide()`**, que es la mitad que no cambió—; **y desde el 12/11/2026 una mención sin leer es además un aviso de la campana** (`mensajes-menciones-sin-leer` en `lib/home/avisos.ts`, contado por `contarMencionesSinLeer()`, que es la misma definición que la bandeja): lo pidió el usuario después de ver la mensajería andando, sabiendo que acá **la campana y el push del resumen salen de la misma función**, así que también sale por push. Su id está en **`ES_POR_PERSONA`** porque el número depende de quién mira y la foto diaria (`avisos_fotos`) es una sola para todo el sistema, y eso tiene una consecuencia que hay que saber: **sale en la campana enseguida y en el push de los lunes —que lleva totales— pero no en el diario**, que cuenta movimiento contra la foto. Hacerlo diario pediría una foto por persona. El aviso en el momento lo sigue dando el correo; **el hilo arranca plegado en una barra desde el 12/11/2026, y abrirlo —no cargarlo— es lo que marca las menciones propias como leídas**, así que el botón «Marcar como leído» de la bandeja pasó de ser el respaldo a ser el camino principal: sólo llegan con la conversación abierta las tres pantallas que le pasan `abiertoAlMontar` a `HiloDeMensajes` —el diálogo de «Mis pedidos», la ficha de una condición abierta por el `?condicion=` del correo y la de una tarjeta de Tareas abierta por el `?tarea=`, también cuando la tarjeta ya fue borrada—, y que lo pasen es un contrato que nada comprueba; **`ENTIDADES[tipo].puedeVerlo` tiene que espejar la policy de SELECT de la tabla destino**, que es un contrato entre dos archivos que nada comprueba —si la tabla afloja y esto no, el hilo queda más cerrado que el registro; al revés es un agujero, porque el correo lleva el texto del mensaje adentro—, y la policy de `mensajes` lleva su propio `case entidad_tipo` que hay que mantener en línea con él (hoy el `else true` cubre el requerimiento, que es la regla de la 018, y la tarjeta de Tareas, que la ven todos: ninguno de los dos es un hueco); y **las dos cadenas de `select()` que traen el autor llevan el FK explícito**, `autor:usuarios!mensajes_creado_por_fkey(...)`, porque `mensajes_menciones` crea un segundo camino de `mensajes` a `usuarios` y sin eso PostgREST contesta **300 PGRST201**. Esto último es lo único de la lista que **ningún test de este repo puede atrapar** —las rutas no tienen tests y el embebido lo resuelve PostgREST del otro lado del cable—, y ya pasó entero: el POST no embebe `usuarios`, así que alguien escribía, mencionaba, **el correo salía**, y después el hilo no se podía leer ni por el autor ni por el mencionado |
| Tareas entre áreas | **Transversal, no es un módulo** —no está en `MODULOS_ORDEN` y la ven los catorce, como la Agenda y la mensajería—: se entra por la pestaña «Tareas» de la Agenda y vive en `app/(app)/agenda/tareas`, `lib/tareas` y `app/api/tareas`. [docs/TAREAS.md](docs/TAREAS.md) · [spec](docs/superpowers/specs/2026-12-22-tareas-entre-areas-design.md) · [plan](docs/superpowers/plans/2026-12-22-tareas-entre-areas.md). **La migración `20261222195107_tareas_entre_areas.sql` va antes del código y se aplicó el 24/12/2026** —sin ella el tablero no lee y la campana calla en 0 sin error—. Ese día se comprobó contra la base lo que estaba deducido: los dos embebidos resuelven con los nombres de clave foránea que Postgres pone por defecto, el `order` sobre el alias embebido anda, y el `check` de `mensajes.entidad_tipo` **acepta `tarea` y sigue rechazando un tipo inventado** —las dos mitades, porque borrar la vieja sin reponerla habría dejado entrar cualquier cosa—. Lo que sigue sin probarse: **nada se abrió en un navegador**, el trigger de `creado_por` no se ejerció, y las policies se miraron con la clave de servicio y con la pública, **nunca con una sesión real**. Tres cosas que no se deducen del código: **no cuelga de `agenda_eventos`** —31 consultas en 15 archivos y un `check (fin > inicio)`: la primera que se olvide de excluirlas pone una tarea como reunión en cinco calendarios, en silencio—; **`area` es a quién se le pide y no sale del responsable**; y **`creado_por` no se reasigna** porque de él depende quién borra, así que una tarjeta cuyo autor fue borrado no la borra nadie desde la app |
| Inventario | los tres specs de `docs/superpowers/specs/2026-09-02-inventario-*` |
| Producción | [docs/PRODUCCION.md](docs/PRODUCCION.md) · [spec](docs/superpowers/specs/2026-09-07-produccion-design.md) — molinos desde el robot (29/10): la sección `## Los molinos` de ese documento · [spec](docs/superpowers/specs/2026-10-21-produccion-molinos-desde-el-robot-design.md) · [plan](docs/superpowers/plans/2026-10-29-produccion-molinos-desde-el-robot.md). Tres cosas que no se deducen del código: **"turno" ahí son los cuatro cortes del contador del robot** (20→00, 00→04, 04→12, 12→20) y no los dos del parte de fábrica —los mismos números de reloj, otra medición: piedra que entra al molino contra producto terminado, y no se suman—; **un día sin filas es planta cerrada, pero un turno en cero dentro de un día con filas es una parada a explicar** (Filler 1 dice lo primero con la ausencia y Filler 2 con ceros); y **la racha de turnos faltantes se corta en el día no operativo y no lo atraviesa** —atravesarlo baja la utilización de Filler 1 de 85,3 % a 82,0 %—. Y la etiqueta `MATERIAL` del robot no se guarda: está mal en el 11,3 % de las toneladas |
| Despacho | [docs/DESPACHO.md](docs/DESPACHO.md) · [spec](docs/superpowers/specs/2026-09-08-despacho-ordenes-de-carga-design.md) |
| Calidad | envases: [docs/CALIDAD-ENVASES.md](docs/CALIDAD-ENVASES.md) · [spec](docs/superpowers/specs/2026-09-15-produccion-envases-design.md) · [plan](docs/superpowers/plans/2026-09-15-produccion-envases.md) — carbonilla: [docs/CALIDAD.md](docs/CALIDAD.md) · [spec](docs/superpowers/specs/2026-09-16-calidad-stock-de-carbonilla-design.md) · [plan](docs/superpowers/plans/2026-09-16-calidad-stock-de-carbonilla.md) · la planilla manda (13/10): [spec](docs/superpowers/specs/2026-10-13-calidad-la-planilla-manda-design.md) · [plan](docs/superpowers/plans/2026-10-13-calidad-la-planilla-manda.md) — ensayos: [docs/CALIDAD-ENSAYOS.md](docs/CALIDAD-ENSAYOS.md) · [spec](docs/superpowers/specs/2026-10-06-calidad-ensayos-design.md) · [plan](docs/superpowers/plans/2026-10-06-calidad-ensayos.md) — histórico: [docs/CALIDAD-HISTORICO.md](docs/CALIDAD-HISTORICO.md) · [spec](docs/superpowers/specs/2026-10-29-calidad-historico-de-determinaciones-design.md) · [plan](docs/superpowers/plans/2026-10-29-calidad-historico-de-determinaciones.md). Lo que no se deduce del código: **el valor no está transformado** —`escala` es la lectura del sistema y no una propiedad del número—, y la aritmética que parece validarla alcanza a 27 de 362 filas — la curva de una muestra (05/11): la sección `## La curva de una muestra, y lo que no dice` de [docs/CALIDAD-ENSAYOS.md](docs/CALIDAD-ENSAYOS.md) · [spec](docs/superpowers/specs/2026-11-05-calidad-curva-granulometrica-design.md) · [plan](docs/superpowers/plans/2026-11-05-calidad-curva-granulometrica.md). Dos riesgos asumidos que no se deducen del código: **apagar un tamiz no hace lo mismo en los dos gráficos** —en retenido saca el valor, en acumulado esconde el punto pero lo deja sumado en todos los de su derecha, y recalcular daría un número que nadie midió— y **el eje son las mallas que midió la muestra, sin aviso de las que el producto declara y faltan** (19 de 79 muestras midieron un juego distinto; la #325 está medida en 13 y declarada por ningún producto), al revés de `acumuladosDelListado()`. Tampoco dibuja los límites: hay 2 cargados en todo el sistema. **El pasante y el Excel de la curva (11/11)**: [spec](docs/superpowers/specs/2026-11-11-calidad-curva-pasante-y-excel-design.md) · [plan](docs/superpowers/plans/2026-11-11-calidad-curva-pasante-y-excel.md), y la sección `### El pasante y el Excel de la curva` del documento de Ensayos. Dos riesgos asumidos, además de los dos de arriba: **el Excel lleva una foto y no un gráfico vivo** —`exceljs` no tiene API de gráficos— y se abre con Excel de escritorio, porque **Sheets puede descartar las imágenes flotantes al importar**: el día que se use ahí, comprobarlo antes de prometer que el gráfico llega; y **el servidor no puede saber si el PNG es el de esa muestra** —los números salen de la base, lo falseable es sólo el dibujo—. Dos más que no se deducen: el pasante es `100 − acumulado` y **puede dar negativo sin recortarse**, y recharts no dibuja sin DOM (el servidor devuelve un `div` vacío de 127 caracteres), por eso el PNG se saca en el navegador con `html2canvas`, **con el fondo en `style` y no en clases** o sale transparente y en Excel se ve negro. **Comparar varias muestras (19/11)**: la sección `### Comparar varias muestras` del documento de Ensayos · [spec](docs/superpowers/specs/2026-11-19-calidad-curva-comparar-muestras-design.md) · [plan](docs/superpowers/plans/2026-11-19-calidad-curva-comparar-muestras.md). Varias muestras superpuestas, que pueden ser de productos distintos. Dos cosas que no se deducen del código, y las dos salen del mismo hecho medido —**4 de los 8 productos con granulometría tienen muestras que midieron juegos de mallas distintos**, y Filler 1 tiene tres entre sus 21—: **el eje es la unión y la malla que una muestra no midió queda en `null`, a propósito** —interpolar dibujaría un punto que nadie tamizó, poner cero afirmaría que no quedó nada retenido y haría *bajar* el acumulado, y cortar a la intersección perdería `#20` y `#325`, los extremos donde se ve si el material se fue a grueso o a fino—, lo que del lado de recharts es **`connectNulls={false}`**, la única línea que sostiene la decisión entera; y **el Excel pasó a formato largo —una fila por par (muestra, malla)— porque el ancho mentiría**: una malla que esa muestra no midió sería una celda vacía al lado de números reales, y en una planilla una celda vacía se lee como cero. Además, **el hueco se nombra debajo de los gráficos**, lo que da vuelta a medias la regla del 05/11 de no avisar de las mallas que faltan: allá faltaba contra lo que *declara el producto*, un dato que la pantalla ni recibe; acá la malla está en el eje porque la midió otra muestra del mismo gráfico. Y `?muestra=` sigue andando además de `?muestras=`, pero **`?producto=` dio vuelta su precedencia** —antes mandaba el producto de la muestra; con varias, y de productos distintos, no hay uno que pueda mandar—. Dos más que costaron una revisión: **seis colores no se separan en una fotocopia y lo que separa es el trazo** —la primera paleta tenía el verde y el naranja con un contraste de luminancia de 1,004, el mismo gris exacto, y no se arregla eligiendo mejor: una línea tiene que verse contra el blanco, lo que la topea en 0,37 de luminancia, y seis valores en esa banda no pasan de ~1,2 entre sí—; y **una muestra elegida sin granulometría tiene que decirlo**, porque el listado del producto trae también las cargadas sólo con humedad o peso volumétrico, y sin el aviso el encabezado del Excel promete N muestras y la tabla entrega menos sin explicar la diferencia. **La imagen y el fin del tope (25/11)**: las secciones `### Bajar un gráfico como imagen` y `### Comparar ya no tiene tope` del documento de Ensayos · [spec](docs/superpowers/specs/2026-11-25-calidad-curva-imagen-y-sin-tope-design.md). Cada gráfico se baja como PNG por su cuenta —es el mismo `fotoDe()` del Excel cortado un paso antes, así que la imagen del correo y la del informe no pueden dejar de ser la misma—, y **conviene bajarla desde la vista ampliada**: el `scale: 4` sube la densidad pero no desenvuelve un rótulo que la grilla corta en 26 caracteres. Y bajar desde el modal **necesita un `onclone`**: `html2canvas` respeta el `overflow` de los ancestros, el cuerpo del `Modal` es `overflow-y-auto` con `max-h-full`, y sin soltar ese recorte **en el clon** la foto sale cortada por abajo —justo donde está la leyenda— sin que nada avise. Cinco cosas que no se deducen del código: **el tope de seis era un error de conteo y no la medición** —la paleta sigue sin separar seis grises, pero color y trazo son **dos ejes** y se indexaban los dos con `i % 6`, así que la séptima repetía el par de la primera; con `TRAZOS[(i + floor(i / 6)) % 6]` salen **36 pares** y las primeras seis quedan idénticas a como estaban—; **el techo que queda es técnico**, `MUESTRAS_QUE_SE_ACEPTAN` = 200, lo que entra en un `.in()`, y **tiene que serlo porque esto crece rápido** (del 19 al 25/11 las muestras con granulometría pasaron de 106 a 135, los productos que tienen alguna de 8 a 11 y el más cargado de 23 a 28: un tope de 40 se alcanza en dos semanas); **un id mal formado pasó a ser peligroso** —con un solo `.in()`, Postgres rechaza la consulta entera con `22P02` y no vuelve ninguna, así que un enlace al que el chat le truncó el último id abre la pantalla vacía en silencio; `leerMuestrasPedidas` tira lo que no tiene forma de UUID—; **leer 200 muestras de a una serían 400 consultas**, por eso `traerMuestrasConRetenidos` —dos consultas, con los retenidos por `traerTodo()` porque 200 muestras dan entre 980 y 1.600 renglones y PostgREST corta en 1.000 sin avisar, y con `muestra_id` antes que `malla` en el `order` para que paginar no repita ni saltee—; y **la leyenda dejó de ser la de recharts**, que se dibuja adentro de un `LineChart` de alto fijo y con ocho entradas se come el dibujo: hoy es markup propio en `LeyendaDeLaCurva.tsx`, **debajo del gráfico pero dentro del panel** para seguir entrando en la foto, **en un archivo que no importa recharts** (importarla desde `GraficosDeLaCurva.tsx` traería los ~350 KB que el `dynamic` evita), y con el trazo en la muestra y en el chip, porque sin tope dos muestras pueden compartir color y un punto las haría ver iguales justo donde se elige cuál sacar. **Y elegir varias de una, con casillas (25/11)**: la sección `### Elegir varias de una, con casillas` del documento de Ensayos. El selector de muestras pasó de un `Select` de un valor a un `MultiSelect` con un botón «Comparar», que es lo que el fin del tope volvió necesario el mismo día —sin tope, comparar 28 muestras eran 28 vueltas al servidor—. Cuatro cosas que no se deducen del código: **lo tildado es estado local y por eso hay un botón**, porque `MultiSelect` avisa en cada tilde —gratis en un listado, que filtra en el cliente, y acá un `router.push` con sus dos consultas por tilde; y como `elegidas` baja del servidor, los tildes que salen mientras una navegación está en vuelo parten del conjunto viejo y se pisan entre ellos—, de donde sale también la `key` que lo remonta en cada navegación; **muestra el producto entero con las ya elegidas tildadas** y no «lo que falta», lo que resuelve solo que el «(n de m)» de la etiqueta se numere contra la lista entera; **aplicar no toca lo que el selector no ve** —lo elegido cruza productos y el selector muestra uno, así que destildar todo deja las de los otros donde estaban, y para sacar una de otro producto está la × de su chip—; y **lo que ya estaba no se mueve, y lo que entra va en el orden del producto**, porque el orden decide el color y el trazo (`parDeLaSerie`) y ordenar por los tildes haría que dos personas que eligen lo mismo vean gráficos distintos. Lo prueba `laEleccionQueQueda` en `lib/calidad/ensayos/eleccionDeMuestras.ts`. **Y comparar productos distintos, los del mismo juego de tamices (26/11)**: la sección `### Comparar productos distintos, los del mismo juego de tamices` del documento de Ensayos · [spec](docs/superpowers/specs/2026-11-26-calidad-curva-comparar-productos-del-mismo-juego-design.md). Lo primero: **cruzar productos ya se podía** desde el 19/11 y la bajada de la pantalla lo decía; lo que faltaba era cómo encontrar con cuál. Hoy el selector lleva una casilla que suma las muestras de los otros productos del mismo juego —para Arena Chocolata, 34 de 4 productos, Arena caliza LN entre ellos—. Cuatro cosas que no se deducen del código: **el grupo sale del juego DECLARADO y no del medido** —los 12 productos que declaran algo caen en **dos** juegos y lo medido se abre en **cinco**, y Filler 1 solo midió tres, así que por lo medido estaría en tres grupos a la vez; lo que se pierde ya lo resuelve el eje-unión, que deja en `null` la malla que esa muestra no midió y nombra el hueco—; **el juego vacío no empareja con nadie** (11 de 23 productos no declaran mallas, y juntarlos sería emparejarlos por no haber dicho nada); **la casilla arranca prendida si lo elegido ya cruza el grupo y no vive en la URL**, porque lo que se comparte es qué muestras se comparan y no cómo se llegó a elegirlas; y **prender la casilla no es tildar** (`losTildesQueSiguen`): lo que ya se veía conserva lo que la persona decidió y lo que aparece recién arranca de lo elegido. Además **`delSelector` pasó a traer el grupo entero**, así que su largo ya no es cuántas muestras tiene el producto elegido. Qué ofrecería la pantalla se ve sin abrirla con `npx tsx scripts/que-ofrece-el-selector-de-la-curva.mts`. **Y Alimentación F1 y F2 (03/12/2026)**: la sección `## Alimentación F1 y F2` del documento de Ensayos · [spec](docs/superpowers/specs/2026-12-02-calidad-alimentacion-f1-y-f2-design.md) · [plan](docs/superpowers/plans/2026-12-03-calidad-alimentacion-f1-y-f2.md). La granulometría de lo que **entra** a los molinos, en `/calidad/ensayos/alimentacion` — y ahí **Filler 1 y Filler 2 son molinos y no finuras**, que es la misma ambigüedad que ya obligó a `nombreDelMolino()` a no decir nunca «Filler 1» pelado. **Lo primero, para quien lo retome: no está en uso.** La migración `20261203103109` **sí está aplicada** —comprobado contra el catálogo el 04/12/2026: las dos tablas contestan 200 con **0 filas**— pero `scripts/importar-alimentacion.mts` **nunca se corrió**, así que los 29 ensayos existen **sólo en la planilla**; lo que impide que una carga los borre no es el procedimiento sino el freno, que se niega a redibujar cuando la planilla tiene una fecha que el sistema no tiene. Seis cosas que no se deducen del código: **los seis números que mira gerencia vigilan menos de lo que parece** —la arena sale como complemento a cien, así que sólo controlan de verdad piedra y binder y un error en los siete tamices finos no los mueve, y por eso el control de la importación compara los 348 retenidos y no los seis—; **la planilla tiene una fórmula mal arrastrada y el número del sistema es el correcto**, reproducido por dos agentes leyendo las fórmulas: las doce celdas `G7:G18` (13/07/2026, Filler 1) dividen por `$D$5`, la muestra inicial de la fecha anterior, y corren los cuatro tamices de piedra 0,0012 + 0,0020 + 0,0016 + 0,0022 = 0,0070, que es exactamente el residuo que no cerraba; **un bloque sin ninguna fecha deja las DOS pestañas sin poder redibujarse** —`leerElLayout` no lo distingue de una planilla recalculando y tiene que no distinguirlo, que es el 13/10/2026—, y la pantalla tardó cuatro rondas en dejar de recomendar justo esa acción: hoy lo sostienen dos invariantes probadas sobre **59.136 estados**, que el consejo «sacarlos de la planilla» sólo sale cuando sacarlos deja a los dos bloques con al menos una fecha, y que **el redibujo del propio sistema no puede producir un bloque sin fechas**; **el orden de los dos frenos en `escribir.ts` es portante y el comentario de su encabezado lo justifica por un motivo que ya no lo sostiene**, así que invita a un reordenamiento «seguro» que reintroduce un bug ya arreglado —anotado y sin tocar—; **vacío y cero son distintos y hoy las diez celdas vacías caen todas en Arena**, igual que el pasante, así que no mueven ningún número — el día que aparezca un vacío en los cinco gruesos sí lo movería, en silencio; y **nada del layout se escribe en código**, porque la versión con los anchos a mano siguió informando catorce y trece ensayos **sin un error y sin un hueco** cuando la planilla creció dos columnas: en seis días se vencieron el mapa de columnas del spec, los anchos, el conteo y los seis números. Dos más para el despliegue: **borrar un ensayo es irreversible en los gramos** —la fila de `auditoria` guarda `muestra_inicial_g` y no los doce retenidos—, y **la política del tamiz sin pesar es una decisión del usuario sin tomar**: la planilla lo cuenta como 0 % y el SdG lo deja afuera del promedio, de donde el `#12` de Filler 2 da 9,02 contra 8,38. Y son **cuatro** los ensayos cuyo retenido no cierra, no los tres que lista el spec: el del 08/07 de Filler 1 queda afuera de su propia tabla con 11,13 % de pasante — no conformidades (24/12): [docs/CALIDAD-NO-CONFORMIDADES.md](docs/CALIDAD-NO-CONFORMIDADES.md) · [spec](docs/superpowers/specs/2026-12-24-calidad-no-conformidades-design.md) · [plan](docs/superpowers/plans/2026-12-24-calidad-no-conformidades.md). **Lo primero, para quien lo retome: la migración `20261224094556` no está aplicada y ninguna pantalla se abrió en un navegador** —la sección «Lo que sólo se puede comprobar en la primera corrida real» de ese documento—. Cuatro cosas que no se deducen del código: **una no conformidad es superar un límite, siempre** —el desvío estándar es dispersión, lo tienen las 240 muestras y no las hace no conformes—, y de ahí que **sin límite cargado no haya fuera de límite por alto que sea el número**, que hoy es el caso normal: **9 límites sobre 93 pares** (producto, determinación) con dato. Por eso el listado dice **dos** números y no uno —cuántas abiertas y cuántos productos no tienen ninguno—: un registro vacío se lee siempre como «salió todo bien» cuando puede querer decir «no hay contra qué medir». **Una muestra es UNA no conformidad aunque se vayan tres tamices**, y lo sostiene un `unique` sobre `muestra_id` que es **común y no parcial** a propósito, porque es el destino del `ON CONFLICT` del upsert que la abre sola —la trampa #2 del README de migraciones, que ya mordió dos veces—. **Los tres campos de la queja —cliente, remito, fecha de carga— son texto suelto y no enlaces**, porque Despacho **dejó de cargarse el 01/10/2026** (402 órdenes en septiembre, 1 en octubre, 0 desde entonces) y los ensayos arrancan el 07/10, o sea **cero días en común**; el remito está cargado en **1 de 1.998** órdenes y `cliente_raw` tiene **487 formas** para alrededor de cien clientes. Si Despacho se vuelve a cargar —decisión del usuario, pendiente—, el cruce por remito pasa a ser posible. Y **el cruce que sí existe abre ±3 días y no el día exacto**, porque los cuatro productos que se ensayan seguido tienen muestra en el **55 % a 68 %** de los días, con huecos de hasta 11: con el día exacto **una de cada tres quejas no encuentra nada**, y «no hay muestra ese día» se lee como «no se ensayó». Dos de diseño que conviene saber antes de tocarlo: **no hay backfill** —cuando se carguen los límites que faltan, muestras ya cargadas van a pasar a estar fuera de límite, y crearles la fila de golpe metería decenas de no conformidades abiertas que nadie miró, así que el listado las muestra y alguien las abre de a una—, y **el SdG no avisa nada de esto**, porque de las tres condiciones de `lib/core/avisoAlInstante.ts` fallan dos (no hay lista de responsables de una no conformidad, y nada se frena hasta que alguien decida); lo que hay es un botón de compartir por correo que muestra el texto tal cual va a salir. **Cerrar no se audita y reabrir sí**, por la misma línea que Seguridad e Higiene: cerrar escribe tres datos nuevos y se deshace, reabrir borra `cerrada_el` y `cerrada_por`, que no están en ningún otro lado |
| Facturación | [docs/FACTURACION.md](docs/FACTURACION.md) · [spec](docs/superpowers/specs/2026-09-04-facturacion-proveedores-odoo-design.md) |
| Seguridad e Higiene | [spec](docs/superpowers/specs/2026-10-29-seguridad-e-higiene-design.md) · [plan](docs/superpowers/plans/2026-10-29-seguridad-e-higiene.md) — vive en `app/(app)/seguridad-higiene`, `lib/seguridadHigiene` y `app/api/seguridad-higiene` |
| Ventas — CRM | [docs/VENTAS-CRM.md](docs/VENTAS-CRM.md) · [spec](docs/superpowers/specs/2026-11-12-ventas-crm-design.md) — vive en `app/(app)/ventas`, `lib/ventas` y `app/api/ventas`. **Lo primero, para quien lo retome: las dos migraciones ya están aplicadas —comprobado contra producción el 30/11/2026 leyendo las cinco tablas, las cinco con 0 filas— y ninguna pantalla se abrió en un navegador** (la sección «Lo que falta antes de usarlo» de ese documento). Este renglón decía que no estaban aplicadas, nueve días después de que el documento del módulo anotara que sí: si los dos discrepan, se le pregunta a la base. Cinco cosas que no se deducen del código: **el cliente no es el `res.partner` de Odoo y no se importa** —el CRM tiene además los prospectos, que no están allá; el enlace vive en `ventas_clientes_odoo`, lo hace una persona y por eso la ficha **todavía no muestra las cargas de Despacho**, que sólo se podrían cruzar contra `cliente_raw`, texto libre del remito—; **la probabilidad, «si está abierta» y «hace cuánto que no se toca a un cliente» no son columnas** y guardarlas permitiría una oportunidad «Ganada» con probabilidad 30, pero **`estado` sí lo es** porque prospecto/activo/inactivo es un juicio de quien vende y no un derivado; **los cortes del semáforo (30 y 60 días) y las probabilidades (10/25/50/75) son supuestos sin medir** —no hay histórico todavía—, y por eso el embudo muestra siempre el monto sin ponderar al lado y **el módulo no manda ningún aviso ni push**; **el monto no se convierte nunca** y el embudo suma por moneda; y **de una oportunidad cerrada no se vuelve**, porque `cerrada_el` ya alimentó el informe del mes. **Borrar un cliente se audita** con el verbo `borrar` y el registro va antes del borrado: se lleva en cascada sus contactos, sus oportunidades y todo su historial, y a diferencia del cuaderno de un contratista **acá no hay archivo de origen en ningún bucket** |
| Trituración | [spec](docs/superpowers/specs/2026-09-18-trituracion-design.md) — vive en `app/(app)/trituracion`, `lib/trituracion` y `app/api/trituracion`; los docstrings de `lib/trituracion/` (`horas.ts`, `informe.ts`, `informeMensual.ts`) llevan las fórmulas y lo medido contra la planilla real. **El spec está desactualizado en un punto y leerlo como vigente es peor que no tenerlo:** dice `unique(planta_id, fecha)` y «el parte es por día y planta, no por turno», y la migración `20260921094643` lo pasó a `unique(planta_id, fecha, orden)`, o sea que **hay varios turnos por día**; cuando discrepan manda el código. Además dice que el cruce con Cantera es por origen y el código lo hace por el destino de la pesada («PT n»): `yacimientoDelOrigen` no la llama nadie. Una consecuencia del cambio de la migración que no se deduce de la pantalla: la planilla sigue teniendo **una sola fila por día**, así que un segundo turno pisa la del primero y borrar un turno no toca la planilla (el subtítulo de Partes dice lo contrario) |
| Los `(i)` del sistema | [docs/INFOTIPS.md](docs/INFOTIPS.md) — **el registro de los íconos de información `(i)`** (`components/InfoTip.tsx`): dónde hay uno, qué dice cada uno y **qué lo respalda, con archivo y línea**, por módulo y por pantalla transversal, más las catorce acciones que no se deshacen. Dos secciones al final son lo accionable: **«Lo que este trabajo encontró y no tocó»** (un bug, seis pantallas que afirman algo que el sistema no hace y tres hallazgos más, cada uno con su línea) y **«Los huecos, juntos»**: **los números que la pantalla muestra y que nadie supo explicar**, ordenados por módulo, que sólo puede contestar quien conozca la planta. **Para qué sirve a futuro:** antes de escribir un `(i)` nuevo, ahí está la vara —una frase se escribe sólo si una línea de código o de documento la respalda; si no, se anota el hueco, no se inventa— y están los textos que ya existen, para no decir dos veces lo mismo ni contradecirse. Cuando cambia lo que una pantalla hace, se corrige su fila |
| Permisos por sección | [spec](docs/superpowers/specs/2026-12-17-permisos-por-seccion-design.md) · [plan](docs/superpowers/plans/2026-12-17-permisos-por-seccion.md). Un permiso de `lectura` en `usuario_modulos` se puede limitar a secciones de un módulo (`secciones text[]`, null = el módulo entero); hoy hay diez: Inventario → Stock, Compras (tablero, requerimientos, comparativas, consultas, proveedores, ubicaciones), Mantenimiento (todas sus pestañas menos Asignación RR.HH y Configuración), Producción (todas menos Tablero y Renglones del parte), Calidad (trece: todas menos Tablero, Cargar muestra y los catálogos de administradores), Despacho (Movimientos diarios, Órdenes de carga y Recepción de material), Cantera (Registros, Acarreo, Destape, Cubicación e Informe mensual), Trituración (Partes e Informe mensual), Taller Vial (todas menos Tablero) y Ventas (todas menos Tablero). Cinco cosas que no se deducen del código: **un permiso con `secciones` está cerrado por defecto** —`nivelEnModulo()` devuelve null y `tiene_acceso_inventario()` lo excluye; sólo `tiene_seccion('inventario','stock')` reabre `inventario_articulos`—; **todo `select` de `usuario_modulos` que alimente permisos tiene que traer `secciones`**, y si no la trae el usuario limitado recibe el módulo entero sin que nada avise: `lib/core/permisosConSecciones.test.ts` revisa los selects literales pero **es ciego a los embeds** (`usuario_modulos(…)`), a `.from(variable)` y a los selects sin `nivel`; **agregar una sección a otro módulo** es una entrada en `SECCIONES` (`lib/core/access.ts`), `seccion` en su ítem del menú, una guarda en su página y su ruta, y una migración de RLS para sus tablas; **volver a guardar un usuario conserva las secciones** —el `PUT` las exige y omitirlas ensancha el permiso—; y **el limitado igual puede crear un requerimiento** desde `/mis-pedidos` o la ruta de requerimientos, abiertas a todo usuario activo desde la 018: **queda abierto a propósito**, decidido por el usuario el 18/12/2026 —el corte es sobre la información que no deben ver, y pedir un material no la muestra—. **La base común (19/12/2026)** —[spec](docs/superpowers/specs/2026-12-19-permisos-por-seccion-en-todos-los-modulos-design.md) · [plan](docs/superpowers/plans/2026-12-19-permisos-por-seccion-base-comun.md)—: **el portón vive en el proxy** (`lib/supabase/porton.ts` + `decidirPorton()` de `lib/core/access.ts`) y no en cada módulo, decide sobre la ruta **decodificada** y **si no la puede decodificar, cierra** (un `/%69nventario` se lo saltaba); un error de la base redirige a `/` en una página y da 503 en una API. **Un módulo entra al catálogo por su propio plan**, con la receta del final del plan de la base (relevamiento → migración, que la corre el usuario → código → catálogo → punta a punta). Y **una pestaña nueva de un módulo con catálogo no pasa `nav.test.ts` hasta que se declare con `seccion` o `sinSeccion`**: lo obliga el test, no la memoria. **Compras (21/12/2026)** —[relevamiento](docs/superpowers/specs/2026-12-21-permisos-por-seccion-compras-relevamiento.md)—: **sus secciones son sólo de pantallas y no tiene migración**, por decisión del usuario: los datos de Compras son `using (true)` y no hay nada que cerrar en la base. `APIS_ABIERTAS` es exacta —lo que un limitado necesita para «Mis pedidos»— y las APIs de escritura no se listan porque piden edición. **Un limitado no aprueba, no elige en la comparativa, no contesta consultas y no ve el hilo de mensajes ni la orden en Odoo** de un pedido. **Y eso se cumple en pantallas y APIs, no en la base**: un aprobador limitado podría escribir `compras_requerimientos` directo por PostgREST, porque la policy de update `compras_req_update` (018) deja actualizar a cualquiera de `compras_aprobadores`. «Un limitado no aprueba» no está en RLS. Dos huecos conocidos que siguen: **el hilo de un pedido igual se lee y se escribe desde `/mis-pedidos?pedido=<id>`**, como para cualquiera con sesión, porque esconderlo es sólo del detalle; y **el push al instante (`lib/core/avisoAlInstante.ts`) todavía le llega a un limitado que esté en `compras_aprobadores`, `os_aprobadores` o `compras_consultados`**, con algo que ya no puede decidir. Ante un error leyendo sus permisos, un usuario se toma como limitado: no aprueba por la lista **Mantenimiento (24/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-24-permisos-por-seccion-mantenimiento.md)—: **cierra en la base y no reabre tablas**: la migración `20261224094442`, **que la corre el usuario antes de desplegar el catálogo**, hace que `mant_nivel()` y `tiene_acceso_mantenimiento()` signifiquen «módulo entero»; la única reapertura son las fotos del cuaderno, que se firman desde el navegador. El porqué: `ordenes_trabajo` la necesitan nueve secciones y RLS no recorta columnas, así que dar MTBF habría dado las OT enteras. Por eso para el limitado **lee el servidor, con `lecturaDeMantenimiento()`** (`lib/mantenimiento/auth.ts`): admin sólo después de comprobar la sección, sólo para tablas de Mantenimiento, y el recorte dentro de la pantalla lo hace el código. Lo que se rompe callado: **una página o un GET nuevo de una sección que lea con el cliente de sesión le sale vacío al limitado sin ningún error**. Un limitado no escribe nada del módulo (sí puede dar un aviso y pedir un material desde las pantallas transversales, como cualquiera), no registra ejecuciones, no aprueba órdenes de servicio, no ve el hilo de una OT ni los costos en la ficha de un equipo y no aparece como asignable. **Facturación se salteó**: tiene una sola pestaña real, así que no hay qué separar; se agrega si aparece una segunda. **Producción (24/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-24-permisos-por-seccion-produccion.md)—: igual que Mantenimiento, **cierra en la base y no reabre tablas**: la migración `20261224103559`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_produccion()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeProduccion()` (`lib/produccion/auth.ts`). El porqué: «El día» y «Resúmenes» leen las mismas tablas, así que dar una habría dado la otra por PostgREST. La misma función cierra `rrhh_turnos_semana`, así que **un limitado de Producción no entra a «Turnos de la semana»** (salvo que tenga RRHH). Y **`salvo` existe porque las rutas de molinos se anidan**: `/produccion/molinos/mes` y `/sin-explicar` cuelgan de `/produccion/molinos` y son de otra sección; sin él, dar «Molinos» daba las tres. **Una pestaña nueva debajo de la ruta de otra tiene que entrar en el `salvo` de ésa**, y en Producción ningún test lo avisa. **Calidad (24/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-24-permisos-por-seccion-calidad.md)—: igual que Producción, **cierra en la base y no reabre tablas**: la migración `20261224110204`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_calidad()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeCalidad()` (`lib/calidad/auth.ts`). El porqué: las pestañas comparten las tablas `calidad_movimientos` y `calidad_ensayos_*`. **«Traer de la planilla» en Envases se le esconde al limitado** y la ruta le contesta 403, aunque la Lectura entera sí la dispara: reescribe las tablas de todo Envases. La fecha de la última lectura se sigue viendo. **«Histórico» busca también en las muestras de Ensayos**, así que darlo las muestra. Acá el `salvo` de `/calidad/ensayos` y `/calidad/envases` **sí lo vigila un test**, que lee las carpetas del disco (`access.test.ts`). **Despacho (26/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-26-permisos-por-seccion-despacho.md)—: igual que Calidad, **cierra en la base y no reabre tablas**: la migración `20261226124808`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_despacho()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeDespacho()` (`lib/despacho/auth.ts`). El porqué: «Movimientos diarios» y «Órdenes de carga» leen la misma tabla, `despacho_ordenes_carga`. **La orden de compra de una recepción se le cierra al limitado** —no ve «Ver orden» ni «Descargar» y la ruta le contesta 403— porque trae precios, que ninguna pantalla de Despacho muestra; el recibo de entrega no los lleva y lo baja quien tiene «Recepción de material». Esa sección abre por prefijo todo `/api/despacho/recepciones`, así que **una ruta nueva de ahí que un limitado no deba ver tiene que rechazarlo ella**, con `tieneDespachoEntero()`: ningún test lo avisa. **Cantera (29/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-29-permisos-por-seccion-cantera.md)—: igual que Despacho, **cierra en la base y no reabre tablas**: la migración `20261229164828`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_cantera()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeCantera()` (`lib/cantera/auth.ts`). El porqué: `cantera_voladuras` y `cantera_pesadas` las leen tres y cuatro pestañas. **El valor hora de los operarios se lee siempre con la sesión**: `traerOperariosDeCantera()` lo trae de RRHH para Destape, y con el cliente admin le mandaría los sueldos al navegador; lo vigila `lib/cantera/clienteDeLasPaginas.test.ts`, que mira con qué cliente lee cada una de las siete páginas. **Las pestañas muestran plata y se dan como son**, menos Cubicación, que no tiene importes. Pero lo que la pantalla no muestra tampoco viaja: `lib/cantera/recortes.ts` le saca al limitado las facturas, los insumos que la voladura no usó y las tarifas que Destape no usa. **Un limitado que esté en `cantera_finanzas` no concilia** en pantallas ni APIs; en la base esa lista le sigue alcanzando, como a cualquiera que esté en ella sin tener el módulo. Y no ve «Actualizar» en Acarreo (la fecha de la última lectura sí) ni «Generar en Google Docs» en el informe: uno reescribe las pesadas y el otro crea o pisa un archivo en Drive. **Trituración (30/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-30-permisos-por-seccion-trituracion.md)—: igual que Cantera, **cierra en la base y no reabre tablas**: la migración `20261230003445`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_trituracion()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeTrituracion()` (`lib/trituracion/auth.ts`). El porqué: las dos pestañas leen la misma tabla, `trituracion_partes`. **Lo que «Partes» cruza con Cantera se lee siempre con la sesión**: con el cliente admin, un limitado vería el acarreo y los fleteros sin tener ese módulo; lo vigila `lib/trituracion/clienteDeLasPaginas.test.ts`. A un limitado de «Partes» no le viajan las observaciones, los motivos, quién cargó el parte ni los operarios que no aparecen en los del mes (`lib/trituracion/recortes.ts`). **El Excel del informe no es el mismo para los dos**: el limitado baja sólo la hoja «Informe», con valores en vez de fórmulas, porque la hoja «Partes» trae cada turno. **Taller Vial (30/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-30-permisos-por-seccion-taller-vial.md)—: igual que Trituración, **cierra en la base y no reabre tablas**: la migración `20261230003835`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_taller_vial()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeTallerVial()` (`lib/tallerVial/auth.ts`). El porqué: `taller_vial_cargas` la leen Cargas, Services y el informe. **Los repuestos de un trabajo se comprueban por el id y no por la url**: `GET /api/taller-vial/repuestos` es la misma para Services y Reparaciones, el portón la deja pasar con cualquiera de las dos, y la ruta contesta 403 si el id es de la otra. **El artículo del repuesto se lee siempre con la sesión**, porque es de Inventario: sin ese módulo el limitado ve el renglón y la cantidad, sin código ni descripción. Quien no está limitado sigue sin guarda en esa ruta, y decide RLS. Lo que no se dibuja no viaja (`lib/tallerVial/recortes.ts`: quién cargó cada cosa, el estado del equipo), y con qué cliente lee cada página lo vigila `lib/tallerVial/clienteDeLasPaginas.test.ts`. No ve «Actualizar» en Cargas (la fecha de la última lectura sí). **Ventas (30/12/2026)** —[relevamiento y plan](docs/superpowers/plans/2026-12-30-permisos-por-seccion-ventas.md)—: igual que Taller Vial, **cierra en la base y no reabre tablas**: la migración `20261230191344`, **que la corre el usuario antes de desplegar el catálogo**, hace que `tiene_acceso_ventas()` signifique «módulo entero», y para el limitado lee el servidor con `lecturaDeVentas()` (`lib/ventas/auth.ts`), que además distingue «no tiene permiso» de «no se pudo averiguar» (503). El porqué: las tres pestañas leen `ventas_clientes`. **La ficha de un cliente no es la misma para todos**: los contactos van siempre, las oportunidades con su importe sólo con la sección Oportunidades y «Lo que se habló» sólo con Seguimiento; lo que no corresponde llega en `null`, no se consulta y no se dibuja, porque una sección vacía diría «no hay». «Clientes» abre por prefijo todo `/api/ventas/clientes` menos `importar`, así que **una ruta nueva de ahí que un limitado no deba ver tiene que rechazarlo ella**: las que preguntan con `nivelVentasDe()` o las tres que la usan ya lo hacen, porque contestan por el módulo entero. Sin la sección Clientes, el nombre del cliente va sin enlace. Lo que no se dibuja no viaja (`lib/ventas/recortes.ts`), y con qué cliente lee cada página lo vigila `lib/ventas/clienteDeLasPaginas.test.ts`. |
| Asistente | [docs/ASISTENTE.md](docs/ASISTENTE.md) · [spec](docs/superpowers/specs/2026-09-16-asistente-design.md) |
| Odoo | [docs/ODOO-INTEGRACION.md](docs/ODOO-INTEGRACION.md) |
| Login y correos | [docs/AUTENTICACION.md](docs/AUTENTICACION.md) |
| Respaldo | [docs/RESPALDO.md](docs/RESPALDO.md) |
| Las APIs | [docs/API.md](docs/API.md) — qué función cumple cada una, cómo está conectada y cómo funciona. El inventario lo genera `npm run mapa-de-apis` en [docs/API-MAPA.generado.md](docs/API-MAPA.generado.md) y **no se edita a mano**: **350 rutas al 23/12/2026**, y ese documento lleva arriba la fecha de su última corrida, así que si este número y el suyo discrepan manda el generado —decía 285 mientras el generado ya iba por 321, y 324 mientras iba por 341, que es lo que vuelve insegura una cuenta copiada a mano—. Tres cosas de ahí que no se deducen leyendo una ruta: **55 rutas no validan nada en su archivo y no hace falta**, porque las protege el proxy —saberlo pide cruzar su url con la lista de exentos de `lib/supabase/middleware.ts`, y el generador la lee de ahí en vez de copiarla—; **hay un solo reloj para los crons desde el 05/11/2026** (`vercel.json`): antes eran dos y **seis endpoints los disparaban los dos a la vez**, así que `vercel.json` daba una respuesta incompleta. En Actions quedan sólo los dos respaldos, a propósito — ver `## Los crons corren desde Vercel` más abajo; y **149 de 350 usan el cliente admin**, o sea que RLS no corre y el permiso lo pone la ruta, que cambia dónde hay que mirar |
| Variables de entorno | [docs/VARIABLES-VERCEL.md](docs/VARIABLES-VERCEL.md) |
| Migraciones | [supabase/migrations/README.md](supabase/migrations/README.md) |

Los diseños acordados viven en `docs/superpowers/specs/`. Cuando una decisión no
es obvia, lo más probable es que ya esté explicada ahí o en el comentario de una
migración.

## Puede haber otra sesión en el mismo árbol

Pasa seguido y ya costó tres veces en un día. Dos consecuencias:

- **Nunca `git add -A`.** Agregá sólo los archivos que tocaste, por nombre. Un
  `add -A` se llevó una vez el trabajo a medio hacer de otra sesión dentro de un
  commit que hablaba de otra cosa.
- **Si `tsc` o los tests fallan en archivos que no tocaste**, mirá `git status`
  antes de arreglarlos: puede ser un refactor en curso de otra sesión. Arreglarlo
  es pisarlo.

Las migraciones nuevas llevan **marca de tiempo** y no un contador, justamente
porque dos sesiones toman el mismo "próximo número libre" y chocan:

```bash
npm run migracion "descripcion corta"
```

## Las migraciones las corre una persona

Las aplica el usuario **a mano en el editor SQL de Supabase**. No hay CLI ni
tabla de control. Un agente puede escribir la migración y, si es sólo DML,
aplicar el equivalente por PostgREST — pero **no puede correr DDL**. Cuando una
tarea depende de una tabla o columna nueva, hay que decirlo y quedar a la espera.

Antes de escribir una, leer las once trampas del
[README de migraciones](supabase/migrations/README.md). Dos de ellas ya pasaron
**dos veces**:

- Un valor de enum nuevo **viaja solo** en su propio archivo (`55P04`).
- Un **índice parcial no sirve** como destino de `ON CONFLICT`.
- Una **función en un índice necesita el cast explícito** (`42P17`):
  `date_trunc('month', fecha)` sobre un `date` resuelve a la variante
  `timestamptz`, que es `STABLE`. Va `fecha::timestamp`.
- Una **migración aplicada no se edita**: se corrige con otra. Nada avisa si ya
  corrió, y el archivo editado miente sobre lo que hay en la base.

## Reglas de la base que muerden

- **PostgREST corta en 1000 filas y no avisa**: `.limit(3000)` devuelve 1000.
  Usar `traerTodo()` de `lib/core/paginado.ts` en cualquier tabla que pueda
  crecer. No razonar "esta tabla es chica": el tablero de Compras parecía una
  cola acotada y arrastra 1.900 filas.
- **Y el `order` que alimenta a `traerTodo` tiene que terminar en una columna
  única.** Paginar con `.range()` son varias consultas, y Postgres resuelve los
  empates del `ORDER BY` como quiere, distinto en cada una: al pegar las tandas,
  unas filas vienen dos veces y otras no vienen nunca. **La pérdida es
  silenciosa** —no hay error, el conteo parece correcto— y encima cambia en cada
  recarga, así que no se reproduce. Medido el 24/12/2026 en
  `/compras/seguimiento`, que ordenaba por `fecha_pedido` con **2.299 de 2.366
  filas en null**: traía 2.363 y mostraba **2.305 distintas**, con 58 pedidos
  invisibles y 58 duplicados. Eso rompía los filtros por los dos lados —había
  pedidos imposibles de encontrar, y las tarjetas repetidas compartían `key`, con
  lo cual React reconciliaba mal la lista al cambiar un filtro—. Se arregla
  nombrando una columna única en segundo lugar (`nro_ri`, `id`). Sólo muerde
  arriba de las 1.000 filas, que es cuando hay una segunda tanda: por eso un
  listado chico con el mismo `order` anda bien hoy y se rompe solo el día que
  crece.
- **Un embed de PostgREST con dos caminos contesta 300 y no lo ve nada.**
  Cuando entre dos tablas hay más de una relación, `select("…, destino(…)")`
  falla entero con `PGRST201` — y eso no lo atrapan ni `vitest`, ni `tsc`, ni
  el build, ni `revisar-arbol-commiteado`: lo resuelve el servidor del otro
  lado del cable. Ya pasó dos veces: `mensajes` → `usuarios` por
  `mensajes_menciones` (el hilo no se podía leer ni por el autor), y
  `compras_requerimientos` → `proveedores` por
  `compras_requerimiento_proveedores` el 24/11/2026, que dejó **sin poder
  generar ninguna orden de compra, tampoco las que ya funcionaban**. Se
  escribe `destino!el_fkey(…)`, y el `hint` del propio 300 trae el nombre.
  Los pares conocidos —hoy cuatro— viven en
  [lib/core/embedsAmbiguos.ts](lib/core/embedsAmbiguos.ts) con un test que
  recorre `app/` y `lib/`. **No descubre pares nuevos**: uno entra cuando
  alguien lo encuentra, igual que las entradas de `revisar-exportaciones`.
  Antes de commitear un embed sobre una tabla que tenga una tabla de unión,
  probarlo con un `curl`.
- **Leer `usuarios` con la sesión, para mostrar gente que no es uno mismo,
  devuelve una sola fila y ningún error.** La policy `usuarios_select_self`
  (migración 002) es `using (id = auth.uid() or es_admin())`, y `es_admin()`
  desde la `20260910091647` es **sólo `admin_sistema`**. O sea que a cualquier
  otro, `select("id, nombre")` sobre el padrón —o un embed
  `compras_aprobadores(usuarios(...))`— le trae **su propia fila y nada más**,
  o `null` en el embed, que un `.filter()` descarta en silencio. No hay error,
  no hay log, y la pantalla no se ve rota: se ve **vacía o con una sola
  opción**, que es indistinguible de «todavía no cargaron a nadie».
  Lo que lo vuelve caro es que le pega justo a quien administra: medido el
  30/11/2026, dejó al encargado de Compras eligiendo aprobador entre una sola
  persona —él— y a **Pedro Arias**, que es `admin` de Seguridad e Higiene y no
  `admin_sistema`, sin poder asignarle ninguna de las 44 condiciones a los dos
  que hoy las tienen, con las 44 filas diciendo «alguien».
  Cuando una pantalla ya comprobó el permiso y necesita mostrar a **otros**, la
  lectura va con `createAdminClient()` y un comentario que nombre el permiso
  que esa página ya exige. Las cuatro que lo tenían —`compras/configuracion`,
  los dos listados de requerimientos, `calidad/ensayos/[id]`,
  `seguridad-higiene/condiciones` y `ventas/crm/clientes`— ya están; la Agenda
  lo hacía bien desde el principio. **Y al ensanchar la lectura, mirar qué
  columnas viajan**: la ficha de un RI mandaba el `email` de cada aprobador al
  navegador, y TypeScript no lo nota porque un objeto con campos de más entra
  igual en un tipo más angosto.
- **Un `.in()` con muchos ids** arma una URL que PostgREST rechaza con un 400 sin
  decir por qué. Filtrar por una condición, o de a lotes de 200.
- **Un `upsert()` en lote con claves distintas por fila BORRA con NULL las
  columnas que a esa fila le falten.** `supabase-js` arma el parámetro
  `columns` del POST con la **unión** de las claves de todas las filas del
  lote —un `reduce` sobre `Object.keys` en `PostgrestQueryBuilder.upsert`— y
  no manda `Prefer: missing=default` salvo que se le pase
  `defaultToNull: false`. PostgREST entonces rellena con NULL toda clave que
  esté en `columns` y falte en una fila, y con `resolution=merge-duplicates`
  ese NULL llega al `DO UPDATE SET`. O sea que **una sola fila con un campo de
  más le vacía ese campo a las otras 499 del lote**, en silencio y sin error.
  Medido contra la base el 18/12/2026 con dos filas reales y `fecha` omitida
  en una: `23502 null value`, y la fila que imprime el error es la que la
  omitió. No lo ven `tsc`, ni `vitest`, ni el build, ni
  `revisar-arbol-commiteado` —es de la misma familia que el `PGRST201` de los
  embeds ambiguos—, y menos todavía si el array está tipado
  `Record<string, unknown>[]`, que es lo que lo dejó pasar en
  `lib/compras/sheets.ts`. La defensa es que el objeto del `push` tenga juego
  de claves **fijo**: lo condicional va adentro de la función que decide
  campo por campo (acá, `fusionarConLoQueYaHabia`, cuyo tipo lo garantiza),
  nunca como un spread condicional al lado.
- **Y cambiar N consultas por un `.in()` convierte un fallo aislado en uno
  total.** Es la otra mitad de la regla de arriba y muerde al revés: con una
  consulta por id, un id inválido —o borrado— falla solo y el resto sigue
  vivo; con todos en un `.in()`, un id mal formado hace que Postgres rechace
  **la consulta entera** con un `22P02` y no vuelva ninguna fila. Pasó en la
  curva granulométrica el 25/11/2026 al sacarle el tope de muestras: un enlace
  compartido por chat al que le truncaron el último uuid abría la pantalla
  vacía, sin error y sin un solo mensaje. Al agrupar lecturas, **validar la
  forma de los ids antes** — y revisar los comentarios que decían «esa fila se
  saltea», porque dejan de ser ciertos.
- **Un `select()` armado en una variable** pierde la inferencia de tipos de
  Supabase. La cadena va literal.
- **Los catálogos del núcleo los comparten los seis módulos**: `usuarios`,
  `sectores`, `equipos`, `empleados`, `proveedores`. Se leen; no se borran ni se
  rehacen desde un módulo.
- **El valor hora NO está en `empleados`**: vive en `rrhh_empleados_datos` desde
  el 22/09/2026, porque `empleados` tiene la lectura abierta a cualquier
  autenticado y RLS no sabe tapar una columna sola. Se lee con
  `valorHoraDe()`/`conValorHoraPlano()` de `lib/rrhh/valorHora.ts`, que resuelven
  las dos formas del embed. Y ojo con esto: **cualquier módulo que lo lea depende
  de que quien mire tenga acceso a RRHH**, porque esa tabla está cerrada con
  `tiene_acceso_rrhh()`. A quien no lo tenga le llega 0, sin error. Hoy lo lee
  Cantera, en Destape. `empleados.domicilio` directamente ya no existe: estaba
  vacío en las 70 filas y el domicilio de verdad es
  `remises_empleados_datos.direccion`.
- **Lo que no se deshace se audita.** Desde el 05/10/2026 hay una tabla
  `auditoria` en el núcleo y una función `auditar()` en
  [lib/core/auditoria.ts](lib/core/auditoria.ts). Medido el 17/12/2026 con
  `git grep -l "await auditar(" -- app` **contra este árbol**: la llaman
  **diecisiete rutas y dos ayudantes compartidos**, y hay una decimoctava ruta
  que audita a través de un ayudante y por eso **no sale en el grep** (eran
  nueve el 26/10/2026 y ocho antes; este renglón había quedado en «nueve»
  mientras el árbol llegaba a catorce, después en «catorce» mientras llegaba a
  quince, y dos ramas a la vez lo dejaron en «quince» y «dieciséis» contando
  cada una sobre su propio árbol, que es justo lo que vuelve insegura una cuenta
  escrita a mano). Las diecisiete: postear un asiento en
  Odoo, mover los permisos de un usuario, cerrar una liquidación, ajustar stock,
  aprobar o denegar una compra, —desde la programación del taller— corregir o
  borrar una ausencia **por las dos puntas** (`rrhh/ausencias/[id]` y
  `mantenimiento/ausencias`) y cargar una semana de referencia
  (`mantenimiento/programacion/referencia`), **cerrar una recepción de
  Despacho** (`despacho/recepciones/[id]`), que confirma la orden de compra y
  **valida el remito en Odoo** — mueve stock de verdad y no se deshace; esa
  faltaba, estaba al mismo nivel que postear un asiento y era la única
  escritura irreversible a Odoo sin rastro de quién la hizo, y usa el verbo
  `cerrar`, el mismo de la liquidación, para no necesitar una migración. Y las
  seis que se sumaron después: sacar un renglón del cuaderno de un contratista
  (`mantenimiento/cuaderno/renglones/[id]`), postergar una OT —que es `corregir`
  su fecha de ejecución, con la justificación como motivo
  (`mantenimiento/ordenes/[id]/postergar`)—, borrar una fila del padrón del
  taller (`mantenimiento/personal`), corregir una condición insegura ya evaluada
  o reabrirla (`seguridad-higiene/condiciones/[id]`) y **borrar un cliente del
  CRM** (`ventas/clientes/[id]`, del 12/11/2026), que se lleva en cascada sus
  contactos, sus oportunidades y todo su historial de conversaciones — y a
  diferencia del renglón del cuaderno, acá **no hay archivo de origen en ningún
  bucket**, así que la fila de `auditoria` es lo único que queda: por eso lleva
  la razón social, el CUIT y cuántas filas colgaban. Y del 03/12/2026, **borrar
  un ensayo de alimentación** (`calidad/alimentacion/ensayos/[id]`), que es
  irreversible **en los gramos** —los doce retenidos se van en cascada y el
  contexto de la fila guarda molino, fecha y `muestra_inicial_g` y no los
  pesos—, y la planilla no es una copia que lo salve: el cliente del CRM no
  tiene ninguna afuera, pero ésta sí la tiene y el redibujo siguiente lo saca
  también de ahí (salvo que fuera el último ensayo de ese molino: `escribir.ts`
  se niega a dejar vacío el bloque y la planilla lo conserva). Y del 26/11/2026,
  **fusionar dos fichas del mismo proveedor** (`compras/proveedores/fusionar`),
  que borra la que se va después de re-apuntarle las 19 tablas: el registro va
  **antes** de todo —si no entra, no se fusiona— y lleva en el `contexto` el
  nombre, el CUIT, la razón social y cuántas filas se movieron por tabla, que
  es lo único con lo que se puede rehacer la fila si la fusión estuvo mal. Y
  del 04/12/2026, **enlazar o desenlazar a mano un proveedor con su partner de
  Odoo** (`compras/proveedores/[id]/odoo`), con `corregir` y el par partner
  anterior → nuevo, porque decide a qué proveedor de Odoo le llega la orden de
  compra. **`enlazado_a_mano = true` es lo que impide que el cruce masivo pise
  la decisión de una persona**, y el `DELETE` borra el enlace venga de donde
  venga, también uno que salió del cruce. Y del 16/11/2026, **corregir o borrar
  un período de vacaciones** (`rrhh/vacaciones/[id]`), que es la primera que
  **no llama a `auditar()` en su archivo**: lo hace a través de
  [lib/rrhh/auditoriaDelPeriodo.ts](lib/rrhh/auditoriaDelPeriodo.ts), el segundo
  ayudante compartido. Por eso el `grep` de abajo sigue dando diecisiete archivos de
  ruta aunque los circuitos sean dieciocho: **contar los archivos ya no
  alcanza.** Ahí el `DELETE` borra la **ausencia** y la cascada se lleva el
  período —borrar sólo el período dejaría la ausencia viva y la persona seguiría
  figurando ausente—, y el `corregir` existe sobre todo por
  `anio_correspondiente`: vive en `vacaciones`, no se reconstruye de las fechas,
  y decide **de qué año se descuentan los días**. Por eso la entidad del
  registro es `vacaciones` y no `ausencias`. Los ayudantes son dos. El primero
  es
  [lib/core/borradoDeEspejo.ts](lib/core/borradoDeEspejo.ts): ahí se
  registra el `borrar` de las sincronizaciones que espejan una planilla. Ese
  verbo lo escribía **sólo un proceso** hasta el 03/11/2026, cuando apareció el
  primero que escribe una persona: sacar un renglón del cuaderno de un
  contratista (`mantenimiento/cuaderno/renglones/[id]`), que existe porque la
  planilla trae tareas cuya OT ya está cargada a mano. Ahí el archivo de origen
  sigue en el bucket, así que **qué decía** se contesta sin la tabla; lo que
  sólo contesta ella es **quién lo sacó**, y esas filas son con lo que se le
  paga al contratista. Los verbos son
  **nueve** (`ACCIONES` en `auditoria.ts`): `postear`, `aprobar`, `denegar`,
  `cerrar`, `ajustar`, `conceder_acceso`, `quitar_acceso`, `borrar` y
  `corregir`. Este último es el único que no es un acto en una dirección sino
  el paso de un valor a otro, y por eso **necesita** `valor_anterior` y
  `valor_nuevo` (la función no lo obliga: lo obliga la ruta que lo llama): sin
  el par el registro dice que alguien corrigió algo y no qué. Para contar de nuevo: `grep -rln "auditar(" app lib` y descartar las
  que sólo lo nombran en un comentario — al 04/12/2026 son **cinco**:
  `mantenimiento/cuaderno/generar`, `mantenimiento/cuaderno/repetidos`,
  `mantenimiento/ordenes/[id]/gut`, `mantenimiento/ordenes/[id]/notas` y
  `ventas/oportunidades/[id]` — más `lib/core/auditoria.ts`, que es la
  definición, y `lib/core/mapaDeApis.test.ts`, que es un test. Ese grep da
  **dieciséis rutas más dos ayudantes**, y la decimoséptima ruta
  —`rrhh/vacaciones/[id]`— no aparece porque audita por el ayudante: **el
  número que importa no es el de archivos sino el de circuitos.**
  **Si agregás una acción irreversible, agregá la llamada** — la escribe la
  aplicación y no un trigger, así que es lo único que puede olvidarse. El
  porqué de esa decisión, medido, está en el
  [spec](docs/superpowers/specs/2026-09-22-auditoria-de-lo-irreversible-design.md)
  y en el encabezado de la migración `20261005090646`. La tabla es inmutable de
  verdad: no tiene policy de update ni de delete, y además un trigger las
  rechaza, que es lo único que frena al cliente admin. La lee sólo
  `admin_sistema`.
- **Un cuerpo que entra se valida con zod**, con `validar()` y
  `errorDeValidacion()` de [lib/core/validar.ts](lib/core/validar.ts): informa
  **todos** los problemas juntos y en castellano, no de a uno. Es para las rutas
  que no tienen validación propia. **Las que ya validan a mano no se tocan**: sus
  mensajes —"Falta quién lo pidió", "El ajuste no puede ser negativo"— son
  mejores que cualquier cosa genérica, y ésa es la vara. De 144 rutas que leen
  un cuerpo, las que no devolvían ni un 400 eran nueve; al 05/10/2026 quedan dos,
  y las dos se protegen bien a mano.
- **Una policy nueva llama a su función envuelta: `using ((select tiene_acceso_x()))`
  y no `using (tiene_acceso_x())`.** Postgres evalúa el `USING` **una vez por
  fila** aunque la función sea `STABLE`; el subselect lo convierte en un
  InitPlan que se evalúa una sola vez. Escribirla pelada no rompe nada y no
  avisa: esa tabla simplemente empieza a costar proporcional a sus filas —pedir
  50 cuesta como leerlas todas— y se nota recién cuando crece. El 14/10/2026
  eso tenía a `calculos_diarios` **en timeout** y a `cantera_pesadas` en 6,5
  segundos; después de envolver las 249 policies, todo quedó entre ×1,0 y ×1,3
  contra la misma consulta sin RLS. Las migraciones son `20261014090512` y
  `20261014104956`, y el porqué medido está en sus encabezados.
  - Se comprueba con `node scripts/medir-rls.mjs` (mide) y
    `node scripts/simular-rls.mjs` (dice qué cambiaría, sin tocar nada).
  - **La excepción**: una función que **recibe una columna de la fila**
    —`es_mi_hoja_ruta(hoja_ruta_id)`— no se envuelve nunca. Depende de la fila,
    así que evaluarla una sola vez le mostraría a cada uno los asientos del
    primero. Son 4 policies y es el único error de este tema que es un agujero
    de permisos y no una lentitud.
  - Y la trampa que ya mordió: **el filtro no es "sin argumentos"**.
    `mant_puede_ver(uid uuid DEFAULT auth.uid())` declara uno, se llama con
    `()` y hay que envolverla. Lo que decide es que la llamada tenga los
    paréntesis vacíos, no lo que diga `pronargs` — buscar por `pronargs = 0`
    dejó 22 policies de Mantenimiento afuera en la primera pasada.
- **En un Server Component `cookies().set()` no hace nada.** El canje del
  `?code=` de los correos va en un Route Handler.

## Hay un segundo despliegue escribiendo en esta base

**Lo primero: ese segundo despliegue se borró el 19/11/2026.** Lo que sigue
queda escrito porque sus 112 filas siguen en `sincronizaciones`, porque los
filtros que lo esquivan siguen vivos y hacen falta, y porque **la próxima copia
se detecta y se frena igual que ésta**. La prueba de que se fue es que no
aparezcan filas nuevas con `canonico = false`: **la última suya es
`2026-11-19T10:02:12`** y escribía ocho por día, así que un solo día sin
ninguna ya lo dice. El título se dejó como estaba porque lo nombran por su
texto `docs/AGENDA.md`, el spec de la salud del sistema y un párrafo de más
abajo.

**Hasta ese día, dos despliegues de este repo escribían en la base de
producción.** El de verdad es el proyecto `sistema-integral` de la cuenta
`sistemapolcecalpolysan`, que sirve `www.polcecalpolysan.app`. El otro era
`sistemaintegral`, en la cuenta
**`soportemantenimiento-4821s-projects`**; el usuario confirmó el 05/11/2026 que
es suyo o de un colaborador, así que no es una filtración. Tiene las credenciales
de Supabase y **no las de Google**: medido ese día, **53 corridas y 51 fallidas**
desde el 24/10/2026 08:21:52.

Ese segundo exacto es el que el encabezado de la migración
`20261023104622_sincronizaciones_dicen_de_que_entorno_vinieron.sql` marcó como
«quién llama no se pudo determinar». **Ya está identificado**, y vale anotar por
qué no se encontró entonces: la búsqueda recorrió los cinco proyectos de Vercel
**del equipo**, y éste está en otra cuenta.

Tres consecuencias, y la tercera es la que importa para lo que se construya
encima:

- **Una fila de `sincronizaciones` puede no ser de producción**, así que medir
  contra esa tabla sin mirar `host` da mal. El host bueno termina en
  `-sistemapolcecalpolysan.vercel.app`.
- **El desempate por `entorno` no desempata.** Aquella migración hizo que la
  vista `ultima_sincronizacion` prefiera `entorno = 'production'`, pero el otro
  despliegue es la producción de su propio proyecto y también lo dice: quedan
  empatados y gana el más reciente, que suele ser el suyo porque corre media hora
  después. El 05/11/2026 el barrido de la Agenda anduvo a las 05:00:11 y falló a
  las 05:30:55 en el otro, y la pantalla mostró el fallo; a
  `calidad/carbonilla-planilla` le venía pasando **doce días seguidos**. Lo
  arregla `20261105092248_sincronizaciones_dicen_si_vienen_del_despliegue_canonico.sql`,
  con una columna `canonico` que la fila calcula con `esLaCorridaCanonica()` de
  [lib/core/sincronizaciones.ts](lib/core/sincronizaciones.ts): que
  `VERCEL_PROJECT_PRODUCTION_URL` —que Vercel define **por proyecto**— coincida
  con el dominio de `NEXT_PUBLIC_APP_URL`, que una copia hereda con el resto de
  las variables. **`host` no sirve** para esto: es `VERCEL_URL` y cambia con cada
  despliegue —31 hosts distintos del canónico en las últimas 1000 filas—, así que
  no hay valor fijo contra el cual compararlo.
- **No hay ningún candado contra dos corridas simultáneas en todo el sistema.**
  Verificado el 05/11/2026: ni `pg_advisory_lock` ni `for update skip locked` en
  ninguna parte. Hoy lo único que separa a los dos despliegues es que al otro le
  faltan las credenciales de Google. **El día que las tenga, los dos escribirían
  las mismas planillas y los mismos calendarios sin coordinarse**, que es el
  fallo del 13/10/2026 —«la primera fila libre» calculada sobre una planilla que
  estaba recalculando— multiplicado por dos escritores que no se ven. La
  migración arregla **la pantalla, no la concurrencia**: la defensa de verdad es
  apagar ese despliegue, y eso se hace desde esa cuenta de Vercel.
- **Por qué hubo que apagarlo desde Vercel y no desde acá, que es lo que hay que
  saber si alguna vez aparece otro.** Una copia así queda **congelada**: los
  deploys de ésta fallaban desde `1db21173` (05/11/2026, el commit que puso los
  crons cada 10 minutos, que Hobby rechaza), así que lo vivo allá era el último
  build que sí entró —uno con la columna `canonico` ya adentro (`24f10787`, del
  mismo día) y nada posterior—. **Todo lo que se escriba en este repo se despliega
  sólo en el canónico**, de modo que un portón del tipo «si `esLaCorridaCanonica()`
  es falso no corro» nunca llega a quien tendría que obedecerlo, y encima deja
  mudo al bueno el día que a *él* le falte la variable. El freno siempre está
  afuera: borrar el proyecto en su cuenta de Vercel, que es lo que se hizo, o
  —si no se puede entrar ahí— rotar la `SUPABASE_SERVICE_ROLE_KEY`
  desde Supabase, cargándola después en el proyecto canónico y en cada
  `.env.local`; **los dos respaldos de Actions no la usan** (van con
  `SUPABASE_DB_URL`), así que no se rompen.
- **Cómo se nota que apareció otro, sin esperar a que rompa algo:** cualquier fila
  de `sincronizaciones` con `canonico = false`. Medido el 19/11/2026 sobre las
  últimas 1000 corridas, cuando todavía estaba prendido: **992 del canónico, las
  992 con `canonico = true`, y 8 de la copia, las 8 con `false`** — cero nulos y
  cero mal clasificadas, así que esa columna separa los dos despliegues sin un
  solo error y alcanza como detector. Hoy lo correcto es que ese conteo dé **cero**:

  ```sql
  select host, count(*), min(created_at), max(created_at)
    from public.sincronizaciones
   where canonico is false
     and created_at > now() - interval '1 day'
   group by host;
  ```

## Los crons corren desde Vercel

**Un solo reloj, y es `vercel.json`.** Hasta el 05/11/2026 eran dos —Vercel y
GitHub Actions— y seis endpoints los disparaban los dos a la vez.

**El motivo que justificaba esa arquitectura era falso, y estaba escrito en
siete archivos:** que el plan Hobby de Vercel sólo admite crons diarios y que
pasarse no degrada el cron sino que **hace fallar el deploy entero**. Las dos
mitades de esa frase son ciertas de Hobby; lo que dejó de ser cierto es el
plan. Se descubrió midiendo, y la medición es la que conviene repetir si
alguien vuelve a dudar: `vercel.json` tenía trece crons y cinco de ellos
disparaban **todos los días a la hora exacta** durante una semana. Hobby admite
dos. No podía ser Hobby.

**Y la vuelta no era cosmética: un cron de GitHub Actions no cumple lo que
declara.** Los de este repo decían cada 15 o 20 minutos y corrían **cada 4 a 8
horas** — medido el 05/11/2026 sobre `gh run list`. Mientras el motivo escrito
fue el plan, nadie miró el reloj.

Hoy, en `vercel.json`:

- **Diez sincronizaciones cada 10 minutos**, escalonadas un minuto cada una
  (agenda en el 0, mantenimiento en el 1, y así hasta `taller-vial-partes` en
  el 9). **El escalonado no es prolijidad**: las diez usan la misma cuenta de
  servicio de Google y el límite de lectura de Sheets es de **60 pedidos por
  minuto y por usuario**, así que dispararlas en el mismo minuto las hace
  chocar entre ellas. Diez minutos dan diez ranuras y se usan las diez: una
  sincronización más obliga a compartir minuto con otra.
- **Cinco siguen siendo diarias, y no se aceleran nunca.** `avisos-diarios` y
  `remises-notificaciones` **mandan un push por persona**: cada 10 minutos
  serían 144 notificaciones diarias a cada uno, que es lo contrario de lo que
  un resumen diario existe para hacer. `rrhh-lenox-sync` trae las marcaciones
  una vez por día y Lenox tiene un límite de llamadas **que ante un 429 no se
  reintenta**. `syh-respaldo-de-fotos` es un respaldo de 40 fotos con tres
  viajes cada una.
  Y **`produccion-molinos-sync` a las 10:00 UTC, que es un horario elegido y no
  un resto**: el PC Robot sube su zip a las 22 y la importación se puso a las 7
  de Argentina para caer después (commit `7948dccd`, del 11/11/2026). Acelerarlo
  serían 144 listados de Drive por día para un archivo que cambia una vez, y de
  paso pisaría ese ajuste. Esta rama lo tenía cada 10 minutos y se revirtió a
  propósito al traer `main`.
- `rrhh-recalculo` cada 6 horas, la cadencia que ya declaraba en Actions —pero
  acá se cumple—.

**En Actions quedan sólo los dos respaldos** (`backup.yml` y
`respaldo-sheets.yml`), por la única razón que sí vale para un respaldo:
**corren aunque el deploy de Vercel esté roto**. Un respaldo que depende de que
la aplicación despliegue bien deja de existir justo el día que hace falta.

Los otros workflows **conservan su `workflow_dispatch`** y perdieron sólo el
`schedule`: siguen sirviendo para disparar una sincronización a mano desde la
pestaña Actions. Si alguno recupera un `schedule`, ese endpoint vuelve a tener
dos relojes y nada lo avisa.

## Las planillas de Google

**Compras, Mantenimiento e Inventario** espejan planillas de Sheets, y en
general **la planilla manda**: es de donde lee quien no entra al sistema. (RRHH
importa archivos de Excel, que es otra cosa: una carga puntual, no un espejo. Y
Remises no tiene planilla.)

**Acordado el 19/10/2026 y sin empezar: esto se va a dar vuelta.** Los cinco
espejos donde hoy manda la planilla pasan a que **los llene el sistema**, con
la planilla bloqueada para edición y una bajada semanal del último estado. El
orden, las cuatro trampas y por qué esta vez no repite las 800 toneladas de
carbonilla están en
[el spec](docs/superpowers/specs/2026-10-19-las-planillas-las-llena-el-sistema-design.md).
Hasta que eso esté hecho, lo que sigue abajo es lo que vale.

**Producción es la excepción, y conviene saberlo antes de tocarlo:** también
escribe una planilla, pero ahí **manda el sistema**. Calidad carga en el SdG y la
planilla quedó como el lugar donde miran los que no entran — una exportación de
una sola dirección, que el SdG nunca vuelve a leer. El riesgo asumido está
escrito en [docs/PRODUCCION.md](docs/PRODUCCION.md): si alguien la edita a mano,
el SdG no se entera y la pisa.

**«La excepción» hay que leerlo en ese sentido estricto —la de una sola
dirección— y no como «el único lugar donde manda el sistema»**, que es más
flojo y ya lo era antes: `docs/DESPACHO.md` dice «igual que Producción» y la
línea de Cantera de `docs/VARIABLES-VERCEL.md` dice «como Producción y
Despacho», y desde el 03/12/2026 la planilla de alimentación de Calidad también
la llena el sistema. Lo que **no** comparte con esos es para qué lee antes de
escribir: Producción y Despacho leen para ubicar la fila (encabezados y columna
A), y la alimentación relee la pestaña antes de cada redibujada **para decidir
si escribe**, y de ahí sale su freno —si la planilla tiene una fecha que el
sistema no tiene, no se escribe nada—, que ninguno de los dos tiene.

**En los dos frentes de Calidad que ya tenían planilla manda la planilla, hay un
tercero que no tiene ninguna y desde el 03/12/2026 un cuarto donde manda el
sistema.** La raíz `/calidad` es un **tablero** con las tres
mitades como tarjetas; el stock de carbonilla, que vivía ahí, se mudó a
`/calidad/carbonilla` el 13/10/2026. En **Envases** (`/calidad/envases`, el stock
de bolsas y bolsones) manda la planilla como en Compras, Mantenimiento e
Inventario: es la planilla del almacén clonada, su stock es una fórmula sobre el
kardex, y un movimiento cargado en la app que no llega allá **no existe** — la
próxima sincronización lo borra de hecho. En **carbonilla** manda desde el
13/10/2026, cuando se dio vuelta: nació con Odoo como fuente de las entradas y
eso **necesitaba que alguien cambiara de costumbre**, así que mientras Calidad
siguió descargando los consumos en la planilla el número estuvo mal sin avisar —
925 toneladas de consumo y once camiones que el SdG no veía. Hoy el libro entero
sale de la planilla y Odoo quedó controlando, en `/calidad/conciliacion`: dice
qué camión entró sin orden de compra. Lo que evita el lazo ahí **no es
`sheets_fila` sino el id del movimiento, escrito en la columna `K`** de la
planilla; el número de fila no servía porque se insertan filas en el medio. Y en
**Ensayos** (`/calidad/ensayos`) **no hay planilla sólo en las muestras del
laboratorio**: para ellas el SdG es el único lugar, así que en las cuatro tablas
de `calidad_ensayos_*` no existen `sheets_fila` ni `sheets_pendiente` — ver
[docs/CALIDAD-ENSAYOS.md](docs/CALIDAD-ENSAYOS.md). **Para la pantalla entera
dejó de valer el 03/12/2026**, cuando debajo de Ensayos apareció **Alimentación
F1 y F2** (`/calidad/ensayos/alimentacion`), que sí escribe una planilla y donde
**manda el sistema**: `calidad_alimentacion_ensayos` tiene su `sheets_pendiente`.
Esto decía «no hay planilla ninguna» en negrita y lo corregía recién la oración
siguiente, que es la forma de quedarse con lo falso en un archivo que se hojea.
O sea que Calidad tiene hoy **las tres direcciones conviviendo** y la de al lado
no se hereda.

**Seguridad e Higiene tampoco tiene planilla**, como las muestras de Ensayos:
reemplaza un Excel
(`21-10-26.xlsm`) que circulaba por mail, cuyas 44 condiciones entraron una sola
vez con `scripts/importar-condiciones-del-excel.mts` el 30/10/2026 y que no se
vuelve a leer. Dos cosas de esa importación que no se deducen del código:
`numero` es `generated by default` y conserva el N° de la planilla, y un insert
con número explícito **no adelanta la secuencia** —el script lo resolvió
consumiendo números hasta pasar el 44, por eso la primera condición nueva es la
46 y no la 45—; y las 44 entraron **sin foto**, porque eran vínculos al disco de
quien armó el Excel. El enlace de sector y de persona es por igualdad de nombre
y deja en null lo dudoso: de las 44, 37 entraron sin sector. Lo que sigue
separa lo que se sabe de lo que es conjetura, porque esa distinción es lo que
hace útil esta nota:

- **Se sabe**: «Planta 02» es ambiguo y por eso no se enlaza. Fue el nombre
  viejo de «Planta 0-2 mm» hasta el 19/10/2026 (`scripts/sectores-de-la-ot.mts`),
  existe además un sector `Producción - Planta 02`, y el mismo texto podría
  leerse como trituración 2. Un alias por nombre viejo habría sido enlazar al
  que se le parece.
- **Conjetura, sin confirmar**: las 5 filas con «Planta 02» (N° 2, 8, 9, 10, 11)
  hablan de sinfines y zaranda, y `docs/MANTENIMIENTO-REPUESTOS-DESDE-DESCRIPCIONES.md`
  ubica «Sin fin 1» y «Zaranda vibratoria» en «Planta 02» = `PY-C1`, la planta
  0-2 mm. **Tienden a ser 0-2 mm**, no trituración. **Acción: dejarlas en null
  hasta que alguien de planta lo confirme**; no se asignan por la conjetura.
- **Conjetura, sin confirmar**: «Planta 2» (8 filas, N° 30 a 37) y «Planta 3»
  (7 filas, N° 38 a 44) parecen las plantas de trituración 2 y 3. Las filas
  hablan de mandíbula, trituración primaria y cintas; `lib/trituracion/` tiene
  «Planta 2» como nombre en un fixture de test (`informeExcel.test.ts`) y
  «Planta 3» en un comentario (`informeMensual.ts`), que es menos que un uso; y
  `scripts/sectores-de-la-ot.mts` mapea «Trituración 2/3» a «Planta de
  trituración 2/3», que refuerza la lectura sin probarla.
- **Dónde confirmarlo**: contra el `21-10-26.xlsm` original (lo que circulaba
  por mail, es la única fuente que hay) con quien lo armó o alguien de planta.
  Una vez confirmado, el `WHERE` **nombra las claves del grupo y nunca el
  prefijo**: `like 'excel-21-10-26-%'` alcanza a las 44 y le escribiría un solo
  sector a todas, pisando las 7 que ya están bien enlazadas. Las claves llevan
  el N° **sin ceros** (`excel-21-10-26-30`, no `…-030`), y `and sector_id is
  null` hace que una fila ya enlazada no entre aunque se nombre por error:

  ```sql
  update public.syh_condiciones c
     set sector_id = s.id
    from public.sectores s
   where s.nombre = 'Planta de trituración 2'
     and s.activo
     and c.sector_id is null
     and c.clave in ('excel-21-10-26-30', 'excel-21-10-26-31', 'excel-21-10-26-32',
                     'excel-21-10-26-33', 'excel-21-10-26-34', 'excel-21-10-26-35',
                     'excel-21-10-26-36', 'excel-21-10-26-37')
  returning c.numero, s.nombre;
  ```

  y lo mismo para «Planta de trituración 3» con las claves 38 a 44. Cada uno
  actualiza 8 y 7 filas, y el `returning` las imprime: si no son ésas, algo no
  coincide. Las 7 ya enlazadas (N° 5, 7, 15, 26, 27, 28, 29) no entran en
  ninguna de las dos.

  **La forma importa y no es cosmética.** Con el `set sector_id = (select id …)`
  que esto decía antes, un nombre mal escrito —«trituracion» sin tilde, que es
  el error más probable tipeando a mano— devuelve NULL, el editor dice
  **«UPDATE 8»** y deja `sector_id` en null sobre filas que ya eran null: es
  **indistinguible de un éxito**, y la salvaguarda de «si el editor dice otro
  número, algo no coincide» era falsa justo ahí. Con el `from`, un nombre que
  no existe no produce fila para cruzar y sale **«UPDATE 0»**.

  Lo que esta forma sí pierde, dicho: si hubiera **dos sectores activos con el
  mismo nombre**, el `from` cruza contra los dos y escribe uno cualquiera en
  vez de fallar —el subselect escalar reventaba—. Hoy no pasa; antes de
  correrlo conviene mirarlo:
  `select id, nombre from public.sectores where nombre = '…' and activo;`

**El texto de lugar que traía la planilla está en `observaciones`.** Son estos
14, y están escritos acá porque sólo sobrevivían en el `.xlsm` de `Downloads` y
en un reporte gitignoreado — y porque para 22 de las 37 sin sector no hay
ninguna otra guía: quien complete el sector desde la ficha tendría sólo la
descripción. Es el mismo argumento que preservó «Detectó: Pedro Arias».

| Texto de la planilla | N° |
|---|---|
| Taller equipos moviles | 1 |
| Planta 02 | 2, 8, 9, 10, 11 |
| Molino de cal | 3 |
| Molienda | 4, 6, 12 |
| Carga de bolsones | 13 |
| Depositode aceites *(sic)* | 14 |
| Deposito abierto | 16 |
| Pileta decantadora | 17 |
| Cal | 18 |
| Descarga de horno | 19, 20, 21, 22 |
| Camino descarga de hornos | 23, 24 |
| Deposito de cilindros | 25 |
| Planta 2 | 30 a 37 |
| Planta 3 | 38 a 44 |

(Los otros cuatro textos son los de las 7 que sí se enlazaron: «Filler 1» en
5, 15, 28 y 29; «Filler 2» en 7; «Taller» en 26 y 27.)

El 31/10/2026 se copió a `observaciones` de las 37, como un renglón más al
final: `Lugar según la planilla: «Planta 2».` Es DML y se aplicó por PostgREST.
**Para deshacerlo**, esa línea es la última y empieza siempre igual:

```sql
update public.syh_condiciones
   set observaciones = nullif(regexp_replace(observaciones,
         '\n?Lugar según la planilla: «[^»]*»\.$', ''), '')
 where clave like 'excel-21-10-26-%'
   and observaciones like '%Lugar según la planilla%'
returning numero, observaciones;
```

**Las cinco fechas dudosas, con su evidencia.** Hasta ahora estaban listadas
sin decir qué le pasa a cada una, y la única señal que quedaba en los datos
—que tres son futuras— **se borra sola el 13/11/2026**. Las fotos del Excel
llevan la fecha en el nombre (`IMG_AAAAMMDD_…`) y eso es lo que hay:

| N° | Dice | La foto | Qué parece |
|---|---|---|---|
| 42, 43, 44 | 2026-11-13 | `IMG_20261013_…` | **Un 11 por un 10**: son de «Planta 3», y las otras cuatro de ese bloque (38 a 41) dicen 2026-10-13, que es lo que dicen sus fotos. Es lo más firme de las cinco |
| 7 | 2026-01-10 | `2.jpg`, sin fecha | La única de enero. Parece **01/10 leído al revés** (m/d en vez de d/m), la misma trampa que dio vuelta 885 fechas en Compras |
| 6 | 2026-10-10 | `IMG_20261006_…` | **Lo más flojo de los cinco y por eso se dice aparte**: la foto es del 06/10 y la fila dice 10/10. No prueba nada por sí solo — el N° 5 tiene dos fotos, del 06/10 y del 13/10, y su fila dice 10/10, así que en esta planilla la foto no es del día de la detección |

Nada de esto se corrigió: son conjeturas sobre el dato de otro. **Acción:
confirmarlo con quien armó el `21-10-26.xlsm`** y corregir desde la ficha. Los
37 sin sector son la otra decisión de datos que queda pendiente del usuario.

**Desde el 13/11/2026 la ficha de cada una de las cinco lo muestra** (un `(i)`
junto a «Detectada el», de `lib/seguridadHigiene/fechaDudosa.ts`). Qué hacer
según lo que conteste quien armó la planilla: **si la fecha estaba mal**, se
corrige desde la ficha y el aviso se apaga solo; **si la fecha estaba bien**,
no cambia ningún dato y nada lo apaga: hay que **borrar esa entrada de
`DUDOSAS`** en `fechaDudosa.ts` (y su fila de la tabla de arriba), o la ficha
sigue diciendo «sin confirmar» para siempre. La tabla vive en los dos lugares y
se mueve junta.

Cinco reglas que costaron caro, y que valen para las cuatro:

- **Toda ruta que toque un campo que se exporta tiene que exportar**, y si no
  puede, dejar el pendiente anotado (`sheets_pendiente`). Cambiar un estado sin
  escribirlo en la planilla es una divergencia que no avisa.
- **Un fallo de escritura nunca es un `console.warn`.** Se guarda con **lo que
  dijo Google, sin traducir**, y se le dice a quien hizo la acción. Un
  diagnóstico que no se distingue de otro no es un diagnóstico: eso costó una
  tarde entera.
- **Las fechas van en d/m, no en m/d.** Leerlo al revés dio vuelta 885 fechas en
  Compras. Usar `fechaDeSheets()`, que vive en `lib/core/fechaDeSheets.ts` desde
  que la necesitó el tercer módulo.
- **Una planilla que está calculando no se lee ni se escribe.** Cuando sus
  fórmulas se recalculan, Google devuelve `Cargando…` en unas celdas y **vacías
  las demás** — y eso es indistinguible de una planilla sin datos. El 13/10/2026
  una OT nueva fue a parar a la fila 3, encima de la 623, porque la lectura de
  la columna A devolvió dos filas y la cuenta de "la primera libre" fue correcta
  sobre datos que no eran datos. `leerValores()` ahora corta solo; si alguien
  arma su propia lectura, tiene que usar `estaCalculando()` de
  `lib/core/sheets.ts`. Importar en ese estado es peor y más silencioso que
  escribir: las filas cuya primera columna sí resolvió entran con el resto
  vacío y pisan lo que había.
- **Al escribir, nada va como texto.** Las dos funciones de escritura usan
  `USER_ENTERED`, así que un `"19,58"` lo interpreta la planilla según su locale
  — la misma trampa que la anterior, por el otro lado. La fecha va como serial
  con `serialDelDia()` y los números como número; `escribirCeldas()` y
  `agregarFila()` aceptan los dos tipos. Un número no se interpreta.
- **Y al revés: el texto que tipea una persona sí va como texto.** Es la misma
  regla por el otro lado y se completó el 23/10/2026. `USER_ENTERED` convierte
  en fórmula lo que arranca con `=`, `+`, `-` o `@`, así que una descripción
  que diga `=IMPORTRANGE(...)` hace a mano lo que el 19/10/2026 dejó las once
  pestañas de Compras en blanco todo el día. Lo resuelve `textoParaLaCelda()`
  de [lib/core/sheets.ts](lib/core/sheets.ts) —un apóstrofo delante, que
  Google consume y no guarda— y hoy lo usan los once caminos de escritura.
  Lo que hay que saber antes de agregar el doceavo: **se aplica sólo a la
  prosa.** Un número, una hora, un serial de fecha o un id prefijados dejan de
  ser lo que son, y ahí la planilla deja de poder sumarlos — los horarios de
  Despacho alimentan `=F2-E2`. Medido el día que se puso: de 10.816 filas, cero
  tenían uno de esos caracteres, así que **nada se va a poner rojo el día que
  alguien lo saque**; el porqué está en el docstring de la función.
- **Antes de escribir una celda, comprobar el encabezado de esa columna.**
  `letraDeColumna()` es **0-based** —su primer renglón es `indice + 1`, así que
  el 0 es la A—, y el 21/10/2026 un script le pasó un `6` creyendo que era la F:
  escribió en la **G**, que en el libro de respuestas de OT es el equipo. Seis
  órdenes quedaron diciendo «EQUIPO: Planta filler 1». Lo que lo vuelve caro no
  es el off-by-one sino que **el script tenía al lado una constante `LETRA =
  "F"` sólo para imprimir**: el informe decía `...!F4` mientras la escritura iba
  a G, así que la pantalla confirmaba lo que no había pasado. Un rango que se
  arma por índice y se informa por letra son dos fuentes de verdad.
  Se recuperó porque el derrame del master —sus columnas A a J son un
  `QUERY(IMPORTRANGE())`— recalculó **después** de la última sincronización, así
  que `ordenes_trabajo` todavía tenía el `equipo_raw` bueno y de ahí salieron los
  valores (`scripts/restaurar-equipo-de-seis-ot.mts`). Quince minutos más tarde
  no había de dónde sacarlos.
- **El libro de respuestas de OT tiene catorce columnas `EQUIPO QUE SOLICITA`,
  una por sector**, porque el formulario pregunta por el equipo **después** de
  elegir el sector: Cantera escribe en la G, Hidratación en la K, Molienda en la
  L, filler 1 en la M, Taller en la U. El master las junta, así que de ese lado
  se ve una sola columna. **El alta del SdG escribe siempre en la G**, la de
  Cantera; hoy funciona por esa unión, y conviene saberlo antes de tocar
  cualquiera de las dos puntas.
- **Lo que la planilla deja de tener, se borra** — desde el 18/10/2026, en las
  cuatro que espejan por número: OT, avisos, órdenes de servicio y los
  requerimientos de Compras. Antes sólo traían y pisaban, así que una fila que
  alguien sacaba de la planilla seguía viva para siempre y el espejo dejaba de
  ser un espejo sin avisar. Es un `DELETE` de verdad, decidido a pedido: borrar
  una OT se lleva en cascada sus notas, sus repuestos y **su aviso**, y deja en
  null el enlace de las ejecuciones y de los ítems de planificación diaria —el
  plan de un día ya pasado no se reescribe—. Qué cuelga de una tabla y qué le
  pasa al borrarla lo contesta `node scripts/que-cuelga-de.mjs <tabla>`, y
  conviene preguntárselo a él: varias tablas de Mantenimiento las creó un delta
  aplicado a mano, así que sus `on delete` no están en ninguna migración y
  deducirlos del código da mal.
  La decisión vive en [lib/core/borradoDeEspejo.ts](lib/core/borradoDeEspejo.ts),
  y lo que hay que saber antes de tocarla es que **sólo se borra aquello cuya
  ausencia prueba algo**: lo que la app escribió y todavía no exportó, y lo que
  nació después de la lectura, quedan. Hay un **freno** que corta si habría que
  borrar más de 50 filas o del 10% de la tabla —el 13/10/2026 una planilla
  recalculando devolvió 2 filas de 623, y eso se habría llevado 621 OT—, se
  levanta con `?confirmar_borrado=1` y **el cron no lo levanta nunca**. Y el
  registro de auditoría se escribe **antes** del borrado: si no entra, no se
  borra. Por eso el verbo `borrar` necesitó su migración (`20261018134754`).

**RRHH tiene además una integración por API con el reloj biométrico, que no es
una planilla** y donde **manda Lenox**: las marcaciones entran solas por un cron
diario y un botón, y el SdG lee y **nunca escribe del otro lado**. Se parece a
las planillas en una sola cosa, y es la regla que más importa: la sincronización
corre sola, así que **no pisa lo que una persona corrigió** — protege por día, y
si el reloj discrepa, avisa en vez de sobrescribir. El Excel quedó de respaldo.
Lo que hay que saber antes de tocarla (el límite de llamadas, que un `429` no se
reintenta) está en [docs/RRHH-ACTUALIZACION.md](docs/RRHH-ACTUALIZACION.md).

Y una de diseño que se repite en todo el sistema: **enlazar al que se le parece
es peor que dejar en null.** Cuando una planilla nombra algo en texto libre y no
se lo reconoce con certeza, el enlace queda vacío y se informa. Un enlace
equivocado no se nota nunca — el dato aparece en el lugar que no es.

## Un desplegable se escribe `<Select>`, no `<select>`

Desde el 02/10/2026 los 157 desplegables de 71 pantallas usan
[`components/Select.tsx`](components/Select.tsx). Se usa **igual que el nativo**
—mismas props, los `<option>` adentro— y decide solo: con menos de diez opciones
renderiza un `<select>` nativo de verdad (la rueda del sistema en el teléfono,
que es mejor que cualquier panel propio), y con diez o más abre un panel con
buscador que ignora acentos y acepta las palabras en cualquier orden.

**Escribir un `<select>` nativo a mano no rompe nada, y ése es el problema.** No
hay error, no hay test que lo note: esa pantalla simplemente queda sin buscador,
y la lista crece hasta que alguien tiene que recorrer 273 proveedores con la
rueda del mouse. El umbral no se elige por pantalla; lo decide el componente con
las opciones que le llegan, así que una lista que hoy tiene ocho y mañana doce se
arregla sola.

`MultiSelect` sigue siendo el de **varios** valores, para los filtros de los
listados. Los dos comparten el umbral y el comparador en `components/desplegables.ts`.

Quedan tres pantallas sin migrar, porque otra sesión las tenía tomadas en el
árbol: `cantera/destape/cargar`, `cantera/voladuras/[codigo]` y
`trituracion/partes`. El detalle está en
[el spec](docs/superpowers/specs/2026-10-02-desplegables-con-buscador-design.md).

## Y una grilla de tres columnas lleva breakpoint

Es la gemela exacta de la regla de arriba: **escribir `grid-cols-3` sin
breakpoint no rompe nada, y ése es el problema.** No hay error, no hay test que
lo note, `tsc` y el build pasan; esa pantalla simplemente queda inusable en el
teléfono y nadie se entera hasta que alguien la abre desde la cantera. Desde el
16/10/2026 el SdG se instala en el celular, así que eso ya le pasa a la mitad del
equipo.

El ancho útil es **343 px** —los 375 del teléfono menos los 32 de padding del
layout—, así que tres columnas quedan en 114 px cada una y ahí no entra una
etiqueta con su campo. Va `grid-cols-1 sm:grid-cols-3`. Dos columnas entran
—165 px— salvo que lleven un campo de texto con su rótulo, y eso es un juicio que
el escaneo no hace.

Lo detecta `node scripts/revisar-responsive.mjs`, que busca cuatro cosas: grillas
de tres o más columnas sin breakpoint, `w-[N]` y `min-w-[N]` mayores a 343 —en
`px` **y desde el 26/11/2026 también en `rem`**, a 16 px cada uno—, y `<table>`
sin un contenedor con scroll. El escaneo a mano del 16/10/2026 encontró
30 lugares que no entraban en 313 pantallas; el script es ese escaneo convertido
en código. **No ve la sintaxis arbitraria** (`grid-cols-[repeat(12,1fr)]`): esa
hay que medirla a mano — las seis del árbol se miraron el 26/11/2026 y las seis
son de una columna en el teléfono.

**Los `rem` estaban excluidos a propósito y con argumento escrito, y la premisa
venció.** Decía que la conversión depende del tamaño de fuente de la raíz, con
el dato de que los dos `rem` del árbol eran `16rem` = 256 px y entraban. Hoy son
nueve y dos pasan el ancho útil. El argumento se cerró midiendo: `globals.css`
no le declara `font-size` a `html`, así que la raíz es el default y el ×16 se
puede afirmar — **si algún día se lo declara, ese número deja de valer** y hay
que cambiarlo en el script. Esa nota se defendía con que «si aparece uno que no,
lo va a encontrar la pasada visual»; la pasada visual corrió y en efecto los
encontró, pero sólo porque alguien se puso a mirar, que es lo que el script
existe para no necesitar.

**Y dejarlos entrar destapó un hueco que estaba desde el principio: el chequeo
de anchos no miraba si había un contenedor con scroll**, cosa que el de
`<table>` sí hacía. Los dos `rem` grandes del árbol son tablas anchas bien
envueltas, así que salieron como **ROMPE sobre código correcto** — y un rojo que
no es un defecto es lo que enseña a no mirar la salida, el mismo motivo por el
que el lint no está en el CI. Las dos preguntas comparten ahora una sola
definición de «envuelto» (`hayContenedorConScrollArriba`), que mira doce líneas
hacia arriba y **se equivoca hacia callarse**: para un chequeo que no está en el
CI, un falso negativo lo encuentra la pasada visual y un falso positivo lo
apaga.

## Y `className="input w-20"` no mide 20

La tercera de la misma familia, y ésta tampoco rompe nada. `.input` —y `.card`,
y los `.btn-*`— están declarados en `app/globals.css` **fuera de toda capa**,
mientras las utilidades de Tailwind v4 viven en `@layer utilities`. Entre una
regla sin capa y una con capa **gana siempre la que no tiene capa**, pase lo que
pase con la especificidad. Así que el `width: 100%` de `.input` le gana a
cualquier `w-*` que se le ponga al lado.

Se nota poco porque casi siempre el elemento puede encogerse y queda "ancho pero
entra", así que no se ve roto: se ve mal. **Se vuelve grave cuando el ancho va
con `shrink-0`**, porque entonces no cede: el 21/10/2026, en los renglones de
repuestos de la OT, el campo de cantidad medía **624 px —la fila entera— y el
del repuesto quedaba en 26 px, empujado afuera de la tarjeta**. Dos días
cargando repuestos sin ver lo que se escribía.

El arreglo es **poner el ancho en un `div` que envuelva al campo** y dejar que el
`input` llene ese envoltorio con su `width: 100%`. Está explicado en
[components/RepuestosDeLaOT.tsx](components/RepuestosDeLaOT.tsx), y el
21/10/2026 se arreglaron los tres lugares que tenían el ancho suelto, medidos
antes y después:

| Dónde | Declaraba | Medía | Mide |
|---|---|---|---|
| Repuestos de la OT | `w-20` (80) | 624 px, y tapaba al otro campo | 80 px |
| `administracion/usuarios` | `w-40` (160) | 300, 352 y 319 px — uno distinto por módulo | 160 px los doce |
| `mantenimiento/ejecuciones` | `w-32` (128) | 346 px para escribir "40" | 128 px |

`flex-1`, en cambio, sí funciona: no declara `width`, y en un ítem flex el
`flex-basis` manda sobre el ancho. Y `.card` con `max-w-*` también, porque
`.card` no declara ni `width` ni `max-width`: lo que choca es la **misma**
propiedad, no cualquier utilidad de tamaño.

**Y no es sólo el ancho de `.input`: es toda propiedad que una de esas clases
declare.** La regla es la capa, así que vale para cada declaración de cada
clase sin capa, y las otras dos muerden igual de callado:

| Clase | Declara | Lo que no se aplica al lado |
|---|---|---|
| `.card` | `border` (el atajo, o sea también el color) | `border-red-300`, `border-amber-300`, `border-l-*` |
| `.card` | `box-shadow` | `ring-*`, `shadow-*` — y también `hover:shadow-*`, que el `:hover` no esquiva nada. Desde el 26/11/2026 el levantarse lo da `a.card:hover, button.card:hover` en `globals.css`, así que una tarjeta clicable no necesita declararlo |
| `.btn-secondary`, `.btn-danger`, `.btn-primary`, `.btn-ghost`, `.btn-ghost-danger` | `color` y `font-size` | `text-red-700`, `text-xs`, `text-sm` |
| `.btn-secondary`, `.btn-danger`, `.btn-primary`, `.btn-ghost`, `.btn-ghost-danger` | `cursor` | `disabled:cursor-not-allowed`, `cursor-*` |
| `.badge` | `display: inline-flex`, `border-radius`, `padding`, `font-size: 11px`, `font-weight: 600`, `letter-spacing` **y `text-transform: uppercase`** | `block`, `rounded-md`, `px-*`/`py-*`, `font-normal`, `tracking-*`, `text-xs`, `text-sm` — y la segunda no es una utilidad que pierde sino una que nadie pensó en poner: una oración dentro de un `.badge` sale **gritada en mayúsculas** |

**Los cinco `.btn-*` están en la lista a propósito, y los dos últimos en entrar
fueron `.badge` —el 19/11/2026, después de `.btn-ghost`— y `.btn-ghost-danger`,
el 26/11/2026.** Una tabla incompleta es lo que hace
que el próximo lector la dé por segura: si falta una clase, el que la use va a
creer que la suya sí deja pasar las utilidades. Antes de agregar un `.btn-*`
nuevo a `globals.css`, va también acá con lo que declare.

**Y `.badge` muestra que el daño no siempre es que una utilidad no se aplique.**
Las otras filas son utilidades que pierden; `text-transform: uppercase` no la
pelea nadie, simplemente está, y nadie escribe `normal-case` al lado porque
nadie sabe que hace falta. Se encontró porque los tres chips de
`/mantenimiento/analisis` —oraciones de 35 caracteres, como «hay que cambiarlas
en la planilla»— salían gritados. Lo que corresponde ahí no es pelearle a la
clase sino **no usarla**: `.badge` es para un rótulo de una o dos palabras, y
una frase va en un `span` con su propio redondeo.

Medido el 31/10/2026 en Seguridad e Higiene: los dos botones del resumen de
condiciones declaraban su borde de alerta y lo pintaban gris, «Sacar» —lo
único irreversible de esa pantalla— pedía `text-red-700` y se veía gris, y
cinco `text-xs` medían 14 px. **Ninguna de las tres cosas rompe nada y ésa es
la trampa**: la pantalla se ve bien, sólo que no dice lo que el código dice que
dice.

**Y medido de nuevo el 26/11/2026, esta vez en todo el árbol y con el navegador
en vez de la cascada: eran 28 utilidades muertas en 19 archivos** —6 bordes de
alerta de `.card` que se veían grises, 12 `hover:` de `.card` que no hacían
nada, 7 `text-xs` sobre un `.btn-*` que medían 14 px y 4 «Eliminar»/«Borrar»
que pedían rojo y salían grises—, más un `input w-auto` que medía 327 px. Lo
que vale guardar de esa pasada son tres cosas:

- **El comentario de `.card` en `globals.css` afirmaba que los `hover:shadow-lg`
  de las tarjetas de KPI «siguen sumando el efecto de levantarse», y era
  falso.** Un comentario que promete que una utilidad muerta funciona es peor
  que la utilidad: es lo que hace que el siguiente escriba otra.
- **Y medir un `:hover` desde acá tiene dos trampas encima.** Una ya estaba
  anotada: leer `getComputedStyle` pegado al hover devuelve el valor de reposo,
  porque corre contra la transición. La otra apareció el 26/11/2026 y es peor,
  porque no se parece a un error: **con el panel del navegador oculto la página
  corre en segundo plano y no recalcula estilos**, así que `getComputedStyle`
  devuelve lo de antes —ni siquiera un `element.style.boxShadow = "none"` se ve
  reflejado— y **todo parece muerto, lo esté o no**. Se arregla forzando un
  repintado entre el hover y la lectura (una captura alcanza) y, sobre todo,
  teniendo un **control positivo**: un caso que sí tiene que cambiar. Sin él no
  se distingue «la utilidad no se aplica» de «la medición no se actualizó», y
  las dos veces que acá se dio por muerta una regla fue con esa ambigüedad
  arriba de la mesa.
- **Contarlas con `grep` sobre `className="…"` da de menos.** Así salían 11
  `hover:` y eran 12: `components/KpiCard.tsx` arma la clase en una variable
  (`const clases = "card … hover:shadow-lg"`), que ningún patrón de atributo ve.
- **Las cinco tarjetas de los tableros de Compras, Despacho, Inventario,
  Producción y Remises no usan `.card`**: son `rounded-xl border bg-white` a
  mano, y por eso su `hover:shadow-md` sí anda. O sea que la pantalla que se
  salvó es la que no usó la clase de la casa.

Qué hacer según el caso, con lo que se eligió el 26/11 al lado:

| Caso | Qué va | Por qué no lo otro |
|---|---|---|
| Color de estado en una `.card` | `style={{ borderColor: "var(--borde-aviso)" }}` | Es lo que ya hacen los badges de Mantenimiento. Los tokens `--borde-aviso` y `--borde-alerta` existen para que el mismo hex no quede copiado en tres archivos |
| Tarjeta clicable que se levanta | nada: lo hace `a.card:hover, button.card:hover` en `globals.css` | Acotado a `a` y `button` porque **lo que se levanta es lo que se puede apretar**; una tarjeta de sólo lectura que reacciona al mouse promete un clic que no existe |
| Botón rojo con borde | `.btn-danger` | — |
| Acción destructiva adentro de un `<td>`, al lado de otro ghost | `.btn-ghost-danger` | `.btn-danger` es 14 px con borde y 9×16 contra los 13 px sin borde y 6×10 del ghost: mete un botón de otro peso al lado de su hermano y ensancha una columna que en el teléfono ya va con scroll |
| Hay que forzar un tamaño o un color puntual | el `!` de Tailwind (`!text-xs`), que sí gana | Ya estaba en el repo (`remises/hoy/RouteCard.tsx`) y conserva la intención del autor, que sacar la clase pierde |
| La utilidad no se puede hacer ganar y no hace falta | **se saca** | Una clase que no hace nada y promete que sí es peor que no tenerla |

**Hay una variante que la tabla no puede expresar, porque no es una utilidad
que pierde sino una regla que falta.** Hasta el 04/11/2026 `globals.css`
declaraba un solo `:disabled`, el de `.btn-primary`, así que un
`.btn-secondary`, `.btn-danger` o `.btn-ghost` deshabilitado conservaba su
aspecto entero; y como ninguno de los cuatro `:hover` llevaba guarda
`:not(:disabled)`, además **cambiaba de fondo al pasarle el mouse por
encima**: señalaba «funciono» mientras no hacía nada. Medido ese día
recorriendo las etiquetas JSX de `app` y `components`: **26 botones
deshabilitados en 14 archivos y 9 módulos**, de los cuales sólo 4 traían un
`disabled:opacity-50` escrito a mano. Los cuatro `:disabled` y las cuatro
guardas están ahora en `globals.css`, así que **un botón nuevo lo hereda y no
hay que acordarse**, y `lib/core/botonesDeshabilitados.test.ts` lo fija leyendo
el archivo —como `sw.test.ts` lee `public/sw.js`—: saca las clases del propio
CSS, así que un `.btn-*` nuevo entra solo al control y no hay una lista que se
quede corta.

Lo que hay que saber si se toca: `opacity` **sí** se puede poner al lado de un
`.btn-*` —ninguna de las cuatro la declara, y por eso aquellos cuatro parches
a mano funcionaban—, pero `disabled:cursor-not-allowed` **no**, que es la fila
nueva de la tabla. Un estado deshabilitado que necesite algo más que opacidad
va dentro de la regla de `globals.css`, no en una utilidad al lado.

## Y un modal se escribe `<Modal>`, no `fixed inset-0`

La cuarta de la misma familia, y falla igual de callado: **escribir la capa a
mano no rompe nada.** Compila, se ve bien, cierra cuando se toca afuera — y esa
pantalla vuelve a perder lo que alguien había cargado, que es el bug del que
salió todo esto: alguien estaba registrando una OT, tocó fuera del formulario sin
querer y perdió diecisiete campos.

La capa buena es la de [components/Modal.tsx](components/Modal.tsx), y hace
cumplir una sola regla: **«Cancelar» tira; todo lo demás sale conservando.** El
fondo, la X y Escape significan «salir», y salir nunca destruye nada; el único
que descarta es el botón negativo del formulario. Se pidió exactamente así, y por
eso `Modal` **no dibuja pie ni botones**: el botón negativo lo pone cada
formulario, que es el único que llama a `tirar()`. Si hay algo a medio cargar,
salir pregunta antes, y **el cartel no dice que se pierde nada**, porque no se
pierde: dice que hay algo a medio cargar y ofrece quedarse. Un cartel que miente
enseña a apretar sin leer el próximo, el que sí importaba.

Hoy lo usan **19 formularios**, que son las mismas 19 llamadas a `useBorrador` y
los mismos 19 `tocado={…}`, y hay **cinco excepciones declaradas**: capas a
pantalla completa donde no hay nada escrito que perder — el cajón de navegación
del teléfono (`Sidebar`), el panel del Asistente, la foto «Ampliada» de
`CuadernoClient`, el propio `ConfirmProvider` e `InfoTip`. **Las dos últimas
aparecieron sólo porque el chequeo busca también la otra escritura**
—`position: "fixed", inset: 0` en un `style`—, que el `fixed inset-0` de las
clases no ve.

Lo detecta `node scripts/revisar-modales.mjs`, que al 22/12/2026 da **ROMPE 1 ·
MIRAR 0** y **no está en el CI**, por lo mismo que `revisar-responsive`
y `revisar-exportaciones`: hasta que la lista de excepciones aguante unas
semanas, un CI rojo por falsos positivos no lo mira nadie. El argumento entero
para que exista está medido: **entre el 11/11 y el 13/11/2026 los modales pasaron
de 45 a 48, tres de ellos escritos a mano. Dos días.** Sin algo que lo note, la
inconsistencia que se acaba de ordenar vuelve sola. **Esa es la cuenta
histórica; la de hoy es otra**: al 16/11/2026 el árbol tiene **56** `<Modal>`
(56 `alSalir=`), y si este número y el árbol discrepan, manda el árbol.

**Y el piso dejó de ser cero, así que se dice de dónde sale ese 1** — un
renglón que promete que cualquier hallazgo es tuyo deja de servir el día que el
piso no es cero: es `NuevoProveedorModal.tsx:168` (commit `d2f81895`, del
24/11/2026), una capa escrita a mano y ya en `main`. Lo que hay que mirar es si
aparece **algo más** que ésa. Y es exactamente lo que el script vino a atrapar:
dos semanas después de ordenar los modales, volvieron a entrar dos a mano — la
otra, la de `ReponerClient.tsx`, se pasó a `<Modal>` en `ac92bfd7`. La que
queda no está arreglada acá a propósito, porque es la pantalla de otra sesión y
elegir entre `<Modal>` y una excepción declarada pide leer para qué es esa capa,
no sólo callar al script.

Lo que no se deduce del código:

- **El borrador vive lo que vive la app, y no más.** Es un `Map` a nivel de
  módulo ([lib/core/borradorDeFormulario.ts](lib/core/borradorDeFormulario.ts)) y
  no `localStorage` ni `sessionStorage`: se preguntó, y se pidió que **no
  sobreviva a cerrar la app**, porque lo que se guarda en el teléfono sobrevive a
  todo y reaparecería días después sobre un trabajo que ya no es ése. Lo que se
  pierde, aceptado a propósito: **recargar la página también lo borra.** El caso
  a resolver era el formulario que se cierra por un toque de más, no el navegador
  que se va.
- **La clave lleva de dónde salió el formulario, y no sólo qué registro edita**
  (`claveDelBorrador`). Un alta en blanco y una prellenada desde un aviso son dos
  formularios distintos aunque se llamen igual, así que no se pisan; dos altas
  desde el mismo aviso sí comparten clave, porque es el mismo trabajo retomado.
  Lo que eso evita: se abre la OT 2905, se escribe, se cierra, se abre la 2907 —
  **perder lo escrito se nota en el acto; que reaparezca sobre el registro
  equivocado no se nota nunca.**
- **El borrador guarda sólo lo que se tocó** (`soloLoTocado`), y al retomarlo lo
  apoya sobre el registro **tal como está ahora** (`conElBorrador`). El motivo es
  el `PATCH` único de la OT: `RegistrarOTModal` manda juntos las horas, el
  contratista, los tres operarios y la falla, así que un borrador con el objeto
  entero reescribiría encima lo que otro corrigió mientras tanto. Y desde el
  16/10/2026 la app vive instalada en los teléfonos, así que «mientras la app
  esté abierta» puede ser días.
- **Una sola vara, no dos.** Una pantalla que se guarda su propia copia congelada
  del inicial al lado de la del hook revierte a la vieja después de guardar:
  `asentar()` mueve la vara del hook y no la copia, así que «Descartar» devuelve
  la foto de **antes** de guardar y el siguiente «Guardar» la manda encima de lo
  recién guardado. Costó un defecto real en el detalle de una orden de servicio.
  Quien descarta es `tirar()`, que ya vuelve a la vara buena. La única excepción
  está anotada donde vive: `HojaDePersona`, con paneles que se descartan por
  separado, donde `tirar()` se llevaría también lo que se está escribiendo en el
  otro — y lo que la mantiene sana es que en ese archivo **nadie llame a
  `asentar()`**.
- **Un guardado tiene tres finales y la pantalla elige uno.** `tirar()` vuelve a
  «cómo nació», y es el del guardado que **cierra** el formulario, porque al
  reabrirlo se monta de nuevo contra el registro ya actualizado. `asentar()` hace
  que lo que está en pantalla **pase a ser** cómo nació: no cambia nada de lo que
  se ve, y es el del guardado que **deja el formulario abierto**. El tercero es
  ninguno de los dos: `RegistrarOTModal` hace un `POST` y después un `PATCH`, y
  si el segundo falla el modal queda abierto con el error y lo cargado tiene que
  seguir ahí. Elegir mal no se ve como un error, y es la otra puerta del defecto
  de arriba.
- **El `ConfirmProvider` se monta una sola vez, en `app/(app)/layout.tsx`.** La
  lista por módulo se quedaba corta sola: el 11/11/2026 eran dos módulos con un
  modal y sin proveedor, y el 13/11 eran tres, porque apareció `mis-pedidos`
  entre una fecha y la otra. Importa porque `useConfirm()` **rompe a propósito**
  sin proveedor —devolver `false` se leería como «el usuario canceló»—, y esa
  mentira dejó muerto el botón «Pedir» de `/inventario/stock` nueve días sin que
  el build ni los tests lo notaran (el commit que lo arregló es `f58034d7`, y
  ahí está medido: fallaba en los 62 artículos con un RI abierto y andaba en los
  otros 1.113, que es por lo que nadie lo vio). `app/cargar/CargarClient.tsx` monta el suyo
  porque vive fuera del grupo `(app)`.

**Tres pantallas quedaron sin borrador a propósito** —el tablero de
Mantenimiento, `ejecuciones` y `mantenimientos`—, y cada una lo dice al lado de
su `<Modal>`, que es donde alguien lo va a buscar. El motivo es la forma de esas
pantallas y no una preferencia: el estado del formulario vive en el componente de
la página, que no se desmonta; **cada camino que lo abre lo reescribe entero**
—vacío en unos, con los valores del registro que se va a editar en otros—, así
que lo tipeado antes no sobrevive de todas formas; y la clave tendría que llevar
el registro que se está editando, que recién se sabe al abrirlo. Una clave fija haría **lo peor de los dos mundos**: lo
escrito para un registro reapareciendo sobre otro, que es justo lo que la clave
existe para impedir. Migrarlas es sacar el cuerpo del modal a su propio
componente, que se monte por registro — y es la misma razón por la que el hook va
en el componente que **se monta y se desmonta con el formulario** y no en la
pantalla que lo contiene: en `EquipoDetalle`, vivir arriba dejaba el modal
reabriendo con el estado **anterior** preseleccionado, y un clic revertía el
equipo.

## Y en el iPhone se rompen tres cosas que no se ven desde acá

La cuarta de la misma familia, y la más difícil de atrapar: estas tres **no
rompen nada y además se ven bien en Chrome y en Android**, así que no las ve
`tsc`, ni el build, ni `revisar-responsive`, ni nadie que pruebe en la
computadora. Fallan sólo en WebKit — Safari, y en el iPhone también Chrome,
que usa el mismo motor. Arregladas el 03/12/2026 y fijadas en
[lib/core/safariEnElTelefono.test.ts](lib/core/safariEnElTelefono.test.ts),
que lee los archivos de verdad como `botonesDeshabilitados.test.ts`.

**Un campo de menos de 16px hace que iOS agrande la página solo**, y no la
devuelve al soltarlo: queda en ~114%, el contenido deja de entrar en la
pantalla y hay que arrastrarla de costado para leer el resto del formulario.
`.input` declaraba 14px, o sea que el zoom saltaba en los 278 usos de esa
clase repartidos en 52 archivos — y en `/login`, que es la primera pantalla
que ve cualquiera que entre desde el teléfono. Lo arregla un `@media (pointer:
coarse)` en `globals.css`, con dos cosas que no se deducen leyéndolo: va por
**puntero y no por ancho**, porque la condición es el aparato y no la ventana
—con el breakpoint `md` quedaban afuera el iPad y el iPhone acostado, que
zoomean igual—, y **nombra `.input` además de las etiquetas**, porque un
`input` pelado pesa (0,0,1) y pierde por especificidad contra el `font-size`
de esa clase: la regla quedaría escrita y sin efecto, que es peor que no
estar. Lo que **no** se hace es `maximum-scale=1` en el viewport: apaga el
zoom en vez de no provocarlo, y le saca el gesto de agrandar a quien lo
necesita para leer.

**Y `viewportFit: "cover"` obliga a descontar los bordes del aparato.** Está
declarado en `app/layout.tsx`, que es lo que deja que la app llegue hasta el
borde físico de la pantalla — y con la app instalada (`display: "standalone"`)
no hay barra del navegador que separe. Hasta esa fecha el **único** lugar de
todo el sistema que miraba un `safe-area-inset` era `BarraInstalar`, que
devuelve `null` justo cuando hace falta: si la app ya está instalada no hay
nada que ofrecer, y la app instalada es la que corre a pantalla completa. O
sea que en el iPhone instalado el botón del menú y el logo quedaban **abajo
del reloj y la isla dinámica**, y el último renglón de cada pantalla abajo de
la raya del gesto. Hoy son cuatro lugares y cada uno por su motivo: el
**encabezado** descuenta el de arriba —y por eso es `min-h-14` y no `h-14`,
para poder crecer en vez de comerse su propio contenido—, el **`<main>`** el
de abajo, el **armazón** los dos costados (la muesca se come 44 px con el
teléfono acostado) y el **cajón del menú** los suyos, porque al ser `fixed` se
mide contra la pantalla y el `env()` del armazón no lo alcanza. Si agregás
algo `fixed` al armazón, le toca traerse los suyos.

**Y una columna `sticky` no convive con `border-collapse`.** WebKit recorta la
celda en esa combinación y la columna fija deja de quedarse quieta, así que en
una tabla que scrollea de costado —que en 375 px son todas— se pierden los
rótulos de fila. La grilla de Disponibilidad era la única del proyecto que
juntaba las dos cosas; va con `border-separate border-spacing-0`. Y lo que se
rompe en silencio al copiar ese patrón: **fuera del modelo colapsado, un borde
declarado en el `<tr>` no pinta en ningún navegador**, así que las líneas de
fila viven en los `<td>`. Honestidad sobre esta tercera: las fuentes son
secundarias y no hay un bug abierto que lo diga con todas las letras, y desde
este repo no se puede probar en Safari. El modelo separado es correcto en los
tres motores igual, así que en el peor caso el cambio no hace nada.

Y una trampa que no es de Safari sino del escaneo, y que muerde justo al
documentar esto en el código: `revisar-responsive` busca el contenedor con
scroll en las **doce** líneas de arriba de cada tabla, con un `grep` que no
saca los comentarios. Un comentario largo entre el `<div>` y la tabla la deja
sin contenedor a los ojos del script, y nombrar la etiqueta entera con sus
signos dentro de la prosa le inventa una tabla más. Las dos cosas dan MIRAR
sobre tablas que están bien, y las dos pasaron escribiendo esto.

## Y el nodo que se guarda como PDF va en `display: block`

La quinta de la misma familia, y la que más caro sale porque **lo que se rompe
no es la pantalla sino el archivo que se reparte**. Hay cinco pantallas que
guardan un PDF con `html2pdf` —las OT, la planificación del taller, la hoja de
ruta de Remises, el legajo de un empleado y el reporte de ensayos de Calidad— y
todas rasterizan un nodo del DOM con `html2canvas`.

**Si ese nodo no es `display: block`, `html2canvas` dibuja sólo los
descendientes posicionados y tira el resto sin decir nada.** Medido el
04/12/2026 en el reporte de ensayos: con el nodo en `inline-block` —puesto para
que el encabezado se estirara hasta la tabla más ancha— el PDF salía con la
columna verde de rótulos, las dos flechas de desvío y **nada más**: ni un
número, ni un nombre de producto, ni el logo. En pantalla se veía perfecto, y
ni `tsc`, ni el build, ni los tests, ni `revisar-responsive` pueden verlo,
porque lo que falla es el clon que arma `html2canvas` del otro lado.

Y lo que hay que saber para no volver a intentarlo: **`inline-block` no hacía
falta**. `html2canvas` clona el nodo y le da el ancho de su `scrollWidth`, así
que el encabezado y el pie se estiran solos hasta la tabla y **el desborde
horizontal se captura entero**. Comprobado ese día con la ventana en 375 px:
nodo de 338, tabla de 830, y el PDF salió con las seis columnas.

El corolario para cualquier cambio en una de esas cinco: **mirar el PDF, no la
pantalla.** Se puede sin bajar el archivo — el mismo encadenado de `html2pdf`
corta en `.toCanvas().get("canvas")`, y ese canvas se pega en un `<img>` y se
mira.

## Un aviso nuevo sale por dos lados, y hay un tercero que se gana aparte

Desde el 18/10/2026 el SdG manda **un resumen por push**: una notificación por
persona con lo que tiene para mirar en sus módulos, a las 11:30 UTC (8:30 de
Argentina), después del último sync. **Era diario y desde el 17/11/2026 manda
sólo los lunes** —el movimiento del día lo avisa ahora un cron cada quince
minutos, más abajo—, aunque la corrida sigue siendo diaria. Cada uno las prende en **Mi
cuenta → Notificaciones**, y **por aparato** — la clave de `push_suscripciones`
es `(usuario_id, endpoint)`, así que el celular y la computadora son dos filas.

Lo que hay que saber antes de tocar un módulo: **si agregás un aviso a
`lib/home/avisos.ts`, va a la campana y al push**. Los dos salen de
`avisosDeUsuario()`, a propósito, para que no puedan decir cosas distintas. O
sea que un aviso mal calibrado ya no es una campanita de más: es una
notificación en el teléfono de alguien.

**Pero no dicen lo mismo: la campana muestra el stock y el push el
movimiento.** Desde el 18/10/2026 el push dice lo que **se movió** —«3 más ·
Órdenes de trabajo atrasadas»— y los **lunes** manda los totales. El motivo
está medido: contando stocks, el push de
mañana decía lo mismo que el de hoy. «Facturas en el buzón sin vincular: 1»
dijo lo mismo trece días; hay **un solo service en todo el sistema**, así que
«15 equipos sin service» no podía bajar; 19 de las 23 OT atrasadas tienen más
de una semana y la más vieja es del 11/12/2025. Y la prueba de que ya costó: de
13 personas, las dos únicas que probaron las notificaciones en serio tenían
**los 13 avisos descartados** cada una — descartar era la única defensa contra
un mensaje que se repite.

**Y desde el 17/11/2026 el movimiento no espera al día siguiente: lo manda un
cron propio cada quince minutos** (`app/api/cron/avisos-al-instante`), dentro
de la misma ventana 7:00–21:00 que el resto de los avisos al instante. El
resumen de las 8:30 **sigue corriendo todos los días pero manda sólo los
lunes**, con los totales. Se pidió así: que una ausencia cargada y cualquier
novedad se sepan enseguida, y por push y no por correo.

Seis cosas que no se deducen del código:

- **La `cantidad` de un aviso se compara contra el vistazo anterior**
  (`avisos_vistos`, una fila por aviso que se pisa unas 56 veces por día), y
  **no** contra la foto del día anterior. Son dos tablas y dos relojes:
  `avisos_fotos` tiene una fila por aviso **y por día** y es contra la que se
  calculan los totales de los lunes —su fecha es además la idempotencia de ese
  cron—, así que mezclarlas rompe el delta semanal. Si cambiás **qué cuenta**
  un aviso sin cambiarle el id, la corrida siguiente saca una novedad falsa del
  tamaño del salto. Id nuevo para conteo nuevo.
- **La familia `salud-*` avisa por el flanco y no por el número.** Su
  `cantidad` es la racha de corridas fallidas, y con diez sincronizaciones
  corriendo seis veces por hora esa racha sube unas seis veces por hora
  mientras el recurso siga roto: tratarla como un conteo son **hasta 56 pushes
  en un día por un solo sync caído**. Así que se avisa cuando pasa de sana a
  rota, una vez. Que un recurso arreglado y vuelto a romper avise de nuevo
  **depende de que el vistazo se guarde reemplazando y no acumulando** — las
  dos mitades se sostienen juntas y están atadas con tests de los dos lados.
- **Un aviso nuevo tiene que declarar su `modulo` en `lib/home/avisos.ts`**, o
  por el camino instantáneo no le llega a nadie —o le llega a todos, según la
  rama, y las dos cosas por accidente—. Esa relación vivía implícita en la
  llamada al conteo, que se hacía una vez por persona; el instantáneo calcula
  **una sola vez para los dieciséis** y filtra después, así que ya no hay dónde
  aplicarla. Las entradas **de la tabla** sin módulo son las transversales —la
  Agenda, la mensajería y las tareas, que son las tres de `ES_POR_PERSONA`— y
  la de las casillas sin buzón, que la acota `DE_UNA_LISTA`. Y **los ids que se arman en el momento no están en esa
  tabla y no pueden estar**: `ritmo-` lleva el módulo adentro, `salud-` es del
  sistema a propósito, y `mant-ciclo-sospechoso-` se declara por prefijo en
  `moduloDelAviso.ts`. Ése último ya se escapó una vez —sin módulo, el push de
  una sospecha de ciclo le llegaba a quien sólo tiene Remises—, así que hay un
  test que **lee `avisos.ts`** y exige que todo id dinámico tenga su prefijo
  declarado.
- **Los lunes son la red, no un extra.** Contando sólo movimiento, algo que
  dejó de moverse no se nombra nunca más — y hay una OT atrasada desde
  diciembre de 2025. Si sacás el recordatorio semanal, el depósito se pudre en
  silencio. Y **el cron diario no se saca de `vercel.json` aunque mande sólo
  los lunes**: además escribe `avisos_fotos`, que es contra lo que se calculan
  esos totales y es el candado contra el reenvío.
- **Un aviso con lista de responsables va a la lista.** `compras-por-aprobar`
  va a `compras_aprobadores` y no a todo el que vea Compras: medido, le llegaba
  a 6 personas y 3 no podían aprobar. Los administradores siguen recibiendo
  todo lo demás. Ése además **queda afuera del instantáneo**, porque ya avisa
  solo al nacer el requerimiento y llegaría dos veces por lo mismo.
- **Las ausencias cargadas son un push y no un aviso de la campana.** Su id
  —`rrhh-ausencias-cargadas`, en `lib/rrhh/ausenciasRecientes.ts`— no está en
  `lib/home/avisos.ts` y no hay que buscarlo ahí: una ausencia cargada no queda
  pendiente de nada, así que no hay stock que contar y en la campana sería un
  número que sólo crece. Se cuenta por **`created_at` y nunca por
  `fecha_desde`**: la mediana entre que una ausencia empieza y que alguien la
  carga es de **33 días**. Le llega a todos, que es lo que se pidió, y es una
  audiencia **distinta** de la del correo de RR.HH. de las 15:50, que va a doce
  encargados con el detalle del día.

Y una trampa que no se deduce del código: **la `cantidad` de un aviso de ritmo
no cuenta cosas.** Es cuántos umbrales lleva el módulo sin cargarse, y existe
sólo para que descartarlo no lo traiga de vuelta mañana. Por eso el resumen los
imprime sin número — si no diría «9 · Trituración: hace 36 días que no se
carga». Está fijado con un test en `lib/home/resumenDeAvisos.test.ts`.

**La salud de las sincronizaciones también sale por estos dos lados**, y se
declara a mano. Desde el 05/11/2026 `avisosDeSalud` (en `lib/home/avisos.ts`)
emite **un aviso por recurso caído** de `ultima_sincronizacion`, sólo para
`admin_sistema`. **El aviso siempre lleva a `/administracion/salud`; el push,
sólo cuando va solo.** Con dos o más avisos, `resumirParaPush` y
`resumirElMovimiento` mandan `url: "/"`: es el diseño del resumen diario y vale
para todos los avisos, no una excepción de éste, así que un resumen con la salud
y otro aviso abre el inicio y desde ahí hay que llegar a la pantalla por la
campana. Lo que hay que saber antes de tocarlo, porque nada de esto se deduce
del código:

- **La tolerancia de cada recurso se declara en `REGISTRO`**
  ([lib/core/saludDeLasSincronizaciones.ts](lib/core/saludDeLasSincronizaciones.ts)),
  con la medición que la justifica al lado, y **no se deriva ni del cron
  declarado ni de la historia del recurso**: los crons de Actions declaran una
  frecuencia y corren otra (`mantenimiento/ordenes` declara cada 15 minutos y
  corre cada ~3,5 h), y una tolerancia sacada de la propia historia
  normalizaría la escasez. Un recurso que aparece en la vista sin estar
  declarado **no queda mudo: sale como el aviso `salud-sin-declarar`**
  (`recursosSinDeclarar`), así que **agregar una sincronización nueva obliga a
  declararla**. Es la misma defensa que `revisar-exportaciones`: no decide si
  algo está bien, hace que nadie agregue uno sin haber dicho qué espera de él.
- **Y `recursosSinDeclarar` tiene un lado ciego, que costó dos recursos.** Mira
  **lo que la vista trae**, así que atrapa «escribe sin declararse» y no puede
  ver lo contrario: **un recurso que el cron corre y que nunca escribe una fila
  jamás llega a la vista**. Medido el 17/11/2026, les pasaba a `periodicas` y
  `ciclos` —las dos únicas entradas de `SINCRONIZACIONES` que **generan**
  órdenes en vez de espejar una planilla—: no llamaban a
  `registrarSincronizacion`, tenían cero filas y no estaban en `REGISTRO`. O
  sea que el día que `generarLasEncadenadas()` empezara a tirar en cada
  corrida, el único síntoma habría sido que no nacen OT, **en silencio** — y
  una orden que no nace no se atrasa, así que `mant-atrasadas` tampoco la
  nombra. Lo cierra `generarYAnotar` en `lib/mantenimiento/sincronizar.ts` y un
  test que cruza `SINCRONIZACIONES` contra `REGISTRO`, o sea **del código a la
  tabla** en vez de de la tabla al código. Dos cosas de ahí: la decisión de qué
  es una corrida fallida vive en `porQueFallaron`, y es que **un ciclo que no
  se pudo crear ya lo es** —si los cuatro fallan porque la planilla no se deja
  escribir, el generador termina perfecto y no nace ninguna orden—; y la
  tolerancia de las dos es 24 h **porque a las seis las corre el mismo bucle
  del mismo cron**, medido sobre las 1.000 corridas canónicas de
  `mantenimiento/ordenes` (hueco mayor 15,4 h, mediana 0,2 h). **Si agregás una
  sincronización que genera en vez de espejar, tiene que anotar su corrida**:
  declararla sola no alcanza, porque sin filas sale «nunca corrió» para
  siempre.
- **Exceptuar no es no mirar: las tres familias.** Una entrada con
  `toleranciaHoras: null` tiene que decir en cuál cae y por qué, porque cada
  una es un caso donde «una corrida vieja o fallida es un problema» da una
  alarma falsa: `solo-escribe-si-hay-algo` (`agenda/aviso_de_google`: su fila
  sólo existe cuando hubo algo que decir, así que su edad no mide nada y un
  fallo quedaría clavado hasta el próximo aviso), `se-ve-en-otro-lado`
  (`agenda/pendientes`: un fallo ahí ya se ve en el evento) y
  **`apagado-a-proposito`**, que además **lleva quién lo levanta**
  (`quienLoLevanta`). Esa última es la que importa: sin ella lo primero que
  hace el sistema es **reintroducir el rojo permanente** que el comentario de
  `.github/workflows/calidad-envases-bajada.yml` ya había evitado al apagar su
  cron —«un fallo esperado que se ve igual que uno real entrena a no mirar
  ninguno»—, porque `calidad/envases_bajada` no corre por decisión y de
  otro modo quedaría en rojo para siempre. **Volver a encenderlo pide descomentar
  el `schedule:` de ese workflow, y no alcanza con eso**; la entrada del registro
  lo dice completo: antes hay que correr `scripts/simular-bajada-envases.mts` y
  que dé **cero diferencias reales**, porque con el SdG atrasado la bajada
  borra de la planilla lo que
  cargó la gente y el SdG no vio —el ensayo del 19/10 destapó 18 movimientos— y
  nadie lo relacionaría con esto; después `EL_SISTEMA_MANDA_EL_KARDEX` en `true`
  y volver a proteger la pestaña (el «CÓMO SE VUELVE A CORTAR» de
  `lib/calidad/envases/sincronizar.ts`). **Y al reencenderlo, la entrada deja de
  ser excepción y pasa a llevar `toleranciaHoras`**: si no, el recurso vuelve a
  correr y queda sin vigilar.
- **`agenda-pasos-caidos` y `agenda-salud-sin-comprobar` se retiraron** el
  05/11/2026: hacían para dos pasos lo que esto hace para todos, y dos avisos
  de salud con umbrales distintos diciendo cosas parecidas es lo que salir de
  una sola función evita. Sus ids quedan huérfanos en `notificaciones_descartes`,
  **lo cual es inofensivo** —nunca más coinciden con nada— y **no se reusan**:
  hacerlo le entregaría a quien los descartó un aviso ya silenciado que nunca
  vio. Lo que **no** se retiró es `lineasDeSalud`, que sigue dibujando el
  detalle de la Agenda en `/agenda`, ni las dos exclusiones razonadas de
  `PASOS_CON_GOOGLE`.
- **`cuantoLlevaMal` mide cosas distintas según el estado, y es a propósito.**
  Es la `cantidad` del aviso y existe para una sola cosa: **crecer mientras el
  problema siga**, porque `filtrarDescartadas` pide `cantidad > cantidad_vista`.
  En una `vieja` son las tolerancias enteras de silencio
  (`cuantasTolerancias`). **En una `nunca` no crece: es el piso fijo de 1**, porque
  sin ninguna corrida no hay desde cuándo contar, y ahí vale lo mismo que se dice
  más abajo del fallo con 1 fijo: **un descarte lo calla mientras su cantidad no
  pase de 1**. Y el descarte es **del recurso y no del episodio** —el id es
  `salud-${clave}`, no depende del estado y nada lo limpia al recuperarse—, así
  que si después ese recurso falla una vez o queda `vieja`, su cantidad arranca
  otra vez en 1 y sigue mudo. Hoy es inalcanzable —la revisión del 11/11/2026
  midió que el único recurso declarado sin filas, `envases_bajada`, está
  exceptuado—, pero no es
  hipotético: un recurso recién declarado, o `canales` y `barrido` el primer día
  de un despliegue (ver `docs/AGENDA.md`), salen «nunca corrió» hasta que corren.
  En un `fallo` son las **corridas fallidas seguidas**
  (`rachaDeFallos`, leída de `sincronizaciones`), y **no se puede medir con el
  tiempo**: un cron que falla pero sigue corriendo reescribe su fila cada vez,
  el silencio nunca pasa de unas horas y la cuenta quedaría en 1 para siempre.
  Medido el 05/11/2026, `calidad/carbonilla-odoo` —el único fallo real de ese
  día— falla todos los días a las 08:00, contra una tolerancia de 36 h. Con 1
  fijo, **un solo descarte dejaría un recurso roto y mudo para siempre**:
  campana, push y el recordatorio de los lunes. Por la misma razón ese número
  **no se imprime en ninguna superficie, y desde el 11/11/2026 tampoco en la
  campana**: lo decide `suNumeroSeMuestra`
  ([lib/home/notificaciones.ts](lib/home/notificaciones.ts)), que calla los
  relojes y las familias `ritmo-` y `salud-`, y es el mismo criterio que usa el
  push. Antes el prefijo se miraba sólo del lado del push, así que la campana
  dibujaba la racha como insignia y la sumaba al total del ícono: con dos
  recursos caídos el 11/11/2026 eso daba **+17** (8 + 9), diecisiete de nada.
  Con un aviso por paso de la Agenda ese aporte estaba acotado a 2; con uno por
  recurso dejó de estarlo. Hoy cada aviso así cuenta **1** —no 0, que apagaría
  la insignia—, de modo que el número de la campana vuelve a ser cuántas cosas
  hay para mirar.
- **`ultima_sincronizacion` es una unión, y `compras/planilla` no sale de
  `sincronizaciones`**: la sintetiza `compras_sincronizaciones` (migración
  `20261023104622`), donde «anduvo» es `error is null` porque no hay columna
  `ok`. Buscarla en la tabla común —que tiene 0 filas de ese recurso, medido— no
  daba error ni daba cero: **daba una racha de 1 para siempre**, por el camino de
  éxito y sin una línea en el log, indistinguible de un recurso que acaba de
  fallar. Compras es el espejo de más tráfico del sistema. La excepción está
  declarada en `DE_OTRA_TABLA`, y «ninguna fila» ahora devuelve `null` y se va
  por el camino que **sí** loguea, para que la próxima unión que alguien agregue
  a la vista sin declararla **grite** en vez de pasar por sana. Si agregás una,
  la entrada va ahí.
- **`salud-sin-comprobar` no tiene estado del que sacar una racha**, porque lo
  que falló es la lectura: su `cantidad` es **el día** (días desde la época, en
  fecha de Argentina), de modo que el descarte dura una jornada. Es el único
  aviso cuyo número es un reloj, y por eso vive en `CRECE_CON_EL_DIA`
  ([lib/home/notificaciones.ts](lib/home/notificaciones.ts)), con dos
  consecuencias que hay que mantener juntas: **queda afuera del movimiento
  diario** —sin eso se anunciaría todas las mañanas, que es justo lo que dejó a
  las dos personas que probaron las notificaciones en serio con los 13 avisos
  descartados— y **cuenta 1 en el total de la campana, ni su número ni 0**
  (`totalDeLaCampana`): con 0 la campana no dibuja insignia y el aviso de que
  **el vigilante quedó ciego** sería invisible salvo que alguien abriera el
  panel. Por eso la lista no vive en `lib/home/avisos.ts`: la necesitan las tres
  superficies y la campana, que es un componente de cliente, no puede
  importarlo.
- **En el push la salud va primero, y en la campana no.** `avisosDeUsuario` los
  agrega al final —son de `admin_sistema` y no tienen por qué desplazar a los
  de los módulos, que son de todos—, pero el push **nombra tres y resume el
  resto**, así que ahí «al final» quiere decir «en el "y N más"». El resumen
  diario lleva movimiento y la lista queda corta, pero **el de los lunes lleva
  totales**: la de un administrador pasa de diez avisos y la salud caía fuera
  de los tres nombrados **todas las semanas, por construcción**. Y los lunes
  son la red: un recurso caído hace semanas ya no mueve nada, así que si el
  lunes tampoco lo nombra, no lo nombra nadie. Lo hace `saludPrimero`, dentro
  de [lib/home/resumenDeAvisos.ts](lib/home/resumenDeAvisos.ts) y **sólo ahí**
  — tocarlo en `avisosDeUsuario` le cambiaría también el orden a la campana.
- **Una trampa documentada y no detectada: RLS.** `sinComprobar` cubre que la
  lectura falle, **no que una policy la deje vacía**: una policy que tapa la
  vista no da error, devuelve `data` vacía, y eso entra por el camino bueno como
  una lista de «nunca corrió» falsos. Hoy no muerde porque
  `sincronizaciones_select` es `to authenticated using (true)` (migración 037) y
  la vista es `security_invoker`. **Si alguna vez se angosta esa policy**, la
  campana y `/administracion/salud` —que leen con la sesión— mienten juntas; el
  cron del resumen no, porque lee con el cliente admin.

**Todo esto depende de la migración `20261105092248`** (la columna `canonico`,
ver «Hay un segundo despliegue escribiendo en esta base»), **que ya está
aplicada** (medido el 11/11/2026). Sin ella, cuando las dos corridas dicen
`production` la vista desempata por la más reciente, que suele ser la del otro
despliegue: el aviso sonaría por un recurso que en producción anda bien —o,
peor, un fallo real quedaría tapado porque el otro lo mostró sano—.

**Y `rachaDeFallos` también filtra por `canonico`**, desde el 11/11/2026: antes
no lo hacía, con el argumento de que el error sólo podía ser «de más y no de
menos» porque al otro despliegue le faltan las credenciales de Google y
siempre falla. **Era falso.** Ese despliegue escribe `ok = true` en
`agenda/canales` y `agenda/pendientes` todos los días a las 05:30, media hora
después del canónico; así que el día que fallara la corrida buena de `canales`,
la fila ajena pasaba a ser «la última que anduvo», no quedaba ninguna fallida
después y la racha se clavaba en **1 para siempre** — un descarte y ese canal
no vuelve a sonar nunca, que es justo lo que la racha vino a evitar. Y ya
mentía al revés: `produccion/molinos` daba **9** contando las ajenas y **4**
filtrando, y ese número sale impreso en el push. El filtro es
`not canonico is false` y **no `canonico = true`**, porque las 3.907 filas
anteriores a la migración la tienen en `null` y exigir `true` tiraría la
historia entera: es la misma regla de «preferir y no filtrar» de esa migración.
`contarEnCompras` sigue sin filtrar porque `compras_sincronizaciones` **no
tiene la columna**, así que de ese lado no hay con qué distinguir un despliegue
del otro.

El diseño y lo que se verificó están en
[el spec de la app instalable](docs/superpowers/specs/2026-10-16-app-instalable-design.md),
que lleva las cuatro fases: instalar y verse bien (hecha), avisar (hecha), leer
sin señal y cargar sin señal (sin empezar).

**El tercer lado es el aviso al instante, y no se hereda: se pide a mano.**
Desde el 18/10/2026, cuando algo queda esperando la decisión de una persona
—hoy **tres** cosas: un requerimiento de compra, una orden de servicio y, desde
el 31/10/2026, una pregunta de Mantenimiento a Compras por un repuesto que
falta— quien tiene que decidir recibe un push en el momento, sin esperar al
resumen. Lo manda
`avisarAQuienDecide()` de [lib/core/avisoAlInstante.ts](lib/core/avisoAlInstante.ts),
y lo importante es lo que **no** hace: **agregar un aviso a `lib/home/avisos.ts`
no lo vuelve instantáneo**. Eso se decide ahí, a mano, y pasando las tres
condiciones que el encabezado de ese archivo deja escritas:

1. hay una **persona nombrada** esperando —una lista concreta como
   `compras_aprobadores`, no "el módulo"—;
2. **nada avanza** hasta que decida;
3. **acaba de pasar** — un estado que lleva tres días igual no es noticia a
   ninguna hora, y para eso está el resumen.

**Hay una cuarta forma de interrumpir, y cumple sólo dos de las tres.** Desde el
03/11/2026 la Agenda manda un push cuando Google avisa que alguien movió o
borró un evento (`lib/agenda/avisoDeDivergencia.ts`): cumple la 1 —el dueño y los
invitados— y la 3, pero **no la 2**, porque nada se frena hasta que alguien
decida. **No pasa por `avisarAQuienDecide()`**, y se mandó porque se pidió
instantáneo: es un precedente y **no un permiso**. «Ya hay uno que cumple sólo
dos» no vuelve válido al siguiente, y por eso el encabezado de
`lib/core/avisoAlInstante.ts` lo nombra al lado del portón. Lo que lo hace
sostenible son las dos reglas de abajo que sí heredó —una notificación por
invocación y la ventana 7:00–21:00 sin encolar— y que **divergencia sean sólo
borrado y movido**; el detalle está en [docs/AGENDA.md](docs/AGENDA.md). Si
agregás un emisor instantáneo, sea por ese archivo o por afuera, anotalo allá.

**Y hay una quinta, que no cumple ninguna de las tres y por eso es otra cosa.**
Desde el 17/11/2026 el cron `avisos-al-instante` manda cada quince minutos lo
que se movió desde la corrida anterior. No hay una persona nombrada esperando
—le llega a todo el que vea ese módulo—, nada se frena hasta que alguien
decida, y lo que cuenta es un delta y no un hecho puntual. **No es un aviso al
instante en el sentido de las tres condiciones: es el resumen diario, más
seguido.** Se lo nombra acá para que no se lo confunda con el portón: lo que lo
hace sostenible es lo mismo que al resumen —una sola notificación por persona y
por corrida, y nunca el total sino lo que cambió— más la ventana que sí heredó.
Pedir que algo entre ahí no es pedir pasar por `avisarAQuienDecide()`: alcanza
con que sea un aviso de `lib/home/avisos.ts` con su módulo declarado.

**Y una sexta, que como la de la Agenda cumple sólo dos de las tres.** Desde el
19/11/2026 el cron `mantenimiento-recordatorios` manda, de lunes a sábado a las
08:00, un push a quienes administran Mantenimiento cuando una orden se atrasó y
otro cuando una arranca en dos días. Cumple la 1 —hay destinatarios nombrados— y
la 3 —acaba de pasar—, pero **no la 2**: nada se frena porque la orden esté
atrasada. **No pasa por `avisarAQuienDecide()`**, y es otro precedente y no un
permiso, igual que el de la Agenda. Dos cosas lo hacen sostenible: manda **una
notificación por persona y por corrida**, y como el domingo no sale, el lunes y
el sábado miran más días para no dejar uno huérfano. Y arrastra el lado ciego de
los otros tres crons de push (`avisos-diarios`, `avisos-al-instante` y
`remises-notificaciones`): **no escribe en `sincronizaciones`**, así que si se
muere nadie se entera. El detalle, en la sección `## Cuándo una OT está atrasada,
y quién se entera` de [docs/MANTENIMIENTO-INTEGRACION.md](docs/MANTENIMIENTO-INTEGRACION.md).

Tres cosas más que no se deducen del código, y que son las que evitan que esto
termine en que alguien apague las notificaciones:

- **Una notificación por corrida, no una por ítem.** La sincronización de
  Compras trae mediana 2 y hasta 16 filas nuevas de una vez; una por ítem son
  picos de dieciséis pushes juntos, que es exactamente lo que el resumen diario
  evita. De ahí sale gratis el freno contra una pegada de 200 filas en la
  planilla.
- **Ventana 7:00–21:00 de Argentina, y fuera de ella no se encola nada.** El
  resumen de las 8:30 ya cuenta los `PENDIENTE` sin mirar cuándo entraron, así
  que el repesque existe sin código. Hasta el 05/11/2026 decía acá que el cron
  de Compras corre 09:00 UTC —las 6 de la mañana— y queda afuera a propósito:
  **eso dejó de ser cierto**, porque ahora corre cada 10 minutos y pasa por
  toda la ventana.
- **Y de ahí sale la trampa que ese cambio dejó armada, que hay que mirar.**
  «Una notificación por corrida» es un tope que **vale lo que valga la
  separación entre corridas**. Con el cron diario y los de Actions —que
  declaraban 15 minutos y corrían cada 4 a 8 horas— eran una o dos
  notificaciones por día pasara lo que pasara. Con corridas cada 10 minutos el
  tope casi no topea: dieciséis requerimientos que entran a lo largo de la
  mañana ya no son un push, son hasta dieciséis. Es exactamente el pico que el
  resumen diario existe para evitar, por la puerta de al lado. **No está
  medido todavía** —se decidió el 05/11/2026 a pedido, acelerando todos los
  módulos, y lo que hay que vigilar es si a los aprobadores de Compras les
  empieza a sonar el teléfono—. Si molesta, lo que se baja es la frecuencia de
  `compras-sync` en `vercel.json`, no el tope.
- **El enganche va en la sincronización y no en la ruta de alta.** De los
  últimos 400 requerimientos, 397 entraron por la planilla y 3 por la app: el
  momento en que el SdG se entera de un pedido es el momento en que
  `importarDesdeSheets` lo inserta, que el webhook del Apps Script corre con
  cada edición.

El porqué medido de cada una está en
[el spec](docs/superpowers/specs/2026-10-18-avisos-al-instante-design.md), con
la lista de los candidatos que **no** pasan el filtro y por qué — que es lo que
permite decirle que no al próximo módulo que lo pida.

**El payload de un push es plano: `{title, body, url}`.** Es el `Aviso` de
[lib/core/webpush.ts](lib/core/webpush.ts) y lo mandan los **siete** emisores que
hay —el resumen de `avisos-diarios`, el cron `avisos-al-instante` que desde el
17/11/2026 manda cada quince minutos lo que se movió, el aviso al instante de
`avisarAQuienDecide()`, el de Remises, el aviso **a una sola persona nombrada**
(31/10/2026, [lib/core/avisoAUnaPersona.ts](lib/core/avisoAUnaPersona.ts):
Compras contestó tu consulta por un repuesto, y le llega sólo a quien preguntó),
el de la divergencia de la Agenda (03/11/2026) y, desde el 19/11/2026, el
recordatorio de Mantenimiento
([lib/mantenimiento/recordatorioDeOT.ts](lib/mantenimiento/recordatorioDeOT.ts),
que dispara `app/api/cron/mantenimiento-recordatorios`: «se atrasó una orden» y
«arranca en dos días», de lunes a sábado)—. El número sale de contar
quién llama a `enviarPush`, que es de donde se corrige éste y lo único que
impide que mienta: dos ramas distintas lo dejaron en «cuatro» el mismo día, cada
una contando un cuarto distinto, y el 18/11/2026 **volvió a pasar con «cinco»**
—una rama listaba el de una sola persona y no el cron nuevo, la otra al revés, y
las dos decían cinco—. Así que este **siete** es un `grep -rn "enviarPush" lib app`
del 19/11/2026 y no la suma de lo que cada rama se acordaba. La `url` va en
el primer nivel, no adentro de un `data`.

**El de una sola persona es el único que no le habla a una lista**: los demás
salen a todos los aparatos de un conjunto de gente —los que ven un módulo, los
que aprueban— y éste a los de **una** persona, decidida por quien lo llama. De
ahí sus dos condiciones, que la función no puede tomar sola y por eso están en
`aQuienAvisarDeLaRespuesta`: que haya a quién —`creado_por` es nullable— y que
no sea quien acaba de escribir la respuesta.

Esto parece un detalle y costó un mes de notificaciones que no llevaban a
ningún lado: el handler de `push` de `public/sw.js` guardaba `data: data.data`,
un nivel que nadie escribe, así que `event.notification.data` llegaba
`undefined` y **toda notificación abría el inicio** — el resumen diario y el
aviso de Remises incluidos. Se arregló el 18/10/2026 y lo que importa es por
qué no lo vio nadie:

- **El test inventaba la forma del payload.** Le pasaba al handler
  `{title, body, data: {url}}`, anidado, que ningún emisor produce. Afirmaba
  que el handler guarda lo que le den en `data.data`: cierto e inútil. La
  forma de un payload se copia del contrato, no se inventa en el test.
- **Los dos handlers por separado estaban bien.** El `push` guardaba *algo* y
  el `notificationclick` abría *lo que le dieran*. Lo roto era el empalme, y
  eso no lo prueba ningún test de a uno. Por eso ahora hay uno que arranca de
  un `Aviso` tal cual sale de `JSON.stringify` y sigue hasta el `openWindow`,
  pasándole al click exactamente lo que el push guardó.

Si tocás el payload de un lado, el test de punta a punta de
`lib/core/sw.test.ts` es el que tiene que seguir en verde.

**Y un arreglo a `public/sw.js` no llegaba a ningún aparato.** El archivo no
tenía `skipWaiting` ni `clients.claim`, así que un worker nuevo quedaba **en
espera** hasta que se cerraran todas las ventanas del dominio —con la app
instalada, eso puede no pasar en días— mientras el viejo seguía atendiendo los
push. Se desplegó el arreglo de arriba y el teléfono siguió cayendo en el
inicio: estaba servido y no corría. **Ningún arreglo hecho a ese archivo desde
la fase 1 había llegado nunca a un aparato con la app instalada**, y no se nota,
porque un worker en espera no se distingue de uno que funciona. Se agregó el
18/10/2026 y ahora cada versión toma el control sola.

Lo que hay que saber antes de tocarlo: **`skipWaiting` es seguro mientras ese
archivo no cachee nada.** Hoy el handler de `fetch` pasa derecho a la red. El
día que cachee —las fases 3 y 4—, un worker nuevo tomando el control a mitad de
sesión le puede servir a una página ya cargada los assets de otra versión. Por
eso mismo el `activate` **no borra cachés** y hay un test que lo fija: un
`activate` que borra es justo lo que vuelve peligroso a `skipWaiting`. La
advertencia completa está en el encabezado del propio `public/sw.js`.

## Cómo se verifica

```bash
npm test              # vitest — la lógica pura, que es donde están las decisiones
npm run tipos         # tsc --noEmit, con el heap que hoy hace falta
NODE_OPTIONS=--max-old-space-size=8192 npm run build
node scripts/revisar-arbol-commiteado.mjs   # antes de dar por buena una tarea
node scripts/revisar-responsive.mjs         # lo que no entra en un telefono de 375 px
node scripts/revisar-exportaciones.mjs      # si alguna escritura a una planilla no deja nada atras
npm run planillas                           # si alguna planilla se cayo por una formula
```

**El heap de las dos primeras no es un adorno.** El árbol cruzó el límite de
memoria por omisión de Node y los dos mueren con `FATAL ERROR: Ineffective
mark-compacts near heap limit`. Lo que lo vuelve caro no es el fallo sino cómo
se ve: el stack es de V8 y el del build sale **después** de
`✓ Compiled successfully`, en la fase «Running TypeScript», así que parece un
bug de Next o un error de tipos y no es ninguno de los dos. Medido el
17/11/2026: a la mañana `tsc` todavía pasaba con el heap por omisión y el build
ya no; cinco horas y 21 commits después, `tsc` tampoco. Empeora con cada semana
de trabajo, y el día que 8192 no alcance va a volver a parecer otra cosa.

Por eso `npm run tipos` ([scripts/verificar-tipos.mjs](scripts/verificar-tipos.mjs)),
que es `tsc --noEmit` con el heap puesto. **El build no lo lleva desde el
repo, a propósito**: `npm run build` es también el comando que corre Vercel y
allá hoy anda, así que subirle el techo desde `package.json` o un `.npmrc`
cambiaría el camino de producción para arreglar una molestia local — con el
techo más alto V8 tarda más en recolectar, y en un contenedor de 8 GB eso
cambia un aborto de V8 (que hoy no pasa) por un OOM que mata el deploy entero.
Cuánto heap tiene hoy ese contenedor no se puede medir desde acá. En el CI sí
va, como `env:` del paso, porque el CI no es Vercel.

**Y `npm run tipos` no mira los `.mts`.** El `include` de `tsconfig.json` es
`**/*.ts` y `**/*.tsx`, que no alcanzan a esa extensión, y el único `.mts` del
programa es `vitest.config.mts`, listado a mano. Medido el 01/12/2026 con
`node scripts/verificar-tipos.mjs --listFilesOnly`: **los 62 de `scripts/` quedan
afuera**, así que un tipo mal puesto en uno de ellos no lo ve ni `tipos`, ni el
build, ni el CI. Lo que verifica un script de ésos es **correrlo**, y por eso los
de diagnóstico son de sólo lectura: se puede. Ofrecer «tipos pasa limpio» como
prueba de uno de ellos es falso.

**Y antes de arreglar un error de tipos, mirar qué TypeScript corrió.** El
18/11/2026 el `node_modules` del checkout principal tenía **7.0.2** instalado
por fuera del lock, que fija **5.9.3** y lo dice a propósito —el commit
`9a3847fe` dejó afuera los siete saltos que piden cambiar un rango, TS 7 entre
ellos—. Con el 7 aparecen tres errores (en `mantenimiento/tipos/route.ts`,
`remises/RoutesMap.tsx` y `mantenimiento/enlaces.ts`) que **no existen con el
5.9.3** y que el CI nunca ve, porque `npm ci` instala el lock. Arreglarlos
sería adaptar el código a un compilador que el repo decidió no adoptar. Para
comprobarlo sin tocar el `node_modules` compartido:
`NODE_OPTIONS=--max-old-space-size=8192 npx -p typescript@5.9.3 tsc --noEmit`.

**`revisar-exportaciones` es la sexta y es la gemela de `revisar-responsive`**:
existe porque incumplir «toda ruta que toque un campo que se exporta tiene que
exportar» **no rompe nada**, y ése es el problema. El cambio se guarda, la
pantalla muestra un cartel que alguien cierra, y horas después la
sincronización lee la celda vieja y lo borra. Pasó dos veces en el mismo día:
el PATCH de las OT (las 2896 a 2898 y la 2908) y el de las órdenes de
servicio, que tenía el mismo agujero y apareció buscando el primero a mano.

**No decide si una ruta está bien** —eso depende de si el importador de ese
módulo relee la columna, y eso no sale de un regex—. Lo que hace es más chico y
más confiable: tiene **una entrada por archivo que escribe una planilla**, con
cuál de las cinco estrategias lo protege (`cola`, `delega`, `aborta`,
`pantalla`, `otra-direccion`) y el porqué. Si aparece un archivo que escribe y
no está declarado, sale ROMPE y hay que contestar la pregunta. Ese momento, y
no el regex, es la defensa. Cuenta la indirección: quien importa algo de un
módulo `delega` también tiene que declararse, porque `delega` quiere decir que
la obligación de anotar se mudó a quien llama.

Cada corrida **lista las `pantalla`**, que son la excepción a la regla y lo
primero que hay que mirar cuando un dato se pierde. Eran cinco; desde que los
avisos tienen su cola (29/10/2026) fueron dos, y **al 30/11/2026 son seis**:
las notas de una OT, la respuesta de Compras a una consulta por un repuesto
—que escribe la misma columna X y por el mismo motivo—, el libro de
comparativa de un RI, y las tres de los presupuestos —cargarlos
(`compras/presupuestos`), corregir uno ya cargado (`compras/cotizaciones/[id]`)
y subir a la planilla el que quedó sólo en el sistema
(`…/comparativa/subir`)—, que escriben el libro de comparativa por artículo,
donde `compras_cotizaciones` **no tiene columna de pendiente**: el
`sheets_pendiente` que existe es del pedido y pertenece al master, así que
declarar `cola` sería prometer una cola que no existe. Las seis con su porqué
medido. **Este número se cuenta corriendo el script y no se recuerda**: pasó de
cuatro a seis entre el 26 y el 30/11/2026 sin que nadie tocara este párrafo, y
una lista que se quedó corta se lee como si fuera completa. Sale 1 si hay algún
ROMPE, y **hoy da ROMPE 0 · MIRAR 0**.

**El último en entrar al registro fue `lib/mantenimiento/altaDeOS.ts`
(24/11/2026), y su entrada tiene una salvedad que hay que leer antes de tocar
ese módulo.** Nació el 19/11/2026 en dos commits (`669dec76` y `4c7c1ca6`) y
**todavía no lo llama nadie** —sólo su propio test—, así que es un alta a medio
cablear: lo declarado es el contrato que el archivo garantiza hoy y no el de un
camino que ya exista. Quedó como `aborta`, y no por analogía con su gemela de
las OT sino por lo que hace: escribe «Altas del sistema» **antes** de que la OS
exista en la base, relee la fila destino para no pisar un alta que entró
mientras tanto, relee lo escrito para confirmar el número, y todos sus caminos
de fallo devuelven `ok: false` sin dejar nada. **El día que se la cablee a una
ruta que inserte en la base antes de escribir, esa declaración pasa a ser falsa
sin que nada avise**, que es exactamente lo que el script existe para impedir:
quien termine esa alta tiene que releer la entrada contra la ruta. Y **todavía
no está en el CI** por lo mismo que
`revisar-responsive`: primero conviene que el registro aguante unas semanas de
cambios.

**Las tres colas no son iguales, y la de los avisos es la rara.** Las OT y las
OS rearman el registro entero desde la fila; los avisos guardan además **qué
campo** falló (`sheets_pendiente_campos`), porque una de sus dos columnas
—`OT ASIGNADA`— la escriben a mano: 182 de 186 números los tipeó una persona
en la planilla, y reescribirla por un fallo de la otra columna podría vaciar
uno que la sincronización todavía no importó. El porqué completo está en
[lib/mantenimiento/pendienteDelAviso.ts](lib/mantenimiento/pendienteDelAviso.ts).

**`npm run planillas` es el único que no mira el código sino el dato del otro
lado**, y existe porque los otros cinco no podían ver lo que pasó dos veces en
una semana: el 13/10/2026 la planilla de OT estaba recalculando y una OT nueva
fue a parar encima de la 623, y el 19/10/2026 la de Compras pasó el día entera
en blanco porque `APROB COMPRAS` tenía 1.686 celdas importando **su propio
libro** —un lazo de `IMPORTRANGE` que no resuelve nunca—. Las once pestañas de
Compras se vaciaron a la vez, porque las diez por área son `FILTER` del master.
El código estaba bien las dos veces.

Lo difícil ahí no es leer la planilla: es **no sonar por lo que no importa**.
Hay miles de `#N/A` normales —2.420 en `APROB COMPRAS`, 1.659 en el
seguimiento— que son un `VLOOKUP` sobre una clave que no está, y llevan meses.
Por eso una caída pide **dos** condiciones juntas: una fórmula de las que
generan una región (`QUERY`, `FILTER`, `IMPORTRANGE`, `ARRAYFORMULA`) que
devuelve error, **y** la pestaña sin filas. La decisión vive en
[lib/core/saludDePlanilla.ts](lib/core/saludDePlanilla.ts), con las dos caídas
reales fijadas como tests; el script es sólo la lectura. Sale 1 si hay un
ROMPE, y hoy da **ROMPE 0 · MIRAR 21**.

Lo primero que encontró vale como ejemplo de qué buscar. En el libro
`Respuestas ORDEN DE TRABAJO` había una copia de la pestaña `OT` de la planilla
`ORDEN DE TRABAJO`, y al estar en el mismo libro que los datos, su
`IMPORTRANGE` había quedado apuntando a sí mismo — nadie escribió nada raro:
**se duplicó una pestaña y la URL, que nombraba al libro de respuestas, pasó a
nombrar su propio libro.** Esa copia además traía sólo `Respuestas de
formulario` y no `Altas del sistema`, así que le faltaban las OT que crea el
SdG: 2.200 de 2.203 el 19/10/2026, sin las 2822, 2823 y 2824. Se borró, y con
eso **no queda ninguna auto-importación en las once planillas**.

La moraleja para la próxima: duplicar una pestaña que tiene `IMPORTRANGE`
**crea el lazo sola**, sin que nadie escriba una fórmula mala.

Necesita `GOOGLE_SERVICE_ACCOUNT_JSON`, así que **no puede ir al CI** como está:
leer las planillas de producción desde un runner pide meter esa credencial ahí.

Y una defensa que ya existe y está apagada: `agregarFila()` de
`lib/core/sheets.ts` acepta `filaMasAltaConocida` y se niega a escribir si la
planilla devuelve menos filas de las que el sistema tiene anotadas
—`laPlanillaEncogio`, escrita justamente por lo del 13/10—. **Ninguno de los
nueve lugares que la llaman se lo pasa**, así que el valor por defecto es 0 y la
comprobación nunca se hace. Está así a propósito, para no cambiar el
comportamiento de los módulos de golpe; encenderla es pasarle el mayor
`sheets_row`/`sheets_fila` guardado, módulo por módulo.

**`revisar-arbol-commiteado` es el que atrapa lo que los otros tres no pueden.**
Los tres primeros miran **el disco**; Vercel construye **el árbol commiteado**, y en este repo esos
dos no son lo mismo: como suele haber otra sesión en el mismo árbol, se commitea
con rutas explícitas y a veces se pushea armando el árbol con plumbing, y las dos
cosas copian sólo lo que se nombra. Un archivo nuevo que quedó *staged* y nunca
se commiteó no viaja, mientras los que lo importan sí — y nada avisa, porque
`git push` confirma que la ref se movió, no que el árbol esté completo. Eso tiró
**cuatro deploys seguidos** el 14/09/2026 con un `Module not found` que el build
local no podía reproducir. El script resuelve todos los imports del árbol de git
contra sí mismo; sin argumento mira `origin/main`, y acepta una ref para revisar
otra cosa.

**Las primeras cuatro también corren solas** en cada push y en cada PR, desde
`.github/workflows/verificar.yml` (22/09/2026). Correrlas a mano sigue siendo lo
que conviene —el CI tarda minutos y avisa tarde—, pero ya no es lo único que hay:
antes, lo que decidía si un cambio estaba bien era que alguien se acordara.

**`revisar-responsive` es la quinta y todavía NO está en el CI**, por el mismo
motivo que el lint: los 5 calendarios del mes son falsos positivos conocidos y un
CI que está siempre rojo no lo mira nadie. Están en una lista de excepciones del
propio script, con el porqué; cuando esa lista esté estable se agrega el paso.
Mientras tanto sale 1 si hay algún ROMPE, y hoy da **ROMPE 0 · APRETADO 0 ·
MIRAR 1**. **El piso dejó de ser cero, y por eso se dice de dónde sale ese 1**:
es la `<table>` sin contenedor con scroll de
`app/(app)/calidad/ensayos/reporte/ReporteClient.tsx`, que ya estaba en `main`.
Mientras siga ahí, lo que hay que mirar es si aparece **algo más** que ésa — un
renglón que prometa que cualquier hallazgo es tuyo deja de servir el día que el
piso no es cero y nadie lo anota.

- **`next build` con `npm run dev` levantado deja la app en 500.** Parar el dev
  server antes.
- **Si cambiás `public/logo.png`, corré `node scripts/generar-iconos.mjs`.** Los
  íconos del manifest se commitean generados, así que un logo nuevo sin esa
  pasada deja la app instalada con el ícono viejo y **nada avisa**: ni el build,
  ni los tests, ni el navegador.
- `npm run lint` **casi pasa**. Desde `a7fd2f1` hay `eslint.config.mjs` y el
  lint corre; el 05/10/2026 se cerraron 20 de los 23 errores que quedaban —los
  `react-hooks/set-state-in-effect` pasaron a `useCargar` o a ajustarse durante
  el render, y las comillas sueltas en JSX se escaparon—. **Quedan 3**, en
  `cantera/acarreo/AcarreoClient.tsx` y `facturacion/buzon/LineasDeFactura.tsx`,
  que estaban abiertos en otra sesión ese día y no se tocaron: arreglarlos
  habría sido pisarle el trabajo.
  Por eso el lint **todavía no** está en el CI: con un error rojo, un CI que
  está siempre rojo no lo mira nadie. Cuando esos 3 se cierren, se agrega el
  paso y el lint empieza a defender algo.
- **El tamaño de la suite, medido el 08/10/2026 sin worktrees abiertos: 215
  archivos y 3.004 tests.** Los 95 archivos y 1.357 tests que menciona el
  comentario de `vitest.config.mts` no son un error: son de cuando se midió el
  problema de abajo, y ahí dicen lo que tienen que decir. El número de hoy
  cambia con cada tarea, así que si importa, correr `npm test`.
- **Los worktrees de Claude Code viven adentro del repo** (`.claude/worktrees/`),
  así que vitest los recorría como código del proyecto y recogía cada
  `*.test.ts` una vez por worktree abierto — con dos abiertos, la suite corría
  tres veces lo mismo. Nada rompía, pero el número dejaba de significar algo y
  esas copias corrían contra el código del worktree, así que un verde podía
  estar tapando que el árbol principal estaba rojo. Ya está excluido en
  `vitest.config.mts` (el comentario de ahí tiene los números); lo que hay que
  saber es que **si tocás ese `exclude`, `configDefaults.exclude` va sí o sí**:
  definirlo pisa el default de vitest en vez de sumarse, y sin él se cuelan dos
  archivos de test que vienen en `node_modules` — medido, no teórico. `tsc` no
  tiene el problema: TypeScript ignora los directorios que empiezan con punto,
  así que `--listFilesOnly` en el árbol principal no trae ni un archivo de
  `.claude/worktrees/`. No hay nada que arreglar en `tsconfig.json`.
  **ESLint sí tenía el mismo problema** y se arregló el 22/09/2026: con un
  worktree abierto contaba seis errores duplicados y 1.900 avisos de más, y de
  paso linteaba el pdf.js minificado de `public/pdfjs/`. Las dos entradas están
  ahora en el `ignores` de `eslint.config.mjs`; con un worktree abierto el lint
  pasó de 2.276 problemas a 359 sin que se arreglara una sola línea de código.
- **Casi todo está detrás del login**, así que abrir el navegador a mano sólo
  llega a `/login`. La lógica se verifica con tests sobre las funciones puras y,
  cuando hace falta ver datos reales, consultando la base con el
  `SUPABASE_SERVICE_ROLE_KEY` de `.env.local`.
- **Las pantallas se recorren con `npx tsx scripts/recorrer-pantallas.mts
  --rol=admin`** (27/12/2026). Abre las 163 en un teléfono de 375 px contra el
  servidor local y dice cuáles se salen de costado, tiran un error o quieren
  escribir al cargar; lo que decide está en
  [lib/core/recorridoDePantallas.ts](lib/core/recorridoDePantallas.ts), con
  tests. Tres cosas que no se deducen del nombre: **crea una cuenta en la base
  de producción y la borra al terminar** —por eso `--rol` no tiene valor por
  omisión y un agente le pregunta a una persona antes de correrlo; `--sin-cuenta`
  mira sólo el login y no crea nada—; **mide lo que está construido y no el
  disco**, así que después de tocar una pantalla va `npm run build` antes, o da
  verde sobre lo viejo; y **no aprieta nada**: que una pantalla pase no dice que
  su formulario guarde. Con `--rol=lectura` no se ve lo que más se rompe: siete
  de los once desbordes de ese día eran botones que sólo dibuja quien puede
  editar. Desde una máquina de escritorio da **ROMPE 0 · MIRAR 6**, y los seis
  son del entorno y no del código: cuatro pantallas que no llegan al Odoo de
  staging, `compras/proveedores/duplicados`, a la que en local le falta la
  variable de su planilla, y `mantenimiento/ordenes/imprimir`, que abierta sin
  sus parámetros dice que no pudo armar la hoja. Tarda unos cinco minutos.
- Las credenciales de Google **sí están en local** (`GOOGLE_SERVICE_ACCOUNT_JSON`
  en `.env.local`), así que leer una planilla real desde acá funciona y conviene
  usarlo: es la diferencia entre razonar sobre lo que la planilla "debería" tener
  y medirlo. Despacho se diseñó con dos supuestos sobre su libro y los dos eran
  falsos. Lo que falta por planilla es su id — los que hay están en
  [docs/VARIABLES-VERCEL.md](docs/VARIABLES-VERCEL.md). **Leer sí; escribir es la
  planilla de producción.**

## Qué se testea

Vitest sobre **funciones puras**: parseo de planillas, cálculos, permisos,
filtros. La lógica que importa se saca de la ruta a `lib/` para poder probarla —
es lo que hizo `repartirRegistroDeOT` después de que un campo se colara del lado
equivocado sin que nada lo notara. **Ésa sigue siendo la estrategia y no
cambió.**

Lo que cambió entre el 30 y el 31/10/2026 es que dejó de ser cierto que *no
haya* ni un test de ruta ni uno de pantalla: hay **tres de ruta y uno de
pantalla**, y los cuatro existen por el mismo motivo, que es el único que los
justifica — el **cableado**, que no se puede mover a `lib/` porque no es una
regla sino la unión entre dos piezas que por separado están bien:

- `lib/mantenimiento/rutaDeNotas.test.ts` y `lib/compras/rutaDeConsultas.test.ts`
  — que lo que la regla rechaza **no se inserte, no escriba la planilla y no
  avise**, la forma del `insert`, y que un push caído no voltee lo ya guardado.
  `lib/` no lo ve: las reglas reciben datos y devuelven un veredicto, y que la
  ruta le haga caso es otra cosa.
- `lib/compras/rutaDeLaListaDeConsultados.test.ts` — que escriba
  `compras_consultados` y **no** `compras_aprobadores`. Las dos tablas tienen la
  misma forma y viven en secciones contiguas de la misma pantalla; confundirlas
  no rompe nada y es el error que el diseño del 26/10/2026 existe para no
  cometer. No hay nada que sacar a `lib/`: la ruta es una guardia, el nombre de
  una tabla y la ausencia de una comprobación.
- `lib/mantenimiento/historialDeLaOT.test.ts` — a qué entradas del historial se
  les ofrece «Ya llegó». Se dibuja con `renderToStaticMarkup` en el entorno
  node, sin jsdom y sin tocar la configuración de vitest. Sólo se mira el HTML
  que sale, nunca los clics.

**Ninguno es una plantilla**, y los cuatro lo dicen en su encabezado. La vara
para el próximo es la misma: que la regla no se pueda sacar a `lib/`, no que
probarla ahí sea incómodo. Y los cuatro usan el mismo Supabase de mentira,
`lib/core/supabaseDeMentira.ts`, que aplica los filtros de verdad y **castiga
las dos trampas de PostgREST**: corta en 1.000 filas y rechaza un `.in()` de más
de 200 ids. Eso no es decorado — sin lo segundo, un `traerTodo` tapaba la falta
de lotes y la mutación sobrevivía igual.

**Y la parte que NO se prueba así, porque ya se intentó y falló:** que un
`select` traiga las columnas que su consumidor necesita. Eso lo comprueba
[lib/mantenimiento/selectsDeLasNotas.ts](lib/mantenimiento/selectsDeLasNotas.ts),
que lee **el texto** de los archivos y exige que todo `select` sobre
`ordenes_trabajo_notas` que nombre una columna de la conversación las traiga
todas. Cubre las dos rutas y la tercera que nadie escribió.

Vale la pena saber por qué existe, porque la lección es más general que esta
tabla. La guarda era al principio una **lista de columnas escrita a mano en cada
test de ruta**. Falló la segunda vez que se usó: a la de Compras le faltaba
`creado_en`, así que sacar esa columna pasaba los 164 tests y mataba en silencio
«la más vieja arriba», que es la razón declarada de esa pantalla. Una lista a
mano que hay que acordarse de completar en cada ruta nueva no es una guarda: es
el mismo olvido que viene a tapar, movido de lugar. Si aparece otra tabla con
este problema, la respuesta es otro chequeo como ése y **no** otro test de ruta.

Dos cosas suyas que no se deducen de leerlo. El disparador es **nombrar alguna
columna de la conversación**, no «todo select»: con «todo select» el
`select("id")` del DELETE y el de `laUltimaNota` lo dejaban rojo el primer día,
y un chequeo siempre rojo no lo mira nadie — es la misma razón por la que el
lint todavía no está en el CI. Y es un lector de cadenas, no un compilador: un
`select` concatenado lo reporta como «no va literal» en vez de leerlo, que es la
respuesta correcta según la regla de la casa, pero conviene saberlo.

## Commits

Conventional commits en castellano: `feat(compras): …`, `fix(mantenimiento): …`.
El cuerpo explica **por qué**, no qué: qué problema resuelve, qué se probó antes,
y qué riesgo queda asumido. Es la misma vara que los comentarios del código y la
razón por la que este repo se puede retomar meses después.

Se trabaja sobre `main` y se pushea al terminar cada tarea.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
