/**
 * El acarreo del informe de cantera: cuántas toneladas se acarrearon en el
 * período, por tipo de material. Una sola tabla (la 7), con las toneladas y
 * el porcentaje de cada material y el total.
 *
 * Las versiones anteriores del informe tenían además una tabla por origen y una
 * matriz material × origen (commit `7ee9fb8e`); se sacaron a pedido del usuario
 * y siguen en el historial de git.
 *
 * LOS CRITERIOS SON LOS DEL SISTEMA, NO UNA CUENTA NUEVA
 *
 * Los renglones de material son los de la pantalla de Acarreo
 * (`variantePorOrigen` en `acarreo.ts`): la caliza que viene de Loma Negra, la de
 * Pezucchi y la dolomita que sale de PT 2 son renglones aparte de la caliza y la
 * dolomita de cantera propia. Así el informe dice cuánto material se trajo de
 * otro lado sin necesitar una tabla de orígenes. Y Pezucchi suma lo que registra
 * la balanza **y lo cargado a mano** como "Caliza (Pezucchi)" (desde el
 * 02/12/2026 es una sola línea): en octubre eran 63,66 t a mano y 0 de balanza.
 *
 * LO QUE NO SE PUEDE CLASIFICAR SE DICE
 *
 * La pantalla de Acarreo reparte las toneladas en grupos y lo que no cae en
 * ninguno desaparece sin avisar. Acá no: cada pesada con toneladas está en
 * alguna fila, y una que no trae tipo de material va a "Sin tipo cargado" con
 * un aviso (que viaja también al Google Doc). Medido en noviembre/2026: 8,3 t.
 *
 * Sólo toneladas: las horas y los viajes que se cargan a mano (destape, bloques,
 * bochones) no son material y no entran.
 *
 * Es una función pura: recibe las pesadas y las cargas ya traídas.
 */

import { esOrigenPezucchi, tipoDeAcarreo, variantePorOrigen } from "./acarreo";
import { mostrar, type FilaDeTabla, type Tabla } from "./informeTablas";

export interface PesadaParaInforme {
  fecha: string; // "YYYY-MM-DD"
  tipo: string | null;
  origen: string | null;
  toneladas: number;
}

/** Una carga de `cantera_acarreos` (a mano), de cualquier tipo: acá sólo cuentan las que están en toneladas. */
export interface CargaManualParaInforme {
  fecha: string;
  tipo: string;
  cantidad: number;
}

interface Renglon {
  clave: string;
  etiqueta: string;
}

const SIN_TIPO: Renglon = { clave: "(sin tipo)", etiqueta: "Sin tipo cargado" };

/**
 * El renglón de material de una entrada, con las mismas variantes por origen que
 * usan las matrices de la pantalla de Acarreo. Lo que viene de Pezucchi es
 * siempre "Caliza (Pezucchi)", del material que sea (`tipoDeLaPesada`), y lo
 * cargado a mano con ese tipo también.
 */
function renglonDe(tipo: string | null, origen: string | null): Renglon {
  if (esOrigenPezucchi(origen) || tipo === "pezucchi") {
    return { clave: "pezucchi", etiqueta: tipoDeAcarreo("pezucchi")?.etiqueta ?? "Caliza (Pezucchi)" };
  }
  if (!tipo) return SIN_TIPO;
  const base = tipoDeAcarreo(tipo)?.etiqueta ?? tipo;
  const variante = variantePorOrigen(tipo, origen);
  return variante ? { clave: variante.clave, etiqueta: `${base} ${variante.sufijo}` } : { clave: tipo, etiqueta: base };
}

interface Entrada {
  renglon: Renglon;
  toneladas: number;
  /** Cargada a mano (sin pesada): sólo para poder decirlo en la nota. */
  aMano: boolean;
}

/**
 * Todo lo acarreado en el período, una entrada por pesada o carga. El rango es
 * inclusivo y se compara como texto (`"2026-10-31"`), igual que el resto del
 * informe: un `hasta` con día 31 en un mes de 30 —como lo arma `rangoDelMes`—
 * funciona sin ser una fecha válida.
 */
function entradasDe(
  pesadas: PesadaParaInforme[],
  manuales: CargaManualParaInforme[],
  desde: string,
  hasta: string
): Entrada[] {
  const dentro = (fecha: string) => fecha >= desde && fecha <= hasta;
  const entradas: Entrada[] = [];

  for (const p of pesadas) {
    if (!dentro(p.fecha) || !isFinite(p.toneladas) || p.toneladas === 0) continue;
    entradas.push({ renglon: renglonDe(p.tipo, p.origen), toneladas: p.toneladas, aMano: false });
  }

  for (const m of manuales) {
    // Las horas y los viajes no son material.
    if (tipoDeAcarreo(m.tipo)?.unidad !== "tonelada") continue;
    if (!dentro(m.fecha) || !isFinite(m.cantidad) || m.cantidad === 0) continue;
    entradas.push({ renglon: renglonDe(m.tipo, null), toneladas: m.cantidad, aMano: true });
  }
  return entradas;
}

const toneladas = (v: number) => mostrar(v, "dec1");

/**
 * La tabla 7 del informe, en un arreglo para que `InformeCompleto.acarreo` siga
 * siendo una lista de tablas. Si no hubo acarreo en el período, sale igual,
 * vacía y diciéndolo.
 */
export function armarTablasDeAcarreo(
  pesadas: PesadaParaInforme[],
  manuales: CargaManualParaInforme[],
  desde: string,
  hasta: string,
  /** "mes" o "período": como lo dicen los títulos del resto del informe. */
  periodo: string
): Tabla[] {
  const entradas = entradasDe(pesadas, manuales, desde, hasta);
  const total = entradas.reduce((s, e) => s + e.toneladas, 0);

  const porRenglon = new Map<string, { renglon: Renglon; toneladas: number }>();
  for (const e of entradas) {
    const actual = porRenglon.get(e.renglon.clave) ?? { renglon: e.renglon, toneladas: 0 };
    actual.toneladas += e.toneladas;
    porRenglon.set(e.renglon.clave, actual);
  }
  // De más a menos toneladas; lo que no tiene tipo, al final.
  const renglones = [...porRenglon.values()].sort((a, b) => {
    if (a.renglon.clave === SIN_TIPO.clave) return 1;
    if (b.renglon.clave === SIN_TIPO.clave) return -1;
    return b.toneladas - a.toneladas || a.renglon.etiqueta.localeCompare(b.renglon.etiqueta);
  });

  const fila = (etiqueta: string, t: number, tipo: FilaDeTabla["tipo"] = "dato"): FilaDeTabla => ({
    tipo,
    celdas: [etiqueta, t, total > 0 ? t / total : null],
  });

  const sinTipo = porRenglon.get(SIN_TIPO.clave)?.toneladas ?? 0;
  const pezucchiAMano = entradas.filter((e) => e.aMano && e.renglon.clave === "pezucchi").reduce((s, e) => s + e.toneladas, 0);

  return [
    {
      id: "acarreo-material",
      titulo: `Tabla 7. Toneladas acarreadas en el ${periodo}, por tipo de material.`,
      color: "verde",
      colorTotal: "verde",
      negritaPrimeraColumna: true,
      columnas: [
        { titulo: "Material", f: "texto" },
        { titulo: "Toneladas", f: "dec1" },
        { titulo: "% del total", f: "pct" },
      ],
      filas:
        entradas.length === 0
          ? []
          : [...renglones.map((r) => fila(r.renglon.etiqueta, r.toneladas)), fila("TOTAL ACARREADO", total, "total")],
      vacio: "Sin acarreo en el período seleccionado.",
      // Una aclaración de cómo se cuenta: sólo en pantalla.
      nota: pezucchiAMano > 0 ? `Pezucchi incluye ${toneladas(pezucchiAMano)} t cargadas a mano, sin pesada de balanza.` : undefined,
      // Una advertencia de datos que faltan: viaja también al Doc.
      aviso: sinTipo > 0 ? `${toneladas(sinTipo)} t de pesadas no tienen tipo de material cargado.` : undefined,
    },
  ];
}
