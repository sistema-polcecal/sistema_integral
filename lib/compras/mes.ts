/**
 * Las tres cuentas de calendario del informe mensual.
 *
 * Viven acá y no en `informeDelMes.ts` para que las pueda usar quien el
 * informe importa: `facturasDelMes.ts` necesita los bordes del mes y el
 * informe necesita su conteo, así que tenerlas allá cerraba un ciclo entre los
 * dos módulos. No dependen de nada.
 */

/** El primer día del mes y el primero del siguiente, que es como se filtra. */
export function bordesDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split("-").map(Number);
  return {
    desde: `${mes}-01`,
    hasta: m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`,
  };
}

/** El mes anterior, en el mismo formato. Diciembre vuelve al año pasado. */
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** «noviembre de 2026». Se usa en el título y en el rótulo de la comparación. */
export function nombreDelMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}
