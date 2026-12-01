/**
 * Cuánto cuesta tener una máquina.
 *
 * Tres cosas distintas que hasta ahora nadie sumaba: lo que se le compró
 * (Compras), lo que se le pagó a un tercero (órdenes de servicio) y lo que
 * costó el trabajo propio (órdenes de trabajo × la tarifa de la hora).
 *
 * Todo se agrega **por año**. Sumar pesos de 2025 con pesos de 2026 da un
 * número que sirve para ordenar máquinas entre sí, no para comparar años.
 */

/** El precio de la hora, con desde cuándo rige. */
export interface TarifaHora {
  valor: number | string;
  vigente_desde: string;
}

export interface RequerimientoDeMaquina {
  costo_iva: number | string | null;
  fecha_pedido: string | null;
  fecha: string | null;
}

export interface OrdenDeServicio {
  costo: number | string | null;
  fecha: string | null;
}

export interface OrdenDeTrabajo {
  horas: number | string | null;
  /**
   * Las tres columnas de operario de la planilla. Un guión suelto es cómo se
   * escribe "acá no va nada", igual que en el resto del módulo.
   */
  operario_1: string | null;
  operario_2: string | null;
  operario_3: string | null;
  /** Si lo hizo un tercero, las horas no son nuestras. */
  contratista: string | null;
  fecha_ejecucion: string | null;
  fecha_cierre: string | null;
  fecha: string | null;
}

/**
 * El primer año en que Odoo tiene la imputación analítica por máquina en las
 * seis cuentas de mantenimiento. Medido el 01/12/2026: la primera línea con
 * analítica es del **02/01/2025**, y 2024 tiene cinco líneas por $18.975, que
 * es ruido y no un año de datos.
 */
export const MATERIALES_DESDE = "2025";

/**
 * Lo facturado a esta máquina, ya neto y ya resuelto desde Odoo — o por qué no.
 *
 * Son **tres** estados y no dos, y confundirlos es el bug que esta pantalla
 * existe para no cometer: los tres terminan mostrando $0 y dicen cosas
 * distintas.
 *
 * - `leido` con `porAnio` vacío: **no se le compró nada**. Es un cero de verdad.
 * - `sin-identificar`: la máquina no se puede señalar en la contabilidad —no
 *   tiene analítica, o tiene más de una candidata—. Hay gasto o no lo hay, no
 *   se sabe, y lo que falta es el catálogo de Odoo, no la conexión. De los 28
 *   equipos así el 01/12/2026, **ninguno** era un problema de red.
 * - `no-se-pudo-leer`: Odoo no contestó. Lo que falta es la conexión.
 *
 * Decir «no se pudo leer la contabilidad» en el segundo caso manda a quien lo
 * lea a mirar el lugar equivocado, que es peor que no decir nada.
 */
export type MaterialesDeOdoo =
  | {
      estado: "leido";
      /** `"2026"` → monto. */
      porAnio: Record<string, number>;
      /** Código de cuenta contable → monto, para el desglose que se pidió. */
      porCuenta: Record<string, number>;
    }
  | { estado: "sin-identificar"; motivo: string }
  | { estado: "no-se-pudo-leer" };

export interface CostoDeUnAnio {
  anio: string;
  materiales: number;
  terceros: number;
  manoDeObra: number;
  total: number;
}

export interface CostoDelEquipo {
  /** Del año más reciente al más viejo. */
  anios: CostoDeUnAnio[];
  total: number;
  materiales: number;
  terceros: number;
  manoDeObra: number;
  /** Desde qué año hay `materiales`. Antes de eso no hay dato, no hay cero. */
  materialesDesde: string;
  /**
   * Qué pasó al leer Odoo, tal cual llegó. La pantalla lo necesita entero: con
   * un booleano no podía distinguir «no contestó» de «no se pudo identificar la
   * máquina», y le decía lo primero a los 28 equipos que son lo segundo.
   */
  lecturaDeMateriales: MaterialesDeOdoo;
  /** Lo que no se pudo costear, para poder decirlo en vez de sumar cero. */
  huecos: {
    osSinCosto: number;
    otSinHoras: number;
    /** Horas de trabajos que hizo un contratista: no hay con qué costearlas. */
    horasDeContratista: number;
    /** Horas propias trabajadas antes de la primera tarifa cargada. */
    horasSinTarifa: number;
  };
  /** Horas-hombre propias efectivamente costeadas. */
  horasHombre: number;
}

/** Un número tal como puede venir de la base o de una planilla. */
function numero(valor: number | string | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = typeof valor === "number" ? valor : Number(String(valor).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Un guión suelto no es un nombre: es "acá no va nada". */
function tieneTexto(valor: string | null | undefined): boolean {
  const s = String(valor ?? "").trim();
  return s !== "" && s !== "-";
}

function anioDe(...fechas: (string | null | undefined)[]): string | null {
  for (const f of fechas) {
    if (!f) continue;
    const anio = String(f).slice(0, 4);
    if (/^\d{4}$/.test(anio)) return anio;
  }
  return null;
}

/**
 * Cuánta gente propia trabajó en esta orden.
 *
 * Con contratista es cero aunque haya operarios anotados: si intervino un
 * tercero, esas horas no son mano de obra propia y su costo está —cuando
 * está— en una orden de servicio.
 *
 * `Ambos` se cuenta como uno solo. Aparece en 59 órdenes y quiere decir "los
 * dos", pero no dice cuáles: contarlo como dos sería inventar. Subestima, y
 * está declarado.
 */
export function operariosPropios(ot: OrdenDeTrabajo): number {
  if (tieneTexto(ot.contratista)) return 0;
  return [ot.operario_1, ot.operario_2, ot.operario_3].filter(tieneTexto).length;
}

/**
 * Horas-hombre de una orden: la duración por la cantidad de gente.
 *
 * `horas` es cuánto duró el trabajo, no horas-hombre. Se verificó contra los
 * datos: las órdenes con tres operarios tienen la misma mediana que las de uno
 * —3 horas—, cuando serían el triple si ya vinieran multiplicadas.
 */
export function horasHombreDe(ot: OrdenDeTrabajo): number {
  const horas = numero(ot.horas);
  if (horas === null || horas <= 0) return 0;
  return horas * operariosPropios(ot);
}

/**
 * La tarifa que regía una fecha dada.
 *
 * La de mayor `vigente_desde` anterior o igual. Antes de la primera cargada no
 * hay tarifa, y eso no es cero: esas horas se cuentan aparte.
 */
export function tarifaVigente(tarifas: TarifaHora[], fecha: string | null): number | null {
  if (!fecha) return null;
  const dia = String(fecha).slice(0, 10);

  let mejor: TarifaHora | null = null;
  for (const t of tarifas) {
    if (t.vigente_desde > dia) continue;
    if (mejor === null || t.vigente_desde > mejor.vigente_desde) mejor = t;
  }

  return mejor === null ? null : numero(mejor.valor);
}

export function costoDelEquipo(
  materiales: MaterialesDeOdoo,
  ordenesServicio: OrdenDeServicio[],
  ordenesTrabajo: OrdenDeTrabajo[],
  tarifas: TarifaHora[]
): CostoDelEquipo {
  const porAnio = new Map<string, CostoDeUnAnio>();
  const huecos = {
    osSinCosto: 0,
    otSinHoras: 0,
    horasDeContratista: 0,
    horasSinTarifa: 0,
  };
  let horasHombre = 0;

  const fila = (anio: string) => {
    const y = porAnio.get(anio) ?? { anio, materiales: 0, terceros: 0, manoDeObra: 0, total: 0 };
    porAnio.set(anio, y);
    return y;
  };

  /*
   * Los años anteriores a `MATERIALES_DESDE` no se rellenan con nada. Odoo no
   * tiene la imputación por máquina antes de esa fecha, y poner ahí el número
   * viejo de Compras sería mezclar dos unidades —aquél era con IVA— y dos
   * coberturas —9,5 % contra 85 %— en una misma columna: dos años seguidos que
   * se leen como comparables y difieren por un factor de nueve.
   */
  for (const [anio, monto] of Object.entries(
    materiales.estado === "leido" ? materiales.porAnio : {}
  )) {
    if (anio < MATERIALES_DESDE) continue;
    fila(anio).materiales += numero(monto) ?? 0;
  }

  for (const os of ordenesServicio) {
    const monto = numero(os.costo);
    if (monto === null || monto === 0) {
      huecos.osSinCosto++;
      continue;
    }
    const anio = anioDe(os.fecha);
    if (anio) fila(anio).terceros += monto;
  }

  for (const ot of ordenesTrabajo) {
    const horas = numero(ot.horas);
    if (horas === null || horas <= 0) {
      huecos.otSinHoras++;
      continue;
    }
    // Las de contratista se cuentan como horas ajenas y no se costean.
    if (tieneTexto(ot.contratista)) {
      huecos.horasDeContratista += horas;
      continue;
    }

    const hh = horasHombreDe(ot);
    if (hh === 0) continue;

    const cuando = ot.fecha_ejecucion ?? ot.fecha_cierre ?? ot.fecha;
    const tarifa = tarifaVigente(tarifas, cuando);
    if (tarifa === null) {
      huecos.horasSinTarifa += hh;
      continue;
    }

    horasHombre += hh;
    const anio = anioDe(cuando);
    if (anio) fila(anio).manoDeObra += hh * tarifa;
  }

  const anios = [...porAnio.values()]
    .map((a) => ({ ...a, total: a.materiales + a.terceros + a.manoDeObra }))
    .sort((a, b) => b.anio.localeCompare(a.anio));

  return {
    anios,
    total: anios.reduce((a, y) => a + y.total, 0),
    materiales: anios.reduce((a, y) => a + y.materiales, 0),
    terceros: anios.reduce((a, y) => a + y.terceros, 0),
    manoDeObra: anios.reduce((a, y) => a + y.manoDeObra, 0),
    materialesDesde: MATERIALES_DESDE,
    lecturaDeMateriales: materiales,
    huecos,
    horasHombre,
  };
}
