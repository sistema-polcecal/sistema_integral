/**
 * A quién se le manda una no conformidad por correo.
 *
 * **Mandar afuera es la única acción de este módulo que sale del sistema**, y
 * por eso los destinatarios no van tal cual vienen del cliente. En
 * `/rrhh/correo-novedades` salen de la tabla `usuarios`, filtrados en el
 * servidor; acá son texto que alguien tipea, así que acá se revisan.
 *
 * Lo que hace, y lo que no:
 *
 * - **Revisa la forma, no el dominio.** Quién puede recibir correo del
 *   sistema lo decide el Apps Script, que es el que tiene la lista; repetir
 *   esa regla acá sería tener dos listas que se van a separar. Lo que sí
 *   evita es intentar el envío con algo que no es una dirección, que vuelve
 *   como un fallo del servicio y no como «eso no es un mail».
 * - **Pone un tope.** No es contra un ataque —quien llega acá tiene sesión y
 *   acceso a Calidad— sino contra pegar una lista entera sin querer, que es
 *   el error de verdad.
 * - **Saca los repetidos**, para que nadie reciba el mismo correo dos veces.
 */

/** Cuántas personas, como mucho, en un envío. */
export const TOPE_DE_DESTINATARIOS = 10;

/** Deliberadamente laxa: algo@algo.algo. La lista buena la tiene Google. */
const PARECE_UNA_DIRECCION = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type Destinatarios =
  | { ok: true; destinatarios: string[] }
  | { ok: false; error: string };

export function leerDestinatarios(para: unknown): Destinatarios {
  const crudos = typeof para === "string" ? para.split(/[,;\s]+/) : [];
  const limpios = crudos.map((d) => d.trim()).filter(Boolean);

  if (limpios.length === 0) return { ok: false, error: "Falta a quién mandárselo." };

  const mal = limpios.find((d) => !PARECE_UNA_DIRECCION.test(d));
  if (mal) return { ok: false, error: `«${mal}» no parece una dirección de correo.` };

  const unicos = [...new Set(limpios)];
  if (unicos.length > TOPE_DE_DESTINATARIOS) {
    return {
      ok: false,
      error: `No se puede mandar a más de ${TOPE_DE_DESTINATARIOS} personas por vez.`,
    };
  }

  return { ok: true, destinatarios: unicos };
}
