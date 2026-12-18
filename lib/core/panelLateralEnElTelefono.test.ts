import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Colapsar el panel lateral es una preferencia de escritorio, y en el teléfono
 * no tiene que mandar.
 *
 * Qué pasaba hasta el 03/12/2026, que es lo que este test existe para que no
 * vuelva: `colapsado` salía sólo de `localStorage` y se aplicaba en todos los
 * anchos. Con la preferencia puesta en la computadora, el cajón del teléfono
 * se abría con **sólo los íconos** —el render se come los rótulos con
 * `{!colapsado && <span>}`— y los catorce grupos dejaban de desplegarse,
 * porque la rama `if (colapsado)` devuelve un `<Link>` pelado que navega en
 * vez del botón que abre los sub-ítems.
 *
 * Lo que lo volvía grave y no molesto: **no había cómo deshacerlo desde el
 * teléfono**. El botón que lo desarma es `hidden md:flex`, así que abajo de
 * `md` no existe. La preferencia se pone en un aparato y se sufre en el otro,
 * sin que nada las relacione.
 *
 * Es de la misma familia que `revisar-responsive` y `safariEnElTelefono`: no
 * rompe nada: no hay error, ni `tsc`, ni build, ni test en rojo, y en la
 * computadora se ve perfecto. Este repo no tiene tests de componentes, así que
 * se lee el archivo, como `botonesDeshabilitados.test.ts` lee el CSS.
 */

const fuente = readFileSync(join(process.cwd(), "components/Sidebar.tsx"), "utf8");

/** Si entraran los comentarios, el test se aprobaría con su propia explicación. */
const sinComentarios = fuente
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("el panel colapsado no llega al teléfono", () => {
  it("el botón que colapsa sigue siendo sólo de escritorio", () => {
    // Es la premisa de todo lo demás: si este botón apareciera en el teléfono,
    // la preferencia tendría salida ahí y este test sobraría.
    // Desde su `onClick` hasta el `>` que cierra la etiqueta: así se lee el
    // `className` de ese botón y no el de cualquier otro del archivo.
    const boton = sinComentarios.match(/onClick=\{alternarColapsado\}[\s\S]*?>/);
    expect(boton, "no encontré el botón de colapsar en components/Sidebar.tsx").not.toBeNull();
    expect(boton?.[0], "el botón de colapsar dejó de estar escondido en el teléfono").toContain(
      "hidden",
    );
    expect(boton?.[0]).toContain("md:flex");
  });

  it("lo que mira el render está limitado a escritorio", () => {
    // `colapsadoGuardado` es la preferencia; `colapsado` es lo que se dibuja.
    // Juntarlas de nuevo en una sola variable es exactamente el bug.
    expect(
      sinComentarios,
      "`colapsado` dejó de derivarse: el cajón del teléfono vuelve a salir sólo con íconos",
    ).toMatch(/const colapsado = colapsadoGuardado && esEscritorio;/);
  });

  it("el ancho se consulta de verdad, y no se adivina una sola vez", () => {
    // Sin la suscripción, agrandar o achicar la ventana no recalcularía nada y
    // el panel quedaría como estaba al cargar la página.
    expect(sinComentarios).toContain("matchMedia(ESCRITORIO)");
    expect(sinComentarios).toMatch(/addEventListener\("change"/);
    expect(sinComentarios, "el breakpoint tiene que ser el mismo `md` de Tailwind").toMatch(
      /ESCRITORIO = "\(min-width: 768px\)"/,
    );
  });

  it("la preferencia se sigue guardando", () => {
    // El teléfono no manda, pero tampoco pisa: quien colapsó el panel en la
    // computadora tiene que encontrarlo colapsado al volver.
    expect(sinComentarios).toContain("setColapsadoGuardado");
    expect(sinComentarios).toMatch(/localStorage\.setItem\(COLAPSADO_KEY/);
  });
});
