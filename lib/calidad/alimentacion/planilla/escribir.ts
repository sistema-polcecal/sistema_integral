/**
 * Redibujar la planilla de alimentación con lo que tiene el sistema.
 *
 * Es la única parte del módulo que toca la red y la única que puede destruir
 * algo. Todo lo que **decide** —dónde está cada cosa en la planilla, qué número
 * va en cada celda— vive en `leer.ts` y `dibujar.ts`, que son puros y tienen sus
 * tests; acá se los enhebra y se manda el resultado a una planilla **de
 * producción**, la que mira gerencia. No hay deshacer, así que el orden de los
 * pasos no es prolijidad: cada uno está donde está para que lo que se pierda sea
 * nada.
 *
 * ── EL ORDEN, Y POR QUÉ CADA PASO ESTÁ DONDE ESTÁ ───────────────────────────
 *
 * 1. **Se lee la pestaña entera, por su nombre pelado y sin rango.** Una
 *    pestaña sin `!A1:…` devuelve todas las celdas con datos. Un rango acotado
 *    corta el borde derecho **sin avisar**: las columnas de más allá
 *    sencillamente no llegan, así que la fila de fechas parece terminar ahí y
 *    `leerElLayout` devuelve un bloque truncado con cara de sano — y redibujar
 *    sobre eso pisa ensayos de verdad que el freno nunca vio.
 *    Se lee **con formato**, que es el modo por omisión y contra el que está
 *    escrito el lector: `numeroDeCelda` espera el `1.234,5` de es-AR y
 *    `fechaDeSheets`, el `8/7/2026` d/m. `leerValores` ofrece `sinFormato`, que
 *    traería seriales y números crudos y sería inmune al locale; no se usa
 *    porque **todo lo medido de esta planilla salió del modo con formato** —el
 *    relevamiento del 02/12/2026 y el ensayo en seco del 03/12— y cambiarlo
 *    mueve de una vez la forma de todas las celdas que el lector interpreta.
 *    El riesgo asumido, dicho: si alguien le cambia el locale a la planilla,
 *    las fechas pasarían a leerse m/d y los números con el punto y la coma al
 *    revés, los dos en silencio.
 * 2. **Una planilla que está recalculando no se lee ni se escribe.** Devuelve
 *    `Cargando…` en unas celdas y vacías las demás, que es indistinguible de
 *    una planilla sin datos; en este repo eso puso una OT nueva encima de la
 *    fila 623, con la cuenta bien hecha sobre datos que no eran datos. La
 *    comprobación no se repite acá: la hace `leerValores`, que tira
 *    `errorDeCalculo` antes de devolver nada, y su texto es el que sale por el
 *    `catch` de la lectura. Llamar a `estaCalculando` de nuevo sobre una grilla
 *    que ya pasó por ahí sería una rama que no puede ser verdadera, o sea una
 *    defensa de mentira.
 * 3. **Los dos frenos, y en este orden, que es parte de la regla.** Primero, el
 *    **molino que en el sistema quedó sin ningún ensayo**: su bloque no tiene de
 *    dónde volver a llenarse. Después el freno de siempre: las fechas que la
 *    planilla tiene y el sistema no son las que una redibujada borraría, y si
 *    hay alguna no se escribe nada y se las nombra.
 *
 *    El orden no es prolijidad, y conviene decir **qué compra hoy**, porque no
 *    es lo que este párrafo decía. No es lo que mantiene el consejo peligroso
 *    —«sacá esas fechas de la planilla»— lejos del bloque que quedaría sin
 *    ninguna: de eso se ocupa `vacioQuedaria`, adentro del segundo freno, y
 *    sobreviviría a un cambio de orden. Lo que compra el orden es **cuál de las
 *    dos salidas se le ofrece al molino vaciado**. Si el segundo freno fuera
 *    primero, el molino sin ningún ensayo entra por ahí —todas sus fechas
 *    sobran y ninguna está en `puedenSacarse`—, `quedarianVacios` recoge su
 *    bloque y el mensaje sale con `sirveEscribirLaFechaNueva: true`, o sea
 *    ofreciéndole «escribir la fecha nueva encima de la vieja» a un molino que
 *    **no tiene ninguna fecha nueva**: cualquiera que se escriba vuelve a
 *    sobrar y el mismo cartel reaparece palabra por palabra. Es exactamente la
 *    salida que no sale, y el motivo por el que ese parámetro existe.
 *
 *    De paso, el consejo de sacarlas a mano es correcto salvo cuando son
 *    **todas** las que ese bloque tiene, porque un bloque sin fechas no se
 *    distingue de una planilla recalculando: `leerElLayout` se niega y desde
 *    entonces no se puede redibujar nada ni cargar un ensayo de ningún molino.
 *
 *    **Son dos preguntas distintas y confundirlas costó una operación entera.**
 *    Qué dejaría el borrado a mano de una persona decide **el consejo**; qué
 *    dejaría la redibujada del sistema decide si **se niega**. Lo segundo es
 *    sólo «¿a este molino le queda algún ensayo?», porque una fecha que la
 *    operación en curso acaba de sacar del sistema la reemplaza el dibujo con
 *    las que sí quedan. Mientras el freno miró lo primero, corregir la fecha del
 *    único ensayo de un molino se negaba con una negativa **sin reintento**: los
 *    dos bloques quedaban congelados y desde la app no había salida.
 *
 *    Lo que sí se calcula **sin mirar `puedenSacarse`** es el diagnóstico —si
 *    sacar a mano lo que falta dejaría un bloque sin fechas—, porque **eso** no
 *    puede depender de qué ruta llamó: el borrado pasa la fecha que acaba de
 *    sacar y el reintento no pasa nada, así que con el filtro puesto la misma
 *    planilla daba el aviso bueno al borrar y el consejo contrario al
 *    reintentar.
 * 4. Recién entonces se dibuja, se asegura que la pestaña tenga las columnas
 *    que se van a escribir —Google rechaza el `batchUpdate` **entero** si una
 *    celda cae fuera de la grilla— y se escribe rectángulo por rectángulo:
 *    **primero lo que sólo borra, después el resto de derecha a izquierda**,
 *    que es lo que hace recuperable una escritura cortada por la mitad (ver
 *    abajo).
 * 5. **Un fallo de Google vuelve con su texto sin traducir.** Un diagnóstico
 *    que no se distingue de otro no es un diagnóstico: eso costó una tarde
 *    entera en este repo.
 *
 * ── EL ORDEN DE LAS ESCRITURAS: TRES GRUPOS, Y CADA UNO AL REVÉS ───────────
 *
 * La regla de la que salen los tres: **la escritura que saca un ancla vieja es
 * la que pone la nueva**, y cuando no puede ser la misma, va después. Un ancla
 * es un rótulo por el que `leer.ts` encuentra algo —el `Malla (mm)` de un
 * resumen, el `Tamaño aproximado` de la tablita—, y quedarse sin ninguno es el
 * único estado del que la planilla no vuelve sola.
 *
 * Que el dibujo sea **completo** —los dos bloques enteros, sus resúmenes y la
 * tablita, nunca un delta— hace falta para que una escritura cortada se cure
 * sola, pero **no alcanza**, y creer que sí era un error con nombre y apellido:
 *
 * `leer.ts` no encuentra el resumen por su columna sino **por su rótulo**,
 * `Malla (mm)`, buscando hacia la derecha desde donde terminan las fechas. Y el
 * cuerpo de un bloque se rellena con blancos hasta la columna anterior al
 * resumen nuevo, que está **más a la derecha** que el viejo cada vez que entra
 * un ensayo —que es la única razón por la que alguien corre esto—. O sea que
 * escribir el cuerpo **borra el `Malla` viejo**: medido el 03/12/2026, el
 * cuerpo de Filler 1 llega hasta la columna 32 y el `Malla` de su resumen viejo
 * está en la 31. Con el cuerpo primero, un fallo entre el cuerpo y su resumen
 * deja la planilla sin un solo `Malla`, y **todas las redibujadas siguientes se
 * niegan en el paso 2** hasta que una persona escriba ese rótulo a mano, cosa
 * que nada le dice. La promesa de «se cura sola» habría sido exactamente al
 * revés de lo que pasa.
 *
 * Escribiendo de derecha a izquierda, **el ancla nueva existe antes de que se
 * borre la vieja**: si se corta en el medio quedan las dos y `leerElLayout`
 * encuentra la de más a la izquierda, lee un `anchoResumen` más grande y la
 * redibujada siguiente tapa todo. Y como el resumen viejo no es un dato que
 * nadie lea —`ensayosDeLaGrilla` lee el cuerpo, no el resumen—, que sobreviva
 * un rato no engaña a nadie.
 *
 * **Y el rectángulo que sólo borra va primero**, que es la otra mitad y se
 * decidió midiendo, no razonando. La tablita también se busca por su rótulo y
 * **gana la de más a la izquierda**, así que con la tablita vieja todavía sin
 * blanquear, un corte en el medio deja a `leerLosSeisDeLaPlanilla` leyendo los
 * seis números **de antes, con cara de actuales**. Medido sobre la grilla real
 * agregando un ensayo por molino —el caso de todos los días, donde la tablita
 * se corre a la derecha—: escribiendo lo que borra al final, **cinco de los
 * nueve prefijos devolvían 69,25 de piedra cuando la cuenta nueva da 68,11**.
 * Blanqueando primero, esos mismos prefijos dicen «no encontré la tablita»
 * hasta que la nueva está escrita. Es la regla de la casa —dejar en null es
 * mejor que enlazar al que se le parece— aplicada a un estado intermedio: lo
 * que se pierde es una ventana ruidosa, lo que se gana es que nadie lea un
 * número viejo creyendo que es el de hoy.
 *
 * Que eso borre la tablita vieja sin que la nueva llegue a escribirse no cuesta
 * nada: esos seis números ya no eran los del sistema, y la redibujada siguiente
 * los repone.
 *
 * **Son dos propiedades distintas y las compran dos mecanismos distintos, que
 * conviene no confundir.** Que el estado **final** no dependa del orden lo
 * compra `sinPisarse` en `dibujar.ts`, que deja los rectángulos disjuntos: sin
 * eso, reordenar cambiaba el resultado —el relleno del resumen alcanza las
 * columnas de la tablita nueva en cuanto el bloque se achica tres ensayos, y
 * escrito después la borraba, con la corrida terminando en `ok`—. Que los
 * estados **intermedios** se puedan volver a leer lo compra este orden, y no
 * sale gratis del otro: lo que borra el `Malla` viejo es una celda vacía del
 * cuerpo sobre una celda **de la planilla**, que ningún rectángulo escribe y
 * que por lo tanto `sinPisarse` no ve ni tiene por qué ver.
 *
 * **Y el tercer grupo es el que ese arreglo dejó armado, un nivel más abajo.**
 * `sinPisarse` parte el resumen cuando su relleno alcanza la tablita nueva, y
 * si el bloque se achicó lo bastante el pedazo de la derecha queda de **puros
 * vacíos** y encima del `Malla` viejo, mientras el `Malla` nuevo viaja en el
 * pedazo de la izquierda. Mirando sólo sus celdas es indistinguible del borrado
 * de la tablita vieja, así que entraba al primer grupo: sacaba el ancla vieja
 * antes de que existiera la nueva, que es la jaula de arriba otra vez. Medido
 * el 03/12/2026 sobre la grilla real, borrando k ensayos de cada molino: con
 * k ≥ 6 ese pedazo salía **quinto de once** y el `Malla` nuevo séptimo.
 *
 * Quién saca un ancla vieja lo decide `dibujar.ts` (`conLasAnclasAlFinal`), que
 * es el que sabe dónde estaban: acá eso no se puede deducir mirando las celdas,
 * porque lo que llega es un rectángulo de vacíos igual a cualquier otro. Los
 * marcados van **últimos**.
 *
 * **Lo que se acepta a cambio, dicho como pasa y no como conviene.** Si la
 * corrida se corta antes de esos marcados, sobreviven celdas del resumen viejo a
 * la **derecha** del nuevo, un `Malla (mm)` suelto incluido. El lector no lo lee
 * mal —se queda con el de más a la izquierda y lo que mide es el ancho del
 * resumen nuevo—, pero **tampoco lo limpia**: la redibujada siguiente, completa
 * y sin fallos, deja esas celdas donde estaban, porque el relleno del resumen
 * llega hasta el borde del resumen que el lector ve, y el viejo quedó más allá.
 * Medido el 03/12/2026 cortando justo antes del último grupo, con k = 6, 7 y 9
 * ensayos de menos por molino: el `Malla` suelto sobrevive a la redibujada
 * completa en los tres. Son celdas de basura que hay que **borrar a mano**; no
 * son una lectura equivocada, y por eso no se ensanchó el relleno para
 * alcanzarlas —cambiar de comportamiento al final de una cadena de arreglos
 * pide otra ronda de medir—.
 *
 * **Dos cosas que este orden no compra, medidas y no supuestas.** Una: el mismo
 * pedazo de vacíos suele tapar fechas viejas, que hay que sacar **temprano**,
 * así que `dibujar.ts` lo parte por filas —si no, k = 7 y k = 8 dejaban seis de
 * once estados intermedios ilegibles, cambiando una jaula por otra más larga—.
 * La otra: cuando el ancla vieja la tapa **contenido** y no un vacío, este
 * orden no puede hacer nada —la tablita nueva cae justo encima del `Malla`
 * viejo— y queda **un** estado intermedio ilegible: si Google falla justo ahí,
 * la planilla queda pidiendo una mano. Es el límite conocido de todo esto y no
 * está arreglado.
 *
 * **En qué k pasa depende de la geometría de la que se parte**, y quien confíe
 * en estos números tiene que saber contra cuál se midieron. Partiendo del
 * layout que **dibuja el sistema** —el resumen dos columnas después de la última
 * fecha, que es el de toda redibujada posterior a la primera— el estado
 * ilegible aparece con **k = 3 y k = 4** ensayos de menos por molino, o sea que
 * un achique de **tres** ya lo toca. Partiendo del layout **anterior a la
 * primera redibujada** —el resumen pegado a la última fecha— aparece con
 * k = 4 y k = 5. En los dos casos es **un** estado, con el mismo resultado con
 * el orden de ahora y con el de dos grupos. Y el pedazo marcado que deja el
 * `Malla` suelto de arriba sólo existe desde k = 5 en el layout dibujado y
 * k = 6 en el pegado. Los dos medidos con `medir-k-dos-layouts.mts`, en
 * `.superpowers/sdd/2026-12-03-calidad-alimentacion-f1-y-f2/`, sobre una
 * planilla de 15 y 14 ensayos; la tablita del layout pegado se puso donde la
 * tiene la planilla real, ocho columnas después de su resumen.
 *
 * No se mandan los rectángulos en un solo `values:batchUpdate` —que los haría
 * todo-o-nada y volvería imposible el estado intermedio— porque eso pide una
 * primitiva nueva en `lib/core/sheets.ts` y sumarla a `PRIMITIVAS` del
 * verificador de exportaciones: dos archivos compartidos tocados para un
 * problema que el orden ya deja recuperable. Si alguna vez hay una
 * `escribirBloques`, acá hay que usarla.
 *
 * ── UN FALLO SE CURA CASI SIEMPRE; UNA NEGATIVA DEL FRENO, NO ───────────────
 *
 * Con el orden de arriba, una escritura que falla a la mitad casi nunca deja un
 * estado que haya que reparar a mano: lo que llegó es válido y la próxima que
 * salga bien vuelve a escribir todo. **Casi**: hay dos excepciones, ambas de la
 * sección anterior —cortar en el último grupo deja celdas del resumen viejo que
 * ninguna redibujada limpia, y con k = 3 o 4 (layout dibujado) el corte puede
 * dejar la planilla sin un `Malla` legible—, y el mensaje de error las dice en
 * vez de prometer una cura que no llega. Lo que no llegó lo anota **quien llama** —la
 * ruta, que es la que tiene la fila delante— en
 * `calidad_alimentacion_ensayos.sheets_pendiente`, y el reintento no necesita
 * saber qué falló. Por eso en el registro de `scripts/revisar-exportaciones.mjs`
 * esto es **`delega` y no `cola`**: `cola` quiere decir que el módulo anota él
 * mismo, y el script no propaga desde un `cola` justamente por eso — declararlo
 * así dejaría a la ruta que lo llame sin que nadie le pregunte qué la protege,
 * que es el agujero que ese script existe para tapar.
 *
 * **La negativa del freno es lo contrario y por eso se devuelve distinta.** No
 * se cura reintentando: mientras la planilla tenga una fecha que el sistema no
 * tiene, todas las corridas van a negarse igual. Lo destraba una persona, de una
 * de dos maneras —importando esos ensayos al sistema o sacándolos de la
 * planilla—, y por eso el mensaje dice eso y no «volvé a intentar». Un cartel
 * que invita a reintentar donde reintentar no sirve enseña a apretar sin leer, y
 * lo que hay del otro lado de este freno es el borrado de un ensayo que nadie
 * cargó en ningún otro lado.
 *
 * **Por eso el resultado distingue dos cosas, y la señal es una sola: la lista
 * `fechasQueSobran`.** Sin lista es un fallo —Google, una pestaña calculando,
 * un `problema` del lector— donde volver a intentar puede alcanzar (algunos
 * textos de layout dicen que no, y siguen contando como reintentables: el ensayo
 * queda marcado pendiente, que es lo correcto). Con lista es una negativa: el
 * freno, o el **molino vaciado**, y cada una trae lo que la planilla tiene y se
 * perdería, para que una persona decida. Quien llama (`anotarLaPlanilla`)
 * ramifica sólo por la lista. Hubo un campo `reintentable` en este resultado y
 * se sacó: nadie lo leía, y un flag que parece gobernar algo y no gobierna es el
 * que la próxima persona prende esperando un efecto —además de fallar abierto,
 * porque ausente quería decir «reintentable»—. Una negativa nueva tiene que traer
 * su lista, o se la trata como un fallo de Google.
 *
 * ── LA PRIMERA REDIBUJADA MUEVE COSAS, Y ESTÁ BIEN ──────────────────────────
 *
 * Los dos resúmenes de la planilla están hoy en columnas distintas —el de
 * Filler 1 en la 31 (`AF`) y el de Filler 2 en la 29 (`AD`), porque cada uno se
 * corrió solo con los ensayos que le fueron entrando—. La regla nueva los
 * alinea: los dos arrancan en la misma columna, calculada sobre el bloque más
 * largo. Medido contra la planilla real el 03/12/2026 —15 ensayos de Filler 1 y
 * 14 de Filler 2—, **la primera corrida mueve los dos resúmenes a la 33
 * (`AH`)**; la tablita de los seis números cae justo donde ya está (la 39,
 * `AN`), que es casualidad de este tamaño y no algo que vaya a repetirse. Lo que
 * cada resumen deja vacío lo tapa el cuerpo de su bloque, que se rellena con
 * blancos hasta ahí. Eso es lo esperado y no una señal de que algo salió mal:
 * quien la corra la primera vez no tiene que frenarla por la mitad, que es el
 * único modo de dejar la planilla en un estado que ninguna de las dos reglas
 * describe.
 *
 * **Y lo segundo que hay que mirar esa primera vez: el formato de las celdas
 * nuevas.** Este módulo escribe **valores y nada más** —ni acá ni en
 * `dibujar.ts` hay una línea que formatee—, y una celda que nunca tuvo formato
 * de fecha muestra el serial tal cual (`46212`) y una que nunca tuvo formato de
 * porcentaje muestra la fracción (`0,2291` en vez de `22,91%`). En las columnas
 * que la planilla ya usaba el formato está puesto desde siempre y no se nota;
 * el problema son **las que el dibujo coloniza**: el par separador de ayer, la
 * columna donde estaba el resumen viejo, y la tablita el día que se corra.
 * Medido el 03/12/2026: Filler 2 tiene 14 ensayos y su resumen viejo arranca en
 * la columna 29, así que **su ensayo número 15 va a caer justo ahí**, sobre una
 * celda que hoy dice `Malla (mm)`.
 *
 * De vuelta hacia adentro eso es inofensivo para las fechas —`fechaDeSheets`
 * acepta el serial— pero **no para la tablita**: `leerLosSeisDeLaPlanilla` le
 * saca el `%` y lee el número, así que una celda con formato de porcentaje da
 * `45,08` y una sin formato da `0,4508`. Cien veces menos, sin un error, **y
 * justo en el camino que existe para contrastar la cuenta del sistema contra lo
 * que la planilla muestra.** No se agregó código de formato porque desde acá no
 * se puede comprobar cómo lo dibuja Google: es el límite conocido de este
 * módulo y lo primero que hay que mirar en la primera corrida de verdad.
 */
import { hayCredencialesGoogle } from "@/lib/core/google";
import { letraDeColumna } from "@/lib/core/columnaDeSheets";
import { asegurarColumnas, escribirBloque, leerValores } from "@/lib/core/sheets";
import { dibujarLaPlanilla, type Rectangulo } from "./dibujar";
import { leerElLayout, loQueLaPlanillaTieneDeMas } from "./leer";
import { fechaLegible } from "../consultas";
import type { Ensayo, Molino } from "../tipos";
// El molino se nombra **acompañado** en todo el sistema: «Filler 1» pelado es
// también un producto en `/calidad/ensayos`, y acá la persona está yendo a buscar
// esa columna a mano en una planilla donde conviven las dos cosas.
import { nombreDelMolino } from "@/lib/produccion/molinos/formato";

/**
 * La planilla, leída en cada llamada y no al importar el módulo: un script que
 * carga el `.env.local` después del import se quedaría con la de antes.
 */
const planillaDeAlimentacion = (): string => process.env.GOOGLE_SHEETS_ALIMENTACION_ID ?? "";

/**
 * La pestaña, que es una constante y no una variable de entorno: el libro tiene
 * una sola hoja de datos y todo este módulo está escrito contra su forma. Una
 * variable prometería que apuntarla a otra pestaña funciona.
 */
const PESTANA = "Granulometrías alimentación";

export type ResultadoDeLaRedibujada =
  | { ok: true }
  | {
      ok: false;
      error: string;
      /**
       * **Es la única señal de «esto no se arregla reintentando»**: presente y no
       * vacía, es una negativa que destraba una persona. Ausente, un fallo que sí
       * puede ceder.
       *
       * **La escriben tres salidas y no dos**, y qué lista trae cada una no es lo
       * mismo:
       *
       *  - el **molino vaciado** (sin un solo ensayo en el sistema): todas las
       *    fechas que su bloque muestra;
       *  - el **bloque que quedaría sin fechas teniendo el molino otros ensayos**
       *    —lo que deja una corrección de fecha cuya redibujada no llegó—: las de
       *    ese bloque. **No es un molino vaciado**, y por eso es la única de las
       *    tres que ofrece además escribir la fecha nueva encima de la vieja;
       *  - el freno de siempre: las fechas que el sistema no tiene, sin más.
       */
      fechasQueSobran?: { molino: Molino; fecha: string }[];
    };

/** Lo que dijo Google —o quien haya fallado—, sin traducir. */
const texto = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * La negativa de los bloques que se quedarían sin ninguna fecha, que es el único
 * texto del módulo donde hace falta decir qué **no** hacer.
 *
 * **No nombra la acción de sacarlas de la planilla ni para prohibirla**, y no es una
 * preferencia de estilo: es el único freno donde esa acción rompe algo, y una frase
 * suelta que la nombre sobrevive a que alguien lea en diagonal.
 *
 * Lo llaman los dos estados que llegan acá y que **no tienen las mismas salidas**:
 *
 *  - el molino sin ningún ensayo en el sistema (el freno de arriba, que nadie levanta):
 *    no hay ninguna «fecha nueva», así que escribir algo en la planilla deja el bloque
 *    sobrando igual y el mensaje se repite palabra por palabra;
 *  - el bloque cuyas fechas el sistema no tiene pero cuyo molino sí tiene ensayos —una
 *    corrección de fecha cuya redibujada no llegó—: ahí escribir en la planilla la
 *    fecha que el sistema tiene destraba en un paso.
 *
 * Ofrecer una salida que no sale es lo que enseña a no leer el próximo cartel, así
 * que la segunda se dice sólo donde vale.
 */
function elBloqueQuedariaSinFechas(
  bloques: readonly { molino: Molino; fechas: { iso: string }[] }[],
  { sirveEscribirLaFechaNueva }: { sirveEscribirLaFechaNueva: boolean }
): ResultadoDeLaRedibujada {
  const uno = bloques.length === 1;
  return {
    ok: false,
    // No es un fallo de la red: reintentar da lo mismo. Lleva lo que esas columnas
    // tienen, que es lo que se perdería.
    fechasQueSobran: bloques.flatMap((b) => b.fechas.map((f) => ({ molino: b.molino, fecha: f.iso }))),
    error:
      `${bloques.map((b) => `${nombreDelMolino(b.molino)} (${b.fechas.length} en la planilla)`).join(" y ")}: ` +
      `el sistema no tiene ninguna de las fechas que ${uno ? "ese bloque muestra" : "esos bloques muestran"}, ` +
      `así que borrar esas columnas ${uno ? "lo" : "los"} dejaría sin ninguna. ` +
      `No conviene borrar esas columnas a mano: el sistema encuentra ` +
      `cada bloque por sus fechas, y un bloque sin ninguna no se puede distinguir de una planilla ` +
      `que está recalculando, así que se negaría a leerlo y a escribirlo; desde entonces no se ` +
      `podría redibujar nada ni cargar un ensayo nuevo de ningún molino. ` +
      `${uno ? "Su bloque va" : "Sus bloques van"} a seguir mostrando lo último ` +
      `que ${uno ? "tuvo" : "tuvieron"}, y cargar un ensayo nuevo de ${uno ? "ese molino" : "esos molinos"} ` +
      `tampoco lo va a destrabar solo: esas fechas viejas van a seguir sobrando y el freno se ` +
      `va a negar igual. ` +
      (sirveEscribirLaFechaNueva
        ? `Para salir hay dos caminos y los dos los hace una persona: volver a ` +
          `cargar en el sistema los ensayos que la planilla todavía muestra, o escribir la fecha ` +
          `nueva encima de la vieja en la planilla. `
        : `Para salir hay un solo camino y lo hace una persona: volver a cargar en el sistema los ` +
          `ensayos que la planilla todavía muestra. `) +
      `No se escribió nada.`,
  };
}

/**
 * Escribe en la planilla los dos bloques, sus resúmenes y la tablita, a partir
 * de los ensayos que tiene el sistema.
 *
 * `confirmarEncogimiento` levanta el freno del paso 3, y es lo único de esta
 * función que destruye algo a propósito: con él, las fechas que la planilla
 * tiene y el sistema no se borran. Va sólo donde una persona haya visto la lista
 * que devuelve la negativa.
 *
 * **Lo que no puede hacer, ni confirmando: vaciar el bloque de un molino que en
 * el sistema quedó sin ningún ensayo.** `dibujar.ts` saltea ese molino —pisarlo
 * con blancos borraría lo que la planilla tiene, y esa regla suya está bien—,
 * así que confirmar su encogimiento no borraría nada: se redibujaría el otro, la
 * columna del vacío en la tablita saldría en blanco y sus ensayos seguirían en
 * la planilla, haciendo que la corrida siguiente se niegue con la misma lista
 * para siempre. Un pedido que no se puede cumplir se dice, no se acepta a
 * medias.
 *
 * **El bloque que quedaría sin fechas teniendo el molino otros ensayos sí se
 * puede resolver confirmando**, y por eso confirmar lo levanta: ahí el dibujo
 * escribe ese bloque con las fechas nuevas, de modo que la que se pierde la
 * reemplaza otra y no queda ninguno sin ninguna. Lo que el freno cuida en ese
 * caso es que **una persona** no lo haga a mano, que es lo que sí rompe.
 */
export async function redibujarLaPlanilla(
  ensayos: Ensayo[],
  opciones: {
    /**
     * **Hoy no lo pasa nadie en producción, y el código lo dice en vez de dejarlo
     * parecer vivo.** El único llamador real es `redibujarConLoQueHay`, que no lo
     * ofrece a propósito: las cuatro rutas que pasan por ahí —cargar, corregir,
     * borrar y el reintento— no tienen dónde mostrarle la lista a una persona ni
     * dónde recoger su sí, y el reintento **nunca** podría pasarlo. Lo pasan sólo
     * los tests de este archivo, que es donde se fija qué significa.
     *
     * Queda porque es la forma escrita de la única decisión que esta función no
     * puede tomar sola —borrar de la planilla ensayos que nadie cargó en el
     * sistema— y el día que la pantalla tenga ese botón va a entrar por acá. Lo
     * que **no** hay que hacer mientras tanto es usarlo como atajo desde una ruta
     * sin que una persona haya visto la lista: eso es el borrado a ciegas que el
     * freno existe para impedir.
     */
    confirmarEncogimiento?: boolean;
    /**
     * Las únicas fechas que el freno deja borrar: las que esta misma operación
     * acaba de sacar del sistema. Cualquier otra que sobre en la planilla frena
     * igual. Es el modo angosto de `confirmarEncogimiento`, y se lee **en la misma
     * pasada** que el resto: una fecha que alguien tipee a mano en la planilla
     * mientras tanto no está en esta lista y no se borra, que es lo que no podía
     * prometer volver a leer y confirmar «todo» en una segunda llamada.
     */
    puedenSacarse?: readonly { molino: Molino; fecha: string }[];
  } = {}
): Promise<ResultadoDeLaRedibujada> {
  const planilla = planillaDeAlimentacion();
  if (!planilla || !hayCredencialesGoogle()) {
    // Sin esto el pedido sale igual y Google contesta un 404 sobre una URL con
    // el id vacío: el motivo de verdad no aparece en ningún lado.
    const falta = !planilla ? "GOOGLE_SHEETS_ALIMENTACION_ID" : "GOOGLE_SERVICE_ACCOUNT_JSON";
    return { ok: false, error: `No se redibujó la planilla de alimentación: falta ${falta}.` };
  }

  let grilla: string[][];
  try {
    grilla = await leerValores(planilla, PESTANA);
  } catch (e) {
    return {
      ok: false,
      error: `No se pudo leer la pestaña «${PESTANA}», así que no se escribió nada. ${texto(e)}`,
    };
  }

  // El `problema` del lector ya nombra el molino y la columna; se le antepone de
  // qué pestaña habla, que es lo único que él no puede saber. Quien se tope con
  // esto tiene sólo este texto para encontrar la celda.
  const layout = leerElLayout(grilla);
  if ("problema" in layout) {
    return {
      ok: false,
      error: `No se redibujó la pestaña «${PESTANA}» porque no se pudo ubicar lo que ya tiene. ${layout.problema}`,
    };
  }

  // **Sin filtrar por `puedenSacarse`, y es el punto** — pero sólo para el
  // *diagnóstico* de abajo, no para decidir si se escribe. Qué se le recomienda a una
  // persona no puede depender de qué ruta llamó: el borrado pasa la fecha que acaba de
  // sacar, el reintento no pasa nada, y con el filtro puesto la misma planilla
  // contestaba el aviso bueno al borrar y el consejo contrario al reintentar diez
  // segundos después.
  const deMas = loQueLaPlanillaTieneDeMas(layout.bloques, ensayos);

  // **El freno de verdad: el molino que en el sistema quedó sin ningún ensayo.** Es el
  // único estado del que la redibujada no puede sacar a la planilla sola: `dibujar.ts`
  // saltea ese bloque, así que sus fechas viejas seguirían sobrando para siempre y ni
  // confirmando se arregla. Por eso se evalúa antes que nada y no lo levanta nadie.
  //
  // **Lo que este freno NO es: «el bloque que quedaría sin fechas».** Esa pregunta —que
  // es la de `vacioQuedaria`, más abajo— decide el *consejo*, porque describe lo que
  // dejaría el borrado a mano de una persona; usarla acá mezcla el diagnóstico con la
  // autorización, y eso ya costó una operación entera: corregir la fecha del único
  // ensayo de un molino pasa la fecha vieja en `puedenSacarse` —es exactamente lo que
  // la persona acaba de pedir— y, contada como faltante, frenaba con una negativa que
  // **no tiene reintento**. Los dos bloques quedaban congelados, el reintento y
  // cualquier carga posterior repetían el mismo freno, y desde la app no había salida.
  const vaciados = layout.bloques.filter((b) => !ensayos.some((e) => e.molino === b.molino));
  if (vaciados.length > 0) {
    // Con el molino sin un solo ensayo, **no hay ninguna «fecha nueva»** que escribirle
    // encima a la vieja en la planilla: cualquiera que se escriba es una que el sistema
    // no tiene, el bloque entero sigue sobrando y este mismo mensaje vuelve palabra por
    // palabra. Así que acá se ofrece una salida sola, la que sí sale.
    return elBloqueQuedariaSinFechas(vaciados, { sirveEscribirLaFechaNueva: false });
  }

  // Recién acá el freno de siempre. **Su consejo —sacarlas de la planilla— sólo es
  // seguro si al bloque le quedan otras fechas**, y eso es lo que se pregunta antes de
  // darlo: un bloque sin ninguna no se distingue de una planilla recalculando,
  // `leerElLayout` se niega, y desde entonces no se puede redibujar nada ni cargar un
  // ensayo de ningún molino.
  const puedenSacarse = opciones.puedenSacarse ?? [];
  const sobran = deMas.filter((f) => !puedenSacarse.some((p) => p.molino === f.molino && p.fecha === f.fecha));
  if (sobran.length > 0 && !opciones.confirmarEncogimiento) {
    // **Sobre `deMas` y no sobre `sobran`, a propósito**: es el diagnóstico, y tiene que
    // dar lo mismo en el borrado que pasa su fecha y en el reintento que no pasa nada.
    // Se equivoca hacia callar el consejo peligroso, que es el lado barato.
    const vacioQuedaria = (b: (typeof layout.bloques)[number]) =>
      // Un bloque sin fechas ya lo paró el lector; el `length > 0` está para que un
      // `every` sobre una lista vacía no lo declare vacío por omisión.
      b.fechas.length > 0 && b.fechas.every((f) => deMas.some((d) => d.molino === b.molino && d.fecha === f.iso));
    const quedarianVacios = layout.bloques.filter(vacioQuedaria);
    if (quedarianVacios.length > 0) {
      // El molino tiene ensayos, pero de otras fechas: es lo que deja una corrección de
      // fecha cuya redibujada no llegó. Acá **las dos salidas sirven**, y la segunda es
      // la corta: escribir en la planilla la fecha que el sistema sí tiene.
      return elBloqueQuedariaSinFechas(quedarianVacios, { sirveEscribirLaFechaNueva: true });
    }
    return {
      ok: false,
      fechasQueSobran: sobran,
      error:
        `La planilla tiene ensayos que el sistema no, y redibujarla los borraría: ` +
        `${sobran.map((f) => `${nombreDelMolino(f.molino)}, ${fechaLegible(f.fecha)}`).join(" · ")}. ` +
        `No se escribió nada. ` +
        `Hay que cargarlos en el sistema o sacarlos de la planilla —volver a intentar ` +
        `tal cual está no lo arregla nunca—. Sacarlos es seguro acá y se comprobó antes ` +
        `de decirlo: a cada bloque le quedan fechas que el sistema sí tiene, y un bloque ` +
        `que se quedara sin ninguna no se podría volver a leer.`,
    };
  }

  // `tablita` va sí o sí: es cómo el dibujo sabe dónde estaba la tablita vieja
  // para blanquearla. Sin ella sobreviviría una copia de los seis números a la
  // izquierda de la nueva, y `leerLosSeisDeLaPlanilla` —que la busca por su
  // rótulo, en la columna que esté— leería la vieja.
  // Hoy esto no puede pasar: el único caso en que el dibujo no devuelve nada es
  // que los dos molinos estén sin ensayos, y eso ya lo paró `vaciados`. Queda
  // porque lo que sigue calcula un máximo sobre la lista —con la lista vacía da
  // `-Infinity`, `asegurarColumnas` no agrega nada y se contestaría `ok` sin
  // haber escrito una celda, que es la peor manera de fallar.
  const rectangulos = dibujarLaPlanilla(ensayos, layout.bloques, layout.tablita);
  if (rectangulos.length === 0) {
    return {
      ok: false,
      error:
        `El dibujo no devolvió ningún bloque para escribir, así que la planilla quedó como ` +
        `estaba. No debería pasar: hay ensayos de los dos molinos y la planilla trajo los dos ` +
        `bloques.`,
    };
  }

  // Una celda fuera de la grilla hace que Google rechace la escritura **entera**
  // y no la celda que sobra. Las columnas van en base 0, así que la cantidad que
  // hace falta es la última más uno.
  const columnas = Math.max(
    ...rectangulos.map((r) => r.columnaInicial + Math.max(...r.filas.map((f) => f.length)))
  );
  try {
    await asegurarColumnas(planilla, PESTANA, columnas);
  } catch (e) {
    return {
      ok: false,
      error:
        `No se pudo llevar la pestaña «${PESTANA}» a ${columnas} columnas, que son las que ` +
        `hace falta escribir. No se escribió nada. ${texto(e)}`,
    };
  }

  // Tres grupos, y en cada uno de derecha a izquierda. Los tres compran lo
  // mismo —que un corte en el medio no deje a nadie leyendo un número viejo con
  // cara de nuevo, ni la planilla sin ningún ancla— por las tres puertas por
  // las que eso puede pasar. El porqué largo está en el encabezado.
  const soloBorra = (r: Rectangulo) => r.filas.every((fila) => fila.every((v) => v === ""));
  const grupo = (r: Rectangulo) => (r.sacaUnAnclaVieja === true ? 2 : soloBorra(r) ? 0 : 1);
  const enOrden = [...rectangulos].sort(
    (a, b) => grupo(a) - grupo(b) || b.columnaInicial - a.columnaInicial
  );

  for (const [i, rectangulo] of enOrden.entries()) {
    try {
      await escribirBloque(
        planilla,
        PESTANA,
        rectangulo.columnaInicial,
        rectangulo.filaInicial,
        rectangulo.filas
      );
    } catch (e) {
      // Decir en cuál se cortó es lo que separa «no se escribió nada» de «quedó
      // a medias». Y decir **qué queda**, que no es siempre lo mismo: la
      // redibujada siguiente repone lo que falta, pero si el corte cayó antes de
      // los rectángulos que sacan un ancla vieja, el resumen viejo sobrevive a la
      // derecha del nuevo y ninguna redibujada lo limpia (ver el encabezado).
      const celda = `${letraDeColumna(rectangulo.columnaInicial)}${rectangulo.filaInicial}`;
      // Sólo hay un fantasma si el `Malla` nuevo ya está puesto: antes de eso el
      // más a la izquierda sigue siendo el viejo y no sobra nada.
      const yaEstaElNuevo = enOrden.slice(0, i).some((r) => r.filas.some((f) => f.includes("Malla (mm)")));
      const quedaResumenViejo = yaEstaElNuevo && enOrden.slice(i).some((r) => r.sacaUnAnclaVieja === true);
      return {
        ok: false,
        error:
          `La planilla quedó a medio redibujar: de ${enOrden.length} bloques falló el ${i + 1}, ` +
          `el que arranca en ${celda}. El orden está pensado para que lo que quedó siga siendo ` +
          `legible —puede verse el resumen nuevo al lado del viejo— y la próxima redibujada que ` +
          `salga bien repone lo que falte. ` +
          (quedaResumenViejo
            ? `Pero este corte dejó sin borrar celdas del resumen viejo, a la derecha del nuevo ` +
              `—un «Malla (mm)» suelto incluido—: el sistema no las lee, y tampoco las limpia ` +
              `ninguna redibujada, así que hay que borrarlas a mano en la planilla. `
            : ``) +
          `Si la redibujada siguiente se niega diciendo que no encuentra el encabezado del ` +
          `resumen (Malla), es por este corte y hay que escribir ese rótulo a mano. ${texto(e)}`,
      };
    }
  }

  return { ok: true };
}
