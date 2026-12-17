/**
 * Cómo se llama el informe de un período: el título del encabezado del Google
 * Doc y el nombre del archivo en Drive.
 *
 * El Doc no lleva ningún texto escrito por el sistema —ni introducción, ni
 * conclusión, ni leyendas—: eso lo escribe quien lo edita. Del lado del
 * sistema son sólo el encabezado, las tablas y los gráficos.
 */

import { mesCompleto } from "./informeTablas";

const MESES_EN_MAYUSCULAS = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

const fechaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export interface Periodo {
  /** "mes" o "período": lo usan los títulos de las tablas ("…que se ejecutaron en el mes"). */
  palabra: "mes" | "período";
  /** "INFORME DE CANTERA - OCTUBRE 2026", el título del encabezado. */
  tituloDelEncabezado: string;
  /** El nombre del archivo en Drive: "INFORME CANTERA - OCTUBRE 2026". */
  nombreDelArchivo: string;
}

export function periodoDelInforme(desde: string, hasta: string): Periodo {
  const mes = mesCompleto(desde, hasta);
  if (mes) {
    const mesYAnio = `${MESES_EN_MAYUSCULAS[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
    return {
      palabra: "mes",
      tituloDelEncabezado: `INFORME DE CANTERA - ${mesYAnio}`,
      nombreDelArchivo: `INFORME CANTERA - ${mesYAnio}`,
    };
  }
  // Un período a mano no tiene un mes que nombrar: se nombra por sus fechas. En el
  // nombre del archivo van con guiones, porque la barra no es un carácter para un nombre.
  return {
    palabra: "período",
    tituloDelEncabezado: `INFORME DE CANTERA - ${fechaCorta(desde)} a ${fechaCorta(hasta)}`,
    nombreDelArchivo: `INFORME CANTERA - ${fechaCorta(desde).replace(/\//g, "-")} a ${fechaCorta(hasta).replace(/\//g, "-")}`,
  };
}

/**
 * Los gráficos que lleva el Doc, en el orden en que van. Son los cinco del
 * informe en papel; el sexto de la planilla (gramos de explosivo por tonelada)
 * no está en ese informe.
 */
export const GRAFICOS_DEL_INFORME = ["ton-por-metro", "toneladas", "costo-total", "composicion", "usd-por-ton"] as const;
