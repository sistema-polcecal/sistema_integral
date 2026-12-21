import { describe, it, expect, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";
import type { UsuarioModulo } from "@/lib/core/types";
import {
  puedeAprobarCompras,
  puedeAprobarOS,
  esConsultadoDeCompras,
  comprasLimitado,
  armarPermisosCompras,
  tieneComprasEntero,
} from "./auth";

/**
 * Las dos listas de Compras, que no son la misma.
 *
 * Casi todo este archivo es I/O con una decisión de permisos adentro y no tiene
 * tests, como el resto de las rutas. Estas dos sí, y por un motivo puntual: son
 * **dos tablas que se parecen** —misma forma, misma pantalla, nombres vecinos— y
 * confundirlas no rompe nada. Lo único que pasa es que el aviso de las consultas
 * de repuestos le llega a los cuatro aprobadores en vez de a quien contesta, que
 * es el error que el diseño del 26/10/2026 existe para no cometer: medido ese
 * día, `compras_aprobadores` tiene cuatro personas y sólo una contesta, y el
 * repo ya lo pagó por el otro lado —`compras-por-aprobar` le llegaba a 6 y 3 no
 * podían aprobar—.
 *
 * Con el Supabase de mentira, que aplica los filtros de verdad: un fake que
 * devolviera siempre una fila no distinguiría una tabla de la otra, que es
 * justamente lo que acá se quiere distinguir.
 */

const base = supabaseDeMentira();
const db = () => base.admin as unknown as SupabaseClient;

beforeEach(() => {
  base.reiniciar({
    // Facundo contesta las consultas; Bernardo aprueba el gasto. Es el reparto
    // real medido el 26/10/2026: la lista de aprobadores tiene cuatro personas y
    // sólo una de ellas es quien contesta.
    compras_aprobadores: [{ usuario_id: "bernardo", alias_planilla: "BS" }],
    compras_consultados: [{ usuario_id: "facundo" }],
  });
});

describe("quién contesta las consultas de repuestos", () => {
  it("quien está en compras_consultados, sí", async () => {
    expect(await esConsultadoDeCompras(db(), "facundo")).toBe(true);
  });

  it("quien no está, no", async () => {
    expect(await esConsultadoDeCompras(db(), "ana")).toBe(false);
  });

  it("con la lista vacía no contesta nadie, y no rompe", async () => {
    base.reiniciar({ compras_consultados: [] });
    expect(await esConsultadoDeCompras(db(), "facundo")).toBe(false);
  });

  /*
   * La que importa: son dos listas distintas y estar en una no pone en la otra.
   * Leer la tabla equivocada devuelve `true` para la gente equivocada, sin error
   * y sin que nada se vea raro — simplemente le llega un push a quien no contesta.
   */
  it("aprobar no es contestar: las dos listas no se heredan", async () => {
    expect(await puedeAprobarCompras(db(), "bernardo")).toBe(true);
    expect(await esConsultadoDeCompras(db(), "bernardo")).toBe(false);

    expect(await esConsultadoDeCompras(db(), "facundo")).toBe(true);
    expect(await puedeAprobarCompras(db(), "facundo")).toBe(false);
  });
});

/*
 * Permisos por sección (21/12/2026). Un grant de Compras con `secciones` es un
 * permiso **limitado**: lectura de unas hojas, nunca el módulo entero. Lo que no
 * depende de un nivel —aprobar por estar en una lista— tampoco lo puede hacer.
 */
const grantCompras = (secciones: string[] | null): UsuarioModulo => ({
  id: "g1",
  usuario_id: "ana",
  modulo: "compras",
  nivel: "lectura",
  secciones,
});

describe("comprasLimitado", () => {
  it("un operario con secciones de Compras está limitado", () => {
    expect(comprasLimitado("operario", [grantCompras(["requerimientos"])])).toBe(true);
  });

  it("con secciones en null tiene el módulo entero", () => {
    expect(comprasLimitado("operario", [grantCompras(null)])).toBe(false);
  });

  it("sin grant de Compras no está limitado: no tiene nada", () => {
    expect(comprasLimitado("operario", [{ ...grantCompras(["requerimientos"]), modulo: "mantenimiento" }])).toBe(false);
  });

  it("admin_sistema nunca está limitado, aunque tenga un grant con secciones", () => {
    expect(comprasLimitado("admin_sistema", [grantCompras(["requerimientos"])])).toBe(false);
  });
});

describe("armarPermisosCompras: la única regla de las dos copias", () => {
  it("limitado: no aprueba aunque esté en las dos listas", () => {
    expect(armarPermisosCompras("lectura", true, true, true)).toEqual({
      nivel: "lectura",
      puedeEditar: false,
      puedeAprobar: false,
      puedeAprobarOS: false,
      tieneAcceso: true,
      limitado: true,
    });
  });

  it("sin limitar, aprobar sigue siendo estar en la lista", () => {
    const p = armarPermisosCompras("lectura", false, true, false);
    expect(p.puedeAprobar).toBe(true);
    expect(p.puedeAprobarOS).toBe(false);
    expect(p.limitado).toBe(false);
  });

  it("sin nivel no hay acceso", () => {
    expect(armarPermisosCompras(null, false, false, false).tieneAcceso).toBe(false);
  });
});

describe("puedeAprobarCompras con un permiso limitado", () => {
  it("estar en la lista no alcanza si el grant de Compras está limitado", async () => {
    base.reiniciar({
      usuarios: [{ id: "bernardo", rol: "encargado" }],
      usuario_modulos: [
        { id: "g1", usuario_id: "bernardo", modulo: "compras", nivel: "lectura", secciones: ["requerimientos"] },
      ],
      compras_aprobadores: [{ usuario_id: "bernardo", alias_planilla: "BS" }],
    });
    expect(await puedeAprobarCompras(db(), "bernardo")).toBe(false);
  });

  it("lo mismo con la lista de las órdenes de servicio", async () => {
    base.reiniciar({
      usuarios: [{ id: "bernardo", rol: "encargado" }],
      usuario_modulos: [
        { id: "g1", usuario_id: "bernardo", modulo: "compras", nivel: "lectura", secciones: ["requerimientos"] },
      ],
      os_aprobadores: [{ usuario_id: "bernardo" }],
    });
    expect(await puedeAprobarOS(db(), "bernardo")).toBe(false);
  });

  it("con el módulo entero, la lista decide", async () => {
    base.reiniciar({
      usuarios: [{ id: "bernardo", rol: "encargado" }],
      usuario_modulos: [
        { id: "g1", usuario_id: "bernardo", modulo: "compras", nivel: "edicion", secciones: null },
      ],
      compras_aprobadores: [{ usuario_id: "bernardo", alias_planilla: "BS" }],
    });
    expect(await puedeAprobarCompras(db(), "bernardo")).toBe(true);
  });
});

describe("tieneComprasEntero", () => {
  it("un limitado no tiene el módulo entero", async () => {
    base.reiniciar({
      usuarios: [{ id: "ana", rol: "operario" }],
      usuario_modulos: [
        { id: "g1", usuario_id: "ana", modulo: "compras", nivel: "lectura", secciones: ["consultas"] },
      ],
    });
    expect(await tieneComprasEntero(db(), "ana")).toBe(false);
  });

  it("un grant sin secciones sí", async () => {
    base.reiniciar({
      usuarios: [{ id: "ana", rol: "operario" }],
      usuario_modulos: [
        { id: "g1", usuario_id: "ana", modulo: "compras", nivel: "lectura", secciones: null },
      ],
    });
    expect(await tieneComprasEntero(db(), "ana")).toBe(true);
  });
});

describe("si leer los permisos falla", () => {
  /**
   * Un cliente cuya base contesta error en toda consulta. El de mentira no
   * simula errores de lectura, y lo que importa acá es justamente ése: con los
   * grants vacíos, un aprobador limitado se veía como uno con el módulo entero
   * y la lista volvía a decidir.
   */
  function baseQueFalla(): SupabaseClient {
    // Fallan sólo las lecturas del permiso; las listas contestan que sí está.
    const falla = { data: null, error: { message: "se cortó" } };
    const enLaLista = { data: { usuario_id: "bernardo" }, error: null };
    const cadenaDe = (respuesta: typeof falla | typeof enLaLista) => {
      const cadena: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) cadena[m] = () => cadena;
      cadena.maybeSingle = async () => respuesta;
      cadena.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta).then(ok);
      return cadena;
    };
    return {
      from: (tabla: string) =>
        cadenaDe(tabla === "usuarios" || tabla === "usuario_modulos" ? falla : enLaLista),
    } as unknown as SupabaseClient;
  }

  it("no aprueba por la lista", async () => {
    expect(await puedeAprobarCompras(baseQueFalla(), "bernardo")).toBe(false);
    expect(await puedeAprobarOS(baseQueFalla(), "bernardo")).toBe(false);
  });

  it("no tiene el módulo entero", async () => {
    expect(await tieneComprasEntero(baseQueFalla(), "bernardo")).toBe(false);
  });
});
