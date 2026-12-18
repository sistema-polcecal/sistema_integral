/**
 * Resolver, contra Odoo, los ids que hacen falta para crear una orden.
 *
 * Nada de esto va fijo en el código, y no es purismo: los ids son de **esta**
 * base de Odoo. El grupo tiene producción y staging, la base de producción lleva
 * el id del build en el nombre, y un restore desde otra instancia cambiaría todo.
 * Un `4` escrito en el código sería un impuesto correcto hoy y una contabilidad
 * equivocada mañana, sin que nada avise.
 *
 * Todo se busca por **nombre exacto**, nunca aproximado. Si no está o hay más de
 * uno, se informa y no se crea la orden. Elegir "el que se le parece" es el error
 * que no se nota nunca.
 */

import { buscarLeer, idDeRelacion } from "./client";
import type { CompradorDeLaOrden } from "./ordenDeCompra";

/**
 * El producto genérico de las líneas.
 *
 * `purchase.order.line` exige `product_id` por una restricción SQL del modelo,
 * aunque `fields_get` diga que no. La descripción del requerimiento va en el
 * `name` de la línea —que es lo que se ve e imprime—; el producto sólo aporta
 * cuenta y unidad. El grupo ya tenía este creado, sin empresa, o sea compartido.
 */
const NOMBRE_PRODUCTO_GENERICO = "ART. VARIOS";

/**
 * El producto de la línea de flete.
 *
 * Antes también era `ART. VARIOS`. El grupo ya tiene uno hecho —`FLETE`—, así
 * que la línea del envío deja de mezclarse con el resto del gasto. No hay nada
 * que decidir acá: es determinístico, a diferencia del producto del ítem.
 */
const NOMBRE_PRODUCTO_FLETE = "FLETE";

/**
 * El impuesto de las líneas.
 *
 * Es el que usan: 343 de las últimas 400 líneas de orden. Pertenece a una
 * empresa —id 4 en Polcecal, 73 en Polysan—, así que se busca uno por empresa.
 * Las excepciones (0%, exento, no gravado) las corrige contabilidad en el
 * borrador.
 */
const NOMBRE_IMPUESTO = "IVA Compras 21%";

/**
 * El login del usuario de Odoo que figura como responsable de las órdenes: el
 * **«Buyer»** que imprime el papel.
 *
 * Va por variable de entorno y no por constante, que es la excepción a la
 * regla de arriba y tiene dos motivos. Uno: es una **persona**, y el encargado
 * de compras cambia; pedir un despliegue para cambiar un nombre es la palanca
 * equivocada. Dos: es lo único acá que puede no existir en la base contra la
 * que se está probando — el usuario puede estar en el Odoo de verdad y no en
 * la copia de prueba— y así cada entorno pone el suyo o no pone ninguno.
 *
 * Se busca por `login` y nunca por nombre: el login es único por construcción,
 * mientras que dos personas pueden llamarse igual y un nombre se escribe de
 * varias formas —con tilde y sin tilde, el apellido adelante o atrás—. Elegir
 * "el que se le parece" acá sería ponerle a la compra el nombre de otro.
 *
 * Sin la variable, la orden no manda `user_id` y Odoo le pone la cuenta de
 * integración, que es como salió siempre.
 */
const VARIABLE_DEL_COMPRADOR = "ODOO_COMPRADOR_LOGIN";

export interface DatosDeEmpresaOdoo {
  pickingTypeId: number;
  impuestoId: number;
}

export interface ContextoResuelto {
  monedas: Record<string, number>;
  productoGenericoId: number;
  uomId: number;
  /**
   * El producto de flete. `null` si no está en el catálogo: ahí la línea usa
   * el genérico, como antes, en vez de no poder crear la orden por un producto
   * de más.
   */
  fleteId: number | null;
  /** Por id de `res.company`. */
  porEmpresa: Record<number, DatosDeEmpresaOdoo>;
  /**
   * El responsable de la orden. `null` si no se configuró ninguno; con el id
   * en null, si se configuró uno que esta base no tiene.
   */
  comprador: CompradorDeLaOrden | null;
}

export type ResultadoDeContexto =
  | { ok: true; contexto: ContextoResuelto }
  | { ok: false; problemas: string[] };

export async function resolverContextoDeOdoo(
  companyIds: number[]
): Promise<ResultadoDeContexto> {
  const problemas: string[] = [];

  const loginDelComprador = process.env[VARIABLE_DEL_COMPRADOR]?.trim() || null;

  const [monedasCrudas, productos, flete, pickings, impuestos, compradores] = await Promise.all([
    buscarLeer<{ id: number; name: string }>(
      "res.currency",
      [["name", "in", ["ARS", "USD"]]],
      ["name"],
      { limite: 10, contexto: { active_test: false } }
    ),
    buscarLeer<{ id: number; name: string; uom_po_id: unknown }>(
      "product.product",
      [
        ["name", "=", NOMBRE_PRODUCTO_GENERICO],
        ["purchase_ok", "=", true],
      ],
      ["name", "uom_po_id"],
      { limite: 5 }
    ),
    buscarLeer<{ id: number; name: string }>(
      "product.product",
      [
        ["name", "=", NOMBRE_PRODUCTO_FLETE],
        ["purchase_ok", "=", true],
      ],
      ["name"],
      { limite: 5 }
    ),
    buscarLeer<{ id: number; company_id: unknown }>(
      "stock.picking.type",
      [
        ["code", "=", "incoming"],
        ["company_id", "in", companyIds],
      ],
      ["name", "company_id"],
      { limite: 20, orden: "id asc" }
    ),
    buscarLeer<{ id: number; company_id: unknown }>(
      "account.tax",
      [
        ["name", "=", NOMBRE_IMPUESTO],
        ["type_tax_use", "=", "purchase"],
        ["company_id", "in", companyIds],
      ],
      ["name", "company_id"],
      { limite: 20, orden: "id asc" }
    ),
    /*
     * El usuario del «Buyer». `active_test: false` a propósito: si alguien lo
     * archivó, es mejor encontrarlo y que la orden lo siga nombrando que
     * degradar en silencio a la cuenta de integración. Un usuario archivado
     * sigue imprimiéndose bien, porque el informe sólo lee su nombre.
     */
    loginDelComprador
      ? buscarLeer<{ id: number; login: string }>(
          "res.users",
          [["login", "=", loginDelComprador]],
          ["login"],
          { limite: 5, contexto: { active_test: false } }
        )
      : Promise.resolve([]),
  ]);

  const monedas: Record<string, number> = {};
  for (const m of monedasCrudas) monedas[m.name] = m.id;
  if (!monedas.ARS) problemas.push("Odoo no tiene la moneda ARS activa.");

  if (productos.length !== 1) {
    problemas.push(
      `Se esperaba un solo producto llamado "${NOMBRE_PRODUCTO_GENERICO}" y hay ${productos.length}. ` +
        `Las líneas de la orden lo necesitan: sin eso Odoo rechaza la orden entera.`
    );
  }
  const uomId = productos.length === 1 ? idDeRelacion(productos[0].uom_po_id) : null;
  if (productos.length === 1 && uomId === null) {
    problemas.push(`El producto "${NOMBRE_PRODUCTO_GENERICO}" no tiene unidad de compra.`);
  }

  /*
   * A diferencia del genérico, que la línea sí necesita para existir, que
   * falte el producto de flete no bloquea la orden: degrada al genérico, que
   * es lo que pasaba antes de esta tarea. Fallar la orden entera por un
   * producto de más sería peor que lo que hay hoy.
   */
  const fleteId = flete.length === 1 ? flete[0].id : null;

  /*
   * Se toma el primero por id de cada empresa. Hoy hay uno solo por empresa —los
   * 2.295 pedidos existentes usan el 1 en Polcecal y el 8 en Polysan—, pero si
   * mañana hay dos depósitos, esto elige el más viejo en vez de fallar. Es
   * preferible: una orden en el depósito equivocado se corrige, una orden que no
   * se creó frena la compra.
   */
  const porEmpresa: Record<number, DatosDeEmpresaOdoo> = {};
  for (const companyId of companyIds) {
    const picking = pickings.find((p) => idDeRelacion(p.company_id) === companyId);
    const impuesto = impuestos.find((t) => idDeRelacion(t.company_id) === companyId);

    if (!picking) {
      problemas.push(`La empresa ${companyId} de Odoo no tiene un tipo de operación de recepción.`);
    }
    if (!impuesto) {
      problemas.push(
        `La empresa ${companyId} de Odoo no tiene un impuesto "${NOMBRE_IMPUESTO}" de compras. ` +
          `Sin impuesto, la factura que se genere desde la orden saldría sin IVA.`
      );
    }
    if (picking && impuesto) {
      porEmpresa[companyId] = { pickingTypeId: picking.id, impuestoId: impuesto.id };
    }
  }

  /*
   * Que el comprador no resuelva **no** bloquea la orden, igual que el flete:
   * la orden sin `user_id` es exactamente la que se creó hasta el 01/12/2026.
   * Lo que sí hace es viajar con el id en null, para que `armarOrdenes` lo
   * diga en pantalla en vez de que el papel vuelva a decir «Compras» sin que
   * nadie sepa por qué. Dos coincidencias es lo mismo que ninguna: un login es
   * único en Odoo, así que si hay dos algo está mal y no se elige uno.
   */
  const comprador: CompradorDeLaOrden | null = loginDelComprador
    ? { login: loginDelComprador, id: compradores.length === 1 ? compradores[0].id : null }
    : null;

  if (problemas.length) return { ok: false, problemas };

  return {
    ok: true,
    contexto: {
      monedas,
      productoGenericoId: productos[0].id,
      uomId: uomId!,
      fleteId,
      porEmpresa,
      comprador,
    },
  };
}

// ── El contexto de las facturas de proveedor ─────────────────

export interface DatosDeEmpresaParaFacturas {
  diarioId: number;
  /** El IVA 21% de compras de esa empresa. `null` si no lo tiene configurado. */
  impuestoId: number | null;
}

export interface ContextoDeFacturas {
  monedas: Record<string, number>;
  porEmpresa: Record<number, DatosDeEmpresaParaFacturas>;
  /**
   * `voucher.type` por código de ARCA — el mismo número que trae el QR.
   *
   * Es el puente entre el comprobante de papel y Odoo, y no hace falta mapear
   * nada a mano: la localización del grupo guarda el código de ARCA en
   * `voucher.type.code`, con los 88 tipos de la tabla oficial cargados.
   */
  tiposPorCodigo: Record<number, number>;
}

export type ResultadoDeContextoDeFacturas =
  | { ok: true; contexto: ContextoDeFacturas }
  | { ok: false; problemas: string[] };

/**
 * Los ids que necesita un borrador de factura de proveedor.
 *
 * Es el gemelo de `resolverContextoDeOdoo` para el otro lado del circuito, y por
 * los mismos motivos: nada va fijo en el código, todo se busca por nombre exacto
 * y si falta se informa en vez de elegir algo parecido.
 *
 * Dos diferencias con el de las órdenes de compra, y las dos salen de haberlo
 * medido contra la instancia real:
 *
 * - **No hace falta producto.** `account.move.line` no tiene la restricción SQL
 *   que obliga a `product_id` en `purchase.order.line`: la línea se crea con
 *   nombre y precio, y Odoo resuelve la cuenta de gasto por el proveedor.
 * - **El diario sí hace falta y es por empresa**: el `BILL` de Polcecal es el 11
 *   y el de Polysan el 23. Dejarlo implícito haría que la factura caiga en el
 *   diario de la empresa por defecto del usuario bot.
 * - **Y hace falta el tipo de comprobante**, que no es por empresa: la
 *   localización propia del grupo no deja postear una factura de proveedor sin
 *   él. Se busca por `code`, que es el número de ARCA que trae el QR.
 */
export async function resolverContextoDeFacturas(
  companyIds: number[],
  codigosDeComprobante: number[] = []
): Promise<ResultadoDeContextoDeFacturas> {
  const problemas: string[] = [];

  const [monedasCrudas, diarios, impuestos, tipos] = await Promise.all([
    buscarLeer<{ id: number; name: string }>(
      "res.currency",
      [["name", "in", ["ARS", "USD"]]],
      ["name"],
      { limite: 10, contexto: { active_test: false } }
    ),
    buscarLeer<{ id: number; company_id: unknown }>(
      "account.journal",
      [
        ["type", "=", "purchase"],
        ["company_id", "in", companyIds],
      ],
      ["name", "company_id"],
      { limite: 20, orden: "id asc" }
    ),
    buscarLeer<{ id: number; company_id: unknown }>(
      "account.tax",
      [
        ["name", "=", NOMBRE_IMPUESTO],
        ["type_tax_use", "=", "purchase"],
        ["company_id", "in", companyIds],
      ],
      ["name", "company_id"],
      { limite: 20, orden: "id asc" }
    ),
    /*
     * `active_test: false` porque de los 88 tipos de comprobante sólo están
     * activos los que el grupo emite; los que **recibe** de un proveedor pueden
     * estar archivados, y un tipo archivado sigue siendo el tipo correcto.
     */
    codigosDeComprobante.length
      ? buscarLeer<{ id: number; code: number }>(
          "voucher.type",
          [["code", "in", codigosDeComprobante]],
          ["code"],
          { limite: 100, orden: "id asc", contexto: { active_test: false } }
        )
      : Promise.resolve([]),
  ]);

  const monedas: Record<string, number> = {};
  for (const m of monedasCrudas) monedas[m.name] = m.id;
  if (!monedas.ARS) problemas.push("Odoo no tiene la moneda ARS activa.");

  const tiposPorCodigo: Record<number, number> = {};
  // El primero por id: si hubiera dos con el mismo código, el original.
  for (const t of tipos) if (!(t.code in tiposPorCodigo)) tiposPorCodigo[Number(t.code)] = t.id;

  const porEmpresa: Record<number, DatosDeEmpresaParaFacturas> = {};
  for (const companyId of companyIds) {
    const diario = diarios.find((d) => idDeRelacion(d.company_id) === companyId);
    const impuesto = impuestos.find((t) => idDeRelacion(t.company_id) === companyId);

    if (!diario) {
      problemas.push(
        `La empresa ${companyId} de Odoo no tiene un diario de compras donde poner la factura.`
      );
      continue;
    }
    /*
     * Que falte el impuesto no frena nada: una factura C no lo lleva, y una A
     * sin impuesto es un borrador al que contabilidad le agrega el IVA, que es
     * mejor que no tener el borrador. Se informa arriba, en el push.
     */
    porEmpresa[companyId] = { diarioId: diario.id, impuestoId: impuesto?.id ?? null };
  }

  if (problemas.length) return { ok: false, problemas };

  return { ok: true, contexto: { monedas, porEmpresa, tiposPorCodigo } };
}
