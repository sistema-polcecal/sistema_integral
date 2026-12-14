/**
 * Sube un archivo a una carpeta de Drive y limpia los backups viejos.
 *
 * Lo llama el workflow .github/workflows/backup.yml después de hacer el dump.
 * Reutiliza la misma cuenta de servicio que Compras y Mantenimiento, así que no
 * hay credenciales nuevas que administrar.
 *
 * IMPORTANTE: la carpeta tiene que estar en una UNIDAD COMPARTIDA. Una cuenta de
 * servicio no tiene cuota de Drive: subir a "Mi unidad" de una persona falla con
 * "Service Accounts do not have storage quota" aunque la carpeta esté compartida
 * como editor. En una unidad compartida los archivos son de la unidad, no de
 * quien los sube, y ahí sí entra.
 *
 * Uso:
 *   GOOGLE_SERVICE_ACCOUNT_JSON=... GOOGLE_DRIVE_BACKUPS_FOLDER_ID=... \
 *     npx tsx scripts/backup/subir-a-drive.mts <archivo> [--retener 30]
 */
import { statSync } from "node:fs";
import { open } from "node:fs/promises";
import { basename } from "node:path";
import { obtenerToken, SCOPE_DRIVE, mensajeDeGoogle, cuentaDeServicio } from "../../lib/core/google.ts";

const archivo = process.argv[2];
if (!archivo) {
  console.error("Falta el archivo a subir");
  process.exit(1);
}

const iRetener = process.argv.indexOf("--retener");
const retenerDias = iRetener > -1 ? Number(process.argv[iRetener + 1]) : 30;

const carpeta = process.env.GOOGLE_DRIVE_BACKUPS_FOLDER_ID;
if (!carpeta) {
  console.error("Falta GOOGLE_DRIVE_BACKUPS_FOLDER_ID");
  process.exit(1);
}

const PREFIJO = "sdg-backup-";

/**
 * Traduce el error de cuota, que es el que va a aparecer si la carpeta no está
 * en una unidad compartida. El mensaje de Google no dice qué hacer.
 */
function explicar(estado: number, cuerpo: string): string {
  if (cuerpo.includes("storageQuotaExceeded") || cuerpo.includes("do not have storage quota")) {
    return (
      "La cuenta de servicio no tiene cuota de Drive: la carpeta de destino está en " +
      '"Mi unidad" de alguien, no en una unidad compartida. Hay que crear una unidad ' +
      `compartida, poner la carpeta ahí y agregar a ${cuentaDeServicio() ?? "la cuenta de servicio"} ` +
      "como Administrador de contenido o Colaborador."
    );
  }
  return mensajeDeGoogle(estado, cuerpo, cuentaDeServicio());
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(1);

const token = await obtenerToken([SCOPE_DRIVE]);
const nombre = basename(archivo);
const tamano = statSync(archivo).size;

// ── Subir ────────────────────────────────────────────────────
// Upload reanudable, para cualquier tamaño.
//
// Hasta el 14/12/2026 esto era un multipart de un solo request —metadatos y
// contenido juntos—, que Google acepta hasta 5 MB, con un `process.exit(1)`
// arriba de ese límite. El 18/11/2026 el dump lo cruzó y **el backup dejó de
// subirse 27 días** sin que nadie se enterara: el workflow fallaba y el único
// aviso era el mail de Actions.
//
// Lo que importa de los números, medidos ese día sobre los 77 archivos que
// había en la unidad: el promedio de los diez más viejos es 1,61 MB y el de
// los diez más nuevos 4,18 MB; el último que entró pesó 4,88 MB y el primero
// que no entró, 10,1. O sea que el límite no se cruzó por un pico sino por
// crecimiento sostenido, y **cualquier límite nuevo se vuelve a cruzar**. Por
// eso el reemplazo no es un límite más alto.
//
// Es un solo camino a propósito, aunque para 2 MB el multipart ahorre un
// request: el camino que corre es el camino que está probado, y uno que sólo
// se usara abajo de cierto tamaño dejaría de usarse para siempre justo el día
// que el dump crece, que es el día en que hace falta que funcione.

/** Google exige que cada trozo, salvo el último, sea múltiplo de 256 KiB. */
const TROZO = 8 * 1024 * 1024;
const REINTENTOS = 5;

const inicio = await fetch(
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,size",
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "application/octet-stream",
      "X-Upload-Content-Length": String(tamano),
    },
    body: JSON.stringify({ name: nombre, parents: [carpeta] }),
  }
);
if (!inicio.ok) {
  console.error(explicar(inicio.status, await inicio.text()));
  process.exit(1);
}

// La sesión viaja en el header `location`, y es la URL a la que van los
// trozos. Sin ella no hay nada que reintentar, así que se corta acá.
const sesion = inicio.headers.get("location");
if (!sesion) {
  console.error(
    "Google abrió la sesión de subida pero no devolvió su URL (header `location`). " +
      "Sin eso no hay a dónde mandar el contenido."
  );
  process.exit(1);
}

/**
 * Cuántos bytes tiene Google ya guardados de esta sesión.
 *
 * Se pregunta con un PUT sin cuerpo y `Content-Range: bytes * /total`. Hay que
 * preguntarlo después de cada fallo en vez de reenviar desde donde uno cree:
 * un trozo puede haber llegado entero y haberse perdido la respuesta, y
 * reenviarlo a ciegas desuniría el offset del que Google lleva.
 *
 * Un 308 **sin** header `Range` no es un error: quiere decir que todavía no
 * recibió nada, o sea 0.
 */
async function yaRecibidos(): Promise<number> {
  const r = await fetch(sesion!, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Range": `bytes */${tamano}` },
  });
  if (r.status === 200 || r.status === 201) return tamano;
  if (r.status !== 308) {
    console.error(explicar(r.status, await r.text()));
    process.exit(1);
  }
  const rango = r.headers.get("range");
  return rango ? Number(rango.split("-")[1]) + 1 : 0;
}

const fh = await open(archivo, "r");
let subido: { id: string; name: string } | undefined;
let desde = 0;
let fallos = 0;

while (desde < tamano) {
  const hasta = Math.min(desde + TROZO, tamano) - 1;
  const buf = Buffer.alloc(hasta - desde + 1);
  await fh.read(buf, 0, buf.length, desde);

  let respuesta: Response | undefined;
  let estado = 0; // 0 = se cortó la conexión antes de tener respuesta
  let detalle = "";
  try {
    respuesta = await fetch(sesion, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Range": `bytes ${desde}-${hasta}/${tamano}`,
      },
      body: buf,
    });
    estado = respuesta.status;
  } catch (e) {
    detalle = e instanceof Error ? e.message : String(e);
  }

  // El último trozo contesta con el archivo ya creado.
  if (estado === 200 || estado === 201) {
    subido = await respuesta!.json();
    break;
  }

  // 308 es "voy bien, seguí". El offset lo manda Google y no se deduce: es él
  // quien decide cuánto aceptó.
  if (estado === 308) {
    const rango = respuesta!.headers.get("range");
    desde = rango ? Number(rango.split("-")[1]) + 1 : hasta + 1;
    fallos = 0;
    console.log(`  ${mb(desde)} de ${mb(tamano)} MB`);
    continue;
  }

  const reintentable = estado === 0 || estado === 429 || estado >= 500;
  if (!reintentable) {
    console.error(explicar(estado, detalle || (await respuesta!.text())));
    process.exit(1);
  }
  if (++fallos > REINTENTOS) {
    console.error(
      `La subida falló ${REINTENTOS} veces seguidas en el byte ${desde} de ${tamano} ` +
        `(${estado || "conexión cortada"}). ${detalle}`
    );
    process.exit(1);
  }
  const espera = 2 ** fallos * 1000;
  console.warn(`  reintento ${fallos}/${REINTENTOS} en ${espera / 1000}s (${estado || "conexión cortada"})`);
  await new Promise((r) => setTimeout(r, espera));
  desde = await yaRecibidos();
}

await fh.close();

if (!subido) {
  console.error("La subida terminó el archivo sin que Google confirmara el alta.");
  process.exit(1);
}
console.log(`Subido: ${subido.name} (${mb(tamano)} MB, id ${subido.id})`);

// ── Retención ────────────────────────────────────────────────
// Se limpian los backups más viejos que `retenerDias`. Sólo los que llevan el
// prefijo, para no tocar nada que alguien haya puesto en la misma carpeta.
if (!Number.isFinite(retenerDias) || retenerDias <= 0) {
  console.log("Sin retención configurada: no se limpia nada.");
  process.exit(0);
}

const corte = new Date(Date.now() - retenerDias * 86_400_000).toISOString();
const params = new URLSearchParams({
  q: `'${carpeta}' in parents and trashed = false and name contains '${PREFIJO}' and createdTime < '${corte}'`,
  fields: "files(id, name, createdTime)",
  supportsAllDrives: "true",
  includeItemsFromAllDrives: "true",
  pageSize: "100",
});

const listado = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
  headers: { Authorization: `Bearer ${token}` },
});
if (!listado.ok) {
  // No es fatal: el backup ya está arriba, que es lo que importa.
  console.warn(`No se pudo listar para limpiar: ${explicar(listado.status, await listado.text())}`);
  process.exit(0);
}

const viejos = (await listado.json()).files ?? [];
console.log(`Backups con más de ${retenerDias} días: ${viejos.length}`);

// Se mandan a la PAPELERA, no se borran. Son dos permisos distintos y la
// diferencia es la que tenía esto roto desde siempre: `files.delete` borra
// para siempre y en una unidad compartida lo permite sólo "Administrador de
// contenido"; marcar `trashed = true` lo permite "Colaborador", que es el rol
// que esta cuenta tiene — medido el 14/12/2026 sobre la unidad "Backups SdG":
// `canDeleteChildren: false`, `canTrashChildren: true`, y por archivo
// `canDelete: false`, `canTrash: true`.
//
// Lo que lo volvió invisible es que con DELETE Google **no contesta 403 sino
// 404**. El código de acá manejaba el 403 con un mensaje que explicaba
// exactamente esto, y nunca llegó a imprimirse: el 404 caía en el aviso
// genérico, que se lee como "no existe" y manda a buscar el problema al lado
// equivocado. Resultado: 77 backups y 235 MB acumulados con una retención
// de 30 días configurada.
//
// La papelera de una unidad compartida se vacía sola a los 30 días, así que
// el efecto final es el mismo — y mientras tanto se puede deshacer, que para
// backups es mejor que el borrado definitivo.
for (const f of viejos as { id: string; name: string }[]) {
  const aLaPapelera = await fetch(
    `https://www.googleapis.com/drive/v3/files/${f.id}?supportsAllDrives=true`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (aLaPapelera.ok) {
    console.log(`  a la papelera ${f.name}`);
    continue;
  }

  // 403 y 404 son acá el mismo motivo —falta de permiso, que Drive informa de
  // las dos formas— y conviene decirlo una vez y salir en vez de repetir el
  // intento por cada archivo.
  if (aLaPapelera.status === 403 || aLaPapelera.status === 404) {
    console.warn(
      `  No se puede limpiar ${f.name} (${aLaPapelera.status}): a esta cuenta le falta permiso ` +
        "en la unidad compartida. Hace falta al menos Colaborador, que es el rol que permite mandar " +
        "a la papelera. El backup de hoy quedó subido igual, pero los viejos NO se van a limpiar."
    );
    process.exit(0);
  }
  console.warn(`  No se pudo limpiar ${f.name} (${aLaPapelera.status})`);
}
