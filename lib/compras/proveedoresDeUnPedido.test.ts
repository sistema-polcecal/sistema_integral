import { describe, it, expect } from "vitest";
import {
  partirEnProveedores,
  cambiosDeLasFilasHijas,
  nombresQueFaltanTrasPartir,
  idsDeProveedor,
} from "./proveedoresDeUnPedido";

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

describe("reconciliar las filas hijas de un pedido", () => {
  it("inserta lo que falta y borra lo que sobra", () => {
    expect(cambiosDeLasFilasHijas(["a", "b"], ["b", "c"])).toEqual({
      aInsertar: ["c"],
      aBorrar: ["a"],
    });
  });

  it("no toca nada cuando ya coinciden, sin importar el orden", () => {
    expect(cambiosDeLasFilasHijas(["a", "b"], ["b", "a"])).toEqual({
      aInsertar: [],
      aBorrar: [],
    });
  });

  it("un pedido que deja de estar repartido pierde la fila que sobra", () => {
    // Sin esto, el proveedor que ya no participa se queda para siempre y el
    // reflejo leeria "varios" sobre un pedido que tiene uno.
    expect(cambiosDeLasFilasHijas(["a", "b"], ["a"])).toEqual({
      aInsertar: [],
      aBorrar: ["b"],
    });
  });

  it("un pedido que se queda sin proveedor queda sin filas", () => {
    expect(cambiosDeLasFilasHijas(["a"], [])).toEqual({ aInsertar: [], aBorrar: ["a"] });
  });
});

describe("que nombres hay que crear de verdad", () => {
  it("no crea un proveedor cuyo nombre se parte limpio", () => {
    expect(
      nombresQueFaltanTrasPartir(["TORRACO, BOLSAFLEX", "NUEVO PROVEEDOR"], CONOCIDOS)
    ).toEqual(["NUEVO PROVEEDOR"]);
  });

  it("si un pedazo no resuelve, el nombre entero se crea", () => {
    expect(nombresQueFaltanTrasPartir(["TORRACO, QUIEN SABE"], CONOCIDOS)).toEqual([
      "TORRACO, QUIEN SABE",
    ]);
  });

  it("no repite el mismo nombre dos veces ni crea uno que ya esta", () => {
    expect(nombresQueFaltanTrasPartir(["NUEVO", "Nuevo S.R.L.", "TORRACO"], CONOCIDOS))
      .toEqual(["NUEVO"]);
  });
});

describe("a que proveedores se le compro un pedido", () => {
  const POR_CLAVE = new Map([
    ["TORRACO", "id-torraco"],
    ["BOLSAFLEX", "id-bolsaflex"],
  ]);

  it("un nombre solo da un id", () => {
    expect(idsDeProveedor("TORRACO", POR_CLAVE)).toEqual(["id-torraco"]);
  });

  it("un nombre repartido da uno por proveedor", () => {
    expect(idsDeProveedor("TORRACO, BOLSAFLEX", POR_CLAVE)).toEqual([
      "id-torraco",
      "id-bolsaflex",
    ]);
  });

  it("sin proveedor no da ninguno", () => {
    expect(idsDeProveedor(null, POR_CLAVE)).toEqual([]);
    expect(idsDeProveedor("", POR_CLAVE)).toEqual([]);
  });

  it("un nombre que el catalogo no tiene no da ninguno", () => {
    // Mejor ninguno que uno inventado: es la regla de todo el repo.
    expect(idsDeProveedor("DESCONOCIDO", POR_CLAVE)).toEqual([]);
  });

  it("una lista con un pedazo desconocido vale como un nombre solo", () => {
    // Y como ese nombre entero tampoco esta en el catalogo, no da ninguno.
    expect(idsDeProveedor("TORRACO, QUIEN SABE", POR_CLAVE)).toEqual([]);
  });
});
