import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  TIPOS_ACEPTADOS, tipoParaElModelo, esCorteDeTiempo, mensajeDelFallo, MENSAJE_DE_TIEMPO,
} from "./presupuestoArchivo";

describe("TIPOS_ACEPTADOS y el bucket", () => {
  // Se lee la migración de verdad, como `sw.test.ts` lee `public/sw.js`: una
  // lista en dos archivos que nadie ata es justo lo que ya mordió a este repo.
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261217185207_compras_presupuestos_archivos.sql"),
    "utf8"
  );
  // Sin comentarios, para no leer la lista que el propio comentario nombra.
  const sinComentarios = sql.replace(/--.*$/gm, "");

  it("son el mismo conjunto que allowed_mime_types de la migración", () => {
    const literal = sinComentarios.match(/array\s*\[([^\]]*)\]/i);
    expect(literal, "la migración tiene que traer un array[...] de tipos").not.toBeNull();
    const delBucket = [...literal![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(delBucket.length).toBeGreaterThan(0);
    expect(new Set(TIPOS_ACEPTADOS)).toEqual(new Set(delBucket));
  });
});

describe("tipoParaElModelo", () => {
  it("manda image/jpg como image/jpeg y deja el resto como está", () => {
    expect(tipoParaElModelo("image/jpg")).toBe("image/jpeg");
    expect(tipoParaElModelo("application/pdf")).toBe("application/pdf");
  });
});

describe("mensajeDelFallo", () => {
  it("el corte de 240 s (TimeoutError) explica qué hacer, con la cifra", () => {
    const e = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    expect(esCorteDeTiempo(e)).toBe(true);
    expect(mensajeDelFallo(e)).toBe(MENSAJE_DE_TIEMPO);
    expect(mensajeDelFallo(e)).toContain("240 segundos");
  });

  it("un AbortError también es el corte", () => {
    const e = new DOMException("aborted", "AbortError");
    expect(esCorteDeTiempo(e)).toBe(true);
  });

  it("el corte envuelto en otro error se reconoce por su causa", () => {
    const e = new Error("Cannot connect to API", {
      cause: new DOMException("timeout", "TimeoutError"),
    });
    expect(esCorteDeTiempo(e)).toBe(true);
  });

  it("un rechazo del proveedor viaja con lo que dijo, sin traducir", () => {
    const e = new Error("Forbidden", { cause: new Error("free tier does not include this model") });
    e.name = "GatewayAuthenticationError";
    const m = mensajeDelFallo(e);
    expect(esCorteDeTiempo(e)).toBe(false);
    expect(m).toBe("GatewayAuthenticationError: Forbidden (free tier does not include this model)");
  });

  it("sin causa distinta, no repite el mensaje", () => {
    const e = new Error("boom", { cause: new Error("boom") });
    expect(mensajeDelFallo(e)).toBe("Error: boom");
  });

  it("algo que no es un Error se pasa a texto", () => {
    expect(mensajeDelFallo("se cayó")).toBe("se cayó");
    expect(esCorteDeTiempo(null)).toBe(false);
  });
});
