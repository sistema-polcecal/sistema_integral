import { describe, it, expect } from "vitest";
import { dominioDeFacturasDeOdoo, contarFacturasDeOdoo } from "./facturasDelMes";

/**
 * Lo que se protege acá es **qué se le pregunta a Odoo**, que es donde está el
 * error que no se ve: el conteo sale igual de redondo con el campo equivocado.
 *
 * Medido en Odoo el 22/12/2026 sobre noviembre: por `date` —la fecha contable,
 * que es la que usa el usuario en «Proveedores → Facturas»— hay 245 posteadas,
 * y por `invoice_date` hay 239. Seis de diferencia, y las dos cifras parecen
 * igual de ciertas en la pantalla.
 */
describe("el dominio de las facturas de Odoo", () => {
  const dom = dominioDeFacturasDeOdoo("2026-11");
  const condicion = (campo: string) => dom.filter((c) => c[0] === campo);

  it("pregunta por la fecha contable y no por la de la factura", () => {
    expect(condicion("date")).toHaveLength(2);
    expect(condicion("invoice_date")).toHaveLength(0);
  });

  it("toma el mes entero: desde el 1 inclusive hasta el 1 del siguiente exclusive", () => {
    expect(condicion("date")).toEqual([
      ["date", ">=", "2026-11-01"],
      ["date", "<", "2026-12-01"],
    ]);
  });

  /**
   * Con `<=` el último día entraría dos veces: una factura del 30/11 contaría
   * en noviembre y una del 01/12 también, porque el borde de arriba de un mes
   * es el de abajo del siguiente.
   */
  it("el borde de arriba es exclusivo", () => {
    expect(dom.some((c) => c[1] === "<=")).toBe(false);
  });

  it("diciembre cierra contra enero del año que viene", () => {
    expect(dominioDeFacturasDeOdoo("2026-12")).toContainEqual(["date", "<", "2027-01-01"]);
  });

  /**
   * Sólo facturas de proveedor: es la vista que mira el usuario. Las notas de
   * crédito (`in_refund`) viven en otra pantalla de Odoo y en noviembre eran 5,
   * así que meterlas cambiaría el número sin que el informe lo diga.
   */
  it("son facturas de proveedor, no notas de credito", () => {
    expect(dom).toContainEqual(["move_type", "=", "in_invoice"]);
  });

  /**
   * Las canceladas no son trabajo hecho. Las de borrador sí entran, porque la
   * vista que mira el usuario las muestra: son facturas cargadas que
   * contabilidad todavía no cerró, y sacarlas daría un número menor que el que
   * él ve en pantalla.
   */
  it("deja afuera las canceladas y deja entrar los borradores", () => {
    expect(dom).toContainEqual(["state", "!=", "cancel"]);
    expect(dom.some((c) => c[0] === "state" && c[1] === "=")).toBe(false);
  });
});

/**
 * Y lo otro que se protege: que un Odoo caido no se vea igual que un mes sin
 * facturas. Es la misma leccion que el costo por equipo de Mantenimiento —«no
 * se pudo leer» no es lo mismo que cero— y acá importa mas todavía, porque el
 * numero se publica al lado del de Drive: un cero inventado se lee como «se
 * descargaron 240 facturas y no se cargo ninguna», que es una emergencia que
 * no paso.
 */
describe("cuando Odoo no contesta", () => {
  it("devuelve null y no cero", async () => {
    const n = await contarFacturasDeOdoo("2026-11", async () => {
      throw new Error("ECONNRESET");
    });
    expect(n).toBeNull();
  });

  it("y con Odoo sano devuelve lo que conto", async () => {
    const n = await contarFacturasDeOdoo("2026-11", async () => 249);
    expect(n).toBe(249);
  });

  it("le pasa a Odoo el dominio de la fecha contable", async () => {
    let visto: unknown;
    await contarFacturasDeOdoo("2026-11", async (_m, d) => {
      visto = d;
      return 0;
    });
    expect(visto).toEqual(dominioDeFacturasDeOdoo("2026-11"));
  });

  it("un mes de verdad vacio sigue siendo cero, no null", async () => {
    expect(await contarFacturasDeOdoo("2026-11", async () => 0)).toBe(0);
  });
});
