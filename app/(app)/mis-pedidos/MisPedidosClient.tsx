"use client";

import { useEffect, useState } from "react";
import { useCargar } from "@/lib/core/useCargar";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { textoDelReclamo } from "@/lib/compras/reclamo";
import { traerTodo } from "@/lib/core/paginado";
import NuevoRequerimientoModal from "@/app/(app)/compras/requerimientos/NuevoRequerimientoModal";
import ConversacionDelPedido from "./ConversacionDelPedido";
import InfoTip from "@/components/InfoTip";
import {
  APROBACION_LABELS, COMPRA_LABELS, etiquetaPrioridad, fecha,
} from "@/lib/compras/constants";
import {
  DIAS_VERDE, DIAS_AMARILLO, colorDelPedido, diasEsperando,
  esReclamable, textoDeEspera, type ColorDelPedido,
} from "@/lib/compras/semaforo";
import {
  ESTADOS_QUE_ESPERAN, conAlcanceYBusqueda, conColor, conElRecorte, conLoPedido, conLoQueEspera,
  type EstadoQueEspera, type Filtrable, type RecorteDeMisPedidos,
} from "@/lib/compras/filtroDeMisPedidos";
import {
  COLOR_DE_LA_ENTREGA, ESTADOS_DE_LA_ENTREGA, ETIQUETA_DE_LA_ENTREGA,
  estadoDeLaEntrega, type EstadoDeLaEntrega,
} from "@/lib/compras/relojDelPedido";
import {
  llegadasPorRequerimiento, textoDeLaLlegada, elEstadoNoLoDice,
  type LlegadaAlPanol,
} from "@/lib/compras/entradaAlPanol";
import type { RequerimientoConRelaciones } from "@/lib/compras/types";

type Opcion = { id: string; nombre: string };

const POR_PAGINA = 50;

/**
 * Los pedidos de mi área, y los de todos.
 *
 * Fuera del módulo Compras a propósito: cualquier usuario puede pedir un
 * material y seguir el pedido aunque no trabaje en Compras.
 *
 * **De mi área, no míos.** Acá los requerimientos se piden por área: los 950 de
 * Mantenimiento los miran todos los de Mantenimiento, los haya cargado quien
 * los haya cargado. Filtrar por quién lo cargó dejaba esto vacío para todo el
 * mundo —los 1.947 vinieron de la planilla y ninguno trae solicitante— y
 * además contestaba otra pregunta. De qué área es cada uno se carga en
 * Administración → Usuarios.
 *
 * **Y puede ver los de los demás.** No es un agregado suelto: es para lo que
 * sirve la pestaña "Requerimientos Internos" de la planilla, donde caen los RI
 * de todas las áreas. Sin eso, dos personas piden el mismo rodamiento la misma
 * semana y nadie se entera hasta que llegan dos. Buscar antes de pedir es la
 * mitad del valor de esta pantalla.
 *
 * Lo que **no** se muestra son los costos ni las comparativas: para saber si
 * algo ya se pidió alcanza con qué es, quién lo pidió y en qué anda. El detalle
 * comercial sigue dentro del módulo Compras, que es de quien es la decisión.
 *
 * La lista se arma en el cliente y no en el servidor: son 1.947 requerimientos
 * y mandarlos todos al navegador para mostrar cincuenta es lo que hace que una
 * pantalla tarde tres segundos en abrir.
 */
/** Por qué no se pudo abrir el pedido de un `?pedido=`: tres causas que se dicen distinto. */
/**
 * El pedido cuya conversación está abierta.
 *
 * Lleva el borrador porque el hilo se abre de dos maneras: desde «Mensajes»,
 * en blanco, y desde «Reclamar», con la pregunta redactada y los de Compras
 * marcados. Lo que cambia es con qué arranca el campo, no el hilo.
 */
export interface Conversacion {
  id: string;
  nroRi: number;
  descripcion: string;
  textoInicial?: string;
  mencionesIniciales?: string[];
}

export type ProblemaDelEnlace =
  | { tipo: "no-valido" }
  | { tipo: "no-existe" }
  | { tipo: "error"; detalle: string };

function textoDelProblema(p: ProblemaDelEnlace): string {
  switch (p.tipo) {
    case "no-valido":
      return "El enlace no es válido: el identificador del pedido está mal escrito. Podés buscarlo por su N° de RI acá abajo.";
    case "no-existe":
      return "El pedido al que llevaba ese enlace ya no existe. Podés buscarlo por su N° de RI acá abajo.";
    case "error":
      return `No se pudo abrir el pedido del enlace (${p.detalle}). Probá de nuevo en un rato, o buscalo por su N° de RI acá abajo.`;
  }
}

export default function MisPedidosClient({
  usuarioId, misAreas, areas, empresas, ubicaciones, gestoresDeCompras = [],
  conversacionInicial = null, problemaDelEnlace = null,
}: {
  /** El pedido cuya conversación hay que abrir al cargar: el del enlace de un correo. */
  conversacionInicial?: { id: string; nroRi: number; descripcion: string } | null;
  /** Vino un `?pedido=` y no se pudo abrir: se dice por qué, en vez de mostrar la lista como si nada. */
  problemaDelEnlace?: ProblemaDelEnlace | null;
  usuarioId: string;
  /** Los ids de las áreas de esta persona. Vacío = todavía no se le asignó. */
  misAreas: string[];
  /**
   * A quiénes menciona el reclamo: los que tienen `edicion` o `admin` en
   * Compras. Lo resuelve el servidor, que es el único que puede leer
   * `usuario_modulos` de otra persona. Vacío es aceptable: el hilo se abre sin
   * nadie marcado y se elige a mano.
   */
  gestoresDeCompras?: string[];
  areas: Opcion[];
  empresas: Opcion[];
  ubicaciones: Opcion[];
}) {
  const router = useRouter();
  const [modalAbierto, setModalAbierto] = useState(false);
  // El pedido cuya conversación está abierta. Guarda lo que el diálogo muestra
  // en el encabezado, y no sólo el id, para no buscarlo de nuevo en `pedidos`:
  // la lista se recarga al cambiar de página y el pedido puede ya no estar.
  const [conversacion, setConversacion] = useState<Conversacion | null>(conversacionInicial);
  // Si ya se está en Mis pedidos y llega otro `?pedido=` (la página se vuelve a
  // pedir al servidor sin remontar esto), el estado de arriba no se recalcula
  // solo. Se ajusta durante el render comparando contra el valor previo, y no
  // con un `key` en la página: un `key` que sale de la URL cambia cuando se
  // cierra el diálogo y se limpia `?pedido=`, y remontaría la pantalla
  // llevándose el filtro, la página y la búsqueda de quien ya estaba mirando.
  const [inicialPrevia, setInicialPrevia] = useState(conversacionInicial?.id ?? null);
  if ((conversacionInicial?.id ?? null) !== inicialPrevia) {
    setInicialPrevia(conversacionInicial?.id ?? null);
    if (conversacionInicial) setConversacion(conversacionInicial);
  }

  // Arranca en el área propia, que es a lo que se entra. Salvo que no tenga
  // ninguna asignada: ahí mostrar una lista vacía sería un callejón, así que
  // se abre en todos y el cartel explica qué falta.
  const [alcance, setAlcance] = useState<"mios" | "todos">(
    misAreas.length > 0 ? "mios" : "todos"
  );
  const [busqueda, setBusqueda] = useState("");
  const [busquedaAplicada, setBusquedaAplicada] = useState("");
  const [pagina, setPagina] = useState(0);
  /** El color por el que está filtrando la franja, o null si no hay filtro. */
  const [color, setColor] = useState<ColorDelPedido | null>(null);
  /** En qué anda el pedido, de los cuatro que esperan a Compras. Null = los cuatro. */
  const [estado, setEstado] = useState<EstadoQueEspera | null>(null);
  /**
   * El tramo del reloj de la entrega, para lo que ya se pidió.
   *
   * Es **otra población** y no un quinto estado: los cuatro de arriba esperan
   * a Compras y esto espera al proveedor. Por eso va en su propia franja, con
   * su propio reloj, y elegir uno suelta el otro —ver `elegirEntrega`—.
   */
  const [entrega, setEntrega] = useState<EstadoDeLaEntrega | null>(null);
  /**
   * Cuántos pedidos esperan a Compras en cada color y en cada estado, del
   * conjunto filtrado entero.
   *
   * Los dos grupos cuentan **cruzado**: los de color cuentan dentro del estado
   * elegido y los de estado dentro del color. Ninguno se aplica a sí mismo, así
   * que cada número contesta «si además toco éste, cuántos quedan».
   */
  const [conteos, setConteos] = useState<{
    porColor: Record<ColorDelPedido, number>;
    porEstado: Record<EstadoQueEspera, number>;
    /**
     * Los tres del reloj de la entrega.
     *
     * Éstos **no cuentan cruzado** con los otros siete, y no es un olvido:
     * cuentan sobre la otra población, así que un color o un estado puesto no
     * los acota —no habría nada que acotar— y ellos tampoco acotan a los
     * otros. Lo único que comparten es el alcance y la búsqueda.
     */
    porEntrega: Record<EstadoDeLaEntrega, number>;
  } | null>(null);
  /**
   * En qué anda el recuento, que no es lo mismo que si hay números.
   *
   * Los chips **no se desmontan** mientras se vuelve a contar ni cuando el
   * recuento falla: se marcan como viejos. Son el único lugar de la pantalla
   * desde donde se suelta un filtro, y tocar un chip volvía a contar, así que
   * esconderlos ahí dejaba a la persona con la lista filtrada y sin salida.
   */
  const [recuento, setRecuento] = useState<"listo" | "contando" | "fallo">("contando");
  /** Cuándo fue el último mensaje de cada pedido en pantalla, por id. */
  const [ultimoMensaje, setUltimoMensaje] = useState<Record<string, string>>({});
  /** Qué pedidos de la página ya entraron al pañol, por id. */
  const [llegadas, setLlegadas] = useState<Map<string, LlegadaAlPanol>>(new Map());

  const [pedidos, setPedidos] = useState<RequerimientoConRelaciones[]>([]);
  const [total, setTotal] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  // La búsqueda espera un momento para no consultar en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => setBusquedaAplicada(busqueda.trim()), 350);
    return () => clearTimeout(t);
  }, [busqueda]);

  /*
   * "Cuando cambia el filtro, volvé a la primera página" se ajusta **durante el
   * render** comparando contra el valor previo, y no en un efecto. Además de
   * dejar conforme a la regla, saca un commit intermedio en el que la lista ya
   * era la del filtro nuevo y la página seguía siendo la vieja.
   */
  const filtro = `${alcance}|${busquedaAplicada}`;
  const [filtroPrevio, setFiltroPrevio] = useState(filtro);
  if (filtro !== filtroPrevio) {
    setFiltroPrevio(filtro);
    setPagina(0);
    // Y se suelta el color. Los conteos son del conjunto anterior: dejarlo
    // puesto deja la franja diciendo «15 en rojo» mientras la lista ya muestra
    // otra cosa, que es la forma más rápida de que nadie vuelva a creerle.
    setColor(null);
    // El **estado** no se suelta, y la diferencia no es un olvido. Un color es
    // una propiedad del conjunto —«los 15 más viejos de mi área»— y al cambiar
    // de conjunto queda viejo. «En comparativa» es una propiedad del pedido:
    // sigue queriendo decir lo mismo en mi área, en todas y con otra búsqueda,
    // y soltarlo obligaría a volver a elegirlo cada vez que se busca algo.
    // Y los números quedan marcados como viejos hasta que lleguen los nuevos.
    // Marcarlos y no vaciarlos: vaciarlos desmonta los chips, que son el único
    // control desde donde se suelta el estado — y el estado, dos líneas más
    // arriba, es justamente el que no se suelta solo.
    setRecuento("contando");
  }

  // El color y el estado sí resetean la página, pero no al revés. Van juntos
  // porque el reseteo es el mismo: el conjunto cambió de tamaño y la página 7
  // del anterior puede no existir en el nuevo.
  const delSemaforo = `${color ?? ""}|${estado ?? ""}|${entrega ?? ""}`;
  const [semaforoPrevio, setSemaforoPrevio] = useState(delSemaforo);
  if (delSemaforo !== semaforoPrevio) {
    setSemaforoPrevio(delSemaforo);
    setPagina(0);
  }

  /*
   * El recorte que está mirando esta pantalla, en un solo objeto.
   *
   * Los filtros que lo aplican viven en `lib/compras/filtroDeMisPedidos.ts` y
   * no acá: son **ocho** consultas sobre el mismo conjunto —la lista, siete
   * conteos y la ruta que baja el reporte— y si el filtro se escribe ocho
   * veces, tarde o temprano una se queda vieja y la franja empieza a contar
   * algo que la lista no muestra. La octava corre en el servidor, así que ni
   * siquiera podría compartir una función local.
   */
  const recorte: RecorteDeMisPedidos = {
    alcance, misAreas, busqueda: busquedaAplicada, color, estado, entrega,
  };

  /*
   * Elegir un tramo de la entrega suelta el color y el estado, y al revés.
   *
   * No es una preferencia de pantalla: son dos poblaciones excluyentes —lo
   * que espera a Compras y lo que espera al proveedor—, así que las dos
   * puestas a la vez devuelven una lista vacía siempre. `conElRecorte` tiene
   * la misma red del lado del filtro, pero acá además hace que la franja no
   * muestre dos cosas elegidas que no pueden convivir.
   */
  function elegirEntrega(e: EstadoDeLaEntrega | null) {
    setEntrega(e);
    if (e) { setColor(null); setEstado(null); }
    // La página vuelve a la 1 sola, por `delSemaforo`, que ya mira los tres.
  }

  function elegirColor(c: ColorDelPedido | null) {
    setColor(c);
    if (c) setEntrega(null);
  }

  function elegirEstado(s: EstadoQueEspera | null) {
    setEstado(s);
    if (s) setEntrega(null);
  }

  // `useCargar` y no un efecto que llama y listo: descarta la respuesta que
  // llega tarde. Ver `lib/core/useCargar.ts`.
  const cargar = useCargar(async (vigente) => {
    setCargando(true);
    setError("");
    const supabase = createClient();

    /*
     * El cast a `Filtrable` no pierde nada: la fila que vuelve ya se castea a
     * `RequerimientoConRelaciones` cuatro líneas más abajo, porque el embed
     * de tres tablas no lo infiere Supabase solo. Y es lo que permite que la
     * lista y los tres conteos compartan el mismo filtro en vez de escribirlo
     * cuatro veces.
     */
    const q = conElRecorte(
      supabase
        .from("compras_requerimientos")
        // `!empresa_id`: `compras_odoo_ordenes` abre un segundo camino hasta `empresas` (PGRST201).
        .select(
          "*, compras_areas(nombre), empresas!empresa_id(nombre), proveedores!proveedor_id(nombre)",
          { count: "exact" }
        ) as unknown as Filtrable,
      recorte,
      new Date()
    );

    const desde = pagina * POR_PAGINA;
    /*
     * Con un color **o un estado** elegido la lista se ordena por antigüedad,
     * del más dormido al más nuevo; sin filtro sigue por N° de RI como siempre.
     *
     * El estado entra a la misma regla porque se elige por lo mismo: quien
     * toca «En comparativa» está mirando lo trabado, y ahí lo primero que
     * quiere ver es lo que lleva más tiempo — no el RI más alto, que es el más
     * nuevo y el que menos urge.
     *
     * No es cosmético. Medido el 12/11/2026 para Mantenimiento —1.125 pedidos,
     * 23 páginas— los 11 rojos caían en las páginas 5, 6, 7, 11, 12 y 15, y
     * **la página 1 no tenía un solo punto de color**: con el orden de siempre
     * el semáforo era invisible en la vista por defecto. Y el orden por defecto
     * no se toca porque esta pantalla también sirve para buscar si alguien ya
     * pidió lo mismo, y eso se navega por número.
     */
    /*
     * El orden por antigüedad lleva `nro_ri` de desempate, y no es cosmético:
     * `fecha` **no es única** —las filas que entran por la planilla comparten
     * el mismo instante, y hay grupos de doce— y Postgres no garantiza ningún
     * orden adentro de un empate. Con el corte de página cayendo en medio de
     * uno, el mismo pedido aparece en dos páginas o en ninguna, y el que se
     * pierde es justo uno que el área ya no puede reclamar desde el filtro.
     */
    /*
     * Con un tramo de entrega elegido el orden es **la fecha prometida** y no
     * la del requerimiento: lo que se está mirando es qué llega primero, o qué
     * se pasó hace más. Ordenar por antigüedad del pedido ahí pondría arriba
     * al más viejo aunque el proveedor lo haya prometido para la semana que
     * viene.
     *
     * `nullsFirst: false` es lo que hace que los sin fecha no se adueñen de la
     * página 1 — son 407 de 413, así que sin eso el orden no ordenaría nada.
     * Dentro del tramo `sin_fecha` ese desempate no existe (son todos nulos) y
     * manda el segundo criterio, el N° de RI.
     */
    const { data, count, error: err } = await (
      entrega
        ? q
            .order("fecha_estimada_recepcion", { ascending: true, nullsFirst: false })
            .order("nro_ri", { ascending: false })
        : color || estado
          ? q.order("fecha", { ascending: true }).order("nro_ri", { ascending: false })
          : q.order("nro_ri", { ascending: false })
    ).range(desde, desde + POR_PAGINA - 1);

    setCargando(false);
    if (err) { setError(err.message); setPedidos([]); return; }
    if (!vigente()) return;
    setPedidos((data ?? []) as RequerimientoConRelaciones[]);
    setTotal(count ?? 0);
  }, [alcance, busquedaAplicada, pagina, misAreas, color, estado, entrega]);

  /*
   * Los siete conteos de la franja: tres de color y cuatro de estado.
   *
   * Son del **conjunto filtrado entero** y no de la página: lo que el área
   * quiere saber es cuántos tiene, no cuántos entraron en esta pantalla. Van
   * con `head: true`, así que no traen ni una fila — siete consultas que
   * devuelven sólo el número.
   *
   * **Cuentan cruzado, y ninguno se aplica a sí mismo.** Con «En comparativa»
   * puesto, los tres de color dicen cuántos de los en-comparativa son viejos; y
   * con «más de 90 días» puesto, los cuatro de estado dicen en qué andan esos
   * rojos. Si cada grupo se contara a sí mismo, el chip activo diría su propio
   * total y los otros tres dirían cero, que no le sirve a nadie.
   *
   * No dependen de `pagina` a propósito: pasar de página no cambia el conjunto
   * y volver a contarlo serían siete consultas por cada clic.
   */
  const contar = useCargar(async (vigente) => {
    const supabase = createClient();
    const colores: ColorDelPedido[] = ["verde", "amarillo", "rojo"];
    const hoy = new Date();
    setRecuento("contando");

    /** El conjunto con el alcance y la búsqueda puestos, listo para acotar. */
    const base = () =>
      conAlcanceYBusqueda(
        supabase
          .from("compras_requerimientos")
          .select("id", { count: "exact", head: true }) as unknown as Filtrable,
        recorte
      );

    // Un conteo que falló no es cero. «0 · más de 90 días» se lee como «no hay
    // nada que reclamar», que es lo contrario de lo que pasó, y vale igual para
    // los cuatro nuevos: «0 · En comparativa» mandaría a mirar a otro lado.
    const contarlos = async (q: Filtrable) => {
      const { count, error: err } = (await q) as { count: number | null; error: unknown };
      if (err) throw err;
      return count ?? 0;
    };

    let cuentas: [number[], number[], number[]];
    try {
      cuentas = await Promise.all([
        // Los de color, con el estado elegido aplicado.
        Promise.all(
          colores.map((c) => contarlos(conColor(conLoQueEspera(base(), estado), c, hoy)))
        ),
        // Los de estado, con el color elegido aplicado.
        Promise.all(
          ESTADOS_QUE_ESPERAN.map((e) => {
            const q = conLoQueEspera(base(), e);
            return contarlos(color ? conColor(q, color, hoy) : q);
          })
        ),
        /*
         * Los tres de la entrega, **sin cruzar con los otros siete**.
         *
         * Cuentan sobre la otra población —lo que ya se pidió—, así que un
         * color o un estado puesto no tiene nada que acotar ahí: aplicarlos
         * daría cero en los tres, que es la forma más rápida de que nadie vea
         * que esos pedidos existen. Lo único que comparten con los otros es el
         * alcance y la búsqueda, que es lo que `base()` ya trae.
         */
        Promise.all(
          ESTADOS_DE_LA_ENTREGA.map((e) => contarlos(conLoPedido(base(), e, hoy)))
        ),
      ]);
    } catch {
      /*
       * Un conteo que falló deja los chips **puestos y marcados como viejos**,
       * nunca los saca de la pantalla.
       *
       * Sacarlos es lo que parecía prolijo y es la trampa: los dos botones de
       * escape —«Ver todos» y «Todos los estados»— viven adentro de esta
       * franja, y el estado no se suelta al cambiar de alcance ni de búsqueda
       * a propósito. Entre las dos cosas, quien tuviera un estado elegido
       * quedaba con la lista filtrada y sin un solo control para sacarlo: la
       * única salida era recargar la página.
       */
      if (!vigente()) return;
      setRecuento("fallo");
      return;
    }

    const [porColor, porEstado, porEntrega] = cuentas;
    if (!vigente()) return;
    setConteos({
      porColor: { verde: porColor[0], amarillo: porColor[1], rojo: porColor[2] },
      porEstado: Object.fromEntries(
        ESTADOS_QUE_ESPERAN.map((e, i) => [e, porEstado[i]])
      ) as Record<EstadoQueEspera, number>,
      porEntrega: Object.fromEntries(
        ESTADOS_DE_LA_ENTREGA.map((e, i) => [e, porEntrega[i]])
      ) as Record<EstadoDeLaEntrega, number>,
    });
    setRecuento("listo");
    /*
     * `entrega` **no** entra acá, y no es un olvido: los tres conteos de la
     * entrega no se cruzan con nada, así que elegir un tramo no cambia ningún
     * número de la franja. Ponerlo dispararía diez consultas por cada clic
     * para volver a escribir los mismos diez números.
     */
  }, [alcance, busquedaAplicada, misAreas, color, estado]);


  /*
   * Cuándo se habló por última vez de cada pedido que está en pantalla.
   *
   * Sirve para no reclamar dos veces lo mismo: sin esto, las mismas filas
   * rojas se reclaman un día sí y otro también, y los quince que miran con
   * alcance «Todos» le mandan el mismo correo a las mismas cuatro personas —
   * que es, textualmente, cómo este sistema ya documentó que mueren sus
   * notificaciones.
   *
   * **Dice «último mensaje» y no «reclamado», a propósito.** El hilo guarda
   * cualquier conversación sobre el pedido, no sólo reclamos, y llamarlo
   * reclamo afirmaría algo que el dato no sabe. Para lo que tiene que servir
   * —ver que de esto ya se habló— alcanza igual.
   *
   * Un `.in()` de 50 ids como mucho, que es el tamaño de la página, y el
   * índice `mensajes_entidad_idx` lo cubre. Si falla, la lista se muestra sin
   * la etiqueta: esto es un agregado y no puede tumbar la pantalla.
   */
  useCargar(async (vigente) => {
    if (pedidos.length === 0) { setUltimoMensaje({}); return; }
    const supabase = createClient();
    /*
     * Con `traerTodo` y no con una consulta suelta: PostgREST corta en 1000
     * filas y no avisa. Cincuenta pedidos con veinte mensajes cada uno ya
     * pasan ese techo, y lo que se pierde al cortar son los mensajes más
     * viejos de los últimos pedidos — o sea, filas que se quedan sin etiqueta
     * sin que nada lo diga.
     */
    const data = await traerTodo<{ entidad_id: string; creado_en: string }>((desde, hasta) =>
      supabase
        .from("mensajes")
        .select("entidad_id, creado_en")
        .eq("entidad_tipo", "requerimiento")
        .in("entidad_id", pedidos.map((p) => p.id))
        .order("creado_en", { ascending: false })
        .range(desde, hasta)
    ).catch(() => null);

    if (!vigente() || !data) return;
    const ultimo: Record<string, string> = {};
    for (const m of data) {
      // Vienen del más nuevo al más viejo: el primero de cada pedido gana.
      const id = m.entidad_id as string;
      if (!ultimo[id]) ultimo[id] = m.creado_en as string;
    }
    setUltimoMensaje(ultimo);
  }, [pedidos]);

  /**
   * Qué pedidos de la página ya entraron al pañol.
   *
   * El `estado_compra` lo pasa a `RECIBIDO` una persona, y casi nadie lo
   * escribe: medido el 24/11/2026, **161 requerimientos ya recibieron
   * mercadería y su estado no lo dice**. La consecuencia que se ve en esta
   * pantalla es que **12 de los 115 pedidos reclamables ya están guardados**,
   * y 6 de ellos ofrecen el botón «Reclamar» — el RI 1843 desde el 21/08.
   *
   * El kardex sí lo sabe, porque la entrada nombra el requerimiento que la
   * trajo. No se cruza por código: de las 766 entradas que nombran un RI, 16
   * llevan un código distinto al de ese RI.
   *
   * Mismo molde que el cargador de los mensajes y por los mismos motivos: un
   * `.in()` de 50 ids como mucho, que es el tamaño de la página, y si falla la
   * lista se muestra sin la nota. Esto es un agregado y no puede tumbar la
   * pantalla.
   */
  useCargar(async (vigente) => {
    if (pedidos.length === 0) { setLlegadas(new Map()); return; }
    const supabase = createClient();
    /*
     * `traerTodo` y no una consulta suelta, igual que arriba: un pedido puede
     * tener varias entregas, y lo que PostgREST corta en 1000 sin avisar son
     * las de los últimos pedidos — filas que se quedan sin nota en silencio.
     */
    const data = await traerTodo<{ requerimiento_id: string; tipo: string; fecha: string | null }>(
      (desde, hasta) =>
        supabase
          .from("inventario_movimientos")
          .select("requerimiento_id, tipo, fecha")
          .in("requerimiento_id", pedidos.map((p) => p.id))
          .range(desde, hasta)
    ).catch(() => null);

    if (!vigente() || !data) return;
    setLlegadas(llegadasPorRequerimiento(data));
  }, [pedidos]);

  const paginas = Math.ceil(total / POR_PAGINA);
  /** De mi área. Es lo que se marca al mirar todos. */
  const esMio = (p: RequerimientoConRelaciones) =>
    p.area_id !== null && misAreas.includes(p.area_id);
  /** Y este lo cargué yo, que es otra cosa y también se dice. */
  const loCargueYo = (p: RequerimientoConRelaciones) => p.solicitante_id === usuarioId;
  /**
   * Lo que entró al pañol por este pedido, cuando el estado todavía no lo dice.
   *
   * Sobre un `RECIBIDO` devuelve undefined a propósito: la nota repetiría la
   * etiqueta de al lado.
   */
  const llegadaDe = (p: RequerimientoConRelaciones) =>
    elEstadoNoLoDice(p.estado_compra) ? llegadas.get(p.id) : undefined;

  const nombreDeMisAreas = areas
    .filter((a) => misAreas.includes(a.id))
    .map((a) => a.nombre)
    .join(" y ");

  /**
   * Cuántos pedidos va a llevar el reporte: lo trabado del recorte de ahora.
   *
   * Con un estado elegido es **su** chip y no la suma de los cuatro: los otros
   * tres cuentan lo que quedaría si se cambiara de estado, no lo que está en
   * pantalla, así que sumarlos pondría en el botón un número más grande que
   * las filas del archivo.
   */
  /*
   * Con un tramo de entrega elegido da 0 **a propósito**, y eso esconde el
   * botón del reporte.
   *
   * El reporte es de lo trabado, que es la otra población: dejarlo visible ahí
   * bajaría un archivo de pedidos esperando a Compras mientras la pantalla
   * muestra los que esperan al proveedor, y el número del botón no se
   * parecería a nada de lo que se ve. Un reporte de entregas, si alguna vez
   * hace falta, es otra ruta con otras columnas.
   */
  const totalTrabado = !conteos || entrega
    ? 0
    : estado
      ? conteos.porEstado[estado]
      : ESTADOS_QUE_ESPERAN.reduce((s, e) => s + conteos.porEstado[e], 0);

  /**
   * El recorte de la pantalla, tal cual, para que el archivo diga lo mismo.
   *
   * El alcance va siempre y las áreas **no**: ésas las resuelve la ruta desde
   * la sesión. Un parámetro que elige el cliente se desincroniza el día que
   * alguien cambia de área.
   */
  const parametrosDelReporte = new URLSearchParams({
    alcance,
    ...(busquedaAplicada ? { busqueda: busquedaAplicada } : {}),
    ...(color ? { color } : {}),
    ...(estado ? { estado } : {}),
  }).toString();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {alcance === "mios" ? "Pedidos de mi área" : "Todos los pedidos"}
          </h1>
          <p className="text-sm text-slate-500">
            {alcance === "mios"
              ? `Lo que pidió ${nombreDeMisAreas || "tu área"} y en qué anda.`
              : "Todos los requerimientos, de todas las áreas. Buscá acá antes de pedir."}{" "}
            <InfoTip text="«Mi área» son los pedidos de las áreas que te asignaron en Administración → Usuarios, los haya cargado quien los haya cargado y no sólo los que pediste vos. «Todos» muestra los de todas las áreas, y cualquiera con sesión puede mirarlos, tenga o no Compras. Sin un área asignada la pantalla abre en «Todos» y no se puede reclamar." />
          </p>
        </div>
        <button
          onClick={() => setModalAbierto(true)}
          className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)]"
        >
          + Pedir un material
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {(misAreas.length > 0 ? (["mios", "todos"] as const) : (["todos"] as const)).map((v) => (
            <button
              key={v}
              onClick={() => setAlcance(v)}
              className={`px-3 py-1.5 text-sm font-medium ${
                alcance === v ? "bg-slate-900 text-white" : "bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {v === "mios" ? "Mi área" : "Todos"}
            </button>
          ))}
        </div>

        {/* El buscador es la herramienta de "esto ya lo pidió alguien": busca
            por descripción, por código, por quién lo pidió, y un número suelto
            lo toma como N° de RI. */}
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por descripción, código, N° de RI…"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:max-w-sm"
        />
        <InfoTip text="Busca en la descripción, el código y el nombre de quien lo pidió; un número solo se toma como N° de RI exacto. Busca dentro de «Mi área» o de «Todos», según lo que tengas elegido, y cambiar la búsqueda o el alcance suelta el color elegido en «Esperando a Compras»." />

        {!cargando && (
          <span className="text-xs text-slate-400">
            {total.toLocaleString("es-AR")} {total === 1 ? "pedido" : "pedidos"}
          </span>
        )}
      </div>

      {/*
        La franja del semáforo.

        Cuenta **sólo lo que espera a Compras**: lo ya pedido depende del
        proveedor y lo que está en espera lo frenó alguien a propósito, así que
        reclamar por eso es pedirle a Compras que justifique algo que no maneja.

        Van tres chips y no tres tarjetas: en los 343 px de un teléfono tres
        tarjetas no entran, y esto se mira desde la cantera.
      */}
      {conteos && (
        <div
          className={`space-y-2 transition-opacity ${recuento === "listo" ? "" : "opacity-50"}`}
          aria-busy={recuento === "contando"}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Esperando a Compras:</span>
            <InfoTip text="Cuenta sólo los pedidos que esperan a Compras (aunque gerencia todavía no los haya aprobado), y por eso los tres números suman bastante menos que la lista. Quedan sin punto, pero en la lista, los ya pedidos —la demora es del proveedor—, los que alguien frenó a propósito en «En espera» y los denegados. Los cortes de 30 y 90 días salieron de medir el reparto real." />
            <ChipDelSemaforo
              color="verde" cantidad={conteos.porColor.verde} activo={color === "verde"}
              etiqueta={`hasta ${DIAS_VERDE} días`}
              onClick={() => elegirColor(color === "verde" ? null : "verde")}
            />
            <ChipDelSemaforo
              color="amarillo" cantidad={conteos.porColor.amarillo} activo={color === "amarillo"}
              etiqueta={`${DIAS_VERDE + 1} a ${DIAS_AMARILLO} días`}
              onClick={() => elegirColor(color === "amarillo" ? null : "amarillo")}
            />
            <ChipDelSemaforo
              color="rojo" cantidad={conteos.porColor.rojo} activo={color === "rojo"}
              etiqueta={`más de ${DIAS_AMARILLO} días`}
              onClick={() => elegirColor(color === "rojo" ? null : "rojo")}
            />
            {color && (
              <button
                onClick={() => elegirColor(null)}
                className="text-xs font-medium text-slate-500 underline hover:text-slate-900"
              >
                Ver todos
              </button>
            )}
          </div>

          {/*
            Y en qué anda cada uno. Es la otra mitad de la pregunta: la franja
            de arriba dice hace cuánto que espera y ésta dice en qué quedó
            trabado — un pedido que lleva 90 días sin empezarse y uno que
            lleva 90 días en comparativa son dos problemas distintos, y hasta
            acá ninguna pantalla los distinguía.

            `flex-wrap` sí o sí: cuatro chips no entran en los 343 px de un
            teléfono en una sola línea, y esto se mira desde la cantera.
          */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Estado:</span>
            {ESTADOS_QUE_ESPERAN.map((e) => (
              <ChipDelSemaforo
                key={e}
                punto={false}
                cantidad={conteos.porEstado[e]}
                activo={estado === e}
                etiqueta={COMPRA_LABELS[e].label}
                onClick={() => elegirEstado(estado === e ? null : e)}
              />
            ))}
            {estado && (
              <button
                onClick={() => elegirEstado(null)}
                className="text-xs font-medium text-slate-500 underline hover:text-slate-900"
              >
                Todos los estados
              </button>
            )}
            {/*
              La descarga de lo trabado, con el recorte que está en pantalla.

              Sale sólo si hay algo que bajar: un `.xlsx` de cero filas es peor
              que no ofrecerlo, porque se lee como «no hay nada trabado» cuando
              lo que pasó es que la búsqueda no encontró nada.

              Es un `<a download>` y no un `fetch`: el navegador se encarga, y
              la ruta ya contesta con el archivo armado.
            */}
            {totalTrabado > 0 && (
              <a
                href={`/api/compras/mis-pedidos/reporte?${parametrosDelReporte}`}
                download
                className="ml-auto text-xs font-medium text-blue-600 underline hover:text-blue-800"
              >
                Bajar el reporte ({totalTrabado.toLocaleString("es-AR")})
              </a>
            )}
          </div>

          {/*
            Y la tercera franja: lo que ya se pidió y todavía no llegó.

            Va **aparte de las dos de arriba y no como un quinto estado**,
            porque es la otra mitad del circuito: las dos primeras cuentan lo
            que espera a Compras y ésta lo que espera al proveedor. Son
            poblaciones excluyentes, así que elegir acá suelta lo de arriba y
            al revés — si convivieran, la lista sería siempre vacía.

            Su reloj también es otro: arriba el tiempo es un degradé de 30 y 90
            días, y acá sólo importa si la fecha prometida pasó. Por eso son
            tres y no hay ámbar.

            El gris de «sin fecha» no es decorativo: son 407 de 413, y es el
            único tramo que esta pantalla puede ayudar a resolver. Lo demás
            depende del proveedor.
          */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Pedidos que no llegaron:</span>
            {/*
              Los tres con punto, el gris incluido. «Sin fecha» es un tramo del
              reloj como los otros dos —el más común— y dejarlo sin punto lo
              haría parecer otra clase de control justo en el chip que más se
              va a tocar.
            */}
            {ESTADOS_DE_LA_ENTREGA.map((e) => (
              <ChipDelSemaforo
                key={e}
                color={COLOR_DE_LA_ENTREGA[e]}
                cantidad={conteos.porEntrega[e]}
                activo={entrega === e}
                etiqueta={ETIQUETA_DE_LA_ENTREGA[e]}
                onClick={() => elegirEntrega(entrega === e ? null : e)}
              />
            ))}
            {entrega && (
              <button
                onClick={() => elegirEntrega(null)}
                className="text-xs font-medium text-slate-500 underline hover:text-slate-900"
              >
                Salir de los pedidos
              </button>
            )}
          </div>

          {/*
            Si el recuento falló, los chips siguen siendo botones válidos —se
            puede soltar el filtro— pero sus números son de antes. Decirlo es
            la mitad del arreglo: unos números viejos sin aviso son
            exactamente lo que hace que nadie vuelva a creerle a la franja.
          */}
          {recuento === "fallo" && (
            <p className="text-xs text-amber-700">
              No se pudieron volver a contar: los números de arriba son los de antes.
            </p>
          )}
          <InfoTip text="Al tocar un color, la lista pasa a ir del pedido más viejo al más nuevo; sin color sigue por número de RI, porque acá también se mira si alguien ya pidió lo mismo." />
        </div>
      )}

      {/*
        Sin área asignada no hay nada que reclamar, y conviene decirlo.
        Esa persona abre en «Todos» —la lista no está vacía, así que el cartel
        de abajo no aparece— ve el semáforo pintado y ni un botón «Reclamar»,
        sin una palabra sobre por qué. Son seis personas hoy.
      */}
      {misAreas.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          No tenés un área asignada, así que podés mirar todos los pedidos pero no reclamar
          ninguno como propio. Se asigna en Administración → Usuarios.
        </div>
      )}

      {problemaDelEnlace && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {textoDelProblema(problemaDelEnlace)}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {cargando ? (
        <p className="py-12 text-center text-sm text-slate-400">Cargando…</p>
      ) : pedidos.length === 0 ? (
        <Vacio
          alcance={alcance}
          buscando={Boolean(busquedaAplicada)}
          sinArea={misAreas.length === 0}
          onVerTodos={() => setAlcance("todos")}
          onPedir={() => setModalAbierto(true)}
        />
      ) : (
        <>
        {/* En un teléfono, tarjetas. Ocho columnas no entran, y acá la pregunta
            es una sola —¿en qué anda este pedido?—, así que los dos estados van
            arriba y grandes en vez de perdidos en la sexta y séptima columna. */}
        <div className="space-y-2 md:hidden">
          {pedidos.map((p) => (
            <article key={p.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-semibold text-slate-500">RI {p.nro_ri}</span>
                {alcance === "todos" && esMio(p) && (
                  <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                    Mi área
                  </span>
                )}
                {loCargueYo(p) && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                    Lo pediste vos
                  </span>
                )}
                <Chip {...APROBACION_LABELS[p.estado_aprobacion]} />
                <Chip {...COMPRA_LABELS[p.estado_compra]} />
              </div>

              <p className="text-sm leading-snug text-slate-900">{p.descripcion}</p>

              {p.motivo_rechazo && (
                <p className="mt-1 text-xs text-red-600">Rechazado: {p.motivo_rechazo}</p>
              )}
              {p.estado_compra === "RECIBIDO" && p.fecha_recepcion && (
                <p className="mt-1 text-xs text-green-700">Recibido el {fecha(p.fecha_recepcion)}</p>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                <span>Pedido el {fecha(p.fecha)}</span>
                {p.cantidad && <span>· {p.cantidad} u.</span>}
                {p.compras_areas?.nombre && <span>· {p.compras_areas.nombre}</span>}
                <Solicitante pedido={p} mostrar={alcance === "todos"} />
                <Chip {...etiquetaPrioridad(p.prioridad)} />
                <PuntoDelSemaforo pedido={p} />
                {/* Los dos nunca salen juntos: uno habla de lo que espera a
                    Compras y el otro de lo que espera al proveedor. */}
                <EntregaDelPedido pedido={p} />
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <BotonDeMensajes pedido={p} onAbrir={setConversacion} />
                <BotonDeReclamo
                  pedido={p} esMio={esMio(p)} gestores={gestoresDeCompras}
                  onAbrir={setConversacion} yaLlego={llegadaDe(p) !== undefined}
                />
                <YaEntroAlPanol llegada={llegadaDe(p)} />
                <UltimoMensaje cuando={ultimoMensaje[p.id]} />
              </div>
            </article>
          ))}
        </div>

        <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">N° RI</th>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Qué se pidió<InfoTip className="ml-1 normal-case" text="«Reclamar» sale en los pedidos amarillos y rojos de tu área, y abre el hilo del pedido con la pregunta ya redactada, que podés editar antes de enviar. Les llega a quienes tienen cargado un permiso de edición o de administración en Compras; un administrador del sistema que no lo tenga cargado no recibe el reclamo." /></th>
                  <th className="px-3 py-2 text-right">Cant.</th>
                  <th className="px-3 py-2 text-left">Área</th>
                  {alcance === "todos" && <th className="px-3 py-2 text-left">Quién pidió</th>}
                  <th className="px-3 py-2 text-left">Prioridad</th>
                  <th className="px-3 py-2 text-left">Aprobación</th>
                  <th className="px-3 py-2 text-left">Compra</th>
                  <th className="px-3 py-2 text-left">Espera</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pedidos.map((p) => (
                  <tr key={p.id} className={esMio(p) ? "bg-slate-50/70" : "hover:bg-slate-50"}>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-500">
                      {p.nro_ri}
                      {alcance === "todos" && esMio(p) && (
                        <span className="ml-1.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Mi área
                        </span>
                      )}
                      {/* Que sea de mi área y que lo haya pedido yo son cosas
                          distintas, y las dos importan: la primera para saber
                          si me toca, la segunda para seguir lo mío. */}
                      {loCargueYo(p) && (
                        <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          Vos
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{fecha(p.fecha)}</td>
                    <td className="max-w-sm px-3 py-2 text-slate-900">
                      {p.descripcion}
                      {p.motivo_rechazo && (
                        <div className="text-xs text-red-600">Rechazado: {p.motivo_rechazo}</div>
                      )}
                      {p.estado_compra === "RECIBIDO" && p.fecha_recepcion && (
                        <div className="text-xs text-green-700">Recibido el {fecha(p.fecha_recepcion)}</div>
                      )}
                      <div className="mt-0.5 flex flex-wrap items-center gap-3">
                        <BotonDeMensajes pedido={p} onAbrir={setConversacion} />
                        <BotonDeReclamo
                          pedido={p} esMio={esMio(p)} gestores={gestoresDeCompras}
                          onAbrir={setConversacion} yaLlego={llegadaDe(p) !== undefined}
                        />
                        <YaEntroAlPanol llegada={llegadaDe(p)} />
                        <UltimoMensaje cuando={ultimoMensaje[p.id]} />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600">{p.cantidad ?? "—"}</td>
                    <td className="px-3 py-2 text-slate-600">{p.compras_areas?.nombre ?? "—"}</td>
                    {alcance === "todos" && (
                      <td className="px-3 py-2 text-slate-600">
                        {p.solicitante_nombre ?? <span className="text-slate-300">—</span>}
                      </td>
                    )}
                    <td className="px-3 py-2"><Chip {...etiquetaPrioridad(p.prioridad)} /></td>
                    <td className="px-3 py-2"><Chip {...APROBACION_LABELS[p.estado_aprobacion]} /></td>
                    <td className="px-3 py-2"><Chip {...COMPRA_LABELS[p.estado_compra]} /></td>
                    <td className="px-3 py-2 text-xs text-slate-500">
                      <PuntoDelSemaforo pedido={p} />
                      <EntregaDelPedido pedido={p} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {paginas > 1 && (
          <div className="flex items-center justify-end gap-2 text-sm text-slate-600">
            <button
              onClick={() => setPagina((p) => Math.max(0, p - 1))}
              disabled={pagina === 0}
              className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
            >
              Anterior
            </button>
            <span className="py-1">{pagina + 1} de {paginas}</span>
            <button
              onClick={() => setPagina((p) => Math.min(paginas - 1, p + 1))}
              disabled={pagina >= paginas - 1}
              className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        )}
        </>
      )}

      {conversacion && (
        <ConversacionDelPedido
          /*
           * Un hilo por pedido, **y el reclamo cuenta como otra apertura**.
           * El borrador se lee una sola vez al montar, así que con la clave
           * puesta sólo en el id, abrir «Mensajes» y después «Reclamar» del
           * mismo pedido reusaba el componente y el texto redactado no
           * aparecía nunca.
           */
          key={`${conversacion.id}|${conversacion.textoInicial ? "reclamo" : "libre"}`}
          id={conversacion.id}
          nroRi={conversacion.nroRi}
          descripcion={conversacion.descripcion}
          textoInicial={conversacion.textoInicial}
          mencionesIniciales={conversacion.mencionesIniciales}
          onCerrar={() => {
            setConversacion(null);
            // Sacar `?pedido=` de la barra: si no, recargar la página vuelve a
            // abrir una conversación que ya se cerró.
            if (window.location.search.includes("pedido=")) {
              window.history.replaceState(null, "", window.location.pathname);
            }
          }}
        />
      )}

      {modalAbierto && (
        <NuevoRequerimientoModal
          areas={areas}
          empresas={empresas}
          ubicaciones={ubicaciones}
          /*
           * La lista que ya está cargada, sin una consulta más: es lo que esta
           * persona está mirando, así que no puede ofrecer un pedido que no
           * pueda ver, y es donde está el que quiere repetir. Cambia con los
           * filtros, y por eso el desplegable dice «de la lista».
           */
          reutilizar={{
            recientes: pedidos.map((p) => ({
              nro_ri: p.nro_ri,
              descripcion: p.descripcion,
            })),
          }}
          onClose={() => setModalAbierto(false)}
          onSaved={() => { setModalAbierto(false); cargar(); contar(); router.refresh(); }}
        />
      )}
    </div>
  );
}

/**
 * La puerta a la conversación de un pedido. Un botón de texto y no un `.btn-*`:
 * va en cada tarjeta y en cada renglón, y tiene que ser lo más chico de ahí.
 */
/**
 * Los colores de los dos relojes, en un solo lugar para que el chip y el punto
 * no discrepen.
 *
 * El `gris` es del reloj de la entrega y no del semáforo: quiere decir «nadie
 * prometió nada», que es un estado propio y no un tramo del tiempo. Está acá y
 * no en otro mapa porque `ChipDelSemaforo` los pinta a los dos, y dos mapas
 * para un solo componente es el camino corto a que uno quede viejo.
 */
const COLORES: Record<ColorDelPedido | "gris", string> = {
  verde: "#16a34a",
  amarillo: "#f59e0b",
  rojo: "#dc2626",
  gris: "#94a3b8",
};

/**
 * Un chip de la franja: el número, qué cuenta, y el filtro.
 *
 * El color va por `style` y no por una clase al lado: en este proyecto una
 * utilidad de Tailwind pierde contra una clase sin capa, y un color de estado
 * que se ve gris es exactamente el tipo de error que no rompe nada.
 */
function ChipDelSemaforo({
  color, cantidad, etiqueta, activo, onClick, punto = true,
}: {
  /**
   * El del semáforo, o el `gris` del reloj de la entrega. Los dos salen de
   * `COLORES`, que es el único mapa.
   */
  color?: ColorDelPedido | "gris";
  cantidad: number;
  etiqueta: string;
  activo: boolean;
  onClick: () => void;
  /**
   * Si lleva el círculo de color. Los chips de estado van con `punto={false}`:
   * «En comparativa» no es viejo ni nuevo, y un círculo ahí inventaría un
   * semáforo que no existe.
   */
  punto?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
        activo ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
      }`}
    >
      {punto && color && (
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: COLORES[color] }}
        />
      )}
      <strong>{cantidad}</strong>
      <span className={activo ? "text-slate-200" : "text-slate-500"}>{etiqueta}</span>
    </button>
  );
}

/**
 * El punto del semáforo de un pedido, con los días que lleva esperando.
 *
 * **Un pedido que no espera a Compras no lleva punto**, ni gris ni de ningún
 * color: ya está pedido, o lo frenó alguien, o se cerró. Se sigue listando
 * igual — el semáforo es una capa sobre la lista de siempre y no un filtro
 * que esconde cosas.
 */
function PuntoDelSemaforo({ pedido }: { pedido: RequerimientoConRelaciones }) {
  if (!esReclamable(pedido)) return null;
  const color = colorDelPedido(pedido.fecha, new Date());
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: COLORES[color] }}
        aria-hidden="true"
      />
      <span>Esperando hace {textoDeEspera(diasEsperando(pedido.fecha, new Date()))}</span>
    </span>
  );
}

/**
 * Cuándo llega lo que ya se pidió, si alguien lo cargó.
 *
 * Es el gemelo de `PuntoDelSemaforo` para la otra mitad del circuito, y por
 * eso también se calla cuando no le toca: sólo habla de un pedido en
 * `PEDIDO`, porque antes de eso no hay nada prometido y después ya llegó.
 *
 * **Sin fecha dice que no se sabe, y no se calla.** Es el caso más común
 * —407 de 413— y es justamente el que esta pantalla puede ayudar a resolver:
 * callarse ahí haría que la fila se lea igual que una con la entrega al día.
 * Si hay un motivo escrito, ése es la respuesta y se muestra en su lugar.
 */
function EntregaDelPedido({ pedido }: { pedido: RequerimientoConRelaciones }) {
  if (pedido.estado_compra !== "PEDIDO" || pedido.estado_aprobacion === "DENEGADA") return null;
  const cuando = pedido.fecha_estimada_recepcion;
  const tramo = estadoDeLaEntrega(cuando, new Date());
  return (
    <>
      <span className="inline-flex items-center gap-1">
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: COLORES[COLOR_DE_LA_ENTREGA[tramo]] }}
          aria-hidden="true"
        />
        <span>
          {cuando
            ? `Llega ${fechaCorta(cuando)}${tramo === "atrasado" ? " · atrasado" : ""}`
            : pedido.fecha_estimada_omitida_motivo
              ? `Sin fecha: ${pedido.fecha_estimada_omitida_motivo}`
              : "Sin fecha de entrega"}
        </span>
      </span>
      {/*
        Y lo que Compras tenga para decir sobre la entrega. Va aparte del
        tramo y no pegado al motivo: son dos cosas distintas —por qué no hay
        fecha, y qué dijo el proveedor— y un pedido puede tener la fecha
        cargada y una observación igual.
      */}
      {pedido.observaciones_compra && <span>· {pedido.observaciones_compra}</span>}
    </>
  );
}

/** El `date` de Postgres en d/m/aaaa, sin pasar por `Date` y sin husos. */
function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/**
 * Cuándo se habló por última vez de este pedido.
 *
 * Dice «último mensaje» y no «reclamado»: el hilo guarda cualquier
 * conversación, y el dato no sabe cuál de ellas fue un reclamo.
 */
function UltimoMensaje({ cuando }: { cuando?: string }) {
  if (!cuando) return null;
  return <span className="text-xs text-slate-400">Último mensaje el {fecha(cuando)}</span>;
}

function BotonDeMensajes({
  pedido, onAbrir,
}: {
  pedido: RequerimientoConRelaciones;
  onAbrir: (p: Conversacion) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onAbrir({ id: pedido.id, nroRi: pedido.nro_ri, descripcion: pedido.descripcion })}
      className="text-xs font-medium text-slate-600 underline hover:text-slate-900"
    >
      Mensajes
    </button>
  );
}

/**
 * Que lo que el pedido traía ya está guardado, cuando el estado no lo dice.
 *
 * Es lo que la fila dice **en vez de** ofrecer un reclamo. Verde y no gris
 * porque es una buena noticia y porque tiene que ganarle de lejos al «hace 96
 * días» que está dos renglones más arriba: los dos son ciertos —el pedido
 * sigue esperando que Compras lo cierre— y el que habilita una acción es éste.
 */
function YaEntroAlPanol({ llegada }: { llegada?: LlegadaAlPanol }) {
  if (!llegada) return null;
  return (
    <span className="text-xs font-medium text-green-700">
      {textoDeLaLlegada(llegada, fecha)}
    </span>
  );
}

/**
 * Pedirle a Compras que explique por qué ese pedido está demorado.
 *
 * Abre **el mismo hilo** que «Mensajes», con la pregunta redactada y los de
 * Compras marcados. No hay estado «reclamado» nuevo: el hilo ya es el registro
 * de que se reclamó y de qué contestaron, y una columna aparte sería una
 * segunda fuente de verdad sobre lo mismo.
 *
 * **Sólo en amarillo y rojo, y sólo sobre pedidos del área propia.** Un pedido
 * de treinta días no es noticia, y reclamar por el pedido de otra área es
 * ruido para Compras que no ayuda a nadie.
 *
 * **Y nunca sobre algo que ya está en el pañol.** Es el filtro que no sale del
 * `estado_compra` sino del kardex, y tapaba a 6 de los 115 reclamables: el
 * más viejo entró el 21/08, al día siguiente de pedirse, y sigue en
 * `SIN_INICIAR`. Preguntar por mercadería guardada hace tres meses es la
 * forma más rápida de que nadie le vuelva a creer al semáforo — el mismo
 * argumento que dejó a `EN_ESPERA` afuera del conjunto reclamable. El punto
 * de color **no** cambia: ese pedido sí espera algo de Compras, que lo
 * cierre.
 */
function BotonDeReclamo({
  pedido, esMio, gestores, onAbrir, yaLlego,
}: {
  pedido: RequerimientoConRelaciones;
  esMio: boolean;
  gestores: string[];
  onAbrir: (p: Conversacion) => void;
  /** Si el kardex ya registró una entrada por este pedido. */
  yaLlego: boolean;
}) {
  if (yaLlego) return null;
  if (!esMio || !esReclamable(pedido)) return null;
  const dias = diasEsperando(pedido.fecha, new Date());
  if (colorDelPedido(pedido.fecha, new Date()) === "verde") return null;

  return (
    <button
      type="button"
      onClick={() =>
        onAbrir({
          id: pedido.id,
          nroRi: pedido.nro_ri,
          descripcion: pedido.descripcion,
          textoInicial: textoDelReclamo({
            nro_ri: pedido.nro_ri,
            descripcion: pedido.descripcion,
            dias,
            estado: pedido.estado_compra,
          }),
          mencionesIniciales: gestores,
        })
      }
      className="text-xs font-semibold text-[var(--primary)] underline hover:opacity-80"
    >
      Reclamar
    </button>
  );
}

/**
 * Quién lo pidió, cuando se sabe.
 *
 * Los 1.947 requerimientos que vinieron de la planilla **no traen solicitante**:
 * la columna "SOLICITA" que el importador busca no existe con ese nombre en la
 * hoja, o está vacía. Por eso el filtro de arriba va por área y no por persona
 * —el área sí está en las 1.947—, y por eso acá se dice "sin solicitante" en
 * vez de dejar el lugar en blanco: un blanco se lee como "nadie lo pidió" y no
 * como "la planilla no lo dice".
 */
function Solicitante({
  pedido, mostrar,
}: {
  pedido: RequerimientoConRelaciones;
  mostrar: boolean;
}) {
  if (!mostrar) return null;
  return (
    <span>· {pedido.solicitante_nombre ?? "sin solicitante"}</span>
  );
}

function Vacio({
  alcance, buscando, sinArea, onVerTodos, onPedir,
}: {
  alcance: "mios" | "todos";
  buscando: boolean;
  /** Nadie le asignó un área todavía: sin eso no hay "mi área" que mostrar. */
  sinArea: boolean;
  onVerTodos: () => void;
  onPedir: () => void;
}) {
  if (buscando) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 px-6 py-14 text-center">
        <p className="text-sm text-slate-500">
          Nada coincide con lo que buscaste
          {alcance === "mios" && " entre los pedidos de tu área"}.
        </p>
        {alcance === "mios" && (
          <button onClick={onVerTodos} className="mt-2 text-sm text-slate-600 underline">
            Buscar entre todos los pedidos
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-6 py-14 text-center">
      <p className="text-sm text-slate-500">
        {alcance === "todos"
          ? "Todavía no hay requerimientos cargados."
          : sinArea
            ? "Todavía no tenés un área asignada."
            : "Tu área todavía no pidió nada."}
      </p>
      {alcance === "mios" && sinArea && (
        // Se dice qué falta y quién lo puede hacer. Un cartel que sólo dice
        // "no hay nada" manda a buscar el problema al lugar equivocado.
        <p className="mx-auto mt-2 max-w-md text-xs text-slate-400">
          Los pedidos se agrupan por área. Pedile a un administrador que te
          asigne la tuya en Administración → Usuarios y vas a ver acá todo lo
          que pidió tu área.
        </p>
      )}
      {alcance === "mios" && (
        <div className="mt-4 flex justify-center gap-2">
          <button
            onClick={onPedir}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)]"
          >
            Pedir un material
          </button>
          <button
            onClick={onVerTodos}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Ver todos los pedidos
          </button>
        </div>
      )}
    </div>
  );
}

function Chip({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${color}`}>
      {label}
    </span>
  );
}
