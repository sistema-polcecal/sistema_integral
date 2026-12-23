/**
 * La carpeta de Drive donde se archivan las facturas que llegan, mes por mes.
 *
 * Es el otro lado del indicador de facturas del informe: **recibidas** es lo
 * que hay acá y **cargadas** es lo que tiene Odoo. Son dos mediciones por
 * caminos que no se tocan, y lo que importa es la diferencia — en noviembre de
 * 2026, 342 cargadas contra 332 recibidas.
 *
 * Cómo está armada de verdad, leída el 22/12/2026, porque nada de esto se
 * deduce y una suposición acá da un número creíble y equivocado:
 *
 * - La madre tiene **una subcarpeta por mes**, nombrada `MES AAAA` en
 *   mayúsculas y castellano: `NOVIEMBRE 2026`.
 * - Y tiene **cosas que no son meses**: una carpeta `2025` con los meses de ese
 *   año adentro, una `FACTURAS DE SERVICIO ELÉCTRICO` con subcarpetas por
 *   suministro, y PDFs sueltos. Por eso la carpeta del mes se busca por nombre
 *   exacto y nunca «la que más se le parece».
 * - Adentro **no hay subcarpetas**: los doce meses de 2026 tienen 0.
 * - Y no todo es PDF. Noviembre tenía 328 PDF y 4 fotos, y las 332 son las que
 *   el usuario cuenta. Por eso se cuenta **todo archivo que no sea carpeta**:
 *   una factura sacada con el teléfono es una factura recibida igual.
 *
 * Lo que esto NO hace, a propósito: no empareja un archivo con una factura de
 * Odoo. El nombre lo pone quien descarga —conviven `09-49342 LOGISTICA VW.pdf`,
 * `polcecal 21-12 - JUAN WEI.pdf` y `20180252763_001_00002_00003049 (1)
 * COPPERO.pdf`— así que cruzarlos sería «enlazar al que se le parece». Dos
 * totales y su diferencia dicen lo que hay que saber sin inventar nada. Esa
 * misma honestidad tiene un costo que conviene saber: un archivo duplicado
 * —el `(1)` de ahí arriba— suma como recibido, porque descartar por el nombre
 * sería una regla inventada sobre el dato de otro.
 */

import {
  obtenerToken, hayCredencialesGoogle, mensajeDeGoogle, cuentaDeServicio,
  SCOPE_DRIVE_LECTURA,
} from "@/lib/core/google";

const MIME_CARPETA = "application/vnd.google-apps.folder";

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

/** Un hijo de una carpeta de Drive, con lo poco que hace falta mirar. */
export interface HijoDeDrive {
  id: string;
  name: string;
  mimeType: string;
}

/** `2026-11` → `NOVIEMBRE 2026`, que es como están nombradas las carpetas. */
export function nombreDeCarpetaDeMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} ${a}`;
}

/**
 * Para comparar nombres de carpeta: sin acentos, sin mayúsculas y con los
 * espacios de más colapsados.
 *
 * Ningún mes del castellano lleva tilde, así que hoy esto no cambia ningún
 * resultado. Está igual porque el día que alguien escriba `DICIÉMBRE` el mes
 * desaparecería del informe sin que nada avise, y ése es el tipo de falla que
 * acá se paga con un número que parece cierto.
 */
const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/**
 * El id de la carpeta de ese mes entre los hijos de la madre, o `null`.
 *
 * `null` quiere decir **«no está»**, que la pantalla dice como «no se pudo
 * leer» y nunca como cero: un mes sin carpeta es un mes que nadie archivó
 * todavía, y escribir «0 recibidas» al lado de «342 cargadas» inventaría un
 * faltante de 342.
 */
export function elegirCarpetaDelMes(hijos: HijoDeDrive[], mes: string): string | null {
  const buscado = norm(nombreDeCarpetaDeMes(mes));
  const encontrada = hijos.find((h) => h.mimeType === MIME_CARPETA && norm(h.name) === buscado);
  return encontrada?.id ?? null;
}

export function carpetaDeFacturasConfigurada(): boolean {
  return hayCredencialesGoogle() && Boolean(process.env.GOOGLE_DRIVE_FACTURAS_FOLDER_ID);
}

/**
 * Los hijos de una carpeta, paginando.
 *
 * `nextPageToken` tiene que estar en `fields` o Google no lo manda y la
 * paginación se corta sola en la primera página sin decir nada — la misma
 * trampa que ya mordió en las comparativas. Y hace falta de verdad acá: los
 * meses traen entre 260 y 378 archivos, o sea más de una página de 200.
 */
async function hijosDe(token: string, carpetaId: string): Promise<HijoDeDrive[]> {
  const out: HijoDeDrive[] = [];
  let pagina: string | undefined;

  // 20 páginas son 4.000 archivos: diez veces el mes más cargado. El freno
  // existe para que un token repetido sea una lista corta y no una ruta colgada.
  for (let i = 0; i < 20; i++) {
    const p = new URLSearchParams({
      q: `'${carpetaId}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType)",
      pageSize: "200",
      // Hoy la carpeta está en «Mi unidad» y esto no cambia nada. Va igual
      // porque el día que alguien la mueva a una unidad compartida —que es lo
      // que ya pasó con la de PC Robot— Drive contesta **404 sin explicar por
      // qué**, y el informe diría «no se pudo leer» para siempre sin que nadie
      // sepa buscar acá.
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pagina) p.set("pageToken", pagina);

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${p}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(mensajeDeGoogle(res.status, await res.text(), cuentaDeServicio()));

    const json = await res.json();
    out.push(...((json.files ?? []) as HijoDeDrive[]));
    pagina = json.nextPageToken || undefined;
    if (!pagina) break;
  }
  return out;
}

/**
 * Cuántas facturas se recibieron en el mes, o `null` si no se pudo saber.
 *
 * Las tres formas de `null` —sin configurar, sin carpeta del mes, o Drive que
 * no contesta— se cuentan igual a propósito: en las tres el sistema **no sabe**,
 * y esa es la información. Distinguirlas en la pantalla pediría que el lector
 * supiera qué hacer con cada una, y lo único que puede hacer es avisar.
 */
export async function contarFacturasEnDrive(mes: string): Promise<number | null> {
  if (!carpetaDeFacturasConfigurada()) return null;
  const madre = process.env.GOOGLE_DRIVE_FACTURAS_FOLDER_ID ?? "";

  try {
    const token = await obtenerToken([SCOPE_DRIVE_LECTURA]);
    const carpetaId = elegirCarpetaDelMes(await hijosDe(token, madre), mes);
    if (!carpetaId) return null;

    const dentro = await hijosDe(token, carpetaId);
    return dentro.filter((h) => h.mimeType !== MIME_CARPETA).length;
  } catch {
    return null;
  }
}
