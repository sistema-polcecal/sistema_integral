import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { lineasConConfirmNativo } from "./confirmNativo";

describe("lineasConConfirmNativo", () => {
  it("encuentra las dos formas del nativo", () => {
    const fuente = [
      'if (!window.confirm("¿Borrar este registro?")) return;',
      "if (!confirm(`¿Sacar a ${nombre} de la lista?`)) return;",
      "const ok = confirm(",
    ].join("\n");
    expect(lineasConConfirmNativo(fuente)).toEqual([1, 2, 3]);
  });

  it("no acusa al diálogo de la app, se llame como se llame", () => {
    const fuente = [
      "const ok = await confirmar({ message: 'x' });",
      "if (await confirm({ message: 'x', danger: true })) borrar();",
      "return confirm({",
      "const confirm = useConfirm();",
      "await preguntar({ message: 'x' });",
    ].join("\n");
    expect(lineasConConfirmNativo(fuente)).toEqual([]);
  });

  /*
   * Los dos falsos positivos que dio la primera corrida, tal como están
   * escritos: el diálogo de la app con las opciones armadas aparte, así que
   * no hay llave pegada al paréntesis. Lo que lo delata es el `await`.
   */
  it("ni cuando las opciones no van escritas ahí mismo", () => {
    const agenda = "      return await confirm(opciones);";
    const ordenes = ["    const ok = await confirm(", "      reabre", "        ? {"].join("\n");
    expect(lineasConConfirmNativo(agenda)).toEqual([]);
    expect(lineasConConfirmNativo(ordenes)).toEqual([]);
  });

  it("no acusa a lo que sólo lo nombra", () => {
    const fuente = [
      "// El diálogo de la aplicación y no el `confirm()` del navegador.",
      " * antes era un window.confirm(…) suelto",
      "{/* confirm() nativo, ya no */}",
      "onConfirm(id);",
      "props.confirm(id);",
    ].join("\n");
    expect(lineasConConfirmNativo(fuente)).toEqual([]);
  });
});

/**
 * El control de verdad: recorre las pantallas. Si esto se pone rojo, la
 * pantalla nombrada pregunta con el cartel del navegador; va `useConfirm()`.
 */
describe("ninguna pantalla pregunta con el confirm() del navegador", () => {
  function archivos(dir: string): string[] {
    return readdirSync(dir).flatMap((nombre) => {
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) return archivos(ruta);
      return /\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) ? [ruta] : [];
    });
  }

  it("en app/ y components/", () => {
    const encontrados = [...archivos("app"), ...archivos("components")].flatMap((ruta) =>
      lineasConConfirmNativo(readFileSync(ruta, "utf8")).map((n) => `${ruta.replace(/\\/g, "/")}:${n}`)
    );
    expect(encontrados).toEqual([]);
  });
});
