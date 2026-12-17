/**
 * Crear un Google Doc en Drive a partir de un `.docx`.
 *
 * Se sube el archivo pidiéndole a Drive que lo guarde como documento de Google
 * (`mimeType: application/vnd.google-apps.document`): Drive hace la conversión
 * y deja un Doc editable, con el encabezado, el pie, las tablas y las imágenes
 * del `.docx`. Es la misma subida multipart que usa el backup de la base
 * (`scripts/backup/subir-a-drive.mts`), sólo que con conversión.
 *
 * LA CARPETA TIENE QUE ESTAR EN UNA UNIDAD COMPARTIDA
 *
 * Una cuenta de servicio no tiene cuota de Drive (ver `SCOPE_DRIVE` en
 * `lib/core/google.ts`): subir a "Mi unidad" de una persona falla con
 * "Service Accounts do not have storage quota" aunque la carpeta esté
 * compartida como editor. En una unidad compartida el dueño del archivo es la
 * unidad, y ahí sí entra. Por eso hay que pasar `supportsAllDrives=true`.
 */

import { cuentaDeServicio, mensajeDeGoogle, obtenerToken, SCOPE_DRIVE } from "./google";

export const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MIME_DOC_DE_GOOGLE = "application/vnd.google-apps.document";

/** La subida multipart de Drive llega hasta 5 MB; más arriba hace falta la reanudable. */
const LIMITE_MULTIPART = 5 * 1024 * 1024;

export function urlDelDocumento(id: string): string {
  return `https://docs.google.com/document/d/${id}/edit`;
}

/**
 * Lo que dijo Google, dicho para quien tiene que arreglarlo. El error de cuota
 * es el que aparece si la carpeta no está en una unidad compartida, y su
 * mensaje original no dice qué hacer.
 */
export function explicarErrorDeSubida(estado: number, cuerpo: string): string {
  if (cuerpo.includes("storageQuotaExceeded") || cuerpo.includes("do not have storage quota")) {
    return (
      "La cuenta de servicio no tiene cuota de Drive: la carpeta de destino está en " +
      '"Mi unidad" de alguien, no en una unidad compartida. Hay que poner la carpeta en una unidad ' +
      `compartida y agregar a ${cuentaDeServicio() ?? "la cuenta de servicio"} como Colaborador o Administrador de contenido.`
    );
  }
  const mensaje = mensajeDeGoogle(estado, cuerpo, cuentaDeServicio());
  // Con un 403 "compartila como editor" es sólo la mitad: en la "Mi unidad" de una persona
  // la cuenta de servicio no puede crear archivos ni siendo editora.
  if (estado === 403) {
    return (
      `${mensaje} La carpeta tiene que estar en una unidad compartida, y la cuenta de servicio ` +
      "agregada a esa unidad como Colaborador o superior (para poder crear el documento y reemplazar el contenido del anterior)."
    );
  }
  return mensaje;
}

/** El cuerpo multipart: los metadatos (nombre, tipo destino y carpeta) y el contenido del `.docx`. */
export function armarCuerpoMultipart(
  nombre: string,
  carpetaId: string,
  docx: Buffer,
  limite: string
): Buffer {
  return Buffer.concat([
    Buffer.from(
      `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify({ name: nombre, mimeType: MIME_DOC_DE_GOOGLE, parents: [carpetaId] }) +
        `\r\n--${limite}\r\nContent-Type: ${MIME_DOCX}\r\n\r\n`
    ),
    docx,
    Buffer.from(`\r\n--${limite}--`),
  ]);
}

export interface DocumentoCreado {
  id: string;
  nombre: string;
  url: string;
}

export async function crearDocumentoDesdeDocx(
  nombre: string,
  docx: Buffer,
  carpetaId: string
): Promise<DocumentoCreado> {
  if (docx.length > LIMITE_MULTIPART) {
    throw new Error(
      `El documento pesa ${(docx.length / 1024 / 1024).toFixed(1)} MB y Drive acepta hasta 5 MB en una subida simple.`
    );
  }

  const token = await obtenerToken([SCOPE_DRIVE]);
  const limite = "-------sdg-doc-limite";
  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${limite}`,
      },
      body: new Uint8Array(armarCuerpoMultipart(nombre, carpetaId, docx, limite)),
    }
  );
  if (!res.ok) throw new Error(explicarErrorDeSubida(res.status, await res.text()));

  const json = (await res.json()) as { id: string; name: string };
  return { id: json.id, nombre: json.name, url: urlDelDocumento(json.id) };
}

// ── Reemplazar el que ya estaba ──────────────────────────────

/**
 * La búsqueda de los Docs de esa carpeta con ese nombre exacto. Las comillas y
 * las barras del nombre se escapan: sin eso un nombre con una comilla rompería
 * la consulta.
 */
export function consultaDeDocumentosConNombre(nombre: string, carpetaId: string): string {
  const literal = nombre.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `name = '${literal}' and '${carpetaId}' in parents and mimeType = '${MIME_DOC_DE_GOOGLE}' and trashed = false`;
}

async function buscarDocumentos(nombre: string, carpetaId: string): Promise<string[]> {
  const token = await obtenerToken([SCOPE_DRIVE]);
  const parametros = new URLSearchParams({
    q: consultaDeDocumentosConNombre(nombre, carpetaId),
    fields: "files(id)",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    corpora: "allDrives",
    pageSize: "100",
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${parametros}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(explicarErrorDeSubida(res.status, await res.text()));
  return ((await res.json()).files ?? []).map((f: { id: string }) => f.id);
}

export interface DocumentoGenerado extends DocumentoCreado {
  /** `true` si ya había un Doc con ese nombre y se le reemplazó el contenido; `false` si se creó uno. */
  sobrescrito: boolean;
}

/** Reemplaza el contenido de un Doc que ya existe, conservando su id, su link y su historial de versiones. */
async function sobrescribirDocumento(id: string, docx: Buffer): Promise<void> {
  const token = await obtenerToken([SCOPE_DRIVE]);
  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&supportsAllDrives=true&fields=id,mimeType`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": MIME_DOCX },
      body: new Uint8Array(docx),
    }
  );
  if (!res.ok) throw new Error(explicarErrorDeSubida(res.status, await res.text()));
}

/**
 * Deja el informe en la carpeta: si ya hay un Doc con ese nombre, le reemplaza
 * el contenido; si no, lo crea.
 *
 * POR QUÉ SOBRESCRIBIR Y NO BORRAR Y CREAR
 *
 * Escribir sobre un archivo que ya existe usa el espacio de su dueño, no el de
 * la cuenta de servicio: alcanza con ser EDITORA de la carpeta, aunque esté en
 * la "Mi unidad" de una persona. Crear uno nuevo, en cambio, lo deja a nombre
 * de la cuenta de servicio, que no tiene cuota. Además el Doc conserva su link
 * y el historial de versiones —lo escrito a mano antes de regenerar se puede
 * recuperar desde ahí— y no queda nada en la papelera.
 *
 * Sólo se toca un Doc de esa carpeta con ese nombre exacto: ni los PDF, ni los
 * informes de otros meses.
 */
export async function generarDocumentoDesdeDocx(
  nombre: string,
  docx: Buffer,
  carpetaId: string
): Promise<DocumentoGenerado> {
  const [existente] = await buscarDocumentos(nombre, carpetaId);
  if (existente) {
    await sobrescribirDocumento(existente, docx);
    return { id: existente, nombre, url: urlDelDocumento(existente), sobrescrito: true };
  }
  try {
    return { ...(await crearDocumentoDesdeDocx(nombre, docx, carpetaId)), sobrescrito: false };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    // Sin cuota para crearlo, la salida es que alguien lo cree vacío: después el sistema lo completa.
    if (m.includes("no tiene cuota de Drive")) {
      throw new Error(
        `No hay un documento llamado «${nombre}» en la carpeta, y la cuenta de servicio no puede crearlo (no tiene cuota de Drive). ` +
          `Creá a mano un Google Doc vacío con ese nombre exacto en la carpeta y volvé a generar: el sistema lo completa.`
      );
    }
    throw e;
  }
}
