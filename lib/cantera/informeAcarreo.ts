/**
 * El acarreo del informe de cantera: cuántas toneladas se acarrearon en el
 * período, de dónde salieron y qué material eran. Tres tablas que **cierran
 * contra el mismo total**:
 *
 *   Tabla 7  por origen    — yacimientos propios (D1, D6, C1, C3) y lo traído
 *                            de otro lado (Loma Negra, Pavone/Serjen, Pezucchi,
 *                            plantas…)
 *   Tabla 8  por material  — Dolomita D1, Chocolata 1, Caliza de Loma Negra…
 *   Tabla 9  material × origen
 *
 * POR QUÉ NO ES SÓLO LO QUE YA MUESTRA LA PANTALLA DE ACARREO
 *
 * Esa pantalla (`/cantera/acarreo`) reparte las toneladas en cuatro grupos
 * —los yacimientos, Loma Negra, Pavone, PT 2, Pezucchi— y lo que no cae en
 * ninguno **desaparece sin avisar**. Medido sobre octubre/2026: 963 pesadas y
 * 16.561,7 t, y esos grupos dejan afuera 166,7 t que salen de PT 1, 21,3 t de
 * dolomita con origen L NEGRA (que no es la "caliza de Loma Negra" de la
 * tarjeta) y, en noviembre, pesadas sin origen y sin tipo. Para un informe que
 * se firma eso no sirve: cada tonelada tiene que estar en alguna fila, y lo que
 * no se puede clasificar tiene que decirse, no omitirse.
 *
 * Los criterios, en cambio, son los del sistema —ya los validó el usuario— y se
 * reutilizan de `acarreo.ts`:
 *   · el yacimiento sale del ORIGEN de la pesada, nunca del nombre del material
 *     ("chocolata_1" con origen C3 es de C3);
 *   · Pavone y Serjen van juntos (es la misma piedra, 02/10/2026);
 *   · lo de PT 2 es dolomita D1 acopiada en la planta: piedra de D1;
 *   · Pezucchi suma lo que registra la balanza **y lo cargado a mano** como
 *     "Caliza (Pezucchi)" (desde el 02/12/2026 es una sola línea). En octubre
 *     eran 63,66 t a mano y 0 de balanza: la tarjeta de la pantalla marca 0, el
 *     total por tipo marca 63,66, y esto marca 63,66.
 *
 * Sólo toneladas: las horas y los viajes que se cargan a mano (destape,
 * bloques, bochones) no son material y no entran.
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

// ── Origen ───────────────────────────────────────────────────

const YACIMIENTOS_PROPIOS = ["D1", "D6", "C1", "C3"];

export interface Origen {
  clave: string;
  etiqueta: string;
  /** "propio": un yacimiento de la empresa. "otro": todo lo demás, que se trajo de otro lado o no se puede ubicar. */
  grupo: "propio" | "otro";
  /** Para ordenar las filas: los propios primero, después los proveedores, las plantas y por último lo sin clasificar. */
  orden: number;
}

const ORDEN_DE_OTROS_SIN_NOMBRE = 50;
const SIN_ORIGEN: Origen = { clave: "(sin origen)", etiqueta: "Sin origen cargado", grupo: "otro", orden: 90 };
const CARGADO_A_MANO: Origen = { clave: "(a mano)", etiqueta: "Cargado a mano, sin origen", grupo: "otro", orden: 91 };
const PEZUCCHI: Origen = { clave: "PEZUCCHI", etiqueta: "Pezucchi", grupo: "otro", orden: 12 };

/**
 * El origen de una pesada, normalizado: sin importar mayúsculas ni espacios
 * ("L NEGRA", "LNEGRA", "P T 2", "PT 2"). Un origen que el sistema no
 * reconoce se conserva tal cual lo escribieron: no se lo fuerza a uno conocido.
 */
export function origenDeLaPesada(raw: string | null | undefined): Origen {
  const texto = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!texto) return SIN_ORIGEN;

  const compacto = texto.toUpperCase().replace(/\s+/g, "");
  const propio = YACIMIENTOS_PROPIOS.indexOf(compacto);
  if (propio >= 0) return { clave: compacto, etiqueta: compacto, grupo: "propio", orden: 1 + propio };
  if (compacto === "LNEGRA") return { clave: "LNEGRA", etiqueta: "Loma Negra", grupo: "otro", orden: 10 };
  if (compacto === "PAVONE" || compacto === "SERJEN") return { clave: "PAVONE/SERJEN", etiqueta: "Pavone / Serjen", grupo: "otro", orden: 11 };
  if (esOrigenPezucchi(raw)) return PEZUCCHI;
  const planta = /^PT(\d)$/.exec(compacto);
  if (planta) return { clave: `PT ${planta[1]}`, etiqueta: `PT ${planta[1]}`, grupo: "otro", orden: 20 + Number(planta[1]) };
  return { clave: texto.toUpperCase(), etiqueta: texto.toUpperCase(), grupo: "otro", orden: ORDEN_DE_OTROS_SIN_NOMBRE };
}

// ── Material ─────────────────────────────────────────────────

interface Renglon {
  clave: string;
  etiqueta: string;
}

const SIN_TIPO: Renglon = { clave: "(sin tipo)", etiqueta: "Sin tipo cargado" };

/**
 * El renglón de material de una entrada, con las mismas variantes por origen que
 * usan las matrices de la pantalla de Acarreo (`variantePorOrigen`): la caliza
 * de Loma Negra y la dolomita de PT 2 no se mezclan con las de cantera propia.
 * Lo que viene de Pezucchi es siempre "Caliza (Pezucchi)", del material que sea
 * (`tipoDeLaPesada`), y lo cargado a mano con ese tipo también.
 */
function renglonDe(tipo: string | null, origenRaw: string | null): Renglon {
  if (esOrigenPezucchi(origenRaw) || tipo === "pezucchi") {
    return { clave: "pezucchi", etiqueta: tipoDeAcarreo("pezucchi")?.etiqueta ?? "Caliza (Pezucchi)" };
  }
  if (!tipo) return SIN_TIPO;
  const base = tipoDeAcarreo(tipo)?.etiqueta ?? tipo;
  const variante = variantePorOrigen(tipo, origenRaw);
  return variante ? { clave: variante.clave, etiqueta: `${base} ${variante.sufijo}` } : { clave: tipo, etiqueta: base };
}

// ── Entradas ─────────────────────────────────────────────────

interface Entrada {
  origen: Origen;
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
    entradas.push({ origen: origenDeLaPesada(p.origen), renglon: renglonDe(p.tipo, p.origen), toneladas: p.toneladas, aMano: false });
  }

  for (const m of manuales) {
    // Las horas y los viajes no son material.
    if (tipoDeAcarreo(m.tipo)?.unidad !== "tonelada") continue;
    if (!dentro(m.fecha) || !isFinite(m.cantidad) || m.cantidad === 0) continue;
    entradas.push({
      origen: m.tipo === "pezucchi" ? PEZUCCHI : CARGADO_A_MANO,
      renglon: renglonDe(m.tipo, null),
      toneladas: m.cantidad,
      aMano: true,
    });
  }
  return entradas;
}

function sumarPor<K extends string>(entradas: Entrada[], clave: (e: Entrada) => K): Map<K, number> {
  const m = new Map<K, number>();
  for (const e of entradas) m.set(clave(e), (m.get(clave(e)) ?? 0) + e.toneladas);
  return m;
}

// ── Tablas ───────────────────────────────────────────────────

const VACIO = "Sin acarreo en el período seleccionado.";

/** Las filas de origen en el orden en que se muestran: por `orden` y, entre los no reconocidos, de más a menos toneladas. */
function origenesOrdenados(entradas: Entrada[]): { origen: Origen; toneladas: number }[] {
  const porClave = new Map<string, { origen: Origen; toneladas: number }>();
  for (const e of entradas) {
    const actual = porClave.get(e.origen.clave) ?? { origen: e.origen, toneladas: 0 };
    actual.toneladas += e.toneladas;
    porClave.set(e.origen.clave, actual);
  }
  return [...porClave.values()].sort(
    (a, b) =>
      a.origen.orden - b.origen.orden ||
      b.toneladas - a.toneladas ||
      a.origen.etiqueta.localeCompare(b.origen.etiqueta)
  );
}

/** Los renglones de material de más a menos toneladas; lo que no tiene tipo, al final. */
function renglonesOrdenados(entradas: Entrada[]): { renglon: Renglon; toneladas: number }[] {
  const porClave = new Map<string, { renglon: Renglon; toneladas: number }>();
  for (const e of entradas) {
    const actual = porClave.get(e.renglon.clave) ?? { renglon: e.renglon, toneladas: 0 };
    actual.toneladas += e.toneladas;
    porClave.set(e.renglon.clave, actual);
  }
  return [...porClave.values()].sort((a, b) => {
    if (a.renglon.clave === SIN_TIPO.clave) return 1;
    if (b.renglon.clave === SIN_TIPO.clave) return -1;
    return b.toneladas - a.toneladas || a.renglon.etiqueta.localeCompare(b.renglon.etiqueta);
  });
}

/** Cuántas columnas de origen caben en la matriz: más se amontonan, y el resto se junta en "Otros orígenes". */
const MAXIMO_DE_ORIGENES_EN_LA_MATRIZ = 9;
const CLAVE_OTROS_ORIGENES = "(otros)";

const toneladas = (v: number) => mostrar(v, "dec1");

/**
 * Lo que hay que aclarar debajo de la Tabla 7. Dos cosas distintas: las
 * `aclaraciones` explican cómo se cuenta algo (PT 2, Pavone y Serjen, lo
 * cargado a mano de Pezucchi) y los `avisos` marcan datos que faltan (sin
 * origen). Los avisos son los que viajan al Google Doc.
 */
function notasDeOrigen(
  origenes: { origen: Origen; toneladas: number }[],
  entradas: Entrada[]
): { aclaraciones?: string; avisos?: string } {
  const aclaraciones: string[] = [];
  const avisos: string[] = [];
  const hay = (clave: string) => origenes.some((o) => o.origen.clave === clave);
  const t = (clave: string) => origenes.find((o) => o.origen.clave === clave)?.toneladas ?? 0;

  if (hay("PT 2")) aclaraciones.push("La dolomita de PT 2 es piedra de D1 acopiada en la planta.");
  if (hay("PAVONE/SERJEN")) aclaraciones.push("Pavone y Serjen van juntos: es la misma piedra.");
  const pezucchiAMano = entradas.filter((e) => e.aMano && e.origen.clave === PEZUCCHI.clave).reduce((s, e) => s + e.toneladas, 0);
  if (pezucchiAMano > 0) aclaraciones.push(`Pezucchi incluye ${toneladas(pezucchiAMano)} t cargadas a mano, sin pesada de balanza.`);

  if (hay(SIN_ORIGEN.clave)) avisos.push(`${toneladas(t(SIN_ORIGEN.clave))} t de pesadas no tienen origen cargado.`);
  if (hay(CARGADO_A_MANO.clave)) avisos.push(`${toneladas(t(CARGADO_A_MANO.clave))} t cargadas a mano no tienen origen.`);
  return {
    aclaraciones: aclaraciones.length > 0 ? aclaraciones.join(" ") : undefined,
    avisos: avisos.length > 0 ? avisos.join(" ") : undefined,
  };
}

/**
 * Las tablas 7, 8 y 9 del informe. Si no hubo acarreo en el período, las tres
 * salen igual, vacías y diciéndolo.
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
  const pct = (v: number) => (total > 0 ? v / total : null);

  // ── Tabla 7 · por origen ──
  const origenes = origenesOrdenados(entradas);
  const notas = notasDeOrigen(origenes, entradas);
  const propios = origenes.filter((o) => o.origen.grupo === "propio");
  const otros = origenes.filter((o) => o.origen.grupo === "otro");
  const fila = (etiqueta: string, t: number, tipo: FilaDeTabla["tipo"] = "dato"): FilaDeTabla => ({
    tipo,
    celdas: [etiqueta, t, pct(t)],
  });
  const suma = (xs: { toneladas: number }[]) => xs.reduce((s, x) => s + x.toneladas, 0);
  // Los subtotales sólo tienen sentido si hay de los dos lados; con uno solo repetirían el total.
  const conSubtotales = propios.length > 0 && otros.length > 0;

  const filasOrigen: FilaDeTabla[] =
    entradas.length === 0
      ? []
      : [
          ...propios.map((o) => fila(o.origen.etiqueta, o.toneladas)),
          ...(conSubtotales ? [fila("Subtotal yacimientos propios", suma(propios), "subtotal")] : []),
          ...otros.map((o) => fila(o.origen.etiqueta, o.toneladas)),
          ...(conSubtotales ? [fila("Subtotal traído de otro lado", suma(otros), "subtotal")] : []),
          fila("TOTAL ACARREADO", total, "total"),
        ];

  const tOrigen: Tabla = {
    id: "acarreo-origen",
    titulo: `Tabla 7. Toneladas acarreadas en el ${periodo}, por origen: de yacimiento propio y traídas de otro lado.`,
    color: "verde",
    colorTotal: "verde",
    negritaPrimeraColumna: true,
    columnas: [
      { titulo: "Origen", f: "texto" },
      { titulo: "Toneladas", f: "dec1" },
      { titulo: "% del total", f: "pct" },
    ],
    filas: filasOrigen,
    vacio: VACIO,
    nota: notas.aclaraciones,
    aviso: notas.avisos,
  };

  // ── Tabla 8 · por material ──
  const renglones = renglonesOrdenados(entradas);
  const sinTipo = renglones.find((r) => r.renglon.clave === SIN_TIPO.clave)?.toneladas ?? 0;
  const tMaterial: Tabla = {
    id: "acarreo-material",
    titulo: `Tabla 8. Toneladas acarreadas en el ${periodo}, por tipo de material.`,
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
    vacio: VACIO,
    aviso: sinTipo > 0 ? `${toneladas(sinTipo)} t de pesadas no tienen tipo de material cargado.` : undefined,
  };

  // ── Tabla 9 · material × origen ──
  // Si hay más orígenes de los que entran, los de menos toneladas se juntan en una sola columna.
  let columnasDeOrigen = origenes.map((o) => ({ clave: o.origen.clave, etiqueta: o.origen.etiqueta }));
  let claveDeColumna = (e: Entrada) => e.origen.clave;
  if (origenes.length > MAXIMO_DE_ORIGENES_EN_LA_MATRIZ) {
    const quedan = new Set(
      [...origenes]
        .sort((a, b) => b.toneladas - a.toneladas)
        .slice(0, MAXIMO_DE_ORIGENES_EN_LA_MATRIZ - 1)
        .map((o) => o.origen.clave)
    );
    columnasDeOrigen = [
      ...origenes.filter((o) => quedan.has(o.origen.clave)).map((o) => ({ clave: o.origen.clave, etiqueta: o.origen.etiqueta })),
      { clave: CLAVE_OTROS_ORIGENES, etiqueta: "Otros orígenes" },
    ];
    claveDeColumna = (e) => (quedan.has(e.origen.clave) ? e.origen.clave : CLAVE_OTROS_ORIGENES);
  }
  const celdas = sumarPor(entradas, (e) => `${e.renglon.clave}|${claveDeColumna(e)}`);
  const totalDeColumna = sumarPor(entradas, claveDeColumna);

  const valor = (v: number | undefined) => (v === undefined || v === 0 ? null : v);
  const tMatriz: Tabla = {
    id: "acarreo-matriz",
    titulo: `Tabla 9. Material acarreado en el ${periodo}, por origen (toneladas).`,
    color: "ambar",
    colorTotal: "verde",
    negritaPrimeraColumna: true,
    columnas: [
      { titulo: "Material", f: "texto" },
      ...columnasDeOrigen.map((c) => ({ titulo: c.etiqueta, f: "dec1" as const })),
      { titulo: "TOTAL", f: "dec1" },
    ],
    filas:
      entradas.length === 0
        ? []
        : [
            ...renglones.map<FilaDeTabla>((r) => ({
              tipo: "dato",
              celdas: [
                r.renglon.etiqueta,
                ...columnasDeOrigen.map((c) => valor(celdas.get(`${r.renglon.clave}|${c.clave}`))),
                r.toneladas,
              ],
            })),
            {
              tipo: "total",
              celdas: ["TOTAL", ...columnasDeOrigen.map((c) => valor(totalDeColumna.get(c.clave))), total],
            },
          ],
    vacio: VACIO,
  };

  return [tOrigen, tMaterial, tMatriz];
}
