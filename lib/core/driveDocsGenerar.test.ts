import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./google", () => ({
  obtenerToken: vi.fn(async () => "token"),
  SCOPE_DRIVE: "drive",
  cuentaDeServicio: () => "cuenta@proyecto.iam.gserviceaccount.com",
  mensajeDeGoogle: (estado: number, cuerpo: string) => `Google respondió ${estado}: ${cuerpo}`,
}));

import { generarDocumentoDesdeDocx } from "./driveDocs";

const respuesta = (estado: number, cuerpo: unknown) =>
  new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status: estado });

/** Un Google de mentira: contesta lo que se le diga y anota cada llamada. */
function simular(contestar: (url: string, metodo: string) => Response) {
  const llamadas: { url: string; metodo: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? "GET";
      llamadas.push({ url, metodo });
      return contestar(url, metodo);
    })
  );
  return llamadas;
}

afterEach(() => vi.unstubAllGlobals());

const docx = Buffer.from("docx");

describe("generarDocumentoDesdeDocx", () => {
  it("si ya hay un Doc con ese nombre le reemplaza el contenido y no crea otro", async () => {
    const llamadas = simular((url, metodo) => {
      if (metodo === "GET") return respuesta(200, { files: [{ id: "viejo" }] });
      return respuesta(200, { id: "viejo" });
    });
    const doc = await generarDocumentoDesdeDocx("INFORME CANTERA - OCTUBRE 2026", docx, "carpeta");

    expect(doc).toMatchObject({ id: "viejo", sobrescrito: true, url: "https://docs.google.com/document/d/viejo/edit" });
    const escrituras = llamadas.filter((l) => l.metodo !== "GET");
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].metodo).toBe("PATCH");
    expect(escrituras[0].url).toContain("/upload/drive/v3/files/viejo");
  });

  it("nunca manda nada a la papelera", async () => {
    const llamadas = simular((url, metodo) => (metodo === "GET" ? respuesta(200, { files: [{ id: "a" }, { id: "b" }] }) : respuesta(200, { id: "a" })));
    await generarDocumentoDesdeDocx("X", docx, "carpeta");
    // Las escrituras son una sola, sobre el primero, y ninguna toca el estado "trashed"
    const escrituras = llamadas.filter((l) => l.metodo !== "GET");
    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].url).not.toContain("trashed");
  });

  it("si no hay ninguno lo crea", async () => {
    const llamadas = simular((url, metodo) => {
      if (metodo === "GET") return respuesta(200, { files: [] });
      return respuesta(200, { id: "nuevo", name: "X" });
    });
    const doc = await generarDocumentoDesdeDocx("X", docx, "carpeta");
    expect(doc).toMatchObject({ id: "nuevo", sobrescrito: false });
    expect(llamadas.filter((l) => l.metodo === "POST")).toHaveLength(1);
  });

  it("si no hay ninguno y no hay cuota para crearlo, dice que lo cree a mano vacío con ese nombre", async () => {
    simular((url, metodo) =>
      metodo === "GET"
        ? respuesta(200, { files: [] })
        : respuesta(403, { error: { code: 403, message: "Service Accounts do not have storage quota.", errors: [{ reason: "storageQuotaExceeded" }] } })
    );
    await expect(generarDocumentoDesdeDocx("INFORME CANTERA - OCTUBRE 2026", docx, "carpeta")).rejects.toThrow(
      /Creá a mano un Google Doc vacío con ese nombre exacto/
    );
  });

  it("si la búsqueda falla no escribe nada", async () => {
    const llamadas = simular(() => respuesta(500, "boom"));
    await expect(generarDocumentoDesdeDocx("X", docx, "carpeta")).rejects.toThrow();
    expect(llamadas.filter((l) => l.metodo !== "GET")).toHaveLength(0);
  });
});
