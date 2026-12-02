// ¿La planilla de Producción tiene la forma que el espejo espera? **Sólo lee.**
//
// POR QUÉ EXISTE
//
// `GOOGLE_SHEETS_PRODUCCION_ID` nunca estuvo cargada, así que el espejo de
// Producción —el único del sistema donde manda el SdG y la planilla es el
// reflejo— no escribió jamás. Al 30/11/2026 hay 11 partes cargados (del 31/10
// al 05/11) y los 11 dicen «Falta configurar GOOGLE_SHEETS_PRODUCCION_ID».
//
// Encender esa variable es una escritura a la planilla de producción, y ahí no
// hay ensayo: `espejarDia` escribe celda por celda con `USER_ENTERED` y no
// lee de vuelta, así que una pestaña renombrada, un encabezado con otra
// palabra o una fila del 31 que no existe se descubren **después** de haber
// escrito las otras dos pestañas. Este script es el ensayo que falta: hace las
// mismas lecturas que `espejo.ts` y resuelve las mismas decisiones
// —`filaDeLaFecha`, `comienzoDelBloqueDePorcentaje`, `celdasDeResumen`—
// importándolas, no copiándolas, y después dice qué pasaría con cada día
// pendiente. No escribe una sola celda.
//
// LO QUE NO CONTESTA
//
// Si la cuenta de servicio puede **editar**. Preguntárselo a Drive con un
// token de sólo lectura devuelve un `canEdit` que no se distingue de «no está
// compartida», y un diagnóstico que no se distingue de otro no sirve. Lo que
// hace en cambio es imprimir el correo de la cuenta de servicio, que es el
// dato que hace falta para compartirla. La prueba de verdad es el primer
// `Reintentar` desde la app.
//
// Uso:
//   npx tsx scripts/revisar-planilla-de-produccion.mts --id=<id de la planilla>
//   npx tsx scripts/revisar-planilla-de-produccion.mts          (usa la variable)
//
// Necesita `GOOGLE_SERVICE_ACCOUNT_JSON` y las claves de Supabase en
// `.env.local`. Sale 1 si algo impediría escribir un día.
import { readFileSync, existsSync } from "node:fs";

const env = new URL("../.env.local", import.meta.url);
if (existsSync(env)) {
  for (const line of readFileSync(env, "utf-8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const args = process.argv.slice(2);
const valorDe = (nombre: string) => {
  const a = args.find((x) => x.startsWith(`--${nombre}=`));
  return a ? a.slice(nombre.length + 3) : undefined;
};

const planilla = valorDe("id") ?? process.env.GOOGLE_SHEETS_PRODUCCION_ID ?? "";
if (!planilla) {
  console.error(
    "Falta el id de la planilla. Pasalo con --id=<id> o cargá GOOGLE_SHEETS_PRODUCCION_ID en .env.local.\n" +
      "El id es el tramo entre /d/ y /edit de la URL."
  );
  process.exit(1);
}

const { listarPestanas, leerValores, letraDeColumna } = await import("../lib/core/sheets.ts");
const { filaDeLaFecha, comienzoDelBloqueDePorcentaje, celdasDeResumen, porcentajeDeRotura } =
  await import("../lib/produccion/planilla.ts");
const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { traerRenglonesDePapel, armarElDia } = await import("../lib/produccion/consultas.ts");
const { fechaDeSheets } = await import("../lib/core/fechaDeSheets.ts");

/** Los mismos valores por defecto que `lib/produccion/espejo.ts`. */
const TAB_PRODUCCION = process.env.GOOGLE_SHEETS_PRODUCCION_TAB_PROD ?? "Resumen Producción";
const TAB_DESPACHO = process.env.GOOGLE_SHEETS_PRODUCCION_TAB_DESP ?? "Resumen Despacho";
const TAB_ROTURA = process.env.GOOGLE_SHEETS_PRODUCCION_TAB_ROT ?? "Resumen Rotura";
const FILA_MARCADOR = 3;
const FILA_ENCABEZADOS = 4;
const PRIMERA_FILA = 5;
/**
 * Se lee más abajo de la fila 34 que usa el espejo **a propósito**: la pregunta
 * que hay que contestar es justamente si la planilla llega al día 31, y con el
 * tope del código no se puede ver. Lo que mide es la planilla, no el código.
 */
const ULTIMA_FILA_MIRADA = 40;

const titulo = (t: string) => console.log(`\n── ${t} ${"─".repeat(Math.max(0, 68 - t.length))}`);
let rompe = 0;

const sa = (() => {
  try {
    return JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "{}").client_email as string;
  } catch {
    return undefined;
  }
})();

console.log(`Planilla: ${planilla}`);
if (sa) console.log(`Cuenta de servicio (tiene que estar como EDITOR): ${sa}`);

// ── Las pestañas ──────────────────────────────────────────────────────────
titulo("Pestañas");
const pestanas = await listarPestanas(planilla);
console.log(`La planilla tiene ${pestanas.length}: ${pestanas.join(" · ")}`);

const esperadas = [
  { nombre: TAB_PRODUCCION, siFalta: "vacio" as const },
  { nombre: TAB_DESPACHO, siFalta: "cero" as const },
  { nombre: TAB_ROTURA, siFalta: "cero" as const },
];

for (const p of esperadas) {
  if (!pestanas.includes(p.nombre)) {
    console.log(`ROMPE · no está la pestaña "${p.nombre}"`);
    rompe++;
  }
}
if (rompe > 0) {
  console.log(
    "\nUna pestaña que no está se arregla renombrándola en la planilla o cargando\n" +
      "GOOGLE_SHEETS_PRODUCCION_TAB_PROD / _TAB_DESP / _TAB_ROT con el nombre real."
  );
  process.exit(1);
}

// ── Los renglones del papel, que son las columnas ─────────────────────────
// Los mismos que usa el espejo, por la misma función: sólo los activos, en el
// mismo orden. Un `select()` propio acá podría traer otro conjunto y el ensayo
// diría que entran columnas que el día real no va a pedir.
const db = createAdminClient();
const renglones = await traerRenglonesDePapel(db);
const exportables = renglones.filter((r) => r.nombre_planilla);
console.log(
  `\nRenglones del papel activos: ${renglones.length}, de los cuales ${exportables.length} se exportan.`
);

// ── Los días que están esperando ──────────────────────────────────────────
const { data: partes } = await db
  .from("produccion_partes")
  .select("fecha, turno, sheets_pendiente")
  .not("sheets_pendiente", "is", null)
  .order("fecha");
const diasPendientes = [...new Set((partes ?? []).map((p) => p.fecha as string))];
console.log(
  `Partes esperando la planilla: ${partes?.length ?? 0}, en ${diasPendientes.length} días` +
    (diasPendientes.length ? ` (${diasPendientes[0]} … ${diasPendientes[diasPendientes.length - 1]})` : "")
);

// ── Pestaña por pestaña ───────────────────────────────────────────────────
const filasPorPestana = new Map<string, Map<string, number | null>>();
/** Lo que hace falta para rearmar las celdas en el diff, sin leer dos veces. */
const formaPorPestana = new Map<string, { encabezados: string[]; comienzoPct: number | null }>();

for (const p of esperadas) {
  titulo(p.nombre);

  const encabezados =
    (await leerValores(planilla, `${p.nombre}!A${FILA_ENCABEZADOS}:BZ${FILA_ENCABEZADOS}`))[0] ?? [];
  const columnaA = await leerValores(
    planilla,
    `${p.nombre}!A${PRIMERA_FILA}:A${ULTIMA_FILA_MIRADA}`,
    { sinFormato: true }
  );

  // Las fechas de la columna A, una por una, **como las lee el espejo**: lo que
  // cuenta es que `fechaDeSheets` las resuelva, no que la celda tenga algo.
  //
  // La diferencia no es cosmética y ya mintió una vez. Contando celdas con
  // texto, el "TOTAL MES" de la fila 36 entraba en la cuenta: el informe decía
  // «31 fechas, de la fila 5 a la 36» sobre un libro que tiene 30 días del 5 al
  // 34, y con eso la advertencia de los meses de 31 **no se imprimía**, que es
  // justo la que hacía falta. Un renglón que cuenta una cosa y se rotula como
  // otra confirma lo que no pasó.
  const fechas: { fila: number; iso: string }[] = [];
  const noFechas: number[] = [];
  for (let i = 0; i < columnaA.length; i++) {
    const crudo = columnaA[i]?.[0];
    if (!String(crudo ?? "").trim()) continue;
    const iso = fechaDeSheets(crudo);
    if (iso) fechas.push({ fila: PRIMERA_FILA + i, iso });
    else noFechas.push(PRIMERA_FILA + i);
  }
  console.log(
    `Encabezados en la fila ${FILA_ENCABEZADOS}: ${encabezados.filter((c) => String(c ?? "").trim()).length} con texto.`
  );
  console.log(
    `Fechas en la columna A: ${fechas.length}` +
      (fechas.length
        ? `, de la fila ${fechas[0].fila} (${fechas[0].iso}) a la ${fechas[fechas.length - 1].fila} (${fechas[fechas.length - 1].iso})`
        : "")
  );
  if (noFechas.length > 0) {
    console.log(
      `           (y ${noFechas.length} fila${noFechas.length > 1 ? "s" : ""} con texto que no es una fecha: ${noFechas.join(", ")} — el espejo no las toca)`
    );
  }
  if (fechas.length > 0 && fechas.length < 31) {
    console.log(
      `MIRAR · son ${fechas.length} días, del ${fechas[0].iso} al ${fechas[fechas.length - 1].iso}.\n` +
        "        Un día fuera de ese rango no tiene fila y queda pendiente: no se adivina."
    );
  }

  // El marcador de Rotura, que decide dónde arranca el bloque de porcentajes.
  let comienzoPct: number | null = null;
  if (p.nombre === TAB_ROTURA) {
    const fila3 = (await leerValores(planilla, `${p.nombre}!A${FILA_MARCADOR}:BZ${FILA_MARCADOR}`))[0] ?? [];
    comienzoPct = comienzoDelBloqueDePorcentaje(fila3);
    if (comienzoPct === null) {
      console.log(
        `ROMPE · no está el marcador "% ROTURA / PRODUCCIÓN" en la fila ${FILA_MARCADOR}.\n` +
          "        Sin él los porcentajes caerían encima de las unidades, así que no se escriben."
      );
      rompe++;
    } else {
      console.log(`Marcador del bloque de porcentajes: columna ${comienzoPct + 1}.`);
    }
  }

  // Las columnas, resueltas con la misma función que usa el espejo.
  const hasta = comienzoPct ?? encabezados.length;
  const r = celdasDeResumen(
    encabezados,
    exportables,
    Object.fromEntries(exportables.map((x) => [x.id, 0])),
    { desde: 1, hasta, siFalta: p.siFalta }
  );
  console.log(`Renglones que encuentran su columna: ${r.celdas.length} de ${exportables.length}.`);
  for (const n of r.sinColumna) {
    console.log(`ROMPE · la pestaña no tiene columna para "${n}"`);
    rompe++;
  }

  // Y la fila de cada día que está esperando.
  const filas = new Map<string, number | null>();
  for (const f of diasPendientes) filas.set(f, filaDeLaFecha(columnaA, f, PRIMERA_FILA));
  filasPorPestana.set(p.nombre, filas);
  formaPorPestana.set(p.nombre, { encabezados, comienzoPct });
}

// ── Qué pasaría con cada día pendiente ────────────────────────────────────
titulo("Los días que están esperando");
if (diasPendientes.length === 0) {
  console.log("Ninguno.");
} else {
  for (const f of diasPendientes) {
    const porPestana = esperadas.map((p) => {
      const fila = filasPorPestana.get(p.nombre)?.get(f) ?? null;
      return `${p.nombre.replace("Resumen ", "")}: ${fila === null ? "SIN FILA" : `fila ${fila}`}`;
    });
    const falta = porPestana.some((x) => x.includes("SIN FILA"));
    if (falta) rompe++;
    console.log(`${falta ? "ROMPE · " : "ok     · "}${f}  ${porPestana.join("  ")}`);
  }
  console.log(
    "\nSIN FILA quiere decir que la fecha no está una sola vez en la columna A:\n" +
      "o no está —el libro es de un mes y esa fecha cae afuera— o está dos veces.\n" +
      "No se adivina, en los dos casos."
  );
}

// ── Qué cambiaría cada celda ──────────────────────────────────────────────
//
// Es la pregunta que la estructura sola no contesta, y la que importa cuando la
// planilla **ya tiene datos**: el espejo escribe con `USER_ENTERED` y no lee de
// vuelta, así que encender la variable pisa lo que esté puesto, venga de donde
// venga. Esto arma exactamente las mismas celdas que `espejarDia` —por
// `armarElDia` y `celdasDeResumen`, las mismas funciones— y las compara con lo
// que hay. No escribe nada.
if (args.includes("--sin-diff")) {
  console.log("\n(Se salteó la comparación celda por celda: --sin-diff)");
} else {
  titulo("Qué cambiaría en la planilla");

  /**
   * Dos celdas dicen lo mismo.
   *
   * Numérica cuando las dos son números: la planilla guarda `70` y el espejo
   * manda `"70"`, y el % de rotura va sin redondear —`porcentajeDeRotura`
   * devuelve la división entera— contra una celda que lo guardó con los
   * decimales que tenía. Comparar los textos marcaría como cambio lo que es el
   * mismo número escrito distinto, y un diff que avisa de más no lo mira nadie.
   */
  const mismoValor = (antes: string, despues: string): boolean => {
    const a = String(antes ?? "").trim();
    const b = String(despues ?? "").trim();
    if (a === b) return true;
    if (a === "" || b === "") return false;
    const na = Number(a);
    const nb = Number(b);
    if (Number.isNaN(na) || Number.isNaN(nb)) return false;
    return Math.abs(na - nb) <= Math.max(1e-9, Math.abs(nb) * 1e-9);
  };

  let celdasQuePisan = 0;

  for (const fecha of diasPendientes) {
    const dia = await armarElDia(db, fecha);
    const cambios: string[] = [];
    let iguales = 0;
    let vacias = 0;

    for (const p of esperadas) {
      const fila = filasPorPestana.get(p.nombre)?.get(fecha) ?? null;
      const forma = formaPorPestana.get(p.nombre);
      if (fila === null || !forma) continue;

      const valores =
        p.nombre === TAB_PRODUCCION
          ? dia.produccion
          : p.nombre === TAB_DESPACHO
            ? dia.despacho
            : dia.rotura;

      const hasta = forma.comienzoPct ?? forma.encabezados.length;
      const aEscribir = celdasDeResumen(forma.encabezados, dia.renglonesDePapel, valores, {
        desde: 1,
        hasta,
        siFalta: p.siFalta,
      }).celdas;

      // El segundo bloque de Rotura, igual que en `espejo.ts`.
      if (p.nombre === TAB_ROTURA && forma.comienzoPct !== null) {
        const pct: Record<string, string> = {};
        for (const r of dia.renglonesDePapel) {
          pct[r.id] = porcentajeDeRotura(dia.rotura[r.id] ?? 0, dia.produccion[r.id] ?? 0);
        }
        aEscribir.push(
          ...celdasDeResumen(forma.encabezados, dia.renglonesDePapel, pct, {
            desde: forma.comienzoPct,
            hasta: forma.encabezados.length,
          }).celdas
        );
      }

      const actuales = (await leerValores(planilla, `${p.nombre}!A${fila}:BZ${fila}`, { sinFormato: true }))[0] ?? [];

      for (const c of aEscribir) {
        const antes = String(actuales[c.columna] ?? "");
        if (mismoValor(antes, c.valor)) {
          iguales++;
          continue;
        }
        if (antes.trim() === "") {
          vacias++;
          continue;
        }
        celdasQuePisan++;
        cambios.push(
          `      ${p.nombre.replace("Resumen ", "").padEnd(10)} ${letraDeColumna(c.columna)}${fila} ` +
            `"${forma.encabezados[c.columna]}": ${antes} → ${c.valor === "" ? "(vacío)" : c.valor}`
        );
      }
    }

    const estado =
      cambios.length > 0 ? `PISA ${cambios.length}` : iguales + vacias > 0 ? "sin pisar nada" : "sin celdas";
    console.log(`${fecha} · ${estado}  (iguales ${iguales}, celdas vacías que se llenan ${vacias})`);
    for (const c of cambios) console.log(c);
  }

  if (celdasQuePisan > 0) {
    console.log(
      `\nMIRAR · ${celdasQuePisan} celdas ya tienen otro número y el espejo las pisaría.\n` +
        "        Acá manda el sistema y no hay lectura de vuelta, así que esto no se\n" +
        "        resuelve escribiendo: o el parte del SdG está mal cargado, o lo que\n" +
        "        hay en la planilla lo puso el ▶ GUARDAR DÍA viejo y hay que decidir\n" +
        "        cuál de los dos es el bueno."
    );
  }
}

titulo("Resultado");
console.log(rompe === 0 ? "ROMPE 0 · la planilla tiene la forma que el espejo espera." : `ROMPE ${rompe}`);
process.exit(rompe === 0 ? 0 : 1);
