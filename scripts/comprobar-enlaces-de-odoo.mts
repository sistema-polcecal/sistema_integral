/**
 * Dice cuáles de los enlaces a Odoo que guarda el SdG siguen siendo válidos.
 *
 *   npx tsx scripts/comprobar-enlaces-de-odoo.mts
 *   ENV_PATH=.env.produccion npx tsx scripts/comprobar-enlaces-de-odoo.mts
 *
 * No escribe una sola línea, ni en Odoo ni en Supabase.
 *
 * ── POR QUÉ HACE FALTA ──────────────────────────────────────────
 *
 * El SdG guarda ids de Odoo en quince tablas, y un id **no significa nada
 * fuera de la instancia donde se leyó**. Producción estuvo apuntando a builds
 * de staging —tres mudanzas en cinco semanas, cada una una copia nueva de la
 * base— y recién el 01/12/2026 se conectó la instancia real. Todo lo que el
 * SdG escribió o leyó en el medio quedó con ids de una base que ya no es la
 * que mira.
 *
 * Lo que vuelve esto urgente y no cosmético: **un id que no existe falla
 * ruidosamente, pero un id que existe y es otra cosa no falla nunca**. El
 * enlace abre la orden equivocada, la ficha muestra el partner equivocado, y
 * nada en el sistema lo nota. Es exactamente «enlazar al que se le parece» con
 * otro nombre — ver la regla del final de CLAUDE.md.
 *
 * ── LA PRUEBA, Y POR QUÉ NO NECESITA SABER NADA MÁS ─────────────
 *
 * Casi todas estas tablas guardan **el id y el nombre juntos** (`2589` y
 * `P02589`). Eso alcanza: se le pregunta a la instancia conectada cómo se
 * llama el registro `2589` y se compara. Si no coincide, el enlace es de otra
 * base. No hace falta saber contra qué instancia se escribió originalmente, ni
 * tener la vieja a mano — que es justamente lo que no se puede conseguir,
 * porque los builds de staging se reciclan y desaparecen.
 *
 * `proveedores_odoo` es la excepción: guarda el id y no el nombre. Ahí la
 * prueba es el CUIT, que es con lo que se hizo el cruce (`cruzarProveedores`
 * no enlaza por nombre parecido, nunca), así que un partner cuyo `vat` no
 * coincide con el de la ficha es un enlace que no se sostiene.
 *
 * ── LOS CUATRO ESTADOS, QUE NO SON DOS ──────────────────────────
 *
 * - **coincide**: el id existe y se llama como decíamos. Sirve.
 * - **no existe**: el id no está en esta base. Rompe a la vista: el enlace da
 *   404. Molesto y honesto.
 * - **ES OTRO**: el id existe y es un registro distinto. Éste es el peligroso
 *   y el que justifica el script.
 * - **hecha a mano** (sólo `proveedores_odoo`): una persona enlazó este
 *   proveedor a este partner a propósito, con confirmación, aunque el CUIT no
 *   coincida o falte. Se lista aparte y **no hace salir con 1**.
 *
 * El cuarto existe para que el tercero siga queriendo decir una sola cosa:
 * «esto se escribió contra otra base». Si un enlace decidido a propósito se
 * contara como ES OTRO, el control quedaría rojo para siempre y nadie lo
 * miraría —y el día que apareciera un ES OTRO de verdad, tampoco—. No es un ES
 * OTRO perdonado: la marca (`enlazado_a_mano`) la escribe sólo la pantalla de
 * enlazar, nunca el cruce, y sin ella nada cambia. La decisión vive en
 * `lib/compras/veredictoDelEnlace.ts`, que es lo que tiene tests.
 */

import { readFileSync } from "node:fs";

/*
 * Todo lo que impide mirar sale con **2** y no con el 1 de Node: el 1 quiere
 * decir ES OTRO —«hay un enlace apuntando a otra base»— y «no pude mirar» es
 * otra cosa. Vale para la configuración (archivo de entorno, credenciales,
 * cliente) y para toda lectura que falle. Lo que nadie previó sale también con
 * 2, pero por `caidaDelScript` y con otra etiqueta —un rechazo sin dueño no
 * puede terminar leyéndose como un hallazgo, ni como una lectura fallida—.
 */
function terminarSinComprobar(motivo: string): never {
  console.error(`NO SE PUDO COMPROBAR: ${motivo}`);
  process.exit(2);
}
const motivoDe = (e: unknown) => String((e as Error)?.message ?? e);

/*
 * Un error que nadie previó **no es una lectura fallida**, y se imprime con otra
 * etiqueta y con el stack entero: la lógica de veredicto vive afuera de los
 * `try`, así que lo probable es un defecto del script, y quien lea «NO SE PUDO
 * COMPROBAR» iría a mirar la red y las credenciales. Sale igual con 2.
 */
function caidaDelScript(e: unknown): never {
  console.error(
    "ERROR INTERNO DEL SCRIPT (no es una lectura fallida: es un defecto de este código):\n" +
      String((e as Error)?.stack ?? e)
  );
  process.exit(2);
}
process.on("uncaughtException", caidaDelScript);
process.on("unhandledRejection", caidaDelScript);

/*
 * Lo que ya esté en el entorno gana sobre el archivo. Así se apunta a otra
 * instancia sin copiar la API key a un segundo archivo:
 *
 *   ODOO_URL=https://polcecal.odoo.com ODOO_DB=la-base \
 *     npx tsx scripts/comprobar-enlaces-de-odoo.mts
 */
const RUTA_ENV = process.env.ENV_PATH ?? ".env.local";
try {
  for (const linea of readFileSync(RUTA_ENV, "utf8").split(/\r?\n/)) {
    const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
} catch (e) {
  terminarSinComprobar(`no se pudo leer el archivo de entorno ${RUTA_ENV} — ${motivoDe(e)}`);
}

const { createClient } = await import("@supabase/supabase-js");
const { buscarLeer, dondeApuntaOdoo, hayCredencialesOdoo, avisoDeCredencialesFaltantes } =
  await import("../lib/odoo/client.ts");
const { normalizarCuit } = await import("../lib/core/cuit.ts");
const { veredictoDelEnlace } = await import("../lib/compras/veredictoDelEnlace.ts");
const { traerTodo } = await import("../lib/core/paginado.ts");

if (!hayCredencialesOdoo()) {
  terminarSinComprobar(avisoDeCredencialesFaltantes());
}

const apunta = dondeApuntaOdoo();
console.log(`Odoo: ${apunta.url}`);
console.log(`Base: ${apunta.base}${apunta.esStaging ? "   ← STAGING" : ""}`);
if (apunta.esStaging) {
  console.log(
    "\nOjo: esto compara los enlaces contra STAGING. Para saber si sirven en\n" +
      "producción hay que correrlo con ODOO_URL/ODOO_DB de la instancia real\n" +
      "(ENV_PATH=.env.produccion).\n"
  );
}
console.log();

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  terminarSinComprobar("faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
}
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
);

type Fila = Record<string, unknown>;

/**
 * Lee de a lotes: un `.in()` con cientos de ids arma una URL que Odoo rechaza.
 *
 * `active_test: false` no es decoración. Odoo le agrega `active = True` a todo
 * dominio sin que se lo pidan, así que un producto archivado vuelve como «no
 * existe» — y archivar es justamente lo que se le hace a un duplicado. La
 * primera corrida de esto dio siete productos de Calidad «inexistentes», y uno
 * se llamaba «Carbonilla (Archivado)». Archivado no es borrado: el enlace
 * sigue siendo correcto.
 */
async function leerPorId<T extends Fila>(modelo: string, ids: number[], campos: string[]): Promise<Map<number, T>> {
  const mapa = new Map<number, T>();
  for (let i = 0; i < ids.length; i += 200) {
    const lote = ids.slice(i, i + 200);
    const filas = await buscarLeer<T>(modelo, [["id", "in", lote]], campos, {
      contexto: { active_test: false },
    });
    for (const f of filas) mapa.set(f.id as number, f);
  }
  return mapa;
}

interface Caso {
  /** Cómo se llama en el informe. */
  titulo: string;
  tabla: string;
  modelo: string;
  /** La columna de Supabase con el id de Odoo. */
  columnaId: string;
  /** El campo de Odoo contra el que se compara, y la columna que lo guarda. */
  campo: string;
  columnaEsperada: string | null;
  /** Columnas extra que hay que traer de Supabase para el informe. */
  extra?: string[];
  /**
   * Nuestra marca de tiempo para esa fila, para el control de abajo. Sin esto
   * el caso se comprueba sólo por nombre, que para un modelo con secuencia no
   * alcanza.
   */
  columnaFecha?: string;
  /**
   * Si el registro de Odoo lo **creó el SdG** (una orden de compra, un
   * asiento) o si sólo lo **leyó** (un producto, un partner, un asiento que
   * cargó contabilidad). Decide qué se le exige a la fecha.
   */
  loCreamosNosotros?: boolean;
}

/**
 * EL CONTROL QUE DE VERDAD DISCRIMINA, Y POR QUÉ EL NOMBRE NO ALCANZA
 *
 * Medido el 02/12/2026 y es la trampa central de todo esto: comparar el nombre
 * dio **57 de 62 órdenes «coinciden»** contra la base real, y las 62 estaban
 * mal. Pasa porque las dos bases descienden de un ancestro común —staging es
 * una copia de producción— y la secuencia de `purchase.order` avanza igual en
 * las dos. El SdG creó su orden número 2589 de un lado y alguien creó la 2589
 * del otro: **mismo id, mismo nombre `P02589`, otra empresa y otra fecha.** El
 * nombre coincide justamente porque las bases son parientes.
 *
 * La fecha no se puede falsificar así:
 *
 * - Si el registro **lo creamos nosotros**, su `create_date` tiene que caer
 *   junto a nuestro `created_at`. La P02589 nuestra es del 20/11 18:32 y la
 *   P02589 de producción es del 16/11 14:06, cuatro días antes: no es la
 *   nuestra.
 * - Si el registro **sólo lo leímos**, no puede haber nacido después de que lo
 *   leímos. Un `create_date` posterior a nuestra marca es imposible y delata
 *   que ese id es de otra cosa.
 *
 * El margen es generoso a propósito —una orden tarda en crearse y los relojes
 * no están sincronizados—, porque lo que se busca son diferencias de días.
 */
const MARGEN_SEGUNDOS = 15 * 60;

const CASOS: Caso[] = [
  {
    titulo: "Órdenes de compra creadas por el SdG",
    tabla: "compras_odoo_ordenes",
    modelo: "purchase.order",
    columnaId: "odoo_order_id",
    campo: "name",
    columnaEsperada: "odoo_nombre",
    columnaFecha: "created_at",
    loCreamosNosotros: true,
  },
  {
    titulo: "Facturas del buzón ya enlazadas a un asiento",
    tabla: "facturas_proveedor",
    modelo: "account.move",
    columnaId: "odoo_move_id",
    campo: "name",
    columnaEsperada: "odoo_nombre",
    /*
     * `odoo_sincronizado_en` es **la última sincronización y no la creación**,
     * incluso para las filas con `odoo_conciliado_por = 'push'`: las dos del
     * 11/11/2026 lo tienen al mismo segundo, que es una corrida del cron
     * repasando asientos viejos. Por eso acá va la regla floja —el asiento no
     * puede haber nacido después de que lo sincronizamos— y no la estricta.
     *
     * La consecuencia hay que decirla: **esto no puede confirmar que un enlace
     * de factura esté bien**, sólo descartar los imposibles. Para confirmarlos
     * haría falta guardar cuándo se creó el asiento, que hoy no se guarda.
     */
    columnaFecha: "odoo_sincronizado_en",
    loCreamosNosotros: false,
  },
  {
    titulo: "Artículos del catálogo",
    tabla: "productos",
    modelo: "product.product",
    columnaId: "odoo_product_id",
    campo: "default_code",
    columnaEsperada: "odoo_default_code",
  },
  {
    titulo: "Productos de Calidad",
    tabla: "calidad_productos_odoo",
    modelo: "product.product",
    columnaId: "odoo_product_id",
    campo: "name",
    columnaEsperada: "odoo_product_nombre",
  },
  {
    titulo: "Productos de Compras",
    tabla: "compras_producto_odoo",
    modelo: "product.product",
    columnaId: "odoo_product_id",
    campo: "name",
    columnaEsperada: "odoo_product_nombre",
  },
  {
    titulo: "Remitos de Despacho",
    tabla: "despacho_ordenes_carga",
    modelo: "stock.picking",
    columnaId: "odoo_picking_id",
    campo: "name",
    columnaEsperada: "odoo_picking_name",
  },
  {
    titulo: "Asientos de voladuras (Cantera)",
    tabla: "cantera_voladuras",
    modelo: "account.move",
    columnaId: "vol_odoo_move_id",
    campo: "name",
    columnaEsperada: "vol_odoo_move_name",
    columnaFecha: "vol_odoo_leido_en",
    loCreamosNosotros: false,
  },
  {
    titulo: "Asientos de perforación (Cantera)",
    tabla: "cantera_voladuras",
    modelo: "account.move",
    columnaId: "perf_odoo_move_id",
    campo: "name",
    columnaEsperada: "perf_odoo_move_name",
    columnaFecha: "perf_odoo_leido_en",
    loCreamosNosotros: false,
  },
  {
    titulo: "Asientos de bochones (Cantera)",
    tabla: "cantera_bochones",
    modelo: "account.move",
    columnaId: "odoo_move_id",
    campo: "name",
    columnaEsperada: "odoo_move_name",
    columnaFecha: "odoo_leido_en",
    loCreamosNosotros: false,
  },
  {
    titulo: "Empresas",
    tabla: "empresas",
    modelo: "res.company",
    columnaId: "odoo_company_id",
    campo: "name",
    columnaEsperada: null,
    extra: ["nombre"],
  },
];

interface Resultado {
  titulo: string;
  total: number;
  coinciden: number;
  noExisten: { id: number; decia: string }[];
  sonOtro: { id: number; decia: string; esAhora: string }[];
  /** Enlaces que una persona decidió a propósito y no coinciden por CUIT. */
  hechasAMano?: { id: number; decia: string; esAhora: string; proveedorId: string; empresaId: string }[];
}

const resultados: Resultado[] = [];

/*
 * Lo que no se pudo leer. **No es 0 ni es ES OTRO**: «no encontré nada» y «no
 * miré» no pueden terminar en el mismo código de salida, porque un control que
 * no mira y sale bien es peor que uno que falla. Sale con 2, distinto del 1 de
 * ES OTRO, que quiere decir otra cosa.
 */
const noSePudoLeer: string[] = [];

for (const caso of CASOS) {
  const columnas = [
    caso.columnaId,
    caso.columnaEsperada,
    caso.columnaFecha,
    ...(caso.extra ?? []),
  ].filter(Boolean) as string[];
  const { data, error } = await db
    .from(caso.tabla)
    .select(columnas.join(", "))
    .not(caso.columnaId, "is", null);

  if (error) {
    console.log(`${caso.titulo}: no se pudo leer ${caso.tabla} — ${error.message}`);
    noSePudoLeer.push(`${caso.titulo} (${caso.tabla}): ${error.message}`);
    continue;
  }

  const filas = (data ?? []) as unknown as Fila[];
  if (!filas.length) {
    resultados.push({ titulo: caso.titulo, total: 0, coinciden: 0, noExisten: [], sonOtro: [] });
    continue;
  }

  const ids = [...new Set(filas.map((f) => Number(f[caso.columnaId])))];
  const pedidos = caso.columnaFecha ? [caso.campo, "create_date"] : [caso.campo];
  // Un fallo de Odoo (red, credenciales) tira, y sin atraparlo Node sale con 1,
  // que se leería como ES OTRO: «no pude preguntar» no es «hay un enlace a otra
  // base».
  let enOdoo: Map<number, Fila>;
  try {
    enOdoo = await leerPorId(caso.modelo, ids, pedidos);
  } catch (e) {
    console.log(`${caso.titulo}: no se pudo leer ${caso.modelo} en Odoo — ${motivoDe(e)}`);
    noSePudoLeer.push(`${caso.titulo} (Odoo ${caso.modelo}): ${motivoDe(e)}`);
    continue;
  }

  const r: Resultado = { titulo: caso.titulo, total: filas.length, coinciden: 0, noExisten: [], sonOtro: [] };
  for (const f of filas) {
    const id = Number(f[caso.columnaId]);
    const reg = enOdoo.get(id);
    const decia = caso.columnaEsperada ? String(f[caso.columnaEsperada] ?? "") : String(f[caso.extra![0]] ?? "");
    if (!reg) {
      r.noExisten.push({ id, decia });
      continue;
    }
    const ahora = reg[caso.campo] === false ? "" : String(reg[caso.campo] ?? "");

    // 1. El nombre. Necesario pero no suficiente: ver MARGEN_SEGUNDOS.
    if (caso.columnaEsperada !== null && decia && ahora && decia.trim() !== ahora.trim()) {
      r.sonOtro.push({ id, decia, esAhora: ahora });
      continue;
    }

    // 2. La fecha, que es la que no se puede falsificar por parentesco.
    const nuestraFecha = caso.columnaFecha ? f[caso.columnaFecha] : null;
    const suCreacion = reg.create_date;
    if (caso.columnaFecha && nuestraFecha && suCreacion && suCreacion !== false) {
      // Odoo devuelve "2026-11-16 14:06:14" en UTC y sin zona: hay que decírselo.
      const suyo = Date.parse(`${String(suCreacion).replace(" ", "T")}Z`);
      const nuestro = Date.parse(String(nuestraFecha));
      if (Number.isFinite(suyo) && Number.isFinite(nuestro)) {
        const difSeg = Math.round((suyo - nuestro) / 1000);
        const dias = (n: number) => `${(Math.abs(n) / 86400).toFixed(1)} días`;
        if (caso.loCreamosNosotros && Math.abs(difSeg) > MARGEN_SEGUNDOS) {
          r.sonOtro.push({
            id,
            decia: `${decia || id}, que creamos el ${String(nuestraFecha).slice(0, 16)}`,
            esAhora: `${ahora}, creada en Odoo el ${String(suCreacion).slice(0, 16)} — ${dias(difSeg)} de diferencia`,
          });
          continue;
        }
        if (!caso.loCreamosNosotros && difSeg > MARGEN_SEGUNDOS) {
          r.sonOtro.push({
            id,
            decia: `${decia || id}, que leímos el ${String(nuestraFecha).slice(0, 16)}`,
            esAhora: `${ahora}, nacida el ${String(suCreacion).slice(0, 16)} — después de que la leyéramos`,
          });
          continue;
        }
      }
    }
    r.coinciden++;
  }
  resultados.push(r);
}

// ── proveedores_odoo: la prueba es el CUIT, no el nombre ────────
{
  // `enlazado_a_mano` es la marca del cuarto estado. El orden es la clave
  // primaria: sin un orden estable, paginar repite o saltea filas.
  let enlaces: Fila[] | null = null;
  let errorDeLectura: string | null = null;
  try {
    enlaces = await traerTodo<Fila>((desde, hasta) =>
      db
        .from("proveedores_odoo")
        .select("proveedor_id, empresa_id, odoo_partner_id, enlazado_a_mano")
        .not("odoo_partner_id", "is", null)
        .order("proveedor_id")
        .order("empresa_id")
        .range(desde, hasta)
    );
  } catch (e) {
    errorDeLectura = motivoDe(e);
  }

  if (errorDeLectura) {
    console.log(`proveedores_odoo: no se pudo leer — ${errorDeLectura}`);
    noSePudoLeer.push(`Enlaces proveedor → partner (proveedores_odoo): ${errorDeLectura}`);
  } else {
    const filas = enlaces ?? [];
    const idsProv = [...new Set(filas.map((f) => f.proveedor_id as string))];
    const cuitPorProveedor = new Map<string, string | null>();
    const nombrePorProveedor = new Map<string, string>();
    // Si esta lectura falla y se la ignora, los mapas quedan vacíos y todo
    // enlace sale sin CUIT de nuestro lado: un informe de aspecto normal sobre
    // datos que no se leyeron.
    let porQueNoSePudo: string | null = null;
    let partners = new Map<number, Fila>();
    try {
      for (let i = 0; i < idsProv.length; i += 200) {
        const { data: provs, error: errorProvs } = await db
          .from("proveedores")
          .select("id, nombre, cuit")
          .in("id", idsProv.slice(i, i + 200));
        if (errorProvs) throw new Error(`proveedores: ${errorProvs.message}`);
        for (const p of provs ?? []) {
          cuitPorProveedor.set(p.id as string, (p.cuit as string | null) ?? null);
          nombrePorProveedor.set(p.id as string, p.nombre as string);
        }
      }
      const ids = [...new Set(filas.map((f) => Number(f.odoo_partner_id)))];
      partners = await leerPorId<Fila>("res.partner", ids, ["name", "vat"]);
    } catch (e) {
      porQueNoSePudo = motivoDe(e);
    }
    if (porQueNoSePudo) {
      console.log(`Enlaces proveedor → partner: no se pudo leer — ${porQueNoSePudo}`);
      noSePudoLeer.push(`Enlaces proveedor → partner (proveedores / Odoo res.partner): ${porQueNoSePudo}`);
    } else {
      const r: Resultado = {
        titulo: "Enlaces proveedor → partner de Odoo",
        total: filas.length,
        coinciden: 0,
        noExisten: [],
        sonOtro: [],
        hechasAMano: [],
      };
      let sinCuitDeNuestroLado = 0;
      for (const f of filas) {
        const id = Number(f.odoo_partner_id);
        const nombre = nombrePorProveedor.get(f.proveedor_id as string) ?? "?";
        const p = partners.get(id);
        const nuestro = normalizarCuit(cuitPorProveedor.get(f.proveedor_id as string) ?? null);
        const suyo = p ? normalizarCuit(p.vat === false ? null : (p.vat as string | null)) : null;
        const decia = nuestro ? `${nombre} (CUIT ${nuestro})` : `${nombre} (sin CUIT en el SdG)`;
        const esAhora = p ? `${p.name} (${suyo ? `CUIT ${suyo}` : "sin CUIT en Odoo"})` : "";

        // La decisión vive en `veredictoDelEnlace`, que es lo que tiene tests.
        const veredicto = veredictoDelEnlace({
          existeEnOdoo: !!p,
          enlazadoAMano: f.enlazado_a_mano === true,
          cuitNuestro: nuestro,
          cuitDeOdoo: suyo,
        });
        if (veredicto === "noExiste") r.noExisten.push({ id, decia: nombre });
        else if (veredicto === "coincide") r.coinciden++;
        else if (veredicto === "hechaAMano") {
          r.hechasAMano!.push({
            id,
            decia,
            esAhora,
            proveedorId: f.proveedor_id as string,
            empresaId: f.empresa_id as string,
          });
        }
        // El cruce sólo enlaza por CUIT, así que una ficha sin CUIT con enlace
        // guardado, y sin marca, es un resto de antes o de otra base: se informa
        // aparte.
        else if (veredicto === "sinCuitDeNuestroLado") sinCuitDeNuestroLado++;
        else r.sonOtro.push({ id, decia, esAhora });
      }
      resultados.push(r);
      if (sinCuitDeNuestroLado) {
        console.log(
          `Nota: ${sinCuitDeNuestroLado} enlaces cuelgan de una ficha sin CUIT. El cruce\n` +
            `no los pudo haber hecho por CUIT, así que no se pueden comprobar así.\n`
        );
      }
    }
  }
}

// ── El informe ──────────────────────────────────────────────────

let hayOtro = 0;
let hayFaltante = 0;

for (const r of resultados) {
  if (r.total === 0) {
    console.log(`· ${r.titulo}: sin enlaces guardados.`);
    continue;
  }
  const estado =
    r.sonOtro.length > 0 ? "ES OTRO" : r.noExisten.length > 0 ? "falta" : "ok";
  console.log(
    `${estado === "ok" ? "·" : "!"} ${r.titulo}: ${r.coinciden}/${r.total} coinciden` +
      (r.hechasAMano?.length ? `, ${r.hechasAMano.length} hechos a mano` : "") +
      (r.noExisten.length ? `, ${r.noExisten.length} no existen` : "") +
      (r.sonOtro.length ? `, ${r.sonOtro.length} SON OTRO REGISTRO` : "")
  );
  for (const x of r.sonOtro.slice(0, 10)) {
    console.log(`     id ${x.id}: decíamos «${x.decia}» y es «${x.esAhora}»`);
  }
  if (r.sonOtro.length > 10) console.log(`     … y ${r.sonOtro.length - 10} más`);
  for (const x of r.noExisten.slice(0, 10)) {
    console.log(`     id ${x.id}: «${x.decia}» no está en esta base`);
  }
  if (r.noExisten.length > 10) console.log(`     … y ${r.noExisten.length - 10} más`);
  hayOtro += r.sonOtro.length;
  hayFaltante += r.noExisten.length;
}

// Aparte y sin tocar `hayOtro`: son decisiones de una persona, no un enlace
// escrito contra otra base. Se listan completos porque son pocos y cada uno es
// algo que alguien quiso; si la lista creciera sin explicación, ahí hay algo
// que mirar.
const hechasAMano = resultados.flatMap((r) => r.hechasAMano ?? []);
if (hechasAMano.length) {
  console.log(`\nEnlaces hechos a mano (${hechasAMano.length}), que no coinciden por CUIT y no cuentan como error:`);
  for (const x of hechasAMano) {
    // proveedor y empresa bastan para ir a la fila: el enlace es por empresa y
    // un proveedor puede tener dos hechas a mano que sólo se distinguen en eso.
    console.log(
      `     proveedor ${x.proveedorId} · empresa ${x.empresaId} · partner ${x.id}: «${x.decia}» → «${x.esAhora}»`
    );
  }
}

console.log(`\nTotal: ${hayOtro} enlaces apuntan a otro registro, ${hayFaltante} a uno que no existe.`);
if (hayOtro) {
  console.log(
    "Los que apuntan a otro registro son los graves: no fallan, mienten.\n" +
      "Hay que borrarlos o rehacerlos antes de que alguien los siga."
  );
}
if (noSePudoLeer.length) {
  console.log(`\nNO SE PUDO COMPROBAR ${noSePudoLeer.length} cosa(s); el resultado de arriba está incompleto:`);
  for (const m of noSePudoLeer) console.log(`     ${m}`);
  console.log("Que no salga ES OTRO no quiere decir que esté bien: no se miró.");
}
// 1 = hay enlaces a otra base; 2 = no se pudo mirar; 0 = se miró todo y está bien.
process.exit(hayOtro ? 1 : noSePudoLeer.length ? 2 : 0);
