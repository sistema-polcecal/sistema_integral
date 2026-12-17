import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Lo que Safari hace distinto en el teléfono, fijado contra los archivos de
 * verdad — como `botonesDeshabilitados.test.ts` lee `app/globals.css` y
 * `sw.test.ts` lee `public/sw.js`.
 *
 * Las tres cosas de acá son de la misma familia que `revisar-responsive`:
 * **no rompen nada**. No hay error, ni `tsc`, ni build, ni test en rojo. La
 * pantalla se ve bien en Chrome y en Android, y sólo falla en el aparato en el
 * que no se puede probar desde este repo. Por eso van fijadas por escrito: el
 * día que alguien toque el tamaño de un campo o saque un `env()`, lo que avisa
 * es esto y no el navegador.
 *
 * Los comentarios se sacan antes de analizar nada. Si entraran, el test se
 * aprobaría leyendo su propia explicación: los comentarios de los archivos que
 * mira nombran `16px`, `font-size` y los cuatro `safe-area-inset`.
 */

const raiz = process.cwd();
const leer = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");

/** Comentarios de bloque y de línea. El `[^:]` deja afuera el `//` de una URL. */
const sinComentarios = (fuente: string) =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ── El zoom al tocar un campo ───────────────────────────────────────────────

describe("un campo en el teléfono no dispara el zoom de iOS", () => {
  const css = sinComentarios(leer("app/globals.css"));

  // Safari agranda la página sola al enfocar un campo de menos de 16px y no la
  // devuelve. 16 es el umbral de Apple, no una preferencia de diseño.
  const bloque = css.match(/@media\s*\(\s*pointer:\s*coarse\s*\)\s*\{([\s\S]*?)\n\}/);

  it("hay un bloque `@media (pointer: coarse)`", () => {
    // Sin esto los dos de abajo pasarían sin mirar nada.
    expect(bloque, "falta el `@media (pointer: coarse)` en app/globals.css").not.toBeNull();
  });

  it("lleva los campos a 16px o más", () => {
    const tamanios = [...(bloque?.[1] ?? "").matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map(
      ([, n]) => Number(n),
    );
    expect(tamanios.length).toBeGreaterThan(0);
    for (const px of tamanios) {
      expect(px, `${px}px sigue disparando el zoom de iOS; el mínimo es 16`).toBeGreaterThanOrEqual(16);
    }
  });

  it("nombra `.input`, y no sólo las etiquetas", () => {
    // `.input` declara `font-size: 14px` y pesa (0,1,0). Un `input` pelado pesa
    // (0,0,1) y pierde por especificidad, así que la regla quedaría escrita y
    // sin efecto — que es el peor de los dos estados, porque parece hecha.
    const selectores = (bloque?.[1] ?? "").split("{")[0];
    for (const esperado of [".input", "input", "select", "textarea"]) {
      expect(selectores, `el bloque no alcanza a \`${esperado}\``).toContain(esperado);
    }
  });

  it("va después de `.input`, que es lo que lo hace ganar", () => {
    // Misma especificidad que `.input`: decide el orden en el archivo. Mover
    // el bloque más arriba lo apaga sin que nada avise.
    const dondeInput = css.search(/\.input\s*\{/);
    const dondeBloque = css.search(/@media\s*\(\s*pointer:\s*coarse\s*\)/);
    expect(dondeInput).toBeGreaterThanOrEqual(0);
    expect(dondeBloque, "el bloque quedó antes de `.input` y no se aplica").toBeGreaterThan(dondeInput);
  });
});

// ── El borde físico de la pantalla ──────────────────────────────────────────

describe("el armazón respeta el borde físico del iPhone", () => {
  // `viewportFit: "cover"` es lo que deja que la app llegue hasta el borde, y
  // es también lo que obliga a descontar el reloj, la muesca y la raya del
  // gesto: sin descontarlos, el contenido queda **abajo** de ellos. Con la app
  // instalada (`display: "standalone"`) no hay barra del navegador que separe.
  const viewport = sinComentarios(leer("app/layout.tsx"));

  it("la app se dibuja hasta el borde", () => {
    expect(viewport).toMatch(/viewportFit:\s*"cover"/);
  });

  /**
   * Cada lado se le pide al archivo que de verdad lo tiene que resolver, y no
   * al armazón entero. Preguntarlo junto era un test flojo: el panel lateral
   * también nombra `safe-area-inset-top`, así que sacarle el padding al
   * encabezado seguía dando verde — comprobado.
   *
   * El único que miraba algo de esto era `BarraInstalar`, y devuelve `null`
   * justo cuando hace falta: si la app está instalada no hay nada que ofrecer,
   * y la app instalada es la que corre a pantalla completa.
   */
  const responsables: [string, string[]][] = [
    // El reloj y la isla dinámica caen sobre la barra de arriba.
    ["components/Header.tsx", ["top"]],
    // Los costados los pone el armazón para todos; el de abajo es del `<main>`,
    // que es el que scrollea y termina contra la raya del gesto.
    ["app/(app)/layout.tsx", ["left", "right", "bottom"]],
    // El cajón del menú es `fixed`: se mide contra la pantalla, así que el
    // `env()` del armazón no lo alcanza y trae el suyo.
    ["components/Sidebar.tsx", ["top", "bottom", "left"]],
  ];

  for (const [ruta, lados] of responsables) {
    it.each(lados)(`${ruta} descuenta \`safe-area-inset-%s\``, (lado) => {
      expect(
        sinComentarios(leer(ruta)),
        `${ruta} dejó de descontar \`safe-area-inset-${lado}\``,
      ).toContain(`safe-area-inset-${lado}`);
    });
  }
});

// ── La columna que se queda quieta ──────────────────────────────────────────

describe("una columna fija no convive con los bordes colapsados", () => {
  // WebKit recorta la celda cuando la tabla colapsa los bordes, así que la
  // columna `sticky` deja de quedarse quieta y al scrollear de costado se
  // pierden los nombres. En Chrome anda, que es por qué no se ve desde acá.
  const tabla = sinComentarios(leer("app/(app)/disponibilidad/DisponibilidadClient.tsx"));

  it("la grilla de Disponibilidad usa el modelo separado", () => {
    expect(tabla).toContain("border-separate");
    expect(tabla).toContain("border-spacing-0");
    expect(tabla, "`border-collapse` vuelve a romper la columna fija").not.toContain(
      "border-collapse",
    );
  });

  it("ningún `<tr>` lleva el borde que ahora no pinta", () => {
    // Fuera del modelo colapsado un borde declarado en la fila no se dibuja en
    // ningún navegador: las líneas viven en los `<td>`. Esto es lo que se rompe
    // en silencio si alguien agrega una columna y copia el patrón viejo.
    const filasConBorde = [...tabla.matchAll(/<tr[^>]*className=[^>]*?>/g)]
      .map(([etiqueta]) => etiqueta)
      .filter((etiqueta) => /\bborder-t\b/.test(etiqueta));
    expect(
      filasConBorde,
      `el borde va en los \`<td>\`, no en el \`<tr>\`: ${filasConBorde.join(" · ")}`,
    ).toEqual([]);
  });
});
