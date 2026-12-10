import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./google", async (original) => ({
  ...(await original<typeof import("./google")>()),
  obtenerToken: vi.fn(),
  hayCredencialesGoogle: vi.fn(),
}));

import { obtenerToken, hayCredencialesGoogle } from "./google";
import { comprobarElBuzon } from "./buzonDelWorkspace";

const TEXTO_SIN_BUZON =
  'Google OAuth: {"error":"invalid_grant","error_description":"Invalid email or User ID"}';

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hayCredencialesGoogle).mockReturnValue(true);
});

/**
 * Los tres finales, y el tercero es la decisión que hay que entender: la
 * validación sólo puede **negar** ante una prueba. Un alta legítima que no se
 * puede hacer porque el OAuth de Google está lento es peor que el problema que
 * esto arregla.
 */
describe("comprobarElBuzon", () => {
  it("la firma de no-existe da no-existe", async () => {
    vi.mocked(obtenerToken).mockRejectedValue(new Error(TEXTO_SIN_BUZON));
    expect(await comprobarElBuzon("prueba.compras@polcecal.com")).toBe("no-existe");
  });

  it("un token que sale da existe", async () => {
    vi.mocked(obtenerToken).mockResolvedValue("ya29.token");
    expect(await comprobarElBuzon("ana@polcecal.com")).toBe("existe");
  });

  it("Google caido da no-se-pudo-comprobar, no no-existe", async () => {
    vi.mocked(obtenerToken).mockRejectedValue(
      new Error("Google no contestó el canje del token de ana@polcecal.com en 30 segundos")
    );
    expect(await comprobarElBuzon("ana@polcecal.com")).toBe("no-se-pudo-comprobar");
  });

  it("una delegacion revocada tampoco niega el alta", async () => {
    // `unauthorized_client` alcanza a TODAS las casillas: no dice nada de ésta.
    vi.mocked(obtenerToken).mockRejectedValue(new Error('Google OAuth: {"error":"unauthorized_client"}'));
    expect(await comprobarElBuzon("ana@polcecal.com")).toBe("no-se-pudo-comprobar");
  });

  it("sin GOOGLE_SERVICE_ACCOUNT_JSON da no-se-pudo-comprobar y no le pregunta a Google", async () => {
    vi.mocked(hayCredencialesGoogle).mockReturnValue(false);
    expect(await comprobarElBuzon("ana@polcecal.com")).toBe("no-se-pudo-comprobar");
    expect(obtenerToken).not.toHaveBeenCalled();
  });

  it("un email vacio no se le pregunta a Google", async () => {
    expect(await comprobarElBuzon("")).toBe("no-se-pudo-comprobar");
    expect(obtenerToken).not.toHaveBeenCalled();
  });
});
