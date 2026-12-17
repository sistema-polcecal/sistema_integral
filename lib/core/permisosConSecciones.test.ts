import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Todo `select()` que lee los permisos de `usuario_modulos` y nombra `nivel`
 * tiene que traer también `secciones`.
 *
 * Si falta, `nivelEnModulo` ve un grant con `secciones` en `undefined` y lo
 * toma como acceso entero: un permiso limitado a una sección se abre a todo el
 * módulo sin que nada lo avise. Ni `tsc` (los grants se construyen con casts)
 * ni el build lo notan, por eso este control lee el árbol.
 */
export function selectsSinSecciones(fuente: string): { linea: number; select: string }[] {
  const malos: { linea: number; select: string }[] = [];
  const desde = /\.from\(\s*["']usuario_modulos["']\s*\)\s*\.select\(\s*(["'`])([^"'`]*)\1/g;
  let m: RegExpExecArray | null;
  while ((m = desde.exec(fuente))) {
    const columnas = m[2];
    if (/\bnivel\b/.test(columnas) && !/\bsecciones\b/.test(columnas)) {
      malos.push({ linea: fuente.slice(0, m.index).split("\n").length, select: columnas });
    }
  }
  return malos;
}

describe("selectsSinSecciones", () => {
  it("acusa un select que nombra nivel y no secciones", () => {
    const fuente = `x\nawait s.from("usuario_modulos").select("modulo, nivel").eq("a", 1);`;
    expect(selectsSinSecciones(fuente)).toEqual([{ linea: 2, select: "modulo, nivel" }]);
  });

  it("acepta el que trae secciones", () => {
    const fuente = `.from("usuario_modulos")\n  .select("modulo, nivel, secciones")`;
    expect(selectsSinSecciones(fuente)).toEqual([]);
  });

  it("ignora el que no nombra nivel", () => {
    expect(selectsSinSecciones(`.from("usuario_modulos").select("modulo")`)).toEqual([]);
  });

  it("no se confunde con otra tabla", () => {
    expect(selectsSinSecciones(`.from("usuarios").select("modulo, nivel")`)).toEqual([]);
  });
});

describe("el árbol lee las secciones de los permisos", () => {
  function archivos(dir: string, salida: string[] = []): string[] {
    for (const nombre of readdirSync(dir)) {
      if (nombre.startsWith(".") || nombre === "node_modules") continue;
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) archivos(ruta, salida);
      else if (/\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre)) salida.push(ruta);
    }
    return salida;
  }

  it("ningún select de usuario_modulos con nivel omite secciones", () => {
    const malos: string[] = [];
    for (const ruta of [...archivos("app"), ...archivos("lib")]) {
      for (const h of selectsSinSecciones(readFileSync(ruta, "utf8"))) {
        malos.push(`${ruta}:${h.linea}: select("${h.select}")`);
      }
    }
    expect(malos).toEqual([]);
  }, 60_000);
});
