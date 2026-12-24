/**
 * Las cuentas del informe mensual de Compras.
 *
 * Todo lo de acá es **puro**: entran las filas del mes y salen los números del
 * informe. Leerlas de la base y dibujarlas es de otro lado, y es a propósito —
 * es lo único que se puede testear sin la base, y es donde están las
 * decisiones que alguien va a querer discutir dentro de seis meses.
 *
 * LAS DEFINICIONES SE COPIARON DE LAS FÓRMULAS, NO SE INVENTARON
 *
 * El informe lo arma hoy una persona con la planilla
 * `ANÁLISIS MENSUAL GESTIÓN DE COMPRAS` y después acomoda un documento. Los
 * cortes de acá salieron de leer esa planilla con `valueRenderOption=FORMULA`
 * —el mismo método con el que se reprodujo el informe de Trituración—, así que
 * dicen lo que la planilla dice y no lo que parecería razonable.
 *
 * LAS CUATRO DIFERENCIAS CON EL INFORME HECHO A MANO
 *
 * Alguien va a comparar el primer informe generado contra el PDF de noviembre
 * de 2026 y va a encontrar números distintos. Tres son errores de allá y la
 * cuarta es una decisión de acá:
 *
 * 1. La comparación dice «vs. Septiembre» y compara con octubre.
 * 2. Mantenimiento se cuenta `39+1+2+21` en la tabla 2.2 y `39+4+2+18` en el
 *    3.1 — el mismo mes leído en dos momentos distintos.
 * 3. Los «retiros por sector» de 3.2.3 son de octubre: esas dos pestañas
 *    quedaron acotadas del 1/10 al 1/11 mientras el resto mira noviembre.
 * 4. **Acá un pedido ya recibido sigue contando como gestionado.** La planilla
 *    no conoce `RECIBIDO` —lo escribe Despacho al cerrar la recepción, de este
 *    lado—, así que allá un pedido recibido figura como `PEDIDO`. Si lo
 *    excluyéramos, el mismo mes daría menos gestionados cada vez que alguien
 *    cierra una recepción vieja, y un informe emitido no puede empeorar solo.
 *
 * LO QUE NO SALE DE ACÁ, Y POR QUÉ
 *
 * El $/ton de carbonilla por proveedor (las entradas tienen `proveedor_id` en
 * null y no hay columna de precio), el $/u ponderado de envases (tampoco hay
 * precio) y el conteo de facturas (`facturas_proveedor` tiene cuatro filas en
 * toda la tabla). Esas tres se cargan a mano en la pantalla. El tiempo en
 * pañol queda directamente afuera: sale de `fecha_aplicacion`, que está en
 * null en los 2.511 RI de la base.
 */
import type { EstadoCompra, EstadoAprobacion } from "@/lib/compras/types";

/** Un RI del mes, con lo poco que el informe necesita de él. */
export interface RiParaInforme {
  nro_ri: number;
  fecha: string;
  estado_compra: EstadoCompra;
  estado_aprobacion: EstadoAprobacion;
  costo_iva: number | null;
  costo_envio: number | null;
  /** El área que lo pidió, tal como la nombra `compras_areas`. */
  area: string | null;
  /** Dónde se necesita: el sector de `compras_ubicaciones`. */
  ubicacion: string | null;
  empresa: string | null;
  paga_ambas: boolean;
  proveedor: string | null;
}

/**
 * Los que no cuentan como gestionados ni suman al gasto.
 *
 * Es uno solo y va como lista igual, porque la pregunta "¿qué queda afuera?"
 * tiene que tener una respuesta en un lugar en vez de estar repetida en cuatro
 * condiciones que se pueden separar.
 */
const NO_CUENTAN: EstadoCompra[] = ["DENEGADO"];

const cuenta = (r: RiParaInforme) => !NO_CUENTAN.includes(r.estado_compra);

/** Las tres etapas del medio: ni arrancado del todo ni cerrado. */
const PENDIENTE_DE_CIERRE: EstadoCompra[] = ["EN_COMPARATIVA", "APROBADO", "PARA_COMPRAR"];

const TODOS_LOS_ESTADOS: EstadoCompra[] = [
  "SIN_INICIAR", "EN_COMPARATIVA", "PARA_COMPRAR", "APROBADO",
  "PEDIDO", "RECIBIDO", "EN_ESPERA", "DENEGADO",
];

const num = (v: number | null) => v ?? 0;

export interface ResumenDelMes {
  ri_totales: number;
  ri_gestionados: number;
  /** Cuántos hay en cada estado, los ocho, incluso los que dan cero. */
  por_estado: Record<EstadoCompra, number>;
  pendientes_de_cierre: number;
  /** Entre 0 y 1, o null si no hubo ningún RI: 0 de 0 no es 0%. */
  tasa_de_aprobacion: number | null;
  gasto_total: number;
  gasto_envio: number;
}

export function resumenDelMes(ris: RiParaInforme[]): ResumenDelMes {
  const por_estado = Object.fromEntries(
    TODOS_LOS_ESTADOS.map((e) => [e, 0])
  ) as Record<EstadoCompra, number>;
  for (const r of ris) por_estado[r.estado_compra]++;

  const cuentan = ris.filter(cuenta);
  const aprobados = ris.filter((r) => r.estado_aprobacion === "APROBADA").length;

  return {
    ri_totales: ris.length,
    ri_gestionados: cuentan.length,
    por_estado,
    pendientes_de_cierre: ris.filter((r) => PENDIENTE_DE_CIERRE.includes(r.estado_compra)).length,
    tasa_de_aprobacion: ris.length ? aprobados / ris.length : null,
    gasto_total: cuentan.reduce((s, r) => s + num(r.costo_iva), 0),
    gasto_envio: cuentan.reduce((s, r) => s + num(r.costo_envio), 0),
  };
}

/** Una fila de cualquiera de las tablas de agrupación. */
export interface FilaAgrupada {
  nombre: string;
  ri: number;
  gasto: number;
  /** Qué parte del gasto del mes se llevó, en porciento. Null si no hubo gasto. */
  porcentaje: number | null;
  /** El mismo porcentaje sumado con los de arriba, para el Pareto. */
  acumulado: number | null;
}

/**
 * Agrupa por una clave, ordena por gasto y calcula el acumulado.
 *
 * El denominador es **el gasto de todo lo que entró**, no el de las filas que
 * se devuelven. Importa en el Pareto de proveedores, que corta en diez: con el
 * denominador de los diez, el último siempre daría 100% y el «80% del costo»
 * del título dejaría de poder leerse.
 */
export function agrupadoPor(
  ris: RiParaInforme[],
  clave: (r: RiParaInforme) => string | null
): FilaAgrupada[] {
  const cuentan = ris.filter(cuenta);
  const total = cuentan.reduce((s, r) => s + num(r.costo_iva), 0);

  const acum = new Map<string, { ri: number; gasto: number }>();
  for (const r of cuentan) {
    const k = clave(r);
    if (k === null) continue;
    const v = acum.get(k) ?? { ri: 0, gasto: 0 };
    v.ri++;
    v.gasto += num(r.costo_iva);
    acum.set(k, v);
  }

  let corrido = 0;
  return [...acum]
    .sort((a, b) => b[1].gasto - a[1].gasto || a[0].localeCompare(b[0], "es"))
    .map(([nombre, v]) => {
      corrido += v.gasto;
      return {
        nombre,
        ri: v.ri,
        gasto: v.gasto,
        porcentaje: total ? (v.gasto / total) * 100 : null,
        acumulado: total ? (corrido / total) * 100 : null,
      };
    });
}

/**
 * Lo vacío se nombra y no se descarta.
 *
 * Un RI sin área entró así desde la planilla, y es un dato sobre la carga.
 * Tirarlo haría que la suma de la tabla no diera el total del mes sin que nada
 * lo dijera, que es el error más difícil de ver en un informe.
 */
const oSinNada = (v: string | null, etiqueta: string) => (v && v.trim() ? v.trim() : etiqueta);

export const porArea = (ris: RiParaInforme[]) =>
  agrupadoPor(ris, (r) => oSinNada(r.area, "Sin área"));

export const porSector = (ris: RiParaInforme[]) =>
  agrupadoPor(ris, (r) => oSinNada(r.ubicacion, "Sin sector"));

/**
 * El Pareto de proveedores: los diez primeros por costo.
 *
 * Los RI sin proveedor **no** arman una fila: a diferencia del área, acá no
 * hay nada que informar —un RI sin proveedor es uno que todavía no se compró—
 * y una fila «Sin proveedor» arriba de todo taparía el ranking, que es lo
 * único que esta tabla viene a decir.
 */
export const paretoDeProveedores = (ris: RiParaInforme[]) =>
  agrupadoPor(ris, (r) => (r.proveedor && r.proveedor.trim() ? r.proveedor.trim() : null)).slice(0, 10);

/**
 * Cuántos proveedores juntan el 80% del gasto. **Null si ninguno llega.**
 *
 * El informe dice esto en prosa —«el 80% del costo se concentró en N
 * proveedores»— y el null no es una precaución teórica: en noviembre de 2026
 * el décimo proveedor llega a **77,3%** y ninguno al 80. Devolver 10 —los que
 * hay— se leería como «10 proveedores juntan el 80%», que es exactamente lo
 * contrario de lo que pasó: el gasto estuvo MÁS repartido, no menos. Null
 * obliga a quien escribe la prosa a decir la otra frase.
 *
 * Se cuenta sobre el Pareto ya ordenado y ya cortado en diez, que es lo que se
 * muestra: la pregunta es sobre esa tabla y no sobre el padrón entero.
 */
export function proveedoresHastaEl80(pareto: FilaAgrupada[]): number | null {
  const i = pareto.findIndex((f) => f.acumulado !== null && f.acumulado >= 80);
  return i >= 0 ? i + 1 : null;
}

/**
 * El gasto por empresa, con `paga_ambas` repartido mitad y mitad.
 *
 * `paga_ambas` no es una tercera empresa sino el mismo gasto partido entre las
 * dos, que es lo que hace la planilla hoy. Por eso la suma de las columnas da
 * el total del mes y no más.
 */
export function porEmpresa(ris: RiParaInforme[]): FilaAgrupada[] {
  const cuentan = ris.filter(cuenta);
  const total = cuentan.reduce((s, r) => s + num(r.costo_iva), 0);

  const acum = new Map<string, { ri: number; gasto: number }>();
  const sumar = (nombre: string, ri: number, gasto: number) => {
    const v = acum.get(nombre) ?? { ri: 0, gasto: 0 };
    v.ri += ri;
    v.gasto += gasto;
    acum.set(nombre, v);
  };

  for (const r of cuentan) {
    const gasto = num(r.costo_iva);
    if (r.paga_ambas) {
      // El RI se cuenta en las dos: son dos renglones de un informe, no dos
      // pedidos. La suma de la columna «RI» puede dar más que el total del mes
      // y eso es correcto.
      sumar("POLCECAL", 1, gasto / 2);
      sumar("POLYSAN", 1, gasto / 2);
    } else {
      sumar(oSinNada(r.empresa, "Sin empresa"), 1, gasto);
    }
  }

  let corrido = 0;
  return [...acum]
    .sort((a, b) => b[1].gasto - a[1].gasto || a[0].localeCompare(b[0], "es"))
    .map(([nombre, v]) => {
      corrido += v.gasto;
      return {
        nombre,
        ri: v.ri,
        gasto: v.gasto,
        porcentaje: total ? (v.gasto / total) * 100 : null,
        acumulado: total ? (corrido / total) * 100 : null,
      };
    });
}
