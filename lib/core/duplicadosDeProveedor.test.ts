import { describe, expect, it } from "vitest";
import { fichasCompuestas, gruposDeDuplicados, sinLosDescartados, paresDelGrupo } from "./duplicadosDeProveedor";

const NAVARRO = "30710597363";
const MARFRA = "30714412333";

describe("los grupos por CUIT", () => {
  /** El mismo CUIT es un hecho: identifica a la empresa en AFIP y en Odoo. */
  it("dos filas con el mismo CUIT son un grupo", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "Todo Ruleman", cuit: "30590139072" },
      { id: "b", nombre: "Diego Guarrochena", cuit: "30-59013907-2" },
    ]);
    expect(grupos).toEqual([{ motivo: "mismo cuit", clave: "30590139072", ids: ["a", "b"] }]);
  });

  it("una sola fila con ese CUIT no es un duplicado", () => {
    expect(gruposDeDuplicados([{ id: "a", nombre: "Marfra", cuit: MARFRA }])).toHaveLength(0);
  });

  /*
   * Una fila no puede estar en dos grupos: fusionar uno cambiaría el otro
   * mientras alguien lo tiene en pantalla.
   */
  it("una fila que ya entró por CUIT no vuelve a entrar por nombre", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "Marfra", cuit: MARFRA },
      { id: "b", nombre: "Ferretería Marfra", cuit: MARFRA },
      { id: "c", nombre: "Marfra", cuit: null },
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ids).toEqual(["a", "b"]);
  });
});

describe("los grupos por nombre", () => {
  it("un nombre contenido en el otro, con uno de los dos con CUIT", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "CANDIA", cuit: null },
      { id: "b", nombre: "Candia Rubén Horacio", cuit: "23121776839" },
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].motivo).toBe("nombre parecido");
    expect(grupos[0].ids.sort()).toEqual(["a", "b"]);
  });

  /*
   * Hasta el 27/11/2026 un grupo sin ningún CUIT no se proponía, porque
   * fusionarlo no conectaba nada con Odoo. Se empezaron a cargar comparativas
   * y eso dejó de ser cierto: el que elige proveedor ve la empresa dos veces y
   * los presupuestos se reparten entre las dos fichas. Ahora se propone, y
   * quien decide sigue siendo una persona.
   */
  it("sin ningún CUIT en el grupo, igual se propone", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "METAL SUPPLY", cuit: null },
      { id: "b", nombre: "Metal Supply SRL", cuit: null },
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ids.sort()).toEqual(["a", "b"]);
  });

  /*
   * El duplicado más fácil de ver a ojo era invisible: la palabra propia de
   * `DISTRIBUIDORA "PUEYRREDÓN"` era `"pueyrredon"` **con las comillas**, que
   * no contiene ni está contenida en `pueyrredon`. En el padrón real eso tenía
   * separadas una ficha con 23 RI, CUIT y Odoo de otra vacía.
   */
  it("las comillas no hacen a un nombre distinto", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "Distribuidora Pueyrredon", cuit: "20-24163988-7" },
      { id: "b", nombre: 'DISTRIBUIDORA "PUEYRREDÓN"', cuit: null },
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ids.sort()).toEqual(["a", "b"]);
  });

  /*
   * El singular y el plural son la misma palabra. En el padrón real esto
   * tenía separadas «FUNDICIONES NAVARRO» —44 RI, sin CUIT— de «Fundición
   * Navarro» —con CUIT, Odoo y razón social FUNDICION ELECTRICA NAVARRO S.A.—,
   * que es el duplicado que más filas arrastraba de todos.
   */
  it("el plural no hace a un nombre distinto", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "FUNDICIONES NAVARRO", cuit: null },
      { id: "b", nombre: "Fundición Navarro", cuit: "30-71059736-3" },
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ids.sort()).toEqual(["a", "b"]);
  });

  /*
   * Y vale para las dos formas de armar el plural, que es la razón de que
   * `variantes` devuelva un conjunto en vez de una raíz: «fundiciones» es
   * «fundición» + es, y «torres» es «torre» + s. Una raíz sola acierta con
   * una y falla con la otra.
   */
  it("también con el plural que sólo agrega una s", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "Hierros González", cuit: "30-71786313-1" },
      { id: "b", nombre: "HIERRO GONZALEZ", cuit: null },
    ]);
    expect(grupos).toHaveLength(1);
  });

  /** Compartir el rubro no es ser el mismo proveedor. */
  it("dos nombres que sólo comparten la palabra del rubro no se juntan", () => {
    expect(
      gruposDeDuplicados([
        { id: "a", nombre: "Metalurgica Fonavi", cuit: NAVARRO },
        { id: "b", nombre: "Metalúrgica Mario", cuit: null },
      ])
    ).toHaveLength(0);
  });

  /*
   * `nombresParecidos` descarta los nombres sin ninguna palabra «propia» —de
   * cuatro letras o más y que no sea del rubro—, así que dos filas llamadas
   * igual podían quedar afuera. El mismo nombre dos veces es el duplicado más
   * obvio que hay.
   */
  it("el mismo nombre exacto en dos filas siempre es un grupo", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "SAAG", cuit: null },
      { id: "b", nombre: "SAAG", cuit: MARFRA },
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ids.sort()).toEqual(["a", "b"]);
  });
});

describe("el orden", () => {
  /*
   * La pantalla numera los grupos: un orden que cambia entre dos lecturas
   * haría que «el grupo 7» no sea el mismo grupo que uno acaba de mirar.
   */
  it("los de CUIT van primero y ordenados, que es de más cierto a menos", () => {
    const grupos = gruposDeDuplicados([
      { id: "a", nombre: "CANDIA", cuit: null },
      { id: "b", nombre: "Candia Rubén Horacio", cuit: "23121776839" },
      { id: "c", nombre: "Todo Ruleman", cuit: "30590139072" },
      { id: "d", nombre: "Diego Guarrochena", cuit: "30590139072" },
      { id: "e", nombre: "Marfra", cuit: MARFRA },
      { id: "f", nombre: "Ferretería Marfra", cuit: MARFRA },
    ]);
    expect(grupos.map((g) => g.motivo)).toEqual(["mismo cuit", "mismo cuit", "nombre parecido"]);
    expect(grupos.slice(0, 2).map((g) => g.clave)).toEqual(["30590139072", MARFRA]);
  });
});

describe("la celda con varios proveedores adentro", () => {
  /*
   * El caso real: a un pedido se le compró a cuatro, quien llenó la planilla
   * puso los cuatro en la columna PROVEEDOR, y `asegurarProveedores()` tomó la
   * celda entera como el nombre de uno nuevo.
   */
  const padron = [
    { id: "compuesta", nombre: "PLATINO, ZMG, TRACK MAR, EQUIPARTES", cuit: null },
    { id: "guion", nombre: "TRACK MAR - EQUIPARTES", cuit: null },
    { id: "platino", nombre: "PLATINO", cuit: null },
    { id: "platino2", nombre: "Platino", cuit: "20439821540" },
    { id: "zmg", nombre: "ZMG", cuit: null },
    { id: "track", nombre: "TRACK MAR", cuit: null },
    { id: "equi", nombre: "EQUIPARTES", cuit: null },
  ];

  it("la reconoce por coma y por guion", () => {
    expect(fichasCompuestas(padron).map((f) => f.id).sort()).toEqual(["compuesta", "guion"]);
  });

  it("dice qué proveedores nombra", () => {
    const f = fichasCompuestas(padron).find((x) => x.id === "compuesta")!;
    expect(f.partes).toEqual(["PLATINO", "ZMG", "TRACK MAR", "EQUIPARTES"]);
  });

  /*
   * El reconocimiento es conservador: si un pedazo no es un proveedor que ya
   * existe, la coma es parte del nombre y no un separador.
   */
  it("una coma que no separa proveedores no la convierte en compuesta", () => {
    expect(
      fichasCompuestas([
        { id: "a", nombre: "Pagano, Kopaitich y asociados", cuit: null },
        { id: "b", nombre: "Pagano", cuit: null },
      ])
    ).toEqual([]);
  });

  /*
   * Es la razón de ser de todo esto: sin apartarla, la compuesta arrastra a
   * los tres proveedores de verdad a un grupo donde ya no se ve que el único
   * duplicado era «PLATINO» contra «Platino».
   */
  it("no entra a ningún grupo, y el duplicado real queda a la vista", () => {
    const grupos = gruposDeDuplicados(padron);
    expect(grupos.flatMap((g) => g.ids)).not.toContain("compuesta");
    expect(grupos.flatMap((g) => g.ids)).not.toContain("guion");
    expect(grupos).toHaveLength(1);
    expect(grupos[0].ids.sort()).toEqual(["platino", "platino2"]);
  });
});

describe("sinLosDescartados", () => {
  const grupo = (clave: string, ids: string[]) =>
    ({ motivo: "nombre parecido", clave, ids }) as const;

  it("sin descartes, devuelve todo", () => {
    const g = [grupo("PAGANO", ["a", "b"])];
    expect(sinLosDescartados(g, [])).toHaveLength(1);
  });

  it("el par descartado saca al grupo de dos", () => {
    const g = [grupo("PAGANO", ["a", "b"])];
    expect(sinLosDescartados(g, [{ proveedor_a: "a", proveedor_b: "b" }])).toHaveLength(0);
  });

  /*
   * El par es no ordenado: (b,a) descarta lo mismo que (a,b). La tabla lo
   * guarda ordenado, pero la función no se apoya en eso.
   */
  it("da igual en qué orden esté guardado el par", () => {
    const g = [grupo("PAGANO", ["a", "b"])];
    expect(sinLosDescartados(g, [{ proveedor_a: "b", proveedor_b: "a" }])).toHaveLength(0);
  });

  /*
   * Ésta es la regla que justifica guardar pares y no grupos. Si alcanzara
   * con un par, el tercero que entra a un grupo ya silenciado no se vería
   * nunca — y es justo cuando hay algo nuevo que decidir.
   */
  it("con un miembro nuevo el grupo vuelve, aunque el par viejo siga descartado", () => {
    const dos = [grupo("PAGANO", ["a", "b"])];
    expect(sinLosDescartados(dos, [{ proveedor_a: "a", proveedor_b: "b" }])).toHaveLength(0);

    const tres = [grupo("PAGANO", ["a", "b", "c"])];
    expect(sinLosDescartados(tres, [{ proveedor_a: "a", proveedor_b: "b" }])).toHaveLength(1);
  });

  it("con los tres pares descartados, el grupo de tres también se va", () => {
    const tres = [grupo("PAGANO", ["a", "b", "c"])];
    const todos = [
      { proveedor_a: "a", proveedor_b: "b" },
      { proveedor_a: "a", proveedor_b: "c" },
      { proveedor_a: "b", proveedor_b: "c" },
    ];
    expect(sinLosDescartados(tres, todos)).toHaveLength(0);
  });

  it("un descarte de otras fichas no toca a este grupo", () => {
    const g = [grupo("PAGANO", ["a", "b"])];
    expect(sinLosDescartados(g, [{ proveedor_a: "x", proveedor_b: "y" }])).toHaveLength(1);
  });
});

describe("paresDelGrupo", () => {
  it("son todos los pares sin repetir", () => {
    expect(paresDelGrupo(["a", "b", "c"]).sort()).toEqual(["a|b", "a|c", "b|c"]);
  });

  it("siempre con el id menor primero, entre en el orden que entre", () => {
    expect(paresDelGrupo(["c", "a"])).toEqual(["a|c"]);
  });
});
