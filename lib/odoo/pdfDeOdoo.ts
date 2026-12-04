/**
 * Bajar de Odoo el PDF oficial de un registro, el mismo que sale de *Imprimir*.
 *
 * Es **el mismo** archivo que imprime una persona desde Odoo, no uno parecido
 * generado acá. Eso importa porque son los papeles que ve el proveedor.
 *
 * ## Por qué el camino es tan raro
 *
 * Medido contra staging el 10 y el 11/09/2026. Las tres puertas obvias están
 * cerradas para un cliente JSON-RPC con API key:
 *
 * | camino | resultado |
 * |---|---|
 * | `ir.actions.report._render_qweb_pdf` por RPC | **bloqueado**: "Private methods cannot be called remotely" |
 * | `ir.actions.report.render_qweb_pdf` (el público viejo) | **no existe** en la 17 |
 * | `mail.template.generate_email` | **no existe** en la 17 (pasó a privado) |
 * | `/web/session/authenticate` con la API key → `/report/pdf/...` | **`AccessDenied`** y sin cookie |
 *
 * Lo último no es un permiso que falte: las API keys de Odoo tienen alcance
 * `rpc` y **no abren sesión web**, que es lo único que habilita el endpoint de
 * reportes. Guardar una contraseña de usuario de Odoo era la salida, y es la
 * que esto evita.
 *
 * La puerta que sí abre es el **compositor de correo**: al crear un
 * `mail.compose.message` con una plantilla que lleva el reporte adjunto, Odoo
 * lo renderiza y lo guarda como `ir.attachment`. Todo con `create` y `read`, o
 * sea ORM público. Es el mismo mecanismo por el que en la base ya había un
 * `Orden de compra - P01766.pdf` colgado de una orden.
 *
 * **Y no manda ningún correo.** El correo sale recién con `action_send_mail`,
 * que acá no se llama nunca. Verificado sobre la P02420 el 11/09/2026: el
 * adjunto queda colgado del compositor y no de la orden, el chatter no se mueve
 * y el `write_date` de la orden no cambia. Vuelto a verificar el 04/12/2026 del
 * lado del remito, sobre el `WH/IN/02341`: `write_date` igual antes y después
 * y los mensajes del chatter en 3 y 3.
 *
 * Lo que queda atrás: el registro del compositor, que es un modelo transitorio
 * y lo limpia el autovacuum de Odoo. El adjunto lo borramos nosotros —el
 * `unlink` está permitido, probado—, así que no se acumulan PDFs.
 *
 * ## De qué depende que siga andando
 *
 * De que en Odoo exista una `mail.template` sobre ese modelo **con el informe
 * adjunto**. No es un detalle de implementación: es la única puerta, así que si
 * alguien le saca el informe a esa plantilla esto deja de funcionar. Por eso el
 * error lo dice con todas las letras y **quien llama aporta cómo se arregla**,
 * que es lo que lo convierte en un diagnóstico: mandar a revisar la plantilla
 * de compras cuando el que falló fue el remito no ayuda a nadie.
 */

import { buscarLeer, llamar } from "./client";

/** Qué papel de Odoo se quiere, y qué decir si no se puede. */
export interface QuePapel {
  /** El modelo del registro: `purchase.order`, `stock.picking`. */
  modelo: string;
  /** El nombre técnico del reporte, que es lo estable. */
  reporte: string;
  /**
   * Cómo se arregla en Odoo si la plantilla perdió el informe, en castellano y
   * nombrando la plantilla de ese modelo. Va pegado al error.
   */
  comoSeArregla: string;
}

export interface PapelDeOdoo {
  /** Como lo nombra Odoo: `Orden de compra - P02420.pdf`. */
  nombre: string;
  contenido: Buffer;
}

/**
 * No se resuelve por xmlid a propósito: `ir.model.data` está cerrado para el
 * usuario de integración ("You are not allowed to access 'Datos del modelo'"),
 * así que el nombre técnico del reporte es lo más estable que hay a mano.
 */
async function idDelReporte(reporte: string): Promise<number> {
  const [r] = await buscarLeer<{ id: number }>(
    "ir.actions.report",
    [["report_name", "=", reporte]],
    ["id"],
    { limite: 1 }
  );

  if (!r) {
    throw new Error(
      `Odoo no tiene el reporte ${reporte}. Sin él no hay PDF oficial que bajar: ` +
        `hay que revisarlo en Odoo (Ajustes → Técnico → Informes).`
    );
  }

  return r.id;
}

/**
 * La plantilla de correo de ese modelo que lleva ese reporte adjunto.
 *
 * Se toma la de id más bajo para que sea siempre la misma y el resultado no
 * dependa del orden en que Odoo las devuelva. Para `purchase.order` sirven dos
 * —"Compra: orden de compra" y "Compra: recordatorio de proveedor"— y las dos
 * adjuntan el mismo reporte, así que el PDF sale igual con cualquiera; para
 * `stock.picking` hay una sola, medido el 04/12/2026.
 */
async function idDeLaPlantilla(
  modelo: string,
  reporteId: number,
  comoSeArregla: string
): Promise<number> {
  const [plantilla] = await buscarLeer<{ id: number }>(
    "mail.template",
    [
      ["model", "=", modelo],
      ["report_template_ids", "in", [reporteId]],
    ],
    ["id"],
    { limite: 1, orden: "id asc" }
  );

  if (!plantilla) {
    throw new Error(
      `Ninguna plantilla de correo de Odoo lleva adjunto ese informe, y es por ahí ` +
        `que el SdG consigue el PDF. ${comoSeArregla}`
    );
  }

  return plantilla.id;
}

/**
 * El PDF oficial de un registro de Odoo.
 *
 * El nombre del archivo lo pone Odoo y se devuelve tal cual: incluye el del
 * registro, así que puede traer barras —`… - WH/IN/02341.pdf`— y acentos. Quien
 * lo sirva tiene que armar la cabecera con `cabeceraDeDescarga()`.
 */
export async function papelDeOdoo(que: QuePapel, registroId: number): Promise<PapelDeOdoo> {
  const reporteId = await idDelReporte(que.reporte);
  const plantillaId = await idDeLaPlantilla(que.modelo, reporteId, que.comoSeArregla);

  /*
   * El contexto va completo porque el compositor de la 17 lo exige así:
   * `default_res_id` (en singular) ya no se acepta —tira "Uso obsoleto de
   * 'default_res_id'"— y sin `default_template_id` el cómputo de adjuntos no
   * corre, así que no se genera nada y el PDF vuelve vacío.
   */
  const compositorId = await llamar<number>(
    "mail.compose.message",
    "create",
    [
      {
        model: que.modelo,
        composition_mode: "comment",
        template_id: plantillaId,
        res_ids: JSON.stringify([registroId]),
      },
    ],
    {
      context: {
        default_model: que.modelo,
        default_res_ids: [registroId],
        default_template_id: plantillaId,
        default_composition_mode: "comment",
        active_model: que.modelo,
        active_id: registroId,
        active_ids: [registroId],
      },
    }
  );

  const [compositor] = await llamar<{ attachment_ids: number[] }[]>(
    "mail.compose.message",
    "read",
    [[compositorId], ["attachment_ids"]]
  );

  const adjuntos = compositor?.attachment_ids ?? [];
  if (!adjuntos.length) {
    throw new Error(
      `Odoo creó el correo de ${que.modelo} ${registroId} pero no generó el PDF adjunto. ` +
        `Suele ser que la plantilla perdió el informe. ${que.comoSeArregla}`
    );
  }

  try {
    const archivos = await buscarLeer<{
      id: number;
      name: string;
      mimetype: string;
      datas: string | false;
    }>("ir.attachment", [["id", "in", adjuntos]], ["name", "mimetype", "datas"]);

    const pdf = archivos.find((a) => a.mimetype === "application/pdf" && a.datas);
    if (!pdf || typeof pdf.datas !== "string") {
      throw new Error(
        `El adjunto que generó Odoo para ${que.modelo} ${registroId} no es un PDF ` +
          `(${archivos.map((a) => a.mimetype).join(", ") || "sin adjuntos legibles"}).`
      );
    }

    return { nombre: pdf.name, contenido: Buffer.from(pdf.datas, "base64") };
  } finally {
    /*
     * Se borra siempre, también si la lectura falló: si no, cada descarga deja
     * un PDF colgado en el Odoo del grupo. Y si el borrado falla no se rompe
     * nada —el PDF ya se leyó, o ya falló por otra cosa—: queda en el log.
     *
     * Que esto tiene que estar adentro de un `finally` no es teórico: el
     * 04/12/2026, probando el camino del remito, un script que se cayó entre
     * leer el adjunto y borrarlo dejó el 23710 colgado en staging y hubo que ir
     * a borrarlo a mano.
     */
    try {
      await llamar("ir.attachment", "unlink", [adjuntos]);
    } catch (e) {
      console.error(
        `No se pudo borrar el adjunto temporal ${adjuntos.join(", ")} en Odoo:`,
        e instanceof Error ? e.message : String(e)
      );
    }
  }
}
