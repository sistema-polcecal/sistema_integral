/**
 * Las tablas y los gráficos del informe de cantera, **armados una sola vez**.
 *
 * La pantalla ("Generar informe") y el Excel ("Exportar a Excel") leen de acá,
 * así que no pueden divergir: lo que se ve en una es lo que sale en el otro.
 * Es la misma estructura que la hoja `INFORME <MES> <AÑO>` de la planilla
 * "CONTROL DE CANTERAS", que arma el Apps Script: siete tablas apiladas, y
 * seis gráficos que leen de unos bloques de datos al costado.
 *
 *   Tabla 2  Perforaciones           (verde)
 *   Tabla 3  Voladuras               (ámbar)
 *   Tabla 4  Voladuras secundarias   (verde)  ← los bochones
 *   Consumos del mes (detalle)       (ámbar)
 *   Indicadores de explosivos y costos por cantera (ámbar)
 *   Resumen de costos por cantera    (verde)
 *   Tabla 1  KPIs gerenciales        (verde)
 *
 * (La "Tabla 1" va al final porque así está en la planilla.)
 *
 * Es una función pura: recibe el `Informe` ya calculado y no toca la base.
 */

import type { Informe } from "./informe";

// ── Los colores de la planilla ───────────────────────────────

export const COLOR = {
  verde: "1E7D34",
  verdeClaro: "F0F8F4",
  ambar: "E8A020",
  ambarClaro: "FFF8EC",
  textoDato: "444444",
  textoSubtitulo: "888888",
} as const;

// ── Modelo ───────────────────────────────────────────────────

/**
 * Cómo se muestra un número. Son los formatos de la planilla:
 *   usd      "USD $422,73" por debajo de mil, "USD $3.539" desde mil
 *   ars      "$ 663.686"
 *   entero   "1.570"        dec1 "33,0"      dec2 "5,50"      dec3 "0,000"
 *   fecha    "06/11/2026"   pct  "10,0%"     general: tal cual viene
 */
export type Formato = "texto" | "fecha" | "entero" | "dec1" | "dec2" | "dec3" | "usd" | "ars" | "pct" | "general";

export interface Celda {
  v: string | number | null;
  f?: Formato;
  negrita?: boolean;
}
export type ValorDeCelda = string | number | null | Celda;

export interface Columna {
  titulo: string;
  f: Formato;
}

export type TipoDeFila = "dato" | "subtotal" | "total";

export interface FilaDeTabla {
  tipo: TipoDeFila;
  celdas: ValorDeCelda[];
}

export interface Tabla {
  id: string;
  titulo: string;
  color: "verde" | "ambar";
  /** El color de la fila de totales: en la planilla la Tabla 3 es ámbar pero sus TOTALES van en verde. */
  colorTotal: "verde" | "ambar";
  columnas: Columna[];
  filas: FilaDeTabla[];
  /** Lo que se muestra si no hay filas de datos. */
  vacio: string;
  /** Una nota al pie, como la de los indicadores. */
  nota?: string;
  /**
   * Una advertencia sobre datos dudosos de esta tabla (pesadas sin origen, sin
   * tipo…). A diferencia de `nota`, que es una aclaración, ésta va también al
   * Google Doc: sin ella el total parecería más completo de lo que es.
   */
  aviso?: string;
  /** Las tablas de indicadores llevan la primera columna en negrita. */
  negritaPrimeraColumna?: boolean;
}

/** La tabla de números que alimenta un gráfico: la primera columna es la cantera. */
export interface BloqueDeDatos {
  encabezados: string[];
  filas: (string | number | null)[][];
}

export type TipoDeGrafico = "torta" | "barras" | "columnasApiladas";

export interface GraficoDelInforme {
  id: string;
  tipo: TipoDeGrafico;
  titulo: string;
  /** El título del eje de valores ("USD/Ton"); las tortas no tienen. */
  ejeTitulo?: string;
  /** Si se dibuja el número arriba de cada barra o tajada. */
  etiquetas: boolean;
  /** Un color por serie (barras, columnas) o por tajada (torta). */
  colores: string[];
  datos: BloqueDeDatos;
}

export interface InformeCompleto {
  desde: string;
  hasta: string;
  /** "INFORME MENSUAL DE CANTERAS — NOVIEMBRE 2026" */
  titulo: string;
  /** El nombre de la hoja de Excel: "INFORME NOVIEMBRE 2026". */
  nombreDeHoja: string;
  /** "Generado: 1/12/2026, 12:53:36   |   Filtro: …" */
  subtitulo: string;
  tablas: Tabla[];
  graficos: GraficoDelInforme[];
  /**
   * Las tablas de acarreo (7, 8 y 9, `informeAcarreo.ts`). Van aparte de `tablas`
   * porque salen de otra consulta (la balanza, no las voladuras) y porque el
   * Excel y la planilla no las tienen; la pantalla y el Doc las muestran.
   */
  acarreo?: Tabla[];
}

// ── Fechas ───────────────────────────────────────────────────

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/**
 * `"2026-11"` si el rango es un mes de calendario completo (del 1 al último
 * día, o al 31 como lo arma `rangoDelMes`), y `null` si es un período a mano.
 * Decide si el título dice "NOVIEMBRE 2026" o "01/11/2026 a 15/11/2026".
 */
export function mesCompleto(desde: string, hasta: string): string | null {
  if (desde.slice(0, 7) !== hasta.slice(0, 7) || desde.slice(8, 10) !== "01") return null;
  const anio = Number(desde.slice(0, 4));
  const mes = Number(desde.slice(5, 7));
  if (!anio || !mes || mes > 12) return null;
  return Number(hasta.slice(8, 10)) >= diasDelMes(anio, mes) ? desde.slice(0, 7) : null;
}

function fechaCorta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function fechaYHoraDeBuenosAires(d: Date): string {
  return d.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour12: false });
}

// ── Formatos (para la pantalla; el Excel usa sus propios códigos) ────────

function nf(min: number, max: number): Intl.NumberFormat {
  // `useGrouping: "always"`: sin eso es-AR no separa los miles de un número de
  // cuatro cifras ("1570" en vez de "1.570"), que es como lo muestra la planilla.
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    useGrouping: "always" as unknown as boolean,
  });
}
const N0 = nf(0, 0);
const N1 = nf(1, 1);
const N2 = nf(2, 2);
const N3 = nf(3, 3);
const NGENERAL = nf(0, 3);

/** Un valor tal como lo muestra la planilla. `null` → "—". */
export function mostrar(v: string | number | null, f: Formato): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "string") return f === "fecha" ? fechaCorta(v) : v;
  if (!isFinite(v)) return "—";
  switch (f) {
    case "usd":
      return `USD $${(Math.abs(v) < 1000 ? N2 : N0).format(v)}`;
    case "ars":
      return `$ ${N0.format(v)}`;
    case "entero":
      return N0.format(v);
    case "dec1":
      return N1.format(v);
    case "dec2":
      return N2.format(v);
    case "dec3":
      return N3.format(v);
    case "pct":
      return `${N1.format(v * 100)}%`;
    case "general":
      return NGENERAL.format(v);
    default:
      return String(v);
  }
}

/** Una celda ya resuelta: su valor, su formato (el propio o el de la columna) y si va en negrita. */
export function resolverCelda(
  celda: ValorDeCelda,
  columna: Columna | undefined
): { v: string | number | null; f: Formato; negrita: boolean } {
  if (celda !== null && typeof celda === "object") {
    return { v: celda.v, f: celda.f ?? columna?.f ?? "texto", negrita: celda.negrita ?? false };
  }
  return { v: celda, f: columna?.f ?? "texto", negrita: false };
}

// ── Utilidades ───────────────────────────────────────────────

function suma(vs: (number | null | undefined)[]): number {
  return vs.reduce<number>((s, v) => s + (v ?? 0), 0);
}

function dividir(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

/** Por fecha y después por código: la planilla las lista en orden cronológico. */
function porFechaYCodigo<T extends { codigo: string }>(filas: T[], fecha: (f: T) => string | null): T[] {
  return [...filas].sort((a, b) => {
    const fa = fecha(a) ?? "";
    const fb = fecha(b) ?? "";
    return fa === fb ? a.codigo.localeCompare(b.codigo) : fa.localeCompare(fb);
  });
}

const ETIQUETA_TIPO: Record<string, string> = {
  detonador: "Detonador",
  voladura: "Voladura",
  otros_insumos: "Otros insumos",
};
/** El orden de los grupos en la planilla: detonador, voladura (el servicio), otros insumos. */
const ORDEN_DE_TIPOS = ["detonador", "voladura", "otros_insumos"] as const;

const NOTA_EXPLOSIVOS =
  "* Gr explosivo = CANTIDAD de CONSUMOS con Tipo = Detonador expresada en gramos (CANTIDAD x 1000). Perforación USD = Precio USD x Metros Perf. en PERFORACIÓN. Costos de explosivo, servicio y accesorios = suma de Total USD en CONSUMOS por tipo y cantera.";

// ── El informe ───────────────────────────────────────────────

export function armarInformeCompleto(informe: Informe, generado: Date = new Date()): InformeCompleto {
  const mes = mesCompleto(informe.desde, informe.hasta);
  const periodo = mes ? "mes" : "período";

  const titulo = mes
    ? `INFORME MENSUAL DE CANTERAS — ${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
    : `INFORME DE CANTERAS — ${fechaCorta(informe.desde)} a ${fechaCorta(informe.hasta)}`;
  const nombreDeHoja = mes
    ? `INFORME ${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
    : `INFORME ${informe.desde.slice(8, 10)}-${informe.desde.slice(5, 7)}-${informe.desde.slice(2, 4)} al ${informe.hasta.slice(8, 10)}-${informe.hasta.slice(5, 7)}-${informe.hasta.slice(2, 4)}`;
  const subtitulo = `Generado: ${fechaYHoraDeBuenosAires(generado)}   |   Filtro: fin de perforación / fecha voladura / fecha fin bochón`;

  const perforaciones = porFechaYCodigo(informe.perforaciones, (p) => p.fin);
  const voladuras = porFechaYCodigo(informe.voladuras, (v) => v.fecha);
  const bochones = porFechaYCodigo(informe.bochones, (b) => b.fecha);
  const t = informe.totales;
  const canteras = informe.porCantera;

  // ── Tabla 2 · Perforaciones ──
  const tPerforaciones: Tabla = {
    id: "perforaciones",
    titulo: `Tabla 2. Perforaciones que se ejecutaron en el ${periodo}`,
    color: "verde",
    colorTotal: "verde",
    columnas: [
      { titulo: "Código", f: "texto" },
      { titulo: "Cantera", f: "texto" },
      { titulo: "Fin Perf.", f: "fecha" },
      { titulo: "Prof. (mts)", f: "dec2" },
      { titulo: "Pozos", f: "entero" },
      { titulo: "Metros Perf.", f: "dec1" },
      { titulo: "TC USD", f: "entero" },
      { titulo: "Total USD", f: "usd" },
      { titulo: "Total ARS", f: "ars" },
    ],
    filas: [
      ...perforaciones.map<FilaDeTabla>((p) => ({
        tipo: "dato",
        celdas: [p.codigo, p.cantera, p.fin, p.profundidadProm, p.pozos, p.metros, p.tc, p.montoUsd, p.montoArs],
      })),
      ...(perforaciones.length > 0
        ? [
            {
              tipo: "total" as const,
              celdas: [
                "TOTALES", null, null, null,
                suma(perforaciones.map((p) => p.pozos)),
                t.metrosPerforados, null, t.perforacionUsd, t.perforacionArs,
              ],
            },
          ]
        : []),
    ],
    vacio: "Sin datos en el período seleccionado.",
  };

  // ── Tabla 3 · Voladuras ──
  const tVoladuras: Tabla = {
    id: "voladuras",
    titulo:
      "Tabla 3. Muestra el desglose de las voladuras que se realizaron en los frentes previamente perforados, detallando la producción física y el costo asociado a cada evento.",
    color: "ambar",
    colorTotal: "verde",
    columnas: [
      { titulo: "Código", f: "texto" },
      { titulo: "Cantera", f: "texto" },
      { titulo: "Fecha Voladura", f: "fecha" },
      { titulo: "Gr Detonador", f: "entero" },
      { titulo: "Toneladas", f: "dec1" },
      { titulo: "TC USD", f: "entero" },
      { titulo: "Total USD", f: "usd" },
      { titulo: "Total ARS", f: "ars" },
    ],
    filas: [
      ...voladuras.map<FilaDeTabla>((v) => ({
        tipo: "dato",
        celdas: [v.codigo, v.cantera, v.fecha, v.gramosDetonador, v.toneladas, v.tc, v.montoUsd, v.montoArs],
      })),
      ...(voladuras.length > 0
        ? [
            {
              tipo: "total" as const,
              celdas: ["TOTALES", null, null, t.gramosDetonador, t.toneladas, null, t.voladuraUsd, t.voladuraArs],
            },
          ]
        : []),
    ],
    vacio: "Sin datos en el período seleccionado.",
  };

  // ── Tabla 4 · Voladuras secundarias (los bochones) ──
  // En la planilla "Pozos" es la cantidad de bochones y "Metros Perf." los
  // metros de cada uno — los dos nombres vienen así desde la planilla vieja.
  const tBochones: Tabla = {
    id: "bochones",
    titulo: "Tabla 4. Registro de voladuras secundarias.",
    color: "verde",
    colorTotal: "verde",
    columnas: [
      { titulo: "Código", f: "texto" },
      { titulo: "Cantera", f: "texto" },
      { titulo: "Fecha Fin", f: "fecha" },
      { titulo: "Precio USD/m", f: "dec2" },
      { titulo: "Metros Perf.", f: "dec1" },
      { titulo: "Pozos", f: "entero" },
      { titulo: "TC USD", f: "entero" },
      { titulo: "Total USD", f: "usd" },
      { titulo: "Total ARS", f: "ars" },
    ],
    filas: [
      ...bochones.map<FilaDeTabla>((b) => ({
        tipo: "dato",
        celdas: [b.codigo, b.cantera, b.fecha, b.precioUsdM, b.metros, b.cantidad, b.tc, b.montoUsd, b.montoArs],
      })),
      ...(bochones.length > 0
        ? [
            {
              tipo: "total" as const,
              celdas: [
                "TOTALES", null, null, null,
                suma(bochones.map((b) => b.metros)),
                suma(bochones.map((b) => b.cantidad)),
                null, t.bochonUsd, t.bochonArs,
              ],
            },
          ]
        : []),
    ],
    vacio: "Sin datos en el período seleccionado.",
  };

  // ── Consumos del mes (detalle) ──
  const filasConsumos: FilaDeTabla[] = [];
  let totalConsumosUsd = 0;
  let totalConsumosArs = 0;
  const detalle = porCodigo(informe.consumosDetalle);
  for (const tipo of ORDEN_DE_TIPOS) {
    const delTipo = detalle.filter((c) => c.tipo === tipo);
    if (delTipo.length === 0) continue;
    for (const c of delTipo) {
      filasConsumos.push({
        tipo: "dato",
        celdas: [c.codigo, ETIQUETA_TIPO[c.tipo] ?? c.tipo, c.insumo, c.cantidad, c.precioUsd, c.totalUsd, c.totalArs],
      });
    }
    const usd = suma(delTipo.map((c) => c.totalUsd));
    const ars = suma(delTipo.map((c) => c.totalArs));
    totalConsumosUsd += usd;
    totalConsumosArs += ars;
    filasConsumos.push({
      tipo: "subtotal",
      celdas: [`Subtotal ${ETIQUETA_TIPO[tipo]}`, null, null, null, null, usd, ars],
    });
  }
  if (filasConsumos.length > 0) {
    filasConsumos.push({
      tipo: "total",
      celdas: ["TOTAL GENERAL", null, null, null, null, totalConsumosUsd, totalConsumosArs],
    });
  }
  const tConsumos: Tabla = {
    id: "consumos",
    titulo: "▸  CONSUMOS DEL MES (detalle)",
    color: "ambar",
    colorTotal: "ambar",
    columnas: [
      { titulo: "Código", f: "texto" },
      { titulo: "Tipo", f: "texto" },
      { titulo: "Insumo", f: "texto" },
      { titulo: "Cantidad", f: "general" },
      { titulo: "Precio USD", f: "usd" },
      { titulo: "Total USD", f: "usd" },
      { titulo: "Total ARS", f: "ars" },
    ],
    filas: filasConsumos,
    vacio: "Sin datos en el período seleccionado.",
  };

  // ── Indicadores de explosivos y costos, por cantera ──
  const tIndicadores: Tabla = {
    id: "indicadores",
    titulo: "▸  INDICADORES DE EXPLOSIVOS Y COSTOS (por Cantera)",
    color: "ambar",
    colorTotal: "ambar",
    negritaPrimeraColumna: true,
    columnas: [
      { titulo: "Cantera", f: "texto" },
      { titulo: "Toneladas", f: "dec1" },
      { titulo: "Gr Explosivo", f: "entero" },
      { titulo: "Gr Expl./m Perf.", f: "entero" },
      { titulo: "Gr Expl./Ton", f: "entero" },
      { titulo: "Perf. USD/Ton", f: "usd" },
      { titulo: "Expl. USD/Ton", f: "usd" },
      { titulo: "Serv. USD/Ton", f: "usd" },
      { titulo: "Acc. USD/Ton", f: "usd" },
      { titulo: "Total USD/Ton", f: "usd" },
    ],
    filas: canteras.map<FilaDeTabla>((c) => ({
      tipo: "dato",
      celdas: [
        c.cantera,
        c.toneladas,
        c.gramosDetonador,
        dividir(c.gramosDetonador, c.metrosPerforados),
        c.grExplosivoPorTon,
        dividir(c.perforacionUsd, c.toneladas),
        dividir(c.detonadorUsd, c.toneladas),
        dividir(c.servicioUsd, c.toneladas),
        dividir(c.otrosInsumosUsd, c.toneladas),
        c.usdPorTon,
      ],
    })),
    vacio: "Sin datos en el período seleccionado.",
    nota: NOTA_EXPLOSIVOS,
  };

  // ── Resumen de costos por cantera (USD) ──
  const totalGeneral = suma(canteras.map((c) => c.costoTotalUsd));
  const tResumen: Tabla = {
    id: "resumen",
    titulo: "▸  RESUMEN DE COSTOS POR CANTERA (USD)",
    color: "verde",
    colorTotal: "verde",
    negritaPrimeraColumna: true,
    columnas: [
      { titulo: "Cantera", f: "texto" },
      { titulo: "Perf. (USD)", f: "usd" },
      { titulo: "Explosivo (USD)", f: "usd" },
      { titulo: "Servicio (USD)", f: "usd" },
      { titulo: "Accesorios (USD)", f: "usd" },
      { titulo: "Total (USD)", f: "usd" },
      { titulo: "% del Total", f: "pct" },
    ],
    filas: [
      ...canteras.map<FilaDeTabla>((c) => ({
        tipo: "dato",
        celdas: [
          c.cantera, c.perforacionUsd, c.detonadorUsd, c.servicioUsd, c.otrosInsumosUsd,
          c.costoTotalUsd, dividir(c.costoTotalUsd, totalGeneral),
        ],
      })),
      ...(canteras.length > 0
        ? [
            {
              tipo: "total" as const,
              celdas: [
                "TOTAL GENERAL",
                suma(canteras.map((c) => c.perforacionUsd)),
                suma(canteras.map((c) => c.detonadorUsd)),
                suma(canteras.map((c) => c.servicioUsd)),
                suma(canteras.map((c) => c.otrosInsumosUsd)),
                totalGeneral,
                totalGeneral > 0 ? 1 : null,
              ],
            },
          ]
        : []),
    ],
    vacio: "Sin datos en el período seleccionado.",
  };

  // ── Tabla 1 · KPIs gerenciales ──
  const tKpis = armarKpis(informe, perforaciones, voladuras, bochones, periodo);

  // ── Gráficos: leen de estos bloques, igual que en la planilla ──
  const graficos: GraficoDelInforme[] = [
    {
      id: "costo-total",
      tipo: "torta",
      titulo: "Costo Total USD por Cantera",
      etiquetas: true,
      colores: COLORES_TORTA,
      datos: {
        encabezados: ["Cantera", "USD"],
        filas: canteras.map((c) => [c.cantera, c.costoTotalUsd]),
      },
    },
    {
      id: "usd-por-ton",
      tipo: "barras",
      titulo: "Costo USD/Ton por Cantera",
      ejeTitulo: "USD/Ton",
      etiquetas: true,
      colores: [COLOR.verde],
      datos: {
        encabezados: ["Cantera", "USD/Ton"],
        filas: canteras.map((c) => [c.cantera, c.usdPorTon]),
      },
    },
    {
      id: "composicion",
      tipo: "columnasApiladas",
      titulo: "Composición de Costos USD por Cantera",
      ejeTitulo: "USD",
      etiquetas: true,
      colores: [COLOR.verde, COLOR.ambar, "5CB85C", "F0AD4E"],
      datos: {
        encabezados: ["Cantera", "Perf. USD", "Explosivo USD", "Servicio USD", "Accesorios USD"],
        filas: canteras.map((c) => [c.cantera, c.perforacionUsd, c.detonadorUsd, c.servicioUsd, c.otrosInsumosUsd]),
      },
    },
    {
      id: "gr-por-ton",
      tipo: "barras",
      titulo: "Gr Explosivo / Ton por Cantera",
      ejeTitulo: "Gr/Ton",
      etiquetas: false,
      colores: [COLOR.verde],
      datos: {
        encabezados: ["Cantera", "Gr Expl./Ton"],
        filas: canteras.map((c) => [c.cantera, c.grExplosivoPorTon]),
      },
    },
    {
      id: "ton-por-metro",
      tipo: "barras",
      titulo: "Toneladas / Metros Perforados por Cantera",
      ejeTitulo: "Ton/m Perf.",
      etiquetas: true,
      colores: [COLOR.verde],
      datos: {
        encabezados: ["Cantera", "Ton/m Perf."],
        filas: canteras.map((c) => [c.cantera, c.tonPorMetroPerforado]),
      },
    },
    {
      id: "toneladas",
      tipo: "torta",
      titulo: "Toneladas por Cantera",
      etiquetas: true,
      colores: COLORES_TORTA,
      datos: {
        encabezados: ["Cantera", "Toneladas"],
        filas: canteras.map((c) => [c.cantera, c.toneladas]),
      },
    },
  ];

  return {
    desde: informe.desde,
    hasta: informe.hasta,
    titulo,
    nombreDeHoja,
    subtitulo,
    tablas: [tPerforaciones, tVoladuras, tBochones, tConsumos, tIndicadores, tResumen, tKpis],
    graficos,
  };
}

/** La paleta que Google Sheets le pone a un gráfico de torta sin colores propios. */
export const COLORES_TORTA = ["4285F4", "EA4335", "FBBC04", "34A853", "FF6D01", "46BDC6"];

/** El detalle de consumos, por código y respetando el orden de adentro (los renglones de una voladura siguen juntos). */
function porCodigo<T extends { codigo: string }>(filas: T[]): T[] {
  // `Array.prototype.sort` es estable: ordenar sólo por código deja los
  // renglones de una misma voladura en el orden en que vinieron.
  return [...filas].sort((a, b) => a.codigo.localeCompare(b.codigo));
}

function armarKpis(
  informe: Informe,
  perforaciones: Informe["perforaciones"],
  voladuras: Informe["voladuras"],
  bochones: Informe["bochones"],
  periodo: string
): Tabla {
  const canteras = informe.porCantera;

  interface Kpi {
    perforaciones: number;
    voladuras: number;
    bochones: number;
    metrosPerf: number;
    pozosPerf: number;
    facturacion: number;
    metrosVol: number;
    pozosVol: number;
    toneladas: number;
    gramos: number;
  }
  const deCantera = (cantera: string): Kpi => {
    const p = perforaciones.filter((x) => x.cantera === cantera);
    const v = voladuras.filter((x) => x.cantera === cantera);
    const b = bochones.filter((x) => x.cantera === cantera);
    return {
      perforaciones: p.length,
      voladuras: v.length,
      bochones: b.length,
      metrosPerf: suma(p.map((x) => x.metros)),
      pozosPerf: suma(p.map((x) => x.pozos)),
      facturacion: suma(p.map((x) => x.montoArs)) + suma(v.map((x) => x.montoArs)) + suma(b.map((x) => x.montoArs)),
      metrosVol: suma(v.map((x) => x.metros)),
      pozosVol: suma(v.map((x) => x.pozos)),
      toneladas: suma(v.map((x) => x.toneladas)),
      gramos: suma(v.map((x) => x.gramosDetonador)),
    };
  };
  const porCantera = canteras.map((c) => deCantera(c.cantera));
  const total: Kpi = {
    perforaciones: suma(porCantera.map((k) => k.perforaciones)),
    voladuras: suma(porCantera.map((k) => k.voladuras)),
    bochones: suma(porCantera.map((k) => k.bochones)),
    metrosPerf: suma(porCantera.map((k) => k.metrosPerf)),
    pozosPerf: suma(porCantera.map((k) => k.pozosPerf)),
    facturacion: suma(porCantera.map((k) => k.facturacion)),
    metrosVol: suma(porCantera.map((k) => k.metrosVol)),
    pozosVol: suma(porCantera.map((k) => k.pozosVol)),
    toneladas: suma(porCantera.map((k) => k.toneladas)),
    gramos: suma(porCantera.map((k) => k.gramos)),
  };

  // Una fila de la tabla: el nombre del indicador, un valor por cantera y el total.
  const fila = (nombre: string, f: Formato, de: (k: Kpi) => number | null): FilaDeTabla => ({
    tipo: "dato",
    celdas: [
      { v: nombre, negrita: true },
      ...porCantera.map<ValorDeCelda>((k) => ({ v: de(k), f })),
      { v: de(total), f },
    ],
  });

  const filas: FilaDeTabla[] = [
    fila("Perforaciones en el " + periodo, "entero", (k) => k.perforaciones),
    fila("Voladuras en el " + periodo, "entero", (k) => k.voladuras),
    fila("Bochones en el " + periodo, "entero", (k) => k.bochones),
    {
      tipo: "dato",
      celdas: [
        { v: "Canteras activas", negrita: true },
        ...canteras.map<ValorDeCelda>(() => ({ v: "Activa", negrita: true })),
        { v: canteras.length, f: "entero", negrita: true },
      ],
    },
    fila("Total metros perforados", "dec1", (k) => k.metrosPerf),
    fila("Total pozos perforados", "entero", (k) => k.pozosPerf),
    fila("Profundidad promedio por pozo (m)", "dec2", (k) => dividir(k.metrosPerf, k.pozosPerf)),
    fila("Facturación (ARS)", "ars", (k) => k.facturacion),
    fila("Total metros volados", "dec1", (k) => k.metrosVol),
    fila("Total pozos volados", "entero", (k) => k.pozosVol),
    fila("Toneladas totales", "dec1", (k) => k.toneladas),
    fila("Gr explosivo / metros perforados", "dec3", (k) => dividir(k.gramos, k.metrosPerf)),
    fila("Gr explosivo / ton piedra", "dec3", (k) => dividir(k.gramos, k.toneladas)),
    fila("Toneladas / metro perforado", "dec3", (k) => dividir(k.toneladas, k.metrosPerf)),
  ];

  return {
    id: "kpis",
    titulo: `Tabla 1. Se muestran los KPIs gerenciales evaluados en el respectivo ${periodo} en cada cantera`,
    color: "verde",
    colorTotal: "verde",
    columnas: [
      { titulo: "Indicador", f: "texto" },
      ...canteras.map<Columna>((c) => ({ titulo: c.cantera, f: "texto" })),
      { titulo: "TOTAL", f: "texto" },
    ],
    filas: canteras.length > 0 ? filas : [],
    vacio: "Sin datos en el período seleccionado.",
  };
}
