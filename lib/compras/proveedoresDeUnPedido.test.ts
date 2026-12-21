import { describe, it, expect } from "vitest";
import { partirEnProveedores } from "./proveedoresDeUnPedido";

/**
 * Los nombres de acá son los de verdad: al 21/12/2026 el catálogo tiene 22
 * proveedores cuyo nombre es una lista, y TORRACO está en doce de ellos.
 */
const CONOCIDOS = new Set(["TORRACO", "BOLSAFLEX", "BOLSAGRO", "BOLSERA"]);

describe("partir un nombre en varios proveedores", () => {
  it("parte un nombre cuyos pedazos resuelven todos", () => {
    expect(partirEnProveedores("TORRACO, BOLSAFLEX", CONOCIDOS)).toEqual([
      "TORRACO",
      "BOLSAFLEX",
    ]);
  });

  it("no parte si algún pedazo no resuelve", () => {
    expect(partirEnProveedores("TORRACO, NO EXISTE", CONOCIDOS)).toBeNull();
  });

  it("no parte una razón social con sufijo societario", () => {
    // `claveProveedor("S.A.")` devuelve "" porque saca los sufijos; un pedazo
    // vacío no resuelve, así que el nombre entero queda como está. Sin esto,
    // "Torraco Pablo Javier, S.A." se partiría en dos y la mitad sería humo.
    expect(partirEnProveedores("TORRACO, S.A.", CONOCIDOS)).toBeNull();
  });

  it("no parte un nombre sin coma", () => {
    expect(partirEnProveedores("TORRACO", CONOCIDOS)).toBeNull();
  });

  it("da el mismo conjunto cualquiera sea el orden", () => {
    // `TORRACO, BOLSAGRO` y `BOLSAGRO, TORRACO` son dos filas distintas del
    // catálogo hoy: que den el mismo conjunto es la mitad del problema.
    const a = partirEnProveedores("TORRACO, BOLSAGRO", CONOCIDOS);
    const b = partirEnProveedores("BOLSAGRO, TORRACO", CONOCIDOS);
    expect(a).not.toBeNull();
    expect([...a!].sort()).toEqual([...b!].sort());
  });

  it("deduplica un proveedor repetido", () => {
    // La PK de la tabla hija es (requerimiento_id, proveedor_id): dos veces el
    // mismo proveedor la rompería.
    expect(partirEnProveedores("TORRACO, TORRACO", CONOCIDOS)).toEqual(["TORRACO"]);
  });

  it("devuelve null con texto vacío o nulo", () => {
    expect(partirEnProveedores("", CONOCIDOS)).toBeNull();
    expect(partirEnProveedores(null, CONOCIDOS)).toBeNull();
    expect(partirEnProveedores(undefined, CONOCIDOS)).toBeNull();
  });

  it("normaliza cada pedazo como lo hace el resto del módulo", () => {
    // "Torraco S.R.L." y "TORRACO" son el mismo proveedor para claveProveedor.
    expect(partirEnProveedores("Torraco S.R.L., bolsaflex", CONOCIDOS)).toEqual([
      "TORRACO",
      "BOLSAFLEX",
    ]);
  });

  it("aguanta espacios de más y una coma colgada", () => {
    expect(partirEnProveedores("TORRACO ,  BOLSAFLEX ,", CONOCIDOS)).toBeNull();
  });
});
