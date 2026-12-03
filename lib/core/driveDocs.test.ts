import { describe, it, expect } from "vitest";
import {
  armarCuerpoMultipart,
  consultaDeDocumentosConNombre,
  explicarErrorDeSubida,
  MIME_DOCX,
  MIME_DOC_DE_GOOGLE,
  urlDelDocumento,
} from "./driveDocs";

describe("armarCuerpoMultipart", () => {
  const docx = Buffer.from("contenido-del-docx");
  const cuerpo = armarCuerpoMultipart("INFORME CANTERA - OCTUBRE 2026", "carpeta123", docx, "LIM").toString("latin1");

  it("pide que Drive lo guarde como documento de Google y lo ponga en la carpeta", () => {
    const [, metadatos] = cuerpo.split("\r\n\r\n");
    const json = JSON.parse(metadatos.split("\r\n")[0]);
    expect(json).toEqual({ name: "INFORME CANTERA - OCTUBRE 2026", mimeType: MIME_DOC_DE_GOOGLE, parents: ["carpeta123"] });
  });

  it("el contenido va declarado como .docx y el cuerpo cierra con el límite", () => {
    expect(cuerpo).toContain(`Content-Type: ${MIME_DOCX}`);
    expect(cuerpo).toContain("contenido-del-docx");
    expect(cuerpo.endsWith("\r\n--LIM--")).toBe(true);
  });
});

describe("explicarErrorDeSubida", () => {
  it("la falta de cuota se explica como carpeta fuera de una unidad compartida, que es lo que hay que arreglar", () => {
    const cuerpo = JSON.stringify({
      error: { code: 403, message: "Service Accounts do not have storage quota.", errors: [{ reason: "storageQuotaExceeded" }] },
    });
    const m = explicarErrorDeSubida(403, cuerpo);
    expect(m).toContain("unidad compartida");
    expect(m).not.toContain("storageQuotaExceeded");
  });

  it("un 403 de permisos avisa también que la carpeta tiene que estar en una unidad compartida", () => {
    const m = explicarErrorDeSubida(403, JSON.stringify({ error: { code: 403, message: "Insufficient permissions for the specified parent." } }));
    expect(m).toContain("Insufficient permissions for the specified parent.");
    expect(m).toContain("unidad compartida");
    expect(m).toContain("Colaborador o superior");
  });

  it("cualquier otro error pasa con lo que dijo Google", () => {
    const m = explicarErrorDeSubida(404, JSON.stringify({ error: { code: 404, message: "File not found: abc" } }));
    expect(m).toContain("File not found: abc");
  });
});

describe("urlDelDocumento", () => {
  it("abre el documento en el editor", () => {
    expect(urlDelDocumento("abc123")).toBe("https://docs.google.com/document/d/abc123/edit");
  });
});

describe("consultaDeDocumentosConNombre", () => {
  it("busca sólo Docs de esa carpeta, con ese nombre exacto y fuera de la papelera", () => {
    const q = consultaDeDocumentosConNombre("INFORME CANTERA - OCTUBRE 2026", "carpeta123");
    expect(q).toBe(
      "name = 'INFORME CANTERA - OCTUBRE 2026' and 'carpeta123' in parents and " +
        "mimeType = 'application/vnd.google-apps.document' and trashed = false"
    );
  });

  it("escapa las comillas y las barras del nombre para que no rompan la consulta", () => {
    expect(consultaDeDocumentosConNombre("L'informe", "c")).toContain("name = 'L\\'informe'");
    expect(consultaDeDocumentosConNombre("a\\b", "c")).toContain("name = 'a\\\\b'");
  });
});
