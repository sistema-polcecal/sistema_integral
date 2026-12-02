/**
 * Las dos hojas del reporte de pedidos trabados.
 *
 * Puro: no lee la base ni arma el `.xlsx`. Lo que decide es **qué dice** el
 * archivo, que es lo que una persona abre y mira, y por eso se prueba acá y no
 * del otro lado del cable.
 *
 * ## El encabezado del Resumen no es decoración
 *
 * El archivo se llama siempre `pedidos-trabados.xlsx`, así que dos descargas
 * distintas —mi área y todas, o con y sin búsqueda— se pisan en la carpeta de
 * Descargas y, una vez abiertas, no hay forma de saber cuál es cuál. El recorte
 * viaja adentro. No lleva quién lo bajó: no agrega nada para decidir y
 * convierte una descarga en un registro de quién miró qué.
 *
 * ## La grilla conserva su forma
 *
 * Los números son los del recorte —las dos hojas suman lo mismo—, pero la
 * grilla sigue siendo de cuatro estados por tres colores y las celdas que el
 * filtro dejó afuera salen en cero. Con un estado y un color elegidos, una
 * grilla acotada quedaría en una sola celda con tres totales iguales, que
 * parece rota.
 *
 * ## Los días y el color salen del semáforo
 *
 * `diasEsperando` y `colorDelPedido`, los mismos que pintan el punto del
 * renglón. Una cuenta propia acá sería un segundo corte que se separa del
 * primero sin que nada lo note.
 */

import { COMPRA_LABELS, fecha as comoFecha } from "@/lib/compras/constants";
import {
  DIAS_AMARILLO,
  DIAS_VERDE,
  colorDelPedido,
  diasEsperando,
  type ColorDelPedido,
} from "@/lib/compras/semaforo";
import {
  ESTADOS_QUE_ESPERAN,
  type EstadoQueEspera,
  type RecorteDeMisPedidos,
} from "@/lib/compras/filtroDeMisPedidos";

/** Un pedido trabado, con lo que el reporte necesita de él. */
export interface FilaDeTrabado {
  nro_ri: number;
  fecha: string;
  estado_compra: EstadoQueEspera;
  descripcion: string | null;
  codigo: string | null;
  cantidad: number | null;
  solicitante_nombre: string | null;
  compras_areas: { nombre: string } | null;
  proveedores: { nombre: string } | null;
  empresas: { nombre: string } | null;
  /** ISO del último mensaje del hilo, o null si nunca se habló del pedido. */
  ultimoMensaje: string | null;
}

/** Los tres tramos, en el orden en que se leen. */
const TRAMOS: readonly ColorDelPedido[] = ["verde", "amarillo", "rojo"];

/**
 * Cómo se llama cada tramo, con las mismas palabras que los chips.
 *
 * Salen de `DIAS_VERDE` y `DIAS_AMARILLO` y no de literales: el día que los
 * cortes cambien, el Excel y la franja tienen que decir lo mismo.
 */
export const ETIQUETA_DEL_TRAMO: Record<ColorDelPedido, string> = {
  verde: `hasta ${DIAS_VERDE} días`,
  amarillo: `${DIAS_VERDE + 1} a ${DIAS_AMARILLO} días`,
  rojo: `más de ${DIAS_AMARILLO} días`,
};

type Grilla = Record<EstadoQueEspera, Record<ColorDelPedido, number>>;

/** Cuántos pedidos hay en cada cruce de estado y antigüedad. */
export function grillaDelResumen(filas: FilaDeTrabado[], hoy: Date): Grilla {
  const g = Object.fromEntries(
    ESTADOS_QUE_ESPERAN.map((e) => [e, { verde: 0, amarillo: 0, rojo: 0 }])
  ) as Grilla;

  for (const f of filas) {
    const porColor = g[f.estado_compra];
    // Un estado que no es de los cuatro no debería llegar —la consulta ya los
    // acotó— y si llegara, se saltea en vez de romper el archivo entero.
    if (porColor) porColor[colorDelPedido(f.fecha, hoy)] += 1;
  }
  return g;
}

/** Cómo se dice el día de hoy en el encabezado. */
const diaDeHoy = (hoy: Date) =>
  hoy.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

/** El encabezado con el recorte, y debajo la grilla con sus totales. */
export function hojaDelResumen(
  filas: FilaDeTrabado[],
  recorte: RecorteDeMisPedidos,
  nombreDeMisAreas: string,
  hoy: Date
): unknown[][] {
  const g = grillaDelResumen(filas, hoy);

  const porTramo = (c: ColorDelPedido) =>
    ESTADOS_QUE_ESPERAN.reduce((s, e) => s + g[e][c], 0);

  const cuerpo = ESTADOS_QUE_ESPERAN.map((e) => {
    const celdas = TRAMOS.map((c) => g[e][c]);
    return [COMPRA_LABELS[e].label, ...celdas, celdas.reduce((a, b) => a + b, 0)];
  });

  const totales = TRAMOS.map(porTramo);

  return [
    ["Pedidos trabados — esperando a Compras"],
    [
      "Alcance:",
      recorte.alcance === "mios"
        ? `Mi área (${nombreDeMisAreas})`
        : "Todas las áreas",
    ],
    ["Búsqueda:", recorte.busqueda || "—"],
    ["Color:", recorte.color ? ETIQUETA_DEL_TRAMO[recorte.color] : "—"],
    ["Estado:", recorte.estado ? COMPRA_LABELS[recorte.estado].label : "—"],
    ["Generado:", diaDeHoy(hoy)],
    [],
    ["", ...TRAMOS.map((c) => ETIQUETA_DEL_TRAMO[c]), "Total"],
    ...cuerpo,
    ["Total", ...totales, totales.reduce((a, b) => a + b, 0)],
  ];
}

/** Una celda de texto: vacía cuando no hay dato, nunca un guión. */
const texto = (v: string | null | undefined) => v ?? "";

/**
 * Una fila por pedido, del más dormido al más nuevo.
 *
 * El desempate por `nro_ri` descendente no es cosmético: `fecha` no es única
 * —las filas que entran por la planilla comparten el mismo instante, y hay
 * grupos de doce— y sin él dos descargas seguidas pueden ordenar distinto el
 * mismo conjunto.
 */
export function hojaDelDetalle(filas: FilaDeTrabado[], hoy: Date): unknown[][] {
  const ordenadas = [...filas].sort((a, b) => {
    const dif = diasEsperando(b.fecha, hoy) - diasEsperando(a.fecha, hoy);
    return dif !== 0 ? dif : b.nro_ri - a.nro_ri;
  });

  return [
    ["N° RI", "Fecha del pedido", "Días esperando", "Color", "Estado", "Área",
     "Descripción", "Código", "Cantidad", "Quién pidió", "Proveedor", "Empresa",
     "Último mensaje"],
    ...ordenadas.map((f) => [
      f.nro_ri,
      comoFecha(f.fecha),
      diasEsperando(f.fecha, hoy),
      ETIQUETA_DEL_TRAMO[colorDelPedido(f.fecha, hoy)],
      COMPRA_LABELS[f.estado_compra]?.label ?? "",
      texto(f.compras_areas?.nombre),
      texto(f.descripcion),
      texto(f.codigo),
      f.cantidad ?? "",
      texto(f.solicitante_nombre),
      texto(f.proveedores?.nombre),
      texto(f.empresas?.nombre),
      f.ultimoMensaje ? comoFecha(f.ultimoMensaje) : "",
    ]),
  ];
}
