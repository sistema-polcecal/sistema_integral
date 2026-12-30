import { describe, it, expect } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  modulosVisibles,
  nivelEnModulo,
  esAdminDelNucleo,
  puedeUsarAsistente,
  puedeVerSeccion,
  seccionesLimitadas,
  modulosConAccesoCompleto,
  rutaDeModulo,
  moduloDeRuta,
  rutaPermitida,
  primeraPagina,
  decidirPorton,
  SECCIONES,
  APIS_ABIERTAS,
} from "./access";
import type { UsuarioModulo } from "./types";

const grant = (modulo: UsuarioModulo["modulo"]): UsuarioModulo => ({
  id: "x",
  usuario_id: "u",
  modulo,
  nivel: "lectura",
  secciones: null,
});

describe("permisos limitados a secciones", () => {
  const limitado: UsuarioModulo = { ...grant("inventario"), secciones: ["stock"] };

  it("nivelEnModulo es null si el grant está limitado, y el nivel si es entero", () => {
    expect(nivelEnModulo("operario", [limitado], "inventario")).toBeNull();
    expect(nivelEnModulo("operario", [grant("inventario")], "inventario")).toBe("lectura");
  });

  it("puedeVerSeccion: secciones vacías cuenta como el módulo entero", () => {
    expect(puedeVerSeccion("operario", [{ ...limitado, secciones: [] }], "inventario", "movimientos")).toBe(true);
  });

  it("puedeVerSeccion: limitado a stock ve stock y no movimientos", () => {
    expect(puedeVerSeccion("operario", [limitado], "inventario", "stock")).toBe(true);
    expect(puedeVerSeccion("operario", [limitado], "inventario", "movimientos")).toBe(false);
  });

  it("puedeVerSeccion: grant entero ve todo, sin grant nada, admin_sistema todo", () => {
    expect(puedeVerSeccion("operario", [grant("inventario")], "inventario", "stock")).toBe(true);
    expect(puedeVerSeccion("operario", [], "inventario", "stock")).toBe(false);
    expect(puedeVerSeccion("admin_sistema", [], "inventario", "stock")).toBe(true);
  });

  it("un grant limitado hace visible el módulo pero no cuenta como acceso completo", () => {
    expect(modulosVisibles("operario", [limitado])).toContain("inventario");
    expect(modulosConAccesoCompleto("operario", [limitado])).not.toContain("inventario");
    expect(modulosConAccesoCompleto("operario", [grant("inventario")])).toEqual(["inventario"]);
  });

  it("seccionesLimitadas devuelve sólo los módulos limitados", () => {
    expect(seccionesLimitadas("operario", [limitado, grant("rrhh")])).toEqual({ inventario: ["stock"] });
    expect(seccionesLimitadas("admin_sistema", [limitado])).toEqual({});
  });
});

describe("modulosVisibles", () => {
  it("admin_sistema ve todos los módulos sin importar los grants", () => {
    expect(modulosVisibles("admin_sistema", [])).toEqual([
      "rrhh",
      "mantenimiento",
      "remises",
      "compras",
      "inventario",
      "produccion",
      "despacho",
      "facturacion",
      "cantera",
      "calidad",
      "taller_vial",
      "trituracion",
      "seguridad_higiene",
      "ventas",
    ]);
  });

  it("un grant de seguridad_higiene en edicion hace visible el módulo y da ese nivel", () => {
    const grants: UsuarioModulo[] = [{ ...grant("seguridad_higiene"), nivel: "edicion" }];
    expect(modulosVisibles("operario", grants)).toEqual(["seguridad_higiene"]);
    expect(nivelEnModulo("operario", grants, "seguridad_higiene")).toBe("edicion");
  });

  it("un rol no-admin ve solo los módulos concedidos, en orden canónico", () => {
    const grants = [grant("remises"), grant("rrhh")];
    expect(modulosVisibles("operario", grants)).toEqual(["rrhh", "remises"]);
  });

  it("sin grants y sin ser admin_sistema, no ve ningún módulo", () => {
    expect(modulosVisibles("encargado", [])).toEqual([]);
  });

  // Acá vivían dos tests con el rol `admin`, que probaban que no era un bypass
  // de módulo: sin grant no veía nada, con grant veía lo concedido — o sea,
  // exactamente lo que hacen los dos tests de arriba con encargado y operario.
  // Eso es lo que llevó a unificarlo con `encargado` el 10/09/2026 (ver `Rol`
  // en ./types.ts): un rol cuyos tests son indistinguibles de otro es el mismo
  // rol con dos nombres.
});

describe("nivelEnModulo", () => {
  it("admin_sistema tiene nivel admin en cualquier módulo, tenga grant o no", () => {
    expect(nivelEnModulo("admin_sistema", [], "mantenimiento")).toBe("admin");
  });

  it("devuelve el nivel concedido si el usuario tiene grant en ese módulo", () => {
    const grants = [grant("mantenimiento")];
    expect(nivelEnModulo("operario", grants, "mantenimiento")).toBe("lectura");
  });

  it("devuelve null si el usuario no tiene grant en ese módulo", () => {
    expect(nivelEnModulo("operario", [], "mantenimiento")).toBeNull();
  });

  // El nivel no lo da el rol: lo da el grant. Eso es lo que
  // 20260908083338_admin_es_del_nucleo_no_del_modulo alineó del lado de la base
  // (es_admin_sistema() en vez de es_admin() en tiene_acceso_<modulo>/
  // puede_editar_<modulo>/es_admin_<modulo>) — hasta esa migración, RLS le daba
  // "admin" en todos los módulos a un usuario con rol `admin` aunque acá
  // devolviera null. Con `admin` ya unificado en `encargado`, el único rol que
  // significa algo es admin_sistema, y es el primer test de este describe.
  it("un encargado con grant usa ese nivel y sin grant no tiene acceso", () => {
    expect(nivelEnModulo("encargado", [grant("mantenimiento")], "mantenimiento")).toBe("lectura");
    expect(nivelEnModulo("encargado", [], "compras")).toBeNull();
  });
});

describe("esAdminDelNucleo", () => {
  it("admin_sistema administra el núcleo", () => {
    expect(esAdminDelNucleo("admin_sistema")).toBe(true);
  });

  /**
   * El cambio del 10/09/2026. Un usuario con rol `admin` —una cuenta de soporte
   * externa que entró por Mantenimiento— podía abrir /administracion/usuarios,
   * crear usuarios y concederse cualquier módulo. Los grants nunca le dieron
   * nada por rol, así que la pestaña era el único lugar donde `admin` mandaba,
   * y era justo el que le dejaba ampliarse el resto. Cerrada la pestaña, el rol
   * no se distinguía de `encargado` y se unificaron: ya no se puede pasar
   * "admin" acá porque no está en el tipo `Rol`.
   */
  it("ningún otro rol administra el núcleo", () => {
    expect(esAdminDelNucleo("encargado")).toBe(false);
    expect(esAdminDelNucleo("operario")).toBe(false);
  });

  /** Las pantallas pasan `usuario?.rol`, y el cliente de Supabase no está tipado. */
  it("sin rol no pasa", () => {
    expect(esAdminDelNucleo(null)).toBe(false);
    expect(esAdminDelNucleo(undefined)).toBe(false);
  });
});

describe("quién puede usar el asistente", () => {
  it("lo deja pasar si lo tiene concedido", () => {
    expect(puedeUsarAsistente({ rol: "operario", puede_usar_asistente: true })).toBe(true);
  });

  it("no lo deja pasar si no lo tiene, aunque sea encargado", () => {
    expect(puedeUsarAsistente({ rol: "encargado", puede_usar_asistente: false })).toBe(false);
  });

  // admin_sistema pasa siempre por la misma razón que en el resto del núcleo:
  // es quien concede el permiso, y no poder probarlo sin concedérselo a sí
  // mismo es un lazo bobo.
  it("admin_sistema pasa aunque la columna diga que no", () => {
    expect(puedeUsarAsistente({ rol: "admin_sistema", puede_usar_asistente: false })).toBe(true);
  });

  it("sin usuario, no", () => {
    expect(puedeUsarAsistente(null)).toBe(false);
    expect(puedeUsarAsistente(undefined)).toBe(false);
  });

  /**
   * Cierra por defecto. Un `select` que se olvide de pedir la columna —o una
   * fila donde todavía sea null— deniega en vez de permitir. Es la dirección
   * segura del error, y por eso está testeada: sin este caso, el `=== true`
   * parece una manía y alguien lo cambia por un `!!`.
   */
  it("si la columna no vino en el select, o es null, no pasa", () => {
    expect(puedeUsarAsistente({ rol: "operario" })).toBe(false);
    expect(puedeUsarAsistente({ rol: "operario", puede_usar_asistente: undefined })).toBe(false);
    expect(puedeUsarAsistente({ rol: "operario", puede_usar_asistente: null })).toBe(false);
  });
});

describe("rutas de las secciones", () => {
  const limitado = { id: "g", usuario_id: "u", modulo: "inventario", nivel: "lectura", secciones: ["stock"] } as UsuarioModulo;
  const entero = { ...limitado, secciones: null };

  it("rutaDeModulo y moduloDeRuta", () => {
    expect(rutaDeModulo("taller_vial")).toBe("/taller-vial");
    expect(moduloDeRuta("/seguridad-higiene/condiciones")).toBe("seguridad_higiene");
    expect(moduloDeRuta("/api/inventario/articulos")).toBe("inventario");
    expect(moduloDeRuta("/inventariox")).toBeNull();
    expect(moduloDeRuta("/agenda")).toBeNull();
  });

  it("rutaPermitida respeta el prefijo entero", () => {
    expect(rutaPermitida("inventario", ["stock"], "/inventario/stock")).toBe(true);
    expect(rutaPermitida("inventario", ["stock"], "/inventario/stock/123")).toBe(true);
    expect(rutaPermitida("inventario", ["stock"], "/inventario/stockviejo")).toBe(false);
    expect(rutaPermitida("inventario", ["stock"], "/inventario")).toBe(false);
    expect(rutaPermitida("inventario", ["stock"], "/api/inventario/articulos")).toBe(true);
    expect(rutaPermitida("inventario", ["stock"], "/api/inventario/movimientos")).toBe(false);
    expect(rutaPermitida("inventario", ["inexistente"], "/inventario/stock")).toBe(false);
  });

  it("primeraPagina", () => {
    expect(primeraPagina("inventario", ["stock"])).toBe("/inventario/stock");
    expect(primeraPagina("inventario", ["inexistente"])).toBeNull();
  });

  it("nivelEnModulo con ruta", () => {
    expect(nivelEnModulo("operario", [limitado], "inventario")).toBeNull();
    expect(nivelEnModulo("operario", [limitado], "inventario", "/inventario/stock")).toBe("lectura");
    expect(nivelEnModulo("operario", [limitado], "inventario", "/inventario/movimientos")).toBeNull();
    expect(nivelEnModulo("operario", [entero], "inventario", "/inventario/movimientos")).toBe("lectura");
    expect(nivelEnModulo("admin_sistema", [limitado], "inventario", "/inventario/movimientos")).toBe("admin");
  });

  it("decidirPorton", () => {
    expect(decidirPorton("operario", limitado, "/inventario/movimientos")).toEqual({ tipo: "redirigir", a: "/inventario/stock" });
    expect(decidirPorton("operario", limitado, "/inventario")).toEqual({ tipo: "redirigir", a: "/inventario/stock" });
    expect(decidirPorton("operario", limitado, "/api/inventario/movimientos")).toEqual({ tipo: "prohibido" });
    expect(decidirPorton("operario", limitado, "/inventario/stock")).toEqual({ tipo: "pasa" });
    expect(decidirPorton("operario", entero, "/inventario/movimientos")).toEqual({ tipo: "pasa" });
    expect(decidirPorton("operario", null, "/inventario/movimientos")).toEqual({ tipo: "pasa" });
    expect(decidirPorton("admin_sistema", limitado, "/inventario/movimientos")).toEqual({ tipo: "pasa" });
    expect(decidirPorton("operario", { ...limitado, secciones: ["inexistente"] }, "/inventario/movimientos")).toEqual({ tipo: "redirigir", a: "/" });
  });

  it("decidirPorton: una API abierta pasa por igualdad exacta, no por prefijo", () => {
    const abiertas = { inventario: ["/api/inventario/abierta"] };
    expect(decidirPorton("operario", limitado, "/api/inventario/abierta", abiertas)).toEqual({ tipo: "pasa" });
    expect(decidirPorton("operario", limitado, "/api/inventario/abierta/1", abiertas)).toEqual({ tipo: "prohibido" });
    expect(decidirPorton("operario", limitado, "/api/inventario/abiertax", abiertas)).toEqual({ tipo: "prohibido" });
  });

  it("APIS_ABIERTAS de Compras: sólo rutas exactas, ningún subárbol", () => {
    expect(APIS_ABIERTAS.compras).toEqual([
      "/api/compras/requerimientos",
      "/api/compras/requerimientos/reutilizar",
      "/api/compras/mi-area",
      "/api/compras/ubicaciones",
      "/api/compras/mis-pedidos/reporte",
    ]);
  });

  it("APIS_ABIERTAS de Mantenimiento: lo que usan avisar y pedir un material", () => {
    expect(APIS_ABIERTAS.mantenimiento).toEqual([
      "/api/mantenimiento/equipos-y-sectores",
      "/api/mantenimiento/avisos",
      "/api/mantenimiento/avisos/trabajo",
      "/api/mantenimiento/fotos",
      "/api/mantenimiento/avisos/foto",
    ]);
  });

  it("las secciones de Mantenimiento, en el orden del menú", () => {
    expect(SECCIONES.mantenimiento?.map((s) => [s.clave, s.label])).toEqual([
      ["equipos", "Equipos"],
      ["mtbf", "MTBF"],
      ["costos", "Costos"],
      ["avisos", "Avisos"],
      ["ordenes", "Órdenes de trabajo"],
      ["tareas-preventivas", "Tareas preventivas"],
      ["mantenimientos", "Mantenimientos programados"],
      ["ordenes-servicio", "Órdenes de servicio"],
      ["partes-contratista", "Partes de contratista"],
      ["planificacion", "Programación"],
      ["analisis", "Análisis"],
      ["produccion", "Producción"],
      ["historial", "Historial"],
    ]);
    const prefijos = (SECCIONES.mantenimiento ?? []).flatMap((s) => [...s.paginas, ...s.apis]);
    expect(prefijos.filter((p) => !/^(\/api)?\/mantenimiento\//.test(p))).toEqual([]);
  });

  it("«ordenes» no abre «ordenes-servicio», ni al revés", () => {
    expect(rutaPermitida("mantenimiento", ["ordenes"], "/mantenimiento/ordenes")).toBe(true);
    expect(rutaPermitida("mantenimiento", ["ordenes"], "/mantenimiento/ordenes-servicio")).toBe(false);
    expect(rutaPermitida("mantenimiento", ["ordenes"], "/api/mantenimiento/ordenes-servicio")).toBe(false);
    expect(rutaPermitida("mantenimiento", ["ordenes-servicio"], "/mantenimiento/ordenes")).toBe(false);
  });

  it("Programación abre la hoja de impresión de las órdenes, no las órdenes", () => {
    expect(rutaPermitida("mantenimiento", ["planificacion"], "/mantenimiento/ordenes/imprimir")).toBe(true);
    expect(rutaPermitida("mantenimiento", ["planificacion"], "/mantenimiento/ordenes")).toBe(false);
  });

  it("prefijos anidados: la ruta de b cuelga de a y pasa con cualquiera de las dos", () => {
    const catalogo: typeof SECCIONES = {
      inventario: [
        { clave: "a", label: "A", paginas: ["/inventario/a"], apis: [] },
        { clave: "b", label: "B", paginas: ["/inventario/a/b"], apis: [] },
      ],
    };
    expect(rutaPermitida("inventario", ["a"], "/inventario/a/b/1", catalogo)).toBe(true);
    expect(rutaPermitida("inventario", ["b"], "/inventario/a/b/1", catalogo)).toBe(true);
    expect(rutaPermitida("inventario", ["b"], "/inventario/a/otra", catalogo)).toBe(false);
    expect(primeraPagina("inventario", ["b"], catalogo)).toBe("/inventario/a/b");
  });

  it("las secciones de Producción, en el orden del menú", () => {
    expect(SECCIONES.produccion?.map((s) => [s.clave, s.label])).toEqual([
      ["dia", "El día"],
      ["resumenes", "Resúmenes"],
      ["molinos", "Molinos"],
      ["molinos-mes", "Molinos del mes"],
      ["sin-explicar", "Paradas sin explicar"],
    ]);
    expect((SECCIONES.produccion ?? []).flatMap((s) => s.apis)).toEqual([]);
  });

  it("las tres de molinos se dan por separado aunque sus rutas se aniden", () => {
    const abre = (secciones: string[]) =>
      ["/produccion/molinos", "/produccion/molinos/mes", "/produccion/molinos/sin-explicar"].filter((r) =>
        rutaPermitida("produccion", secciones, r)
      );
    expect(abre(["molinos"])).toEqual(["/produccion/molinos"]);
    expect(abre(["molinos-mes"])).toEqual(["/produccion/molinos/mes"]);
    expect(abre(["sin-explicar"])).toEqual(["/produccion/molinos/sin-explicar"]);
    expect(abre(["molinos", "molinos-mes"])).toEqual(["/produccion/molinos", "/produccion/molinos/mes"]);
    expect(decidirPorton("operario", { ...grant("produccion"), secciones: ["molinos"] }, "/produccion/molinos/mes"))
      .toEqual({ tipo: "redirigir", a: "/produccion/molinos" });
  });

  it("«El día» abre el parte de un turno, y no los resúmenes", () => {
    expect(rutaPermitida("produccion", ["dia"], "/produccion/parte/2026-12-24/manana")).toBe(true);
    expect(rutaPermitida("produccion", ["dia"], "/produccion/resumenes")).toBe(false);
  });

  it("ninguna sección de Producción abre la raíz ni los renglones del parte", () => {
    const todas = (SECCIONES.produccion ?? []).map((s) => s.clave);
    expect(rutaPermitida("produccion", todas, "/produccion")).toBe(false);
    expect(rutaPermitida("produccion", todas, "/produccion/productos")).toBe(false);
  });

  it("las secciones de Calidad, en el orden del menú", () => {
    expect(SECCIONES.calidad?.map((s) => [s.clave, s.label])).toEqual([
      ["carbonilla", "Carbonilla: stock"],
      ["carbonilla-movimientos", "Carbonilla: movimientos"],
      ["conciliacion", "Carbonilla: conciliación"],
      ["envases", "Envases: stock"],
      ["envases-movimientos", "Envases: movimientos"],
      ["envases-periodo", "Envases: por período"],
      ["envases-proveedores", "Envases: proveedores"],
      ["ensayos", "Ensayos: muestras"],
      ["alimentacion", "Ensayos: alimentación F1 y F2"],
      ["indicadores", "Ensayos: indicadores"],
      ["curva", "Ensayos: curva granulométrica"],
      ["reporte", "Ensayos: reporte del día"],
      ["historico", "Histórico"],
    ]);
  });

  it("cada sección de Calidad abre su página y ninguna otra", () => {
    const paginas = (SECCIONES.calidad ?? []).flatMap((s) => s.paginas);
    expect(paginas).toHaveLength(13);
    for (const s of SECCIONES.calidad ?? []) {
      expect(paginas.filter((p) => rutaPermitida("calidad", [s.clave], p))).toEqual(s.paginas);
    }
  });

  it("«Ensayos: muestras» abre la ficha de una muestra y ninguna de las siete que cuelgan", () => {
    const abre = (r: string) => rutaPermitida("calidad", ["ensayos"], r);
    expect(abre("/calidad/ensayos/3f0c2a4e-1111-4222-8333-444455556666")).toBe(true);
    for (const r of ["nueva", "alimentacion", "indicadores", "curva", "reporte", "productos", "limites"]) {
      expect(abre(`/calidad/ensayos/${r}`), r).toBe(false);
      expect(abre(`/calidad/ensayos/${r}.segments/_tree.segment.rsc`), r).toBe(false);
    }
  });

  it("el Excel de la curva lo baja sólo quien tiene la curva", () => {
    const con = (SECCIONES.calidad ?? [])
      .map((s) => s.clave)
      .filter((c) => rutaPermitida("calidad", [c], "/api/calidad/ensayos/curva/export"));
    expect(con).toEqual(["curva"]);
  });

  it("ninguna sección de Calidad abre lo que no se ofrece, ni la sincronización de envases", () => {
    const todas = (SECCIONES.calidad ?? []).map((s) => s.clave);
    const cerradas = [
      "/calidad",
      "/calidad/carbonilleros",
      "/calidad/productos",
      "/calidad/ensayos/nueva",
      "/calidad/ensayos/productos",
      "/calidad/ensayos/limites",
      "/calidad/no-conformidades",
      "/api/calidad/no-conformidades",
      "/api/calidad/envases/sync",
    ];
    expect(cerradas.filter((r) => rutaPermitida("calidad", todas, r))).toEqual([]);
    expect(decidirPorton("operario", { ...grant("calidad"), secciones: todas }, "/api/calidad/envases/sync"))
      .toEqual({ tipo: "prohibido" });
  });

  /*
   * Se lee del disco: una pestaña nueva que cuelgue de la raíz le quedaría
   * abierta a quien sólo tiene la raíz, sin que nada avise.
   */
  it.each([
    ["calidad", "ensayos"],
    ["calidad", "envases"],
    ["despacho", "recepciones"],
    ["cantera", "acarreo"],
    ["cantera", "destape"],
  ] as const)("toda página que cuelga de /%s/%s está en el salvo de su raíz", (modulo, clave) => {
    const raiz = path.join(process.cwd(), "app", "(app)", modulo, clave);
    const cuelgan = (readdirSync(raiz, { recursive: true }) as string[])
      .map((r) => r.split(path.sep).join("/"))
      .filter((r) => existsSync(path.join(raiz, r, "page.tsx")))
      .filter((r) => !r.startsWith("["));
    expect(cuelgan.length).toBeGreaterThan(0);
    const sinDeclarar = cuelgan.filter((r) => rutaPermitida(modulo, [clave], `/${modulo}/${clave}/${r}`));
    expect(sinDeclarar, `faltan en el salvo de «${clave}»: ${sinDeclarar.join(", ")}`).toEqual([]);
  });

  it("las secciones de Despacho, en el orden del menú", () => {
    expect(SECCIONES.despacho?.map((s) => [s.clave, s.label])).toEqual([
      ["movimientos", "Movimientos diarios"],
      ["ordenes", "Órdenes de carga"],
      ["recepciones", "Recepción de material"],
    ]);
  });

  it("cada sección de Despacho abre su página y ninguna otra", () => {
    const paginas = (SECCIONES.despacho ?? []).flatMap((s) => s.paginas);
    expect(paginas).toEqual(["/despacho/movimientos", "/despacho/ordenes", "/despacho/recepciones"]);
    for (const s of SECCIONES.despacho ?? []) {
      expect(paginas.filter((p) => rutaPermitida("despacho", [s.clave], p))).toEqual(s.paginas);
    }
  });

  it("el recibo de entrega lo baja sólo quien tiene «Recepción de material»", () => {
    const con = (SECCIONES.despacho ?? [])
      .map((s) => s.clave)
      .filter((c) =>
        rutaPermitida("despacho", [c], "/api/despacho/recepciones/3f0c2a4e-1111-4222-8333-444455556666/remito")
      );
    expect(con).toEqual(["recepciones"]);
  });

  it("ninguna sección de Despacho abre lo que no se ofrece, ni sus otras APIs", () => {
    const todas = (SECCIONES.despacho ?? []).map((s) => s.clave);
    expect(todas).toHaveLength(3);
    const cerradas = [
      "/despacho",
      "/despacho/productos",
      "/despacho/recepciones/proveedores",
      "/despacho/recepciones/proveedores.segments/_tree.segment.rsc",
      "/api/despacho/remitos",
      "/api/despacho/productos",
      "/api/despacho/ordenes",
      "/api/despacho/ordenes/3f0c2a4e-1111-4222-8333-444455556666",
      "/api/despacho/importar",
      "/api/despacho/recepciones/proveedores",
    ];
    expect(cerradas.filter((r) => rutaPermitida("despacho", todas, r))).toEqual([]);
    expect(decidirPorton("operario", { ...grant("despacho"), secciones: todas }, "/api/despacho/remitos"))
      .toEqual({ tipo: "prohibido" });
  });

  // «Registros» tiene dos raíces que no se llaman como su clave: las fichas.
  it.each(["voladuras", "bochones"])("de /cantera/%s, «Registros» abre sólo la ficha", (carpeta) => {
    const raiz = path.join(process.cwd(), "app", "(app)", "cantera", carpeta);
    const abiertas = readdirSync(raiz)
      .filter((r) => existsSync(path.join(raiz, r, "page.tsx")))
      .filter((r) => rutaPermitida("cantera", ["registros"], `/cantera/${carpeta}/${r}`));
    expect(abiertas).toEqual(["[codigo]"]);
  });

  it("las secciones de Cantera, en el orden del menú", () => {
    expect(SECCIONES.cantera?.map((s) => [s.clave, s.label])).toEqual([
      ["registros", "Registros"],
      ["acarreo", "Acarreo"],
      ["destape", "Destape"],
      ["cubicacion", "Cubicación"],
      ["informes", "Informe mensual"],
    ]);
  });

  it("cada sección de Cantera abre sólo lo suyo", () => {
    const abre: Record<string, string[]> = {
      registros: ["/cantera/registros", "/cantera/voladuras/V01D626", "/cantera/bochones/B01D626"],
      acarreo: ["/cantera/acarreo"],
      destape: ["/cantera/destape"],
      cubicacion: ["/cantera/cubicacion"],
      informes: ["/cantera/informes"],
    };
    const todas = Object.values(abre).flat();
    expect(SECCIONES.cantera).toHaveLength(5);
    for (const s of SECCIONES.cantera ?? []) {
      expect(todas.filter((r) => rutaPermitida("cantera", [s.clave], r)), s.clave).toEqual(abre[s.clave]);
    }
  });

  it("ninguna sección de Cantera abre lo que no se ofrece, ni ninguna API", () => {
    const todas = (SECCIONES.cantera ?? []).map((s) => s.clave);
    expect(todas).toHaveLength(5);
    const cerradas = [
      "/cantera",
      "/cantera/voladuras/nueva",
      "/cantera/voladuras/nueva.segments/_tree.segment.rsc",
      "/cantera/bochones/nuevo",
      "/cantera/acarreo/cargar",
      "/cantera/destape/cargar",
      "/cantera/yacimientos",
      "/cantera/insumos",
      "/cantera/fleteros",
      "/cantera/tarifas-acarreo",
    ];
    expect(cerradas.filter((r) => rutaPermitida("cantera", todas, r))).toEqual([]);

    // Las APIs salen del disco: una nueva entra sola a la comprobación.
    const raiz = path.join(process.cwd(), "app", "api", "cantera");
    const apis = (readdirSync(raiz, { recursive: true }) as string[])
      .map((r) => r.split(path.sep).join("/"))
      .filter((r) => r.endsWith("/route.ts"))
      .map((r) => `/api/cantera/${r.slice(0, -"/route.ts".length).replace("[codigo]", "V01D626")}`);
    expect(apis).toContain("/api/cantera/voladuras/V01D626/conciliacion");
    expect(apis).toContain("/api/cantera/acarreo/sync");
    const limitado = { ...grant("cantera"), secciones: todas };
    for (const r of apis) expect(decidirPorton("operario", limitado, r), r).toEqual({ tipo: "prohibido" });
  });

  it("las secciones de Trituración, en el orden del menú", () => {
    expect(SECCIONES.trituracion?.map((s) => [s.clave, s.label])).toEqual([
      ["partes", "Partes"],
      ["informes", "Informe mensual"],
    ]);
  });

  it("cada sección de Trituración abre sólo lo suyo, y el Excel es del informe", () => {
    const abre: Record<string, string[]> = {
      partes: ["/trituracion/partes"],
      informes: ["/trituracion/informes", "/api/trituracion/informes/export"],
    };
    const todas = Object.values(abre).flat();
    expect(SECCIONES.trituracion).toHaveLength(2);
    for (const s of SECCIONES.trituracion ?? []) {
      expect(todas.filter((r) => rutaPermitida("trituracion", [s.clave], r)), s.clave).toEqual(abre[s.clave]);
    }
  });

  it("ninguna sección de Trituración abre lo que no se ofrece, ni sus otras APIs", () => {
    const todas = (SECCIONES.trituracion ?? []).map((s) => s.clave);
    expect(todas).toHaveLength(2);
    expect(["/trituracion", "/trituracion/plantas"].filter((r) => rutaPermitida("trituracion", todas, r))).toEqual([]);

    // Las APIs salen del disco: una nueva entra sola a la comprobación.
    const raiz = path.join(process.cwd(), "app", "api", "trituracion");
    const apis = (readdirSync(raiz, { recursive: true }) as string[])
      .map((r) => r.split(path.sep).join("/"))
      .filter((r) => r.endsWith("/route.ts"))
      .map((r) => `/api/trituracion/${r.slice(0, -"/route.ts".length)}`);
    expect(apis).toEqual(expect.arrayContaining(["/api/trituracion/partes", "/api/trituracion/plantas"]));
    const limitado = { ...grant("trituracion"), secciones: todas };
    expect(apis.filter((r) => decidirPorton("operario", limitado, r).tipo === "pasa"))
      .toEqual(["/api/trituracion/informes/export"]);
  });

  it("las secciones de Taller Vial, en el orden del menú", () => {
    expect(SECCIONES.taller_vial?.map((s) => [s.clave, s.label])).toEqual([
      ["cargas", "Cargas"],
      ["estados", "Estados"],
      ["services", "Services"],
      ["reparaciones", "Reparaciones"],
      ["partes", "Partes diarios"],
      ["informes", "Informe mensual"],
    ]);
  });

  it("cada sección de Taller Vial abre sólo lo suyo; los repuestos, dos de ellas", () => {
    const abre: Record<string, string[]> = {
      cargas: ["/taller-vial/cargas"],
      estados: ["/taller-vial/estados"],
      services: ["/taller-vial/services", "/api/taller-vial/repuestos"],
      reparaciones: ["/taller-vial/reparaciones", "/api/taller-vial/repuestos"],
      partes: ["/taller-vial/partes"],
      informes: ["/taller-vial/informes", "/api/taller-vial/informes/export"],
    };
    const todas = [...new Set(Object.values(abre).flat())];
    expect(SECCIONES.taller_vial).toHaveLength(6);
    for (const s of SECCIONES.taller_vial ?? []) {
      expect(todas.filter((r) => rutaPermitida("taller_vial", [s.clave], r)), s.clave)
        .toEqual(todas.filter((r) => abre[s.clave].includes(r)));
    }
  });

  it("ninguna sección de Taller Vial abre el tablero ni sus otras APIs", () => {
    const todas = (SECCIONES.taller_vial ?? []).map((s) => s.clave);
    expect(todas).toHaveLength(6);
    expect(rutaPermitida("taller_vial", todas, "/taller-vial")).toBe(false);

    // Las APIs salen del disco: una nueva entra sola a la comprobación.
    const raiz = path.join(process.cwd(), "app", "api", "taller-vial");
    const apis = (readdirSync(raiz, { recursive: true }) as string[])
      .map((r) => r.split(path.sep).join("/"))
      .filter((r) => r.endsWith("/route.ts"))
      .map((r) => `/api/taller-vial/${r.slice(0, -"/route.ts".length)}`)
      .sort();
    expect(apis).toEqual(expect.arrayContaining(
      ["cargas", "estados", "services", "reparaciones", "inventario", "sync"].map((r) => `/api/taller-vial/${r}`)
    ));
    const limitado = { ...grant("taller_vial"), secciones: todas };
    expect(apis.filter((r) => decidirPorton("operario", limitado, r).tipo === "pasa"))
      .toEqual(["/api/taller-vial/informes/export", "/api/taller-vial/repuestos"]);
  });

  it("las secciones de Ventas, en el orden del menú", () => {
    expect(SECCIONES.ventas?.map((s) => [s.clave, s.label])).toEqual([
      ["seguimiento", "Seguimiento"],
      ["clientes", "Clientes"],
      ["oportunidades", "Oportunidades"],
    ]);
  });

  it("cada sección de Ventas abre sólo lo suyo; la ficha, sólo Clientes", () => {
    const abre: Record<string, string[]> = {
      seguimiento: ["/ventas/crm/seguimiento"],
      clientes: ["/ventas/crm/clientes", "/api/ventas/clientes/c1"],
      oportunidades: ["/ventas/crm/oportunidades"],
    };
    const todas = Object.values(abre).flat();
    expect(SECCIONES.ventas).toHaveLength(3);
    for (const s of SECCIONES.ventas ?? []) {
      expect(todas.filter((r) => rutaPermitida("ventas", [s.clave], r)), s.clave).toEqual(abre[s.clave]);
    }
  });

  it("ninguna sección de Ventas abre el tablero ni sus otras APIs", () => {
    const todas = (SECCIONES.ventas ?? []).map((s) => s.clave);
    expect(todas).toHaveLength(3);
    expect(rutaPermitida("ventas", todas, "/ventas")).toBe(false);

    // Las APIs salen del disco: una nueva entra sola a la comprobación.
    const raiz = path.join(process.cwd(), "app", "api", "ventas");
    const apis = (readdirSync(raiz, { recursive: true }) as string[])
      .map((r) => r.split(path.sep).join("/"))
      .filter((r) => r.endsWith("/route.ts"))
      .map((r) => `/api/ventas/${r.slice(0, -"/route.ts".length)}`)
      .sort();
    expect(apis).toEqual(expect.arrayContaining(
      ["actividades", "oportunidades", "contactos", "clientes/importar", "clientes/importar/plantilla"].map((r) => `/api/ventas/${r}`)
    ));
    const limitado = { ...grant("ventas"), secciones: todas };
    // El listado pasa por el prefijo: lo cierra la ruta, y lo prueba `rutaDeLaFicha.test.ts`.
    expect(apis.filter((r) => decidirPorton("operario", limitado, r).tipo === "pasa"))
      .toEqual(["/api/ventas/clientes", "/api/ventas/clientes/[id]"]);
  });

  it("`salvo` corta también lo que cuelga, y sólo por prefijo entero", () => {
    const catalogo: typeof SECCIONES = {
      inventario: [{ clave: "a", label: "A", paginas: ["/inventario/a"], salvo: ["/inventario/a/b"], apis: [] }],
    };
    expect(rutaPermitida("inventario", ["a"], "/inventario/a/b/1", catalogo)).toBe(false);
    expect(rutaPermitida("inventario", ["a"], "/inventario/a/bc", catalogo)).toBe(true);
  });
});
