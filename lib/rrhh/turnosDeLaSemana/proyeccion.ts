import type { RenglonDeLaSemana } from "./armar";

/**
 * Qué de la semana cruza el cable, según quién pregunta.
 *
 * ## EL MOTIVO NO SALE DEL LADO ABIERTO
 *
 * A «Turnos de la semana» entra gente de Producción que **no tiene permiso de
 * RR.HH.** —cinco personas, medido el 30/11/2026—. Esa gente tiene que ver que
 * alguien no viene, porque para eso arma el parte semanal, pero no **por qué**:
 * `ENFERMEDAD_ACCIDENTE_INCULPABLE`, `LICENCIA_ART` y `SUSPENSION` son dato
 * médico y disciplinario. No es una excepción inventada acá: es la misma
 * decisión que ya está tomada y medida en Disponibilidad.
 *
 * ## POR QUÉ CAMPO POR CAMPO Y NO UN `delete`
 *
 * La proyección se construye nombrando cada campo. Con un spread y un borrado
 * encima, **un campo nuevo que alguien le agregue a `RenglonDeLaSemana` se
 * filtraría solo** y nadie se enteraría: el día que el renglón lleve el CUIT o
 * el valor hora, esto lo manda. Nombrándolos, un campo nuevo no viaja hasta
 * que alguien decida que viaje. Hay un test que lo fija.
 *
 * Y el test que importa pregunta **sobre el JSON serializado** y no sobre el
 * objeto, porque eso es lo único que llega del otro lado. Los motivos que
 * busca salen de los datos de entrada y no de una lista escrita a mano, así
 * que un valor nuevo del enum queda cubierto solo.
 */

export interface RenglonParaElCliente {
  empleadoId: string;
  nombre: string;
  legajo: string | null;
  sectorDeLaFicha: string | null;
  sectorDeLaFichaId: string | null;
  jornadaId: string | null;
  turnoDelTaller: string | null;
  bloqueado: boolean;
  pisadoPorElTaller: boolean;
  sectorId: string | null;
  observaciones: string | null;
  noViene: { dia: string; motivo: string | null }[];
}

export function proyectarLaSemana(
  renglones: RenglonDeLaSemana[],
  opciones: { veElMotivo: boolean },
): RenglonParaElCliente[] {
  return renglones.map((r) => ({
    empleadoId: r.empleadoId,
    nombre: r.nombre,
    legajo: r.legajo,
    sectorDeLaFicha: r.sectorDeLaFicha,
    // El id del sector de la ficha no es dato sensible —el nombre ya viaja— y
    // el filtro por puesto no funciona sin él.
    sectorDeLaFichaId: r.sectorDeLaFichaId,
    jornadaId: r.jornadaId,
    turnoDelTaller: r.turnoDelTaller,
    bloqueado: r.bloqueado,
    pisadoPorElTaller: r.pisadoPorElTaller,
    sectorId: r.sectorId,
    observaciones: r.observaciones,
    noViene: r.noViene.map((n) => ({
      dia: n.dia,
      motivo: opciones.veElMotivo ? n.motivo : null,
    })),
  }));
}
