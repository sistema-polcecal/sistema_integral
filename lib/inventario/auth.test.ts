import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accesoInventarioDe, nivelInventarioDe, puedeVerStockInventario } from "./auth";

/**
 * Un cliente de mentira que contesta las dos lecturas que hace
 * `accesoInventarioDe`: el rol en `usuarios` y los grants en `usuario_modulos`.
 */
function clienteCon(rol: string | null, grants: unknown[]) {
  return {
    from(tabla: string) {
      const resultado =
        tabla === "usuarios"
          ? { data: rol === null ? null : { rol }, error: null }
          : { data: grants, error: null };
      const cadena = {
        select: () => cadena,
        eq: () => cadena,
        single: () => Promise.resolve(resultado),
        then: (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) =>
          Promise.resolve(resultado).then(ok, mal),
      };
      return cadena;
    },
  } as unknown as SupabaseClient;
}

const grant = (nivel: string, secciones: string[] | null, modulo = "inventario") => ({
  id: "g", usuario_id: "u", modulo, nivel, secciones,
});

describe("accesoInventarioDe", () => {
  it("el limitado a Stock no tiene el módulo pero ve Stock", async () => {
    const s = clienteCon("operario", [grant("lectura", ["stock"])]);
    expect(await accesoInventarioDe(s, "u")).toEqual({ nivel: null, puedeVerStock: true });
    expect(await nivelInventarioDe(s, "u")).toBeNull();
    expect(await puedeVerStockInventario(s, "u")).toBe(true);
  });

  it("quien tiene el módulo entero conserva su nivel y ve Stock", async () => {
    const s = clienteCon("operario", [grant("edicion", null)]);
    expect(await accesoInventarioDe(s, "u")).toEqual({ nivel: "edicion", puedeVerStock: true });
  });

  it("sin grant de Inventario no ve nada", async () => {
    const s = clienteCon("operario", [grant("admin", null, "compras")]);
    expect(await accesoInventarioDe(s, "u")).toEqual({ nivel: null, puedeVerStock: false });
  });

  it("admin_sistema es admin y ve Stock sin grant", async () => {
    const s = clienteCon("admin_sistema", []);
    expect(await accesoInventarioDe(s, "u")).toEqual({ nivel: "admin", puedeVerStock: true });
  });

  it("sin fila en usuarios no ve nada", async () => {
    const s = clienteCon(null, [grant("admin", null)]);
    expect(await accesoInventarioDe(s, "u")).toEqual({ nivel: null, puedeVerStock: false });
  });
});
