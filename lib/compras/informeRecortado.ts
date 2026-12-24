import type { InformeDelMes } from "./informeDelMes";

/**
 * El informe de quien tiene Compras limitado a secciones: sólo sus áreas.
 *
 * El filtro de verdad se aplica **en la consulta** —`informeDelMes()` recibe
 * las áreas y lee sólo los RI de ésas—, así que cuando esto corre, los
 * indicadores, el gasto y las variaciones ya están calculados sobre el
 * subconjunto. Lo que decide esta función es otra cosa: **qué secciones dejan
 * de poder decirse**.
 *
 * LO QUE SE SACA, Y POR QUÉ NO ES COSMÉTICO
 *
 * El Pareto de proveedores y el gasto por empresa se van porque sobre dos
 * áreas **dicen otra cosa que su título**: «los diez proveedores más grandes»
 * pasa a ser «los más grandes de lo mío» sin que el rótulo cambie, y quien lo
 * lee no tiene cómo notarlo. Un número que se ve igual y significa otra cosa
 * es peor que un número ausente — es la misma razón por la que
 * `proveedoresHastaEl80()` devuelve null en vez de «10». Por eso se va también
 * la frase del 80%: sin su tabla, no tiene de qué hablar.
 *
 * Carbonilla y envases se ponen en cero porque **no se filtran por área**: son
 * compras de Calidad y sus números son de toda la planta. Dejarlos sería meter
 * un dato sin recortar dentro de un informe recortado, y la carbonilla es el
 * renglón más grande del mes — 822,24 t en noviembre de 2026.
 *
 * Y LO QUE SE DEJA: el gasto por área y por sector, que son suyos, y el
 * resumen, que ya viene calculado sobre ellos. Esta función **no recalcula
 * nada**: no tiene los RI, así que tocar el resumen acá sería inventar.
 *
 * UNA CONSECUENCIA QUE HAY QUE SABER
 *
 * A un limitado **nunca se le sirve el informe congelado**, aunque el mes esté
 * emitido. El congelado se calculó sobre todas las áreas y desde su JSON no se
 * puede recortar: no tiene los RI de vuelta, así que el gasto total seguiría
 * siendo el de la empresa. Para él el informe se calcula siempre en vivo sobre
 * sus áreas, y la pantalla lo dice. Eso vive en `informeParaPantalla()`.
 */
export interface InformeRecortado extends InformeDelMes {
  /** Calculado sobre un subconjunto de áreas: no es el informe de la empresa. */
  recortado: true;
}

export function sinLoQueNoAplica(informe: InformeDelMes): InformeRecortado {
  return {
    ...informe,
    pareto_proveedores: [],
    proveedores_hasta_el_80: null,
    por_empresa: [],
    carbonilla: { toneladas: 0, camiones: 0, por_carbon: [] },
    envases: { unidades: 0, por_articulo: [] },
    // Tampoco se reparten por area: son dos conteos del mes entero, y dejarlos
    // meteria un dato sin recortar dentro de un informe recortado.
    facturas: { odoo: null, drive: null, arrastre: null },
    // Los capítulos por área sí se recortan solos —salen de los RI, que ya
    // vienen filtrados—, así que acá no se tocan: quien tiene dos áreas ve
    // los capítulos de esas dos y ninguno más.

    recortado: true,
  };
}
