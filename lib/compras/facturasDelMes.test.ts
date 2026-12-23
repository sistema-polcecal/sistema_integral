import { describe, it, expect } from "vitest";
import {
  dominioDeFacturasDeOdoo,
  dominioDeArrastre,
  contarFacturasDeOdoo,
  contrasteDeFacturas,
} from "./facturasDelMes";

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
 * El arrastre es el mismo mes contable, mirado por la otra fecha: las que se
 * imputaron a este mes pero cuyo papel es de antes.
 */
describe("el dominio del arrastre", () => {
  const dom = dominioDeArrastre("2026-11");

  it("es el del mes y ademas la fecha de papel anterior al mes", () => {
    for (const c of dominioDeFacturasDeOdoo("2026-11")) expect(dom).toContainEqual(c);
    expect(dom).toContainEqual(["invoice_date", "<", "2026-11-01"]);
  });

  it("el corte del papel es el primer dia del mes, no el del mes anterior", () => {
    expect(dominioDeArrastre("2026-12")).toContainEqual(["invoice_date", "<", "2026-12-01"]);
  });

  /**
   * El arrastre es un subconjunto del total, así que no puede llevar ninguna
   * condición que el total no tenga salvo la del papel: si alguien le agrega
   * otra, `total - arrastre` deja de ser «las del mes» y nadie lo nota.
   */
  it("no agrega ninguna otra condicion", () => {
    expect(dom).toHaveLength(dominioDeFacturasDeOdoo("2026-11").length + 1);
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
  it("los dos quedan en null y no en cero", async () => {
    const n = await contarFacturasDeOdoo("2026-11", async () => {
      throw new Error("ECONNRESET");
    });
    expect(n).toEqual({ total: null, arrastre: null });
  });

  /**
   * Si el total se lee y el arrastre no, el pie restaría sin saber cuánto
   * arrastra, que es exactamente el error que este cambio saca. Los dos van
   * juntos o no va ninguno.
   */
  it("si falla la segunda pregunta tampoco queda el total solo", async () => {
    let llamada = 0;
    const n = await contarFacturasDeOdoo("2026-11", async () => {
      if (++llamada === 2) throw new Error("ECONNRESET");
      return 341;
    });
    expect(n).toEqual({ total: null, arrastre: null });
  });

  it("y con Odoo sano devuelve las dos cuentas", async () => {
    let llamada = 0;
    const n = await contarFacturasDeOdoo("2026-11", async () => (++llamada === 1 ? 341 : 9));
    expect(n).toEqual({ total: 341, arrastre: 9 });
  });

  it("le pasa a Odoo el dominio de la fecha contable y despues el del arrastre", async () => {
    const vistos: unknown[] = [];
    await contarFacturasDeOdoo("2026-11", async (modelo, d) => {
      expect(modelo).toBe("account.move");
      vistos.push(d);
      return 0;
    });
    expect(vistos).toEqual([dominioDeFacturasDeOdoo("2026-11"), dominioDeArrastre("2026-11")]);
  });

  it("un mes de verdad vacio sigue siendo cero, no null", async () => {
    expect(await contarFacturasDeOdoo("2026-11", async () => 0)).toEqual({
      total: 0,
      arrastre: 0,
    });
  });
});

/**
 * El contraste es lo que se publica, y hasta el 23/12/2026 decía una falsedad.
 *
 * Restaba las dos cuentas y llamaba «cargadas de más» a la diferencia, como si
 * sobraran facturas en Odoo. **No miden el mismo conjunto**: Drive dice cuándo
 * llegó el papel y Odoo a qué mes se imputó, así que una factura de octubre
 * cargada en noviembre cae del lado de Odoo y de ningún otro. El usuario lo
 * dijo con todas las letras mirando noviembre de 2026 —341 contra 332—: «no es
 * que se cargaron de más, sino que quedaron pendientes del mes anterior».
 */
describe("el contraste entre las dos cuentas", () => {
  it("el arrastre no se lee como un exceso: noviembre 2026 cierra", () => {
    expect(contrasteDeFacturas({ odoo: 341, drive: 332, arrastre: 9 })).toEqual({
      tipo: "coinciden",
    });
  });

  it("lo que llego y nadie cargo se dice", () => {
    expect(contrasteDeFacturas({ odoo: 341, drive: 350, arrastre: 9 })).toEqual({
      tipo: "sin_cargar",
      cantidad: 18,
    });
  });

  /**
   * Éste es el caso que antes se llamaba «cargadas de más» y ahora significa
   * algo: cargadas del mes por encima de los archivos que hay, o sea un PDF
   * que no quedó guardado.
   */
  it("una cargada del mes sin su archivo se dice aparte", () => {
    expect(contrasteDeFacturas({ odoo: 341, drive: 330, arrastre: 9 })).toEqual({
      tipo: "sin_archivo",
      cantidad: 2,
    });
  });

  it("sin arrastre no se resta: un total sin el no alcanza para comparar", () => {
    expect(contrasteDeFacturas({ odoo: 341, drive: 332, arrastre: null })).toEqual({
      tipo: "no_comparable",
    });
  });

  it("sin la carpeta tampoco", () => {
    expect(contrasteDeFacturas({ odoo: 341, drive: null, arrastre: 9 })).toEqual({
      tipo: "no_comparable",
    });
  });

  it("sin Odoo tampoco", () => {
    expect(contrasteDeFacturas({ odoo: null, drive: 332, arrastre: null })).toEqual({
      tipo: "no_comparable",
    });
  });

  /**
   * Un informe emitido guarda el JSON tal como era el día que se publicó, así
   * que uno anterior a este cambio no trae `arrastre` en absoluto. Es
   * `undefined` y no `null`, y una comparación estricta lo dejaría pasar como
   * número: el pie volvería a restar mal justo en los meses ya cerrados.
   */
  it("un informe congelado sin el campo tampoco se resta", () => {
    const viejo = { odoo: 341, drive: 332 } as unknown as Parameters<
      typeof contrasteDeFacturas
    >[0];
    expect(contrasteDeFacturas(viejo)).toEqual({ tipo: "no_comparable" });
  });

  it("un mes sin nada de nada coincide, y eso es cierto", () => {
    expect(contrasteDeFacturas({ odoo: 0, drive: 0, arrastre: 0 })).toEqual({
      tipo: "coinciden",
    });
  });
});
