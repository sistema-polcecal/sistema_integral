import { describe, it, expect } from "vitest";
import { dominioDeLineas } from "./gastoDeMantenimiento";

/*
 * El dominio es lo único puro de este archivo —el resto es la llamada a Odoo—,
 * y es donde se decide cuántas líneas viajan por el cable.
 *
 * La ficha de un equipo pide una sola máquina. Sin el filtro por analítica
 * traía las 6.404 líneas de las seis cuentas desde 2025 para quedarse con 34, y
 * esa ventana crece para siempre: el año que viene son el doble, por cada
 * apertura de cada ficha.
 *
 * Que el filtro **no pierda plata** no lo prueba este test sino la medición del
 * 01/12/2026 contra la copia de producción, que está en el docstring del
 * archivo: cinco máquinas, con filtro y sin filtro, el mismo peso — tres de
 * ellas (`PY-B1-06`, `PY-A1-05`, `PY-C1-03`) con su analítica adentro de una
 * clave con coma, que era el caso que podía romperse.
 */
describe("el dominio de las líneas de factura", () => {
  const base = ["2025-01-01", "2026-12-01", [10, 20]] as const;

  it("sin analíticas no filtra por analítica: la conciliación necesita las que no tienen", () => {
    const d = dominioDeLineas(base[0], base[1], [...base[2]], []);
    expect(d.some((c) => Array.isArray(c) && c[0] === "analytic_distribution")).toBe(false);
  });

  it("con analíticas pide sólo las de esas máquinas", () => {
    const d = dominioDeLineas(base[0], base[1], [...base[2]], [859, 1200]);
    expect(d).toContainEqual(["analytic_distribution", "in", [859, 1200]]);
  });

  it("siempre pide sólo comprobantes posteados de proveedor", () => {
    const d = dominioDeLineas(base[0], base[1], [...base[2]], []);
    expect(d).toContainEqual(["parent_state", "=", "posted"]);
    expect(d).toContainEqual(["move_id.move_type", "in", ["in_invoice", "in_refund"]]);
  });

  /*
   * Un equipo que no resolvió a ninguna analítica no tiene con qué filtrar. Si
   * un `[]` se tomara como "filtrá por esta lista vacía", Odoo devolvería cero
   * líneas y la máquina mostraría $0 en vez de "no se pudo identificar": las
   * dos cosas que este trabajo existe para no confundir.
   */
  it("una lista vacía es «no filtres», no «filtrá por nada»", () => {
    const d = dominioDeLineas(base[0], base[1], [...base[2]], []);
    expect(JSON.stringify(d)).not.toContain("analytic_distribution");
  });
});
