import type { RenglonParaElCliente } from "./proyeccion";

/**
 * Los cuatro filtros de la grilla, acá y no adentro de la pantalla.
 *
 * ## EL PUESTO SE FILTRA POR EL EFECTIVO, NO POR EL CARGADO
 *
 * Un renglón tiene dos sectores: el de la ficha del empleado
 * (`sectorDeLaFichaId`, que siempre está) y el **puesto de esa semana**
 * (`sectorId`, que es la excepción y está **null justo en los renglones que
 * falta cargar**).
 *
 * Filtrar por `sectorId` solo dejaba afuera, por construcción, a todo el que
 * todavía no tiene turno. Consecuencia medible: el contador decía siempre
 * «N de N», y «Puesto + sólo los que faltan» no devolvía nunca una fila. Eso
 * es lo contrario de para qué existe el contador: el spec lo justifica con
 * «quien carga Producción filtra por Producción y ve 38 de 41».
 *
 * Así que el filtro mira el **puesto efectivo**: el cargado si lo hay, y si no
 * el de la ficha. Un renglón que ya se mudó de puesto esa semana deja de salir
 * por su sector de origen, que es lo correcto —el que arma el parte de Filler 1
 * quiere ver a quien está en Filler 1 esta semana, no a quien figura ahí en la
 * ficha—.
 */

export interface Filtros {
  /** Id de sector; "" es sin filtro. */
  puesto: string;
  /** Id de jornada; "" es sin filtro. */
  turno: string;
  /** Texto libre sobre nombre, legajo y sector de la ficha. */
  texto: string;
  soloLosQueFaltan: boolean;
}

/** El puesto que vale para filtrar: el de esta semana, y si no el de la ficha. */
export const puestoEfectivo = (r: RenglonParaElCliente): string | null =>
  r.sectorId ?? r.sectorDeLaFichaId;

export function filtrarRenglones(
  renglones: RenglonParaElCliente[],
  filtros: Filtros,
): RenglonParaElCliente[] {
  const texto = filtros.texto.trim().toLowerCase();
  return renglones.filter((r) => {
    if (filtros.puesto && puestoEfectivo(r) !== filtros.puesto) return false;
    if (filtros.turno && r.jornadaId !== filtros.turno) return false;
    // Un bloqueado del taller no «falta»: su turno lo pone Mantenimiento.
    if (filtros.soloLosQueFaltan && (r.bloqueado || r.jornadaId !== null)) return false;
    if (texto) {
      const donde = `${r.nombre} ${r.legajo ?? ""} ${r.sectorDeLaFicha ?? ""}`.toLowerCase();
      if (!donde.includes(texto)) return false;
    }
    return true;
  });
}
