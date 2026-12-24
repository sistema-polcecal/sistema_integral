import { describe, it, expect } from "vitest";
import { leerLaRespuesta } from "./leerLaRespuesta";

/** Una respuesta de `fetch` con lo poco que la función mira. */
function respuesta(ok: boolean, status: number, cuerpo: unknown | "no-es-json") {
  return {
    ok,
    status,
    json: async () => {
      if (cuerpo === "no-es-json") {
        // Es el error real de `Response.json()` sobre una página HTML.
        throw new SyntaxError(`Unexpected token '<', "<!DOCTYPE "... is not valid JSON`);
      }
      return cuerpo;
    },
  };
}

describe("leerLaRespuesta", () => {
  it("devuelve el cuerpo cuando la ruta contestó JSON y salió bien", async () => {
    const r = await leerLaRespuesta(respuesta(true, 200, { enviados: 3 }));
    expect(r).toEqual({ ok: true, datos: { enviados: 3 } });
  });

  it("devuelve el error de la ruta cuando contestó JSON y falló", async () => {
    const r = await leerLaRespuesta(respuesta(false, 400, { error: "Falta qué se hizo" }));
    expect(r).toEqual({ ok: false, error: "Falta qué se hizo", datos: { error: "Falta qué se hizo" } });
  });

  it("usa el mensaje de reserva cuando el JSON de error no trae `error`", async () => {
    const r = await leerLaRespuesta(respuesta(false, 500, {}), "No se pudo enviar");
    expect(r).toEqual({ ok: false, error: "No se pudo enviar", datos: {} });
  });

  /**
   * El caso que motivó la función, y el único que no se deduce leyendo el
   * handler: con la sesión vencida el proxy manda al login, `fetch` sigue el
   * redirect y la respuesta llega **ok, 200 y HTML**. `r.json()` tira
   * `SyntaxError`, y como el `await` estaba suelto la promesa quedaba
   * rechazada sin que nadie la agarrara: el `setGuardando(false)` no corría
   * nunca y el botón quedaba diciendo «Guardando…» para siempre.
   */
  it("dice que se cerró la sesión cuando la respuesta es la página de login", async () => {
    const r = await leerLaRespuesta(respuesta(true, 200, "no-es-json"));
    expect(r).toEqual({
      ok: false,
      error: "Se cerró la sesión. Recargá la página y volvé a entrar.",
    });
  });

  it("no confunde un error del servidor con una sesión vencida", async () => {
    const r = await leerLaRespuesta(respuesta(false, 502, "no-es-json"));
    expect(r).toEqual({ ok: false, error: "El servidor contestó 502 y no se pudo leer la respuesta." });
  });

  it("un 401 con cuerpo vacío tampoco rompe", async () => {
    const r = await leerLaRespuesta(respuesta(false, 401, "no-es-json"));
    expect(r).toEqual({ ok: false, error: "El servidor contestó 401 y no se pudo leer la respuesta." });
  });
});
