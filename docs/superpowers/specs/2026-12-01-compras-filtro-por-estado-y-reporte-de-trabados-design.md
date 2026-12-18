# Filtrar por estado de compra en Mis pedidos, y el reporte de lo trabado

**Fecha:** 01/12/2026
**Pantalla:** `/mis-pedidos` (transversal, fuera del módulo Compras)

## Qué se quiere y por qué

En `/mis-pedidos` se puede acotar la lista por el **estado de compra** del
pedido, y bajar de ahí un reporte **para ver qué pedidos están trabados**.

Trabado, acordado explícitamente, son los **cuatro estados en los que el pedido
todavía depende de Compras**: `SIN_INICIAR`, `EN_COMPARATIVA`, `PARA_COMPRAR` y
`APROBADO`. Son 127 pedidos hoy. Es el mismo conjunto que ya mira el semáforo
(`ESPERAN_A_COMPRAS` en [lib/compras/semaforo.ts](../../../lib/compras/semaforo.ts)),
y eso **no es una coincidencia que haya que corregir**: es la decisión.

## Lo que esto agrega, que no es "otra vista de lo mismo"

La duda honesta al empezar era si un filtro por estado sobre el mismo conjunto
del semáforo aportaba algo. Aporta, y conviene dejar escrito qué, porque es lo
único que justifica el trabajo:

**Hoy la franja corta por antigüedad y nada corta por estado.** Cruzar las dos
cosas contesta preguntas que ninguna pantalla del sistema contesta hoy. Medido
el 01/12/2026 sobre los 2.385 requerimientos:

| Estado de compra | Abiertos | +30 días | +90 días |
|---|---|---|---|
| SIN_INICIAR | 14 | 2 | 2 |
| EN_COMPARATIVA | 82 | 18 | 14 |
| PARA_COMPRAR | 8 | 5 | 3 |
| APROBADO | 23 | 14 | 10 |

"¿Qué hay en comparativa hace más de 90 días?" son **14**. "¿Cuántos están con
la compra aprobada y sin comprar hace más de un mes?" son **14**. Esos dos
números no se pueden obtener hoy de ninguna pantalla: la franja los mezcla en un
solo "29 en rojo" que no dice en qué etapa están trabados, y el listado de
Compras —que sí filtra por estado— no filtra por antigüedad ni lo muestra.

## Lo que queda afuera, y por qué

- **`EN_ESPERA`** (20 pedidos, 19 con más de 90 días). Decidido: afuera del
  filtro y del reporte, igual que ya está afuera del semáforo. No es una etapa
  sino un desvío — alguien lo frenó a propósito — y el spec del semáforo ya
  pagó este argumento: 9 de los 10 pedidos más viejos estaban ahí, y el primer
  reclamo que sale se contesta con «ése está en espera».
- **`PEDIDO`** (342 abiertos, **300 con más de 30 días**, 148 con más de 90).
  Es el 70% de lo abierto y hoy no lo mira nadie: el semáforo lo excluye porque
  ahí la demora es del proveedor y Compras ya hizo lo suyo. **Se mostró este
  número antes de decidir y se eligió dejarlo afuera igual.** Queda escrito
  acá porque es el agujero conocido más grande del circuito y la próxima
  persona que mire esta pantalla se va a hacer la misma pregunta.
- **`RECIBIDO`** (1.807) y **`DENEGADO`** (62): cerrados, no hay nada trabado.

## Una exclusión que no se ve y rompe los números

El conjunto lleva **siempre** `estado_aprobacion <> 'DENEGADA'`, además del
`in(ESPERAN_A_COMPRAS)`. No es una precaución: un pedido que gerencia denegó no
espera a Compras aunque su `estado_compra` siga diciendo `SIN_INICIAR`.

Medido hoy, es la diferencia entre **41 y 14** en `SIN_INICIAR` — 27 de los 41
tienen la aprobación denegada. `conColor()` ya lo aplica; si el filtro nuevo no
lo aplicara, los chips de estado contarían 41 donde la franja cuenta 14, la
lista mostraría pedidos muertos y nadie sabría cuál de los dos números creer.

## Goals

- Acotar la lista por estado de compra, cruzándose con lo que ya hay: alcance
  (mi área / todos), búsqueda y color del semáforo.
- Bajar un `.xlsx` con **resumen y detalle** de lo que se está mirando.
- Que la lista, los conteos y el reporte salgan del **mismo** filtro.

## Non-goals

- Filtrar por estado de aprobación. Es la otra columna de estado y no se pidió.
- Tocar el semáforo, sus cortes (30 / 90) o el botón de reclamo.
- Mostrar `PEDIDO`, `EN_ESPERA`, `RECIBIDO` o `DENEGADO` en este filtro.
- Un reporte programado, por correo o por push. Esto se baja a mano.

## Anti-goals

Cosas que harían fracasar esto aunque funcione:

- **Que los chips de estado y la franja cuenten distinto.** Dos números sobre el
  mismo conjunto que no coinciden hacen que se deje de mirar los dos. Es por lo
  que el filtro se escribe una sola vez.
- **Que el reporte no se parezca a la pantalla.** Si quien lo abre no reconoce
  las filas que acababa de ver, deja de usar uno de los dos. Éste es el que
  manda, y resuelve el que sigue.
- **Que el reporte haga reclamar algo que ya llegó.** Es el modo en que murió el
  botón de reclamo antes de que existiera `entradaAlPanol`. Pero **la defensa
  es decirlo, no esconder la fila**: ver «La columna que hoy no va» más abajo.

## Constraints

- `compras_requerimientos` tiene lectura abierta a todo usuario autenticado
  (migración 018), y esta pantalla la aprovecha a propósito. El reporte hereda
  eso: lo puede bajar cualquiera con sesión, sin permiso nuevo.
- PostgREST corta en 1000 filas sin avisar: la ruta usa `traerTodo`. Hoy el
  conjunto máximo son 127 filas, pero el techo no es parte del contrato.
- La pantalla se abre desde la cantera, con el teléfono: 343 px de ancho útil.
  Los chips nuevos tienen que envolver, no formar una fila de cuatro columnas.
- Todo en castellano: etiquetas, encabezados del Excel y nombre del archivo.

## Approaches

Se consideraron tres, y la elección fue **A**.

**A — Ruta de exportación en el servidor, con la regla del filtro mudada a
`lib/compras/`.** *(elegida)*
Hoy el filtro vive dentro del componente: `conAlcanceYBusqueda` y `conColor`,
dos funciones locales sobre la interfaz estructural `Filtrable` que el propio
archivo se inventó. Se mudan a `lib/compras/` sin cambiar su cuerpo, se les suma
la de estados, y quedan con tests. La ruta arma **la misma** consulta con esas
funciones.
*Cuesta* un refactor antes de agregar nada. *A cambio*, la lista, los conteos y
el reporte salen del mismo filtro — que es la regla que ese archivo ya se había
impuesto por escrito: «si el filtro se escribe cuatro veces, tarde o temprano una
se queda vieja y la franja empieza a contar algo que la lista no muestra».

**B — El navegador arma el Excel.** Trae las filas sin paginar y genera el
`.xlsx` con `exceljs` del lado del cliente. No duplica el filtro.
*Descartada*: mete cerca de un mega en el bundle de una pantalla que se abre con
el teléfono, va contra las catorce descargas del sistema que son todas rutas de
servidor, y deja el contenido del reporte en un componente cliente, donde no se
prueba como se prueba el resto del repo.

**C — Una ruta que sólo convierte lo que le mandan.** El cliente trae las filas y
las postea; la ruta las vuelve `.xlsx`. Evita duplicar el filtro sin cargar el
bundle.
*Descartada*: manda el reporte entero por la red dos veces, deja las columnas y
el agrupado del lado del cliente, y abre un endpoint «convertime esto» que sirve
para cualquier cosa.

## El diseño

### Dónde va, en la pantalla

Los chips de estado van **dentro del bloque de la franja**, debajo de los tres
colores, no en la barra de arriba con el alcance y el buscador. El bloque ya
está rotulado «Esperando a Compras» y ya cuenta exactamente ese conjunto: es el
único lugar donde un filtro de cuatro estados no miente sobre su alcance.

```
Esperando a Compras:  ● 88 hasta 30 días   ● 10 de 31 a 90   ● 29 más de 90
Estado:  [Sin iniciar 14] [En comparativa 82] [Para comprar 8] [Compra aprobada 23]
                                                            [ Descargar reporte ]
```

Las etiquetas salen de `COMPRA_LABELS` de
[lib/compras/constants.ts](../../../lib/compras/constants.ts), no de literales
nuevos: son las mismas que ya muestra el chip de cada renglón, y escribirlas de
nuevo las dejaría diciendo «Aprobado» donde el renglón dice «Compra aprobada».

Un solo estado a la vez, como el color: dos listas de selección múltiple
cruzándose en la misma franja es más de lo que esta pantalla necesita, y el
estado y el color ya se cruzan entre sí. Volver a tocar el chip activo lo apaga.

### Cómo cuentan los chips

Cada dimensión cuenta **con la otra aplicada y sin aplicarse a sí misma**:

- los tres de color cuentan dentro del estado elegido;
- los cuatro de estado cuentan dentro del color elegido.

Así, al entrar a «En comparativa» los colores dicen cuántos de esos 82 están en
rojo, que es la pregunta que motivó todo esto. Y como ninguno se cuenta a sí
mismo, los chips siguen diciendo a dónde se puede ir — un chip que se filtrara a
sí mismo mostraría su propio número y cero en los otros tres.

Son siete conteos con `head: true`, en el mismo `Promise.all` que hoy hace tres.
No traen filas. Un conteo que falla **no es cero**: la regla que ya está escrita
en `contar` —«0 · más de 90 días» se lee como «no hay nada que reclamar»— vale
igual para los cuatro nuevos.

### El orden de la lista

Con un estado elegido la lista se ordena **por antigüedad**, del más dormido al
más nuevo, con `nro_ri` de desempate — exactamente lo que ya hace el filtro por
color, y por los dos motivos que ese código deja escritos: con el orden por
número los pedidos trabados caen en páginas del medio y la primera página no
muestra ninguno; y `fecha` no es única, así que sin desempate el corte de página
puede duplicar o perder una fila.

Sin ningún filtro, el orden por `nro_ri` no se toca: esta pantalla también sirve
para buscar si alguien ya pidió lo mismo, y eso se navega por número.

### Qué pasa al cambiar de alcance o de búsqueda

Hoy ese cambio apaga el color y vacía los conteos, con su motivo escrito: los
conteos son del conjunto viejo y un chip que se quedó encendido hace mentir a la
franja. **El estado elegido, en cambio, se conserva**, y la asimetría es a
propósito: un color es una propiedad del conjunto —«rojo: 15» deja de ser cierto
apenas cambia el conjunto— mientras que «en comparativa» es una propiedad del
pedido y sigue significando lo mismo al pasar de mi área a todas. Lo que sí
vuelve a cero es la página, como con cualquier otro filtro.

### El reporte

Un `.xlsx` con **dos hojas**, por `xlsxMultiSheetResponse` de
[lib/core/xlsxExport.ts](../../../lib/core/xlsxExport.ts), que ya existe.

**Hoja «Resumen»**: un encabezado con el recorte, y debajo la grilla estado ×
antigüedad con totales por fila y columna. Es lo que se mira de un vistazo o se
lleva a una reunión.

```
Pedidos trabados — esperando a Compras
Alcance:   Mi área (Mantenimiento)
Búsqueda:  —
Color:     —
Estado:    —
Generado:  01/12/2026

                      hasta 30    31 a 90    más de 90    Total
Sin iniciar                 12          0            2       14
En comparativa              64          4           14       82
Para comprar                 3          2            3        8
Compra aprobada              9          4           10       23
Total                       88         10           29      127
```

**El encabezado no es decoración.** El archivo se llama siempre igual, así que
dos descargas distintas —mi área y todos, o con y sin búsqueda— se pisan en la
carpeta de Descargas y, una vez abiertas, no hay forma de saber cuál es cuál.
Por eso el recorte viaja adentro y no en el nombre del archivo. No lleva quién
lo bajó: no agrega nada para decidir y convierte una descarga en un registro de
quién miró qué.

**La grilla se acota igual que el Detalle.** Si se eligió «En comparativa» y
«más de 90 días», los números son los de esos 14 y **las dos hojas suman lo
mismo** — que es la condición que se pidió. Lo que **no** cambia es la forma:
la grilla sigue siendo de cuatro filas por tres columnas y las celdas que el
filtro dejó afuera salen en **cero**, no desaparecen. Una hoja llamada
«Resumen» que con dos filtros puestos queda reducida a una sola celda con tres
totales iguales parece rota; con la forma completa se ve de un vistazo dónde
está parado el recorte.

**Hoja «Detalle»**: una fila por pedido, con las columnas de la pantalla más las
dos que el renglón no muestra enteras.

| Columna | De dónde sale |
|---|---|
| N° RI | `nro_ri` |
| Fecha del pedido | `fecha`, en d/m/aaaa |
| Días esperando | `diasEsperando()` de `semaforo.ts`, el mismo que pinta el punto |
| Color | verde / ámbar / rojo, para poder ordenar en el Excel |
| Estado | `COMPRA_LABELS[...].label` |
| Área | `compras_areas.nombre` |
| Descripción | `descripcion` |
| Código | `codigo` |
| Cantidad | `cantidad` |
| Quién pidió | `solicitante_nombre` |
| Proveedor | `proveedores.nombre` |
| Empresa | `empresas.nombre` |
| Último mensaje | la fecha del último mensaje del hilo, o vacío |

#### La columna que hoy no va

**«Último mensaje» va y «ya llegó al pañol» no**, y las dos son decisiones con
su medición:

- el último mensaje es lo que evita reclamar dos veces lo mismo; la pantalla ya
  lo trae y lo muestra, así que sacarlo del reporte haría que el Excel sepa
  menos que la fila que lo originó;
- «ya llegó al pañol» se midió hoy y **da cero**: de los 743 RI con entrada en
  el kardex, 733 están en `RECIBIDO` y 10 en `PEDIDO`; **ninguno de los cuatro
  estados de este reporte tiene una entrada**. El 24/11/2026 eran 12 sobre 115,
  así que alguien los cerró en el medio. Una columna que hoy sale vacía en las
  127 filas es ruido. **Esto puede volver**: si vuelve a aparecer, la columna se
  agrega y el dato ya está en `llegadasPorRequerimiento` de
  [lib/compras/entradaAlPanol.ts](../../../lib/compras/entradaAlPanol.ts).

**Y cuando vuelva, se agrega la columna — no se saca la fila.** Es la decisión
y merece quedar escrita, porque el anti-goal de más arriba se puede leer al
revés. Excluir del reporte los pedidos que ya llegaron obligaría a cruzar
`inventario_movimientos` del lado de la ruta y a descartar filas en JS —el
filtro no se puede expresar en PostgREST sobre `compras_requerimientos`—, y el
resultado sería un Excel que **no suma lo mismo que los chips que la persona
acababa de mirar**, sin decir por qué. Entre los dos anti-goals manda el otro:
que el reporte se parezca a la pantalla. Es además lo que ya hace la pantalla,
que sigue contando y pintando esos pedidos y sólo le esconde el botón de
reclamo a la fila.

El archivo se llama `pedidos-trabados.xlsx`. Nombre fijo y ASCII: el alcance y
los filtros ya están en el resumen, y `cabeceraDeDescarga` existe justamente
porque un nombre con acentos llega mojibake.

### Qué arrastra el reporte

Lo que se está viendo: **alcance, búsqueda, color y estado**, más el
`in(ESPERAN_A_COMPRAS)` y el `neq(DENEGADA)` que el conjunto lleva siempre. Sin
estado elegido salen los cuatro; sin color, los tres.

**El botón se habilita con la suma de los cuatro conteos de estado, y no con el
total de la lista.** No es lo mismo y la diferencia muerde en el caso normal:
sin ningún filtro la pantalla muestra los 2.385 requerimientos —`RECIBIDO`,
`PEDIDO` y `EN_ESPERA` incluidos— mientras el reporte lleva siempre su
`in(ESPERAN_A_COMPRAS)`. Un área con cincuenta pedidos, todos recibidos, vería
el botón y bajaría un archivo con el encabezado y nada debajo: exactamente lo
que esta regla existe para evitar.

Eso lo pone adentro del bloque de los conteos, y le hace heredar su
comportamiento ante un fallo: si un conteo no vuelve, no hay botón. Es lo
correcto — no se puede prometer un reporte de un conjunto que no se pudo
contar.

### Quién puede bajarlo

Cualquiera con sesión, igual que la pantalla. La ruta usa **el cliente de la
sesión y no el admin**, así que RLS corre y no hace falta un permiso nuevo.

Y **las áreas de `alcance=mios` las resuelve el servidor desde la sesión**,
nunca de lo que mande el cliente. No es por secreto —la tabla es de lectura
abierta y el cliente podría pedir las mismas filas por su cuenta— sino porque un
parámetro que el cliente elige es un parámetro que se desincroniza: el día que
alguien cambie de área, el reporte seguiría saliendo con la lista vieja que el
navegador tenía cargada.

### Qué archivos toca

| Archivo | Qué pasa |
|---|---|
| `lib/compras/filtroDeMisPedidos.ts` | **nuevo**: `Filtrable`, `conAlcanceYBusqueda`, `conColor` y `conEstado`, mudadas sin cambiar su cuerpo, más el `in`/`neq` del conjunto. Con tests |
| `lib/compras/reporteDeTrabados.ts` | **nuevo**: la grilla del resumen y las filas del detalle, puras. Con tests |
| `app/api/compras/mis-pedidos/reporte/route.ts` | **nueva**: arma la consulta con lo de arriba y devuelve las dos hojas |
| `app/(app)/mis-pedidos/MisPedidosClient.tsx` | los chips, el séptimo conteo, el orden y el botón |

### Qué queda a criterio de quien lo construya

- Cómo se ve un chip de estado activo frente a uno apagado, mientras se
  distinga sin depender del color (la pantalla se mira al sol). `ChipDelSemaforo`
  ya resolvió esto y es el lugar de donde copiar.
- Los anchos de columna del Excel (`anchos` de `xlsxMultiSheetResponse`), con la
  única condición de que la descripción no salga como `#####`.
- Si los conteos nuevos van en el mismo `useCargar` que los tres de hoy o en uno
  propio; lo que no puede pasar es que se recalculen al pasar de página.
- El texto exacto del botón y del rótulo «Estado:».

## Cómo se comprueba

- `npm test` — las funciones nuevas son puras y es donde vive la decisión.
- `npx tsc --noEmit` y `npm run build`.
- `node scripts/revisar-responsive.mjs` — los chips nuevos en 343 px.
- `node scripts/revisar-arbol-commiteado.mjs` antes de dar la tarea por buena.
- A mano, contra la base: que los cuatro chips sumen 127 y que la suma de los
  tres colores dé lo mismo. Si no dan iguales, el filtro se escribió dos veces.

`revisar-exportaciones.mjs` **no aplica**: no se escribe ninguna planilla de
Google acá. El `.xlsx` es una descarga, no un espejo.
