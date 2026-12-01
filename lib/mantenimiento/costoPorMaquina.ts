/**
 * Cuánto costó mantener cada máquina, mes por mes, según la contabilidad.
 *
 * El costo comprado sale de Odoo y no del SdG, y la razón está medida: de los
 * tres caminos propios que el sistema tiene para llegar de un gasto a una
 * máquina, Compras llega al **9,5 %** de los requerimientos, Inventario al
 * 19,6 % de las salidas y la vía OT → repuestos → salida no existe (42 filas,
 * ninguna con `articulo_id`). En Odoo, el **99,4 %** de las líneas de factura de
 * proveedor lleva cuenta analítica, los planes analíticos **son** los sectores
 * y las analíticas de adentro **son** las máquinas.
 *
 * ## Por qué hay un bloque de conciliación y no es un adorno
 *
 * Medido el 01/12/2026 sobre doce meses: de los $2.732,3 M facturados en estas
 * seis cuentas, sólo **$416,4 M (15 %)** cae en la analítica de una máquina. El
 * resto está imputado a un sector —`PAÑOL`, `TALLER ELÉCTRICO`, `GRAL FILLER
 * 1`— o a nada. Sin decir eso, quien conozca el total de Combustibles mira la
 * pantalla y concluye que miente.
 *
 * ## Dos columnas que van a verse raras, y están bien
 *
 * **Fletes y Acarreos es una columna de ceros**: $1.833,1 M facturados y
 * $7,0 M imputados a una máquina (0 %), porque es flete de producto y no de
 * máquina. Está entre las seis porque el usuario la eligió.
 *
 * **Combustible va a parecer bajo**: se imputa al sector y no al equipo en el
 * 83 % de los casos. Eso no se arregla desde el SdG; se arregla imputando
 * distinto en Odoo.
 *
 * ## La grilla tiene muchos huecos y eso es el dato
 *
 * Medido: **116 máquinas** con gasto en doce meses y **396 de 1.508 celdas con
 * plata (26 %)**, con **68 de las 116 apareciendo en uno o dos meses**. Una
 * máquina que no aparece un mes no es un error de lectura: es una máquina a la
 * que ese mes no se le compró nada.
 */

import {
  repartirEntreMaquinas,
  loQueNoEsDeMaquina,
  montoConSigno,
  type LineaImputable,
} from "@/lib/odoo/repartoAnalitico";

export interface CuentaDeMantenimiento {
  codigo: string;
  nombre: string;
}

/**
 * Las cuentas que cuentan como «mantener la máquina», elegidas por el usuario
 * el 01/12/2026 y en el orden en que se muestran: Repuestos primero, que es
 * el 72 % de lo imputado a máquinas y lo que se pidió discriminar.
 *
 * Es una constante y no una tabla: una tabla sería una migración, y acá las
 * migraciones las aplica una persona a mano, lo que convertiría un cambio de
 * una línea en una entrega bloqueada.
 *
 * Las seis existen en **las dos empresas con el mismo código** —comprobado,
 * porque una que existiera en una sola desaparecería de la pantalla sin un solo
 * error— y las doce pasan el filtro de `leerCuentasContables()`: son
 * `account_type = "expense"` y ninguna está `deprecated`.
 */
export const CUENTAS_DE_MANTENIMIENTO: CuentaDeMantenimiento[] = [
  { codigo: "5.2.1.01.220", nombre: "Repuestos" },
  { codigo: "601608000000", nombre: "Mantenimiento y reparaciones" },
  { codigo: "601401000000", nombre: "Combustibles y lubricantes" },
  { codigo: "114001000000", nombre: "Materiales e insumos" },
  { codigo: "606010100000", nombre: "Herramientas" },
  { codigo: "5.1.1.01.011", nombre: "Fletes y Acarreos" },
];

export interface LineaConCuentaYFecha extends LineaImputable {
  codigoDeCuenta: string;
  /** La fecha contable, `"2026-10-14"`. Nunca la del comprobante. */
  fecha: string;
}

export interface FilaDeCosto {
  codigoDeEquipo: string;
  nombreDelEquipo: string;
  /** `"2026-10"` → monto. Todos los meses del período, los vacíos en 0. */
  porMes: Record<string, number>;
  /** Código de cuenta → monto. Todas las seis, las vacías en 0. */
  porCuenta: Record<string, number>;
  total: number;
}

export interface Conciliacion {
  facturado: number;
  aMaquina: number;
  aOtraAnalitica: number;
  sinAnalitica: number;
}

export interface Grilla {
  meses: string[];
  /** Ordenadas por total descendente. Sólo las máquinas con algo en el período. */
  filas: FilaDeCosto[];
  conciliacion: Conciliacion;
}

/** `"2026-10-14"` → `"2026-10"`. */
function mesDe(fecha: string): string {
  return String(fecha).slice(0, 7);
}

/**
 * Los meses calendario que toca el período, de punta a punta.
 *
 * Se arma a partir de los dos extremos y no de las líneas que hay: un mes sin
 * ninguna factura es una columna en cero, no una columna que falta.
 */
export function mesesDelPeriodo(desde: string, hasta: string): string[] {
  const meses: string[] = [];
  const primero = mesDe(desde);
  const ultimo = mesDe(hasta);

  let anio = Number(primero.slice(0, 4));
  let mes = Number(primero.slice(5, 7));

  for (let guarda = 0; guarda < 1200; guarda++) {
    const actual = `${anio}-${String(mes).padStart(2, "0")}`;
    meses.push(actual);
    if (actual === ultimo) break;
    mes += 1;
    if (mes > 12) {
      mes = 1;
      anio += 1;
    }
  }

  return meses;
}

/**
 * Lo facturado a **una** máquina, agrupado por año.
 *
 * Es lo que la ficha de un equipo necesita, que no es la grilla: ahí el corte
 * es el año y no el mes, porque las otras dos patas del costo —terceros y mano
 * de obra— se llevan así desde antes.
 */
export function materialesPorAnioDe(
  lineas: LineaConCuentaYFecha[],
  codigoPorAnalyticId: Map<number, string>,
  codigoDeEquipo: string
): Record<string, number> {
  const porAnio: Record<string, number> = {};

  for (const linea of lineas) {
    for (const { codigo, monto } of repartirEntreMaquinas(linea, codigoPorAnalyticId)) {
      if (codigo !== codigoDeEquipo) continue;
      const anio = String(linea.fecha).slice(0, 4);
      porAnio[anio] = (porAnio[anio] ?? 0) + monto;
    }
  }

  return porAnio;
}

/**
 * Lo facturado a **una** máquina, agrupado por cuenta contable.
 *
 * Es el desglose que se pidió con todas las letras —«discriminando repuestos,
 * podés usar la cuenta contable para diferenciar»— y que la grilla ya tenía por
 * fila. La ficha del equipo lo mostraba como un solo «Materiales», así que
 * desde ahí no se podía saber cuánto de ese número era combustible.
 *
 * Una cuenta sin nada **no** aparece: una fila en cero y una cuenta que no
 * participa se leen distinto, y acá la que no participa es lo normal —las seis
 * juntas sólo aparecen en las máquinas grandes—.
 */
export function materialesPorCuentaDe(
  lineas: LineaConCuentaYFecha[],
  codigoPorAnalyticId: Map<number, string>,
  codigoDeEquipo: string
): Record<string, number> {
  const porCuenta: Record<string, number> = {};

  for (const linea of lineas) {
    for (const { codigo, monto } of repartirEntreMaquinas(linea, codigoPorAnalyticId)) {
      if (codigo !== codigoDeEquipo) continue;
      porCuenta[linea.codigoDeCuenta] = (porCuenta[linea.codigoDeCuenta] ?? 0) + monto;
    }
  }

  return porCuenta;
}

export function armarGrilla(
  lineas: LineaConCuentaYFecha[],
  codigoPorAnalyticId: Map<number, string>,
  nombrePorCodigo: Map<string, string>,
  meses: string[]
): Grilla {
  const delPeriodo = new Set(meses);
  const filas = new Map<string, FilaDeCosto>();
  const conciliacion: Conciliacion = {
    facturado: 0,
    aMaquina: 0,
    aOtraAnalitica: 0,
    sinAnalitica: 0,
  };

  const filaDe = (codigo: string): FilaDeCosto => {
    const yaEsta = filas.get(codigo);
    if (yaEsta) return yaEsta;
    const nueva: FilaDeCosto = {
      codigoDeEquipo: codigo,
      nombreDelEquipo: nombrePorCodigo.get(codigo) ?? codigo,
      porMes: Object.fromEntries(meses.map((m) => [m, 0])),
      porCuenta: Object.fromEntries(CUENTAS_DE_MANTENIMIENTO.map((c) => [c.codigo, 0])),
      total: 0,
    };
    filas.set(codigo, nueva);
    return nueva;
  };

  for (const linea of lineas) {
    const mes = mesDe(linea.fecha);
    // Una línea de otro mes no entra ni en la grilla ni en la conciliación: la
    // conciliación tiene que cerrar contra lo que la pantalla muestra.
    if (!delPeriodo.has(mes)) continue;

    conciliacion.facturado += montoConSigno(linea);

    const { aOtraAnalitica, sinAnalitica } = loQueNoEsDeMaquina(linea, codigoPorAnalyticId);
    conciliacion.aOtraAnalitica += aOtraAnalitica;
    conciliacion.sinAnalitica += sinAnalitica;

    for (const { codigo, monto } of repartirEntreMaquinas(linea, codigoPorAnalyticId)) {
      const fila = filaDe(codigo);
      fila.porMes[mes] += monto;
      if (linea.codigoDeCuenta in fila.porCuenta) {
        fila.porCuenta[linea.codigoDeCuenta] += monto;
      }
      fila.total += monto;
      conciliacion.aMaquina += monto;
    }
  }

  return {
    meses,
    filas: [...filas.values()].sort((a, b) => b.total - a.total),
    conciliacion,
  };
}
