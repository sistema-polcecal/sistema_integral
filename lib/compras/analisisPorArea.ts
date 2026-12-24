/**
 * La sección 3 del informe: el análisis de cada área por separado.
 *
 * Existe porque el informe que se venía armando a mano **no tiene una tabla de
 * áreas: tiene un capítulo por área**, y cada uno repite la misma ficha —cuántos
 * RI y en qué estado, cuántos denegados, cuánto se gastó contra el mes
 * anterior, qué empresa gastó más— seguida de los sectores y del Pareto de
 * proveedores **de esa área**. Un listado plano no lo reemplaza: lo que se lee
 * ahí es el área contra sí misma, no contra las otras.
 *
 * Todo sale de los mismos `RiParaInforme` que ya se leyeron para el mes, así
 * que esto no agrega una sola consulta.
 */

import type { EstadoCompra } from "@/lib/compras/types";
import { agrupadoPor, type FilaAgrupada, type RiParaInforme } from "@/lib/compras/informeMensual";

/**
 * Los seis rótulos de la frase «63 RI gestionados (39 pedidos + 1 aprobados +
 * 2 en proceso + 21 para comprar + 0 a definir + 0 stand by)».
 *
 * Son las palabras del informe a mano y no los nombres de los estados: quien
 * lo lee no sabe qué es `EN_COMPARATIVA`. Dos cosas que no se deducen leyendo
 * la lista:
 *
 * - **`RECIBIDO` va con «pedidos».** Un recibido es un pedido que además
 *   llegó. En noviembre de 2026 no hubo ninguno —por eso el informe a mano
 *   pudo escribir seis rótulos y que la suma cerrara igual—, pero el mes que
 *   haya uno, dejarlo afuera pone un paréntesis que no suma su propio total al
 *   lado del total, a la vista de cualquiera.
 * - **`DENEGADO` no está, y es el único que falta.** No cuenta como
 *   gestionado, igual que en `resumenDelMes()`; va en su propio renglón de la
 *   ficha. Hay un test que recorre los ocho estados y comprueba las dos cosas:
 *   que los seis rótulos cubran los otros siete y que ninguno esté en dos.
 */
export const ROTULOS_DE_ESTADO: { rotulo: string; estados: EstadoCompra[] }[] = [
  { rotulo: "pedidos", estados: ["PEDIDO", "RECIBIDO"] },
  { rotulo: "aprobados", estados: ["APROBADO"] },
  { rotulo: "en proceso", estados: ["EN_COMPARATIVA"] },
  { rotulo: "para comprar", estados: ["PARA_COMPRAR"] },
  { rotulo: "a definir", estados: ["SIN_INICIAR"] },
  { rotulo: "stand by", estados: ["EN_ESPERA"] },
];

/** Cuántos RI hay bajo cada rótulo. Los ceros quedan: el informe los escribe. */
export function desgloseDeEstados(ris: RiParaInforme[]): { rotulo: string; cantidad: number }[] {
  return ROTULOS_DE_ESTADO.map(({ rotulo, estados }) => ({
    rotulo,
    cantidad: ris.filter((r) => estados.includes(r.estado_compra)).length,
  }));
}

/**
 * Qué parte del gasto del mes tiene que tener un área para llevarse un
 * capítulo propio en vez de una fila en «áreas de bajo volumen».
 *
 * **Es por gasto y no por cantidad de RI**, y eso no es arbitrario: en
 * noviembre de 2026 Taller vial se analizó con 6 RI mientras «Otras» quedó en
 * la tabla chica con 15, porque lo que hace interesante a un área en un
 * informe de compras es lo que gastó. Con este 5% las áreas analizadas de ese
 * mes dan exactamente las cuatro del informe a mano —Mantenimiento 9,2 M,
 * Almacén 5,4 M, Taller vial 8,3 M y Laboratorio 37,0 M sobre un total de
 * 62,2 M, contra «Otras» con 2,2 M—, que es el control de que el corte está
 * donde lo ponía una persona.
 *
 * Si un mes ninguna área llega, no hay capítulos y todas caen en la tabla
 * chica. Es cierto y se lee bien; inventar un mínimo de áreas analizadas sería
 * decir que un mes repartido fue un mes concentrado.
 */
export const UMBRAL_DE_ANALISIS = 0.05;

/** Un área con su capítulo completo. */
export interface AnalisisDeArea {
  nombre: string;
  ri_gestionados: number;
  ri_denegados: number;
  desglose: { rotulo: string; cantidad: number }[];
  pendientes_de_cierre: number;
  /** Sobre los gestionados del área. Null si no hay ninguno: 0 de 0 no es 0%. */
  pendientes_porcentaje: number | null;
  gasto: number;
  gasto_anterior: number;
  /** Null cuando el área no gastó nada el mes anterior: no hay contra qué. */
  variacion: number | null;
  empresa_mayor: { nombre: string; gasto: number } | null;
  sectores: FilaAgrupada[];
  pareto: FilaAgrupada[];
}

/** Un área que no da para capítulo: sólo su renglón. */
export interface AreaDeBajoVolumen {
  nombre: string;
  ri: number;
  gasto: number;
}

export interface AreasDelInforme {
  analizadas: AnalisisDeArea[];
  de_bajo_volumen: AreaDeBajoVolumen[];
}

/**
 * Un RI sin área no se tira: cae acá y se ve.
 *
 * Tirarlo haría que la suma de las áreas no diera el gasto del mes, que es la
 * primera comprobación que hace cualquiera que lea el informe — y la haría
 * fallar sin dejar rastro de por qué.
 */
const SIN_AREA = "Sin área";

const num = (v: number | null) => v ?? 0;
const PENDIENTE_DE_CIERRE: EstadoCompra[] = ["EN_COMPARATIVA", "APROBADO", "PARA_COMPRAR"];

function gastoDe(ris: RiParaInforme[]): number {
  return ris.filter((r) => r.estado_compra !== "DENEGADO").reduce((s, r) => s + num(r.costo_iva), 0);
}

function porArea(ris: RiParaInforme[]): Map<string, RiParaInforme[]> {
  const m = new Map<string, RiParaInforme[]>();
  for (const r of ris) {
    const k = r.area ?? SIN_AREA;
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return m;
}

/**
 * `ris` son los del mes y `risAnteriores` los del mes anterior, los dos ya
 * recortados por área si quien mira tiene el módulo limitado — ver
 * `informeDelMes`, que es quien los lee con el mismo filtro para los dos.
 */
export function analisisPorArea(
  ris: RiParaInforme[],
  risAnteriores: RiParaInforme[]
): AreasDelInforme {
  const total = gastoDe(ris);
  const antes = porArea(risAnteriores);

  const entradas = [...porArea(ris)].map(([nombre, suyos]) => {
    const gestionados = suyos.filter((r) => r.estado_compra !== "DENEGADO");
    const gasto = gastoDe(suyos);
    const gasto_anterior = gastoDe(antes.get(nombre) ?? []);
    const pendientes = gestionados.filter((r) =>
      PENDIENTE_DE_CIERRE.includes(r.estado_compra)
    ).length;

    // La empresa que más gastó en el área. **«Ambas» es una categoría y no un
    // reparto**: así lo escribe el informe a mano —«Empresa con mayor gasto:
    // Ambas $4.231.466» en Almacén—, y repartir mitad y mitad como hace
    // `porEmpresa()` para la tabla del resumen daría acá un ganador que no
    // existe, porque el gasto compartido se iría entero a las dos.
    const porEmpresa = new Map<string, number>();
    for (const r of gestionados) {
      const k = r.paga_ambas ? "Ambas" : (r.empresa ?? "Sin empresa");
      porEmpresa.set(k, (porEmpresa.get(k) ?? 0) + num(r.costo_iva));
    }
    const mayor = [...porEmpresa].sort((a, b) => b[1] - a[1])[0];

    const analisis: AnalisisDeArea = {
      nombre,
      ri_gestionados: gestionados.length,
      ri_denegados: suyos.length - gestionados.length,
      desglose: desgloseDeEstados(suyos),
      pendientes_de_cierre: pendientes,
      pendientes_porcentaje: gestionados.length ? (pendientes / gestionados.length) * 100 : null,
      gasto,
      gasto_anterior,
      variacion: gasto_anterior ? ((gasto - gasto_anterior) / gasto_anterior) * 100 : null,
      empresa_mayor: mayor ? { nombre: mayor[0], gasto: mayor[1] } : null,
      // El denominador de los dos es el gasto DEL ÁREA y no el del mes —sale
      // solo, porque `agrupadoPor` lo calcula con las filas que recibe—: contra
      // el del mes, el Pareto de un área chica no llegaría nunca al 80% y su
      // propio título dejaría de poder leerse.
      //
      // Las dos claves repiten las reglas que el informe ya tomó para sus
      // tablas del resumen, y repetirlas es el punto: un sector vacío se
      // nombra para que la suma cierre, y un RI sin proveedor no arma fila
      // porque es uno que todavía no se compró.
      sectores: agrupadoPor(suyos, (r) => (r.ubicacion?.trim() ? r.ubicacion.trim() : "Sin sector")),
      pareto: agrupadoPor(suyos, (r) => (r.proveedor?.trim() ? r.proveedor.trim() : null)),
    };
    return analisis;
  });

  entradas.sort((a, b) => b.gasto - a.gasto);
  const corte = total * UMBRAL_DE_ANALISIS;

  return {
    analizadas: entradas.filter((a) => a.gasto > corte),
    de_bajo_volumen: entradas
      .filter((a) => a.gasto <= corte)
      .map((a) => ({ nombre: a.nombre, ri: a.ri_gestionados, gasto: a.gasto })),
  };
}
