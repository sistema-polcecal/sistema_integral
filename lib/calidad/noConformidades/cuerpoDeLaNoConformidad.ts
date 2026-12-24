/**
 * Lo que llega a las rutas de no conformidades, validado.
 *
 * Vive acá y no adentro de la ruta por la razón de siempre en este repo: las
 * rutas no tienen tests, así que la decisión de si algo es válido se saca a
 * `lib/` para poder probarla.
 *
 * **LAS REGLAS VAN EN `superRefine` Y NO EN EL TIPO DE CADA CAMPO**, y eso no
 * es estilo. `problemaEnCastellano()` de `lib/core/validar.ts` rearma el texto
 * de un `invalid_type` o un `too_small` a partir del código del problema e
 * **ignora el `message` que uno le ponga al campo**: un `z.string().min(1,
 * "Falta el cliente")` saldría como «Falta cliente.» y perdería la frase que
 * explica de qué cliente se habla. Lo único que respeta el mensaje propio es
 * la rama `default`, que es donde caen los `custom` — o sea los de
 * `superRefine`. Es lo que deja cumplir las dos reglas del repo a la vez: los
 * mensajes escritos a mano de `cuerpoDeLaMuestra.ts`, y «todos los problemas
 * juntos y no de a uno» (REG-T-15).
 */

import { z } from "zod";
import { validar } from "@/lib/core/validar";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Texto que una persona tipeó: vacío y sólo espacios son lo mismo que ausente. */
function texto(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const limpio = v.trim();
  return limpio === "" ? null : limpio;
}

export interface QuejaQueLlega {
  cliente: string;
  remito: string | null;
  fecha_carga: string | null;
  producto_id: string | null;
  descripcion: string;
  detectada_el: string | null;
}

export type Validado<K extends string, T> =
  | ({ ok: true } & Record<K, T>)
  | { ok: false; errores: string[] };

const esquemaQueja = z
  .object({
    cliente: z.unknown().optional(),
    remito: z.unknown().optional(),
    fecha_carga: z.unknown().optional(),
    producto_id: z.unknown().optional(),
    descripcion: z.unknown().optional(),
    detectada_el: z.unknown().optional(),
  })
  .superRefine((c, ctx) => {
    if (texto(c.cliente) === null) {
      ctx.addIssue({ code: "custom", message: "Falta el cliente que reclamó." });
    }
    if (texto(c.descripcion) === null) {
      ctx.addIssue({ code: "custom", message: "Falta decir qué pasó." });
    }
    const carga = texto(c.fecha_carga);
    if (carga !== null && !FECHA.test(carga)) {
      ctx.addIssue({ code: "custom", message: "La fecha de carga tiene que ser AAAA-MM-DD." });
    }
    const detectada = texto(c.detectada_el);
    if (detectada !== null && !FECHA.test(detectada)) {
      ctx.addIssue({ code: "custom", message: "La fecha de detección tiene que ser AAAA-MM-DD." });
    }
  });

export function validarQueja(cuerpo: unknown): Validado<"queja", QuejaQueLlega> {
  const r = validar(esquemaQueja, cuerpo);
  if (!r.ok) return { ok: false, errores: r.problemas };

  const c = r.datos;
  return {
    ok: true,
    queja: {
      cliente: texto(c.cliente)!,
      remito: texto(c.remito),
      fecha_carga: texto(c.fecha_carga),
      producto_id: texto(c.producto_id),
      descripcion: texto(c.descripcion)!,
      detectada_el: texto(c.detectada_el),
    },
  };
}

const esquemaCierre = z
  .object({ que_se_hizo: z.unknown().optional() })
  .superRefine((c, ctx) => {
    // Un cierre vacío afirma que se intervino. Lo frena acá y además el check
    // `nc_cierre_dice_que_se_hizo` de la tabla, porque el cliente admin no
    // pasa por esta ruta.
    if (texto(c.que_se_hizo) === null) {
      ctx.addIssue({ code: "custom", message: "Falta decir qué se hizo." });
    }
  });

export function validarCierre(cuerpo: unknown): Validado<"cierre", { que_se_hizo: string }> {
  const r = validar(esquemaCierre, cuerpo);
  if (!r.ok) return { ok: false, errores: r.problemas };
  return { ok: true, cierre: { que_se_hizo: texto(r.datos.que_se_hizo)! } };
}

export interface CorreccionQueLlega {
  descripcion?: string;
  que_se_hizo?: string | null;
  respondida_el?: string | null;
  cliente?: string | null;
  remito?: string | null;
  fecha_carga?: string | null;
  producto_id?: string | null;
}

/**
 * `strict()`: **`estado` no entra por acá.**
 *
 * Cerrar es su propia acción y tiene su propia regla —decir qué se hizo—. Si
 * corregir pudiera escribir `estado`, se cerraría por la puerta de al lado sin
 * pasar por `validarCierre`. El `unrecognized_keys` de zod lo dice solo, y su
 * texto («Sobra: estado.») ya está en castellano en `problemaEnCastellano`.
 */
const esquemaCorreccion = z
  .object({
    descripcion: z.unknown().optional(),
    que_se_hizo: z.unknown().optional(),
    respondida_el: z.unknown().optional(),
    cliente: z.unknown().optional(),
    remito: z.unknown().optional(),
    fecha_carga: z.unknown().optional(),
    producto_id: z.unknown().optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    for (const [campo, nombre] of [
      ["respondida_el", "La fecha de respuesta"],
      ["fecha_carga", "La fecha de carga"],
    ] as const) {
      const v = texto(c[campo]);
      if (v !== null && !FECHA.test(v)) {
        ctx.addIssue({ code: "custom", message: `${nombre} tiene que ser AAAA-MM-DD.` });
      }
    }
    if ("descripcion" in c && c.descripcion !== undefined && texto(c.descripcion) === null) {
      ctx.addIssue({ code: "custom", message: "La descripción no puede quedar vacía." });
    }
  });

export function validarCorreccion(cuerpo: unknown): Validado<"correccion", CorreccionQueLlega> {
  const r = validar(esquemaCorreccion, cuerpo);
  if (!r.ok) return { ok: false, errores: r.problemas };

  const c = r.datos;
  const correccion: CorreccionQueLlega = {};
  // Sólo se copia lo que vino: un campo ausente es «no lo toques», y uno en
  // blanco es «vacialo». Distinguirlos es lo que deja borrar un remito mal
  // tipeado sin tener que mandar el resto de la fila.
  if (c.descripcion !== undefined) correccion.descripcion = texto(c.descripcion)!;
  if (c.que_se_hizo !== undefined) correccion.que_se_hizo = texto(c.que_se_hizo);
  if (c.respondida_el !== undefined) correccion.respondida_el = texto(c.respondida_el);
  if (c.cliente !== undefined) correccion.cliente = texto(c.cliente);
  if (c.remito !== undefined) correccion.remito = texto(c.remito);
  if (c.fecha_carga !== undefined) correccion.fecha_carga = texto(c.fecha_carga);
  if (c.producto_id !== undefined) correccion.producto_id = texto(c.producto_id);
  return { ok: true, correccion };
}
