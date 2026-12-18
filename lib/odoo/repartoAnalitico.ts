/**
 * Repartir una línea de factura de Odoo entre las máquinas que nombra.
 *
 * Es el núcleo que comparten el costo por máquina de Mantenimiento y el $/h de
 * Destape. Tres cosas que no se deducen del código y que costaron una medición
 * cada una, el 01/12/2026, contra la copia de producción:
 *
 * ## Una nota de crédito viene POSITIVA
 *
 * Odoo guarda `price_subtotal` positivo también en un `in_refund`. En doce
 * meses, en las seis cuentas de mantenimiento, son **59 líneas** y **$22,4 M
 * imputados a una máquina**. Sumarlas en vez de restarlas no infla el costo en
 * $22,4 M sino en **$44,8 M** —el doble, porque la factura original también
 * está— sobre una base de $419 M: cerca del **10 %**.
 *
 * No se usa `balance`, que ya viene con signo, porque está en moneda de la
 * empresa y `price_subtotal` en la del comprobante, y hay facturas en otra
 * moneda (existe la cuenta `604002000000 Pérdidas por diferencias de cambio`).
 * Cambiar de campo cambiaría la unidad de todo lo que hoy anda; negar el signo
 * no.
 *
 * ## La clave puede nombrar dos analíticas
 *
 * En Odoo 17 la clave de `analytic_distribution` es `"148"` o `"148,302"`
 * cuando la línea toca dos planes. `Number("148,302")` es `NaN`, así que esa
 * plata se perdía. Medido: pasa en **4 de 10.296 claves**, $107.187, y **una de
 * las cuatro nombra dos máquinas** (`PY-A1-05` + `PY-C1-03`, al 50 %).
 *
 * Por eso el porcentaje **se reparte en partes iguales entre las máquinas
 * distintas de la clave** en vez de dárselo entero a cada una. Es una decisión
 * y no la semántica de Odoo —Odoo trata los planes como dimensiones
 * independientes y le daría el porcentaje entero a cada dimensión—: se eligió
 * así para que la suma de la grilla dé lo mismo que la conciliación. Son $49 k
 * en doce meses.
 *
 * ## El resto de una imputación parcial no está en ninguna analítica
 *
 * Una línea con `{"148": 60}` tiene el 40 % sin imputar. Ese resto va a
 * `sinAnalitica` y no a `aOtraAnalitica`: llamarle «a otra analítica» a plata
 * que no tiene ninguna sería mentir justo donde la conciliación existe para no
 * mentir.
 */

export interface LineaImputable {
  price_subtotal: number;
  analytic_distribution: Record<string, number> | false | null;
  /** El tipo del comprobante: `"in_invoice"` o `"in_refund"`. */
  tipoDeComprobante: string;
}

export interface ParteDeLinea {
  codigo: string;
  monto: number;
}

/** El monto de la línea, negado si el comprobante es una nota de crédito. */
export function montoConSigno(linea: LineaImputable): number {
  const monto = Number(linea.price_subtotal) || 0;
  return linea.tipoDeComprobante === "in_refund" ? -monto : monto;
}

/** Los códigos de máquina distintos que nombra una clave de la distribución. */
function maquinasDeLaClave(
  clave: string,
  codigoPorAnalyticId: Map<number, string>
): string[] {
  const codigos = new Set<string>();
  for (const parte of clave.split(",")) {
    const codigo = codigoPorAnalyticId.get(Number(parte.trim()));
    if (codigo) codigos.add(codigo);
  }
  return [...codigos];
}

function porcentaje(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Lo que de esta línea le toca a cada máquina, con el signo ya aplicado.
 *
 * Una máquina aparece una sola vez aunque la nombren dos ids —es la misma
 * máquina en las dos empresas— y una clave que nombra dos máquinas se parte
 * en partes iguales.
 */
export function repartirEntreMaquinas(
  linea: LineaImputable,
  codigoPorAnalyticId: Map<number, string>
): ParteDeLinea[] {
  const distribucion = linea.analytic_distribution;
  if (!distribucion) return [];

  const monto = montoConSigno(linea);
  const porCodigo = new Map<string, number>();

  for (const [clave, pct] of Object.entries(distribucion)) {
    const maquinas = maquinasDeLaClave(clave, codigoPorAnalyticId);
    if (!maquinas.length) continue;
    const parte = (monto * porcentaje(pct)) / 100 / maquinas.length;
    for (const codigo of maquinas) {
      porCodigo.set(codigo, (porCodigo.get(codigo) ?? 0) + parte);
    }
  }

  return [...porCodigo.entries()].map(([codigo, monto]) => ({ codigo, monto }));
}

/**
 * Lo de la línea que **no** cayó en ninguna máquina, separado en dos: lo que
 * está imputado a una analítica que no es máquina —`PAÑOL`, `TALLER
 * ELÉCTRICO`, `GRAL FILLER 1`— y lo que no está imputado a ninguna.
 */
export function loQueNoEsDeMaquina(
  linea: LineaImputable,
  codigoPorAnalyticId: Map<number, string>
): { aOtraAnalitica: number; sinAnalitica: number } {
  const monto = montoConSigno(linea);
  const distribucion = linea.analytic_distribution;
  if (!distribucion) return { aOtraAnalitica: 0, sinAnalitica: monto };

  let aOtraAnalitica = 0;
  let repartido = 0;

  for (const [clave, pct] of Object.entries(distribucion)) {
    const parte = (monto * porcentaje(pct)) / 100;
    repartido += parte;
    if (!maquinasDeLaClave(clave, codigoPorAnalyticId).length) aOtraAnalitica += parte;
  }

  return { aOtraAnalitica, sinAnalitica: monto - repartido };
}
