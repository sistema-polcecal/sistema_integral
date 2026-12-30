import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import {
  cookiesDeSesionIlegibles,
  encabezadosConRuta,
  esCookieDeSesion,
  respuestaDelPorton,
  rutaNormalizada,
  sirveLoAdelantado,
  sujetoSinVerificar,
} from "./porton";

describe("rutaNormalizada", () => {
  it("decodifica el percent-encoding", () => {
    expect(rutaNormalizada("/%69nventario/movimientos")).toBe("/inventario/movimientos");
  });

  it("junta las barras repetidas", () => {
    expect(rutaNormalizada("//inventario//stock")).toBe("/inventario/stock");
  });

  it("un encoding roto da null", () => {
    expect(rutaNormalizada("/%E0%A4%A")).toBeNull();
  });

  it("una ruta limpia queda igual", () => {
    expect(rutaNormalizada("/inventario/stock")).toBe("/inventario/stock");
  });
});

describe("encabezadosConRuta con encoding", () => {
  it("deja la ruta normalizada, la misma con la que decide el portón", () => {
    const r = new NextRequest("https://h/%69nventario/movimientos");
    expect(encabezadosConRuta(r).get("x-sdg-ruta")).toBe("/inventario/movimientos");
  });

  it("un carácter fuera de Latin-1 no tira y vuelve re-codificado", () => {
    const r = new NextRequest("https://h/%E2%82%AC");
    expect(encabezadosConRuta(r).get("x-sdg-ruta")).toBe("/%E2%82%AC");
  });

  it("un carácter de control no tira", () => {
    const r = new NextRequest("https://h/%0A");
    expect(() => encabezadosConRuta(r)).not.toThrow();
  });

  it("un encoding roto viaja crudo, sin doble codificación", () => {
    const r = new NextRequest("https://h/%E0%A4%A");
    expect(encabezadosConRuta(r).get("x-sdg-ruta")).toBe("/%E0%A4%A");
  });
});

const pedido = () =>
  new NextRequest("https://h/inventario/stock", { headers: { "x-sdg-ruta": "/trucho" } });

describe("encabezadosConRuta", () => {
  it("pisa el x-sdg-ruta que mande el cliente con la ruta de verdad", () => {
    expect(encabezadosConRuta(pedido()).get("x-sdg-ruta")).toBe("/inventario/stock");
  });
});

describe("respuestaDelPorton", () => {
  it("redirigir es un 307 a la misma origin", () => {
    const r = respuestaDelPorton(pedido(), { tipo: "redirigir", a: "/inventario/stock" });
    expect(r?.status).toBe(307);
    expect(r?.headers.get("location")).toBe("https://h/inventario/stock");
  });

  it("prohibido es un 403 con el cuerpo exacto", async () => {
    const r = respuestaDelPorton(pedido(), { tipo: "prohibido" });
    expect(r?.status).toBe(403);
    expect(await r?.json()).toEqual({ error: "Sin acceso a esta sección" });
  });

  it("pasa no devuelve respuesta", () => {
    expect(respuestaDelPorton(pedido(), { tipo: "pasa" })).toBeNull();
  });
});

/** Un token con la forma de los de Supabase: tres tramos en base64url. La firma no importa acá. */
function tokenCon(cuerpo: unknown): string {
  const tramo = (x: unknown) => Buffer.from(JSON.stringify(x), "utf8").toString("base64url");
  return [tramo({ alg: "HS256", typ: "JWT" }), tramo(cuerpo), "firma"].join(".");
}

describe("sujetoSinVerificar", () => {
  const ID = "5a2e49e2-103f-4f9f-95ab-0ab219943d39";

  it("saca el sub de un token bien formado", () => {
    expect(sujetoSinVerificar(tokenCon({ sub: ID, role: "authenticated" }))).toBe(ID);
  });

  it("lee un cuerpo con acentos y con los caracteres propios de base64url", () => {
    // «ñ?>» cae en `-` y `_` al codificar: con base64 común daría otra cosa.
    const token = tokenCon({ nombre: "Ñandú ¿?>>>~~~", sub: ID });
    expect(token.split(".")[1]).toMatch(/[-_]/);
    expect(sujetoSinVerificar(token)).toBe(ID);
  });

  it("sin token no hay sujeto", () => {
    expect(sujetoSinVerificar(undefined)).toBeNull();
    expect(sujetoSinVerificar(null)).toBeNull();
    expect(sujetoSinVerificar("")).toBeNull();
  });

  it("un token que no tiene tres tramos no se interpreta", () => {
    expect(sujetoSinVerificar("uno.dos")).toBeNull();
    expect(sujetoSinVerificar("a.b.c.d")).toBeNull();
  });

  it("un cuerpo que no es JSON, o que no es UTF-8, da null y no tira", () => {
    expect(sujetoSinVerificar("a.noesjson.c")).toBeNull();
    const roto = Buffer.from([0xff, 0xfe, 0xfd]).toString("base64url");
    expect(() => sujetoSinVerificar(`a.${roto}.c`)).not.toThrow();
    expect(sujetoSinVerificar(`a.${roto}.c`)).toBeNull();
  });

  it("sin sub, o con un sub que no es texto, da null", () => {
    expect(sujetoSinVerificar(tokenCon({ role: "anon" }))).toBeNull();
    expect(sujetoSinVerificar(tokenCon({ sub: 42 }))).toBeNull();
    expect(sujetoSinVerificar(tokenCon({ sub: "" }))).toBeNull();
    expect(sujetoSinVerificar(tokenCon(null))).toBeNull();
    expect(sujetoSinVerificar(tokenCon("texto"))).toBeNull();
  });
});

describe("sirveLoAdelantado", () => {
  const YO = "5a2e49e2-103f-4f9f-95ab-0ab219943d39";
  const OTRO = "00000000-0000-4000-8000-000000000000";
  const leido = { data: null, error: null };

  it("sirve cuando la sesión verificada es de la misma persona para la que se leyó", () => {
    expect(sirveLoAdelantado(YO, YO, leido)).toBe(true);
  });

  it("no sirve si el token decía una persona y la sesión verificada es otra", () => {
    // Es el caso que importa: el id adelantado sale de un token SIN verificar.
    expect(sirveLoAdelantado(OTRO, YO, leido)).toBe(false);
  });

  it("no sirve si no se adelantó nada", () => {
    expect(sirveLoAdelantado(null, YO, null)).toBe(false);
    expect(sirveLoAdelantado(YO, YO, null)).toBe(false);
  });

  it("no sirve si la lectura adelantada falló: se vuelve a leer con el id verificado", () => {
    expect(sirveLoAdelantado(YO, YO, { data: null, error: { message: "JWT expired" } })).toBe(false);
  });
});

describe("esCookieDeSesion", () => {
  it("reconoce la cookie de sesión y sus trozos", () => {
    expect(esCookieDeSesion("sb-abcdefgh-auth-token")).toBe(true);
    expect(esCookieDeSesion("sb-abcdefgh-auth-token.0")).toBe(true);
    expect(esCookieDeSesion("sb-abcdefgh-auth-token.12")).toBe(true);
  });

  it("no toca el verificador del canje de código ni las cookies de otros", () => {
    // Borrar el verificador rompería el enlace de un correo a mitad de camino.
    expect(esCookieDeSesion("sb-abcdefgh-auth-token-code-verifier")).toBe(false);
    expect(esCookieDeSesion("auth-token")).toBe(false);
    expect(esCookieDeSesion("sb-abcdefgh-auth-token.x")).toBe(false);
    expect(esCookieDeSesion("otra")).toBe(false);
  });
});

describe("cookiesDeSesionIlegibles", () => {
  const NOMBRE = "sb-abcdefgh-auth-token";
  const sana = "base64-" + Buffer.from(JSON.stringify({ access_token: "a.b.c", usuario: "Ñandú" }), "utf8").toString("base64url");
  // Bytes que no son UTF-8: es lo que tiró el portón el 30/12/2026.
  const rota = "base64-" + Buffer.from([0xff, 0xfe, 0xfd, 0xfc]).toString("base64url");

  it("sin cookies de sesión no hay nada ilegible", async () => {
    expect(await cookiesDeSesionIlegibles([])).toEqual([]);
    expect(await cookiesDeSesionIlegibles([{ name: "otra", value: rota }])).toEqual([]);
  });

  it("una sesión sana no se toca", async () => {
    expect(await cookiesDeSesionIlegibles([{ name: NOMBRE, value: sana }])).toEqual([]);
  });

  it("una sesión sana partida en trozos tampoco", async () => {
    const mitad = Math.floor(sana.length / 2);
    expect(
      await cookiesDeSesionIlegibles([
        { name: NOMBRE + ".0", value: sana.slice(0, mitad) },
        { name: NOMBRE + ".1", value: sana.slice(mitad) },
      ])
    ).toEqual([]);
  });

  it("una cookie con bytes que no son UTF-8 es ilegible", async () => {
    expect(await cookiesDeSesionIlegibles([{ name: NOMBRE, value: rota }])).toEqual([NOMBRE]);
  });

  it("un carácter que no es de base64url también", async () => {
    expect(await cookiesDeSesionIlegibles([{ name: NOMBRE, value: "base64-***" }])).toEqual([NOMBRE]);
  });

  it("si está partida en trozos, se van todos los trozos", async () => {
    const mitad = Math.floor(rota.length / 2);
    expect(
      await cookiesDeSesionIlegibles([
        { name: NOMBRE + ".0", value: rota.slice(0, mitad) },
        { name: "otra", value: "x" },
        { name: NOMBRE + ".1", value: rota.slice(mitad) },
      ])
    ).toEqual([NOMBRE + ".0", NOMBRE + ".1"]);
  });

  it("una cookie sin el prefijo base64 no se decodifica, así que no es ésta la que tira", async () => {
    expect(await cookiesDeSesionIlegibles([{ name: NOMBRE, value: "{no es json" }])).toEqual([]);
  });

  it("con dos proyectos, sólo se va la del que está roto", async () => {
    expect(
      await cookiesDeSesionIlegibles([
        { name: "sb-bueno-auth-token", value: sana },
        { name: "sb-malo-auth-token", value: rota },
      ])
    ).toEqual(["sb-malo-auth-token"]);
  });

  it("el verificador del canje de código queda aunque la sesión esté rota", async () => {
    expect(
      await cookiesDeSesionIlegibles([
        { name: NOMBRE, value: rota },
        { name: NOMBRE + "-code-verifier", value: rota },
      ])
    ).toEqual([NOMBRE]);
  });
});
