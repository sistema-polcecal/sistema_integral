/**
 * Volver número las celdas de `Cantidad` que el sistema dejó como texto en la
 * planilla de RECEPCIÓN de carbonilla (`GOOGLE_SHEETS_CARBONILLA_ID`).
 *
 * **POR QUÉ HACE FALTA.** Hasta el 15/12/2026 `cantidadComoSeEscribe()`
 * devolvía `"19,80"`, un string con coma, confiando en que `USER_ENTERED` lo
 * interpretara con la configuración regional de la planilla. El `locale` del
 * libro es `es_MX`, donde el decimal es el punto, así que esas celdas entraron
 * como **texto** y `RESUMEN POR DIA ` no las suma. El arreglo del código sólo
 * alcanza a lo que se escriba de ahora en más: lo ya escrito hay que pisarlo.
 *
 * **Mide primero y escribe sólo con `--aplicar`.** Y nunca escribe un número
 * que no haya comprobado: el valor sale del neto de la recepción en la base, y
 * si lo que dice la celda no coincide con él, esa fila se informa y **no se
 * toca** — una diferencia ahí no es un problema de formato y pisarla sería
 * tapar otra cosa.
 *
 *   npx tsx --env-file=.env.local scripts/corregir-cantidades-de-texto-en-la-planilla-de-carbonilla.mts
 *   npx tsx --env-file=.env.local scripts/corregir-cantidades-de-texto-en-la-planilla-de-carbonilla.mts --aplicar
 */

import { createClient } from "@supabase/supabase-js";
import { obtenerToken, SCOPE_SHEETS_LECTURA } from "../lib/core/google";
import { escribirCeldas } from "../lib/core/sheets";
import {
  PESTANA_DEL_DETALLE,
  cantidadComoSeEscribe,
  netoDeLaRecepcion,
} from "../lib/despacho/recepcion";

const APLICAR = process.argv.includes("--aplicar");
/**
 * Pisar también las celdas que **son** número pero no coinciden con el neto.
 *
 * Va aparte de `--aplicar` a propósito: lo otro es un cambio de tipo que no
 * toca el valor, y esto cambia lo que dice la planilla. Una diferencia así
 * puede ser un error de tipeo o puede ser que la balanza esté mal cargada, y
 * la segunda no se arregla pisando la celda. Quien lo use tiene que haber
 * mirado la línea del informe —que trae el bruto, la tara y la orden— y haber
 * decidido que el neto es el bueno.
 *
 * El 15/12/2026 se usó una vez: la fila 715 tenía 18.24 contra un neto de
 * 18.42 (36.800 − 18.380 kg), una transposición de alguien que estaba
 * pasando esas celdas a número a mano.
 */
const TAMBIEN_VALORES = process.argv.includes("--tambien-valores");
const PLANILLA = process.env.GOOGLE_SHEETS_CARBONILLA_ID!;
/** La columna `C`, `Cantidad`. 0 = A. */
const COLUMNA_CANTIDAD = 2;

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
);

interface Celda {
  effectiveValue?: Record<string, unknown>;
  formattedValue?: string;
}

async function main() {
  const { data, error } = await admin
    .from("despacho_recepciones")
    .select("id, fecha, peso_bruto_kg, peso_tara_kg, sheets_fila, odoo_purchase_name")
    .not("sheets_fila", "is", null)
    .order("sheets_fila");
  if (error) throw new Error(error.message);

  const recepciones = data ?? [];
  console.log(`Recepciones con fila en la planilla: ${recepciones.length}`);
  if (recepciones.length === 0) return;

  const filas = recepciones.map((r) => r.sheets_fila as number);
  const desde = Math.min(...filas);
  const hasta = Math.max(...filas);

  const token = await obtenerToken([SCOPE_SHEETS_LECTURA]);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${PLANILLA}` +
      `?includeGridData=true&ranges=${encodeURIComponent(`${PESTANA_DEL_DETALLE}!A${desde}:G${hasta}`)}` +
      `&fields=${encodeURIComponent("sheets/data/rowData/values(effectiveValue,formattedValue)")}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const cuerpo = (await res.json()) as {
    sheets?: { data?: { rowData?: { values?: Celda[] }[] }[] }[];
  };
  const grilla = cuerpo.sheets?.[0]?.data?.[0]?.rowData ?? [];

  /*
   * **Una fila que dos recepciones dicen tener no se toca.** Medido el
   * 15/12/2026, la 711 la reclaman dos —una con neto 14,48 y otra con 20,84— y
   * no hay forma de saber desde acá cuál la escribió: el libro no guarda el id
   * de la recepción, al revés que la planilla de stock, que lleva el del
   * movimiento en la `K`. Elegir una sería escribir un número inventado en la
   * celda de la otra, y en una planilla que se suma eso no se nota nunca.
   */
  const cuantasReclaman = new Map<number, number>();
  for (const r of recepciones) {
    const f = r.sheets_fila as number;
    cuantasReclaman.set(f, (cuantasReclaman.get(f) ?? 0) + 1);
  }
  const repetidas = [...cuantasReclaman.entries()].filter(([, n]) => n > 1).map(([f]) => f);

  const aCorregir: { fila: number; dice: string; valor: number }[] = [];
  const discrepan: string[] = [];
  let yaNumero = 0;

  for (const r of recepciones) {
    const fila = r.sheets_fila as number;
    if (repetidas.includes(fila)) continue;
    const celda = grilla[fila - desde]?.values?.[COLUMNA_CANTIDAD];
    const ev = celda?.effectiveValue;
    if (!ev) continue;
    if ("numberValue" in ev) {
      yaNumero++;
      /*
       * Ser número no alcanza: también tiene que ser EL número. Una celda que
       * alguien corrigió a mano puede haber quedado bien de tipo y mal de
       * valor, y eso en una planilla que se suma no se nota nunca. Se informa
       * y no se toca: una diferencia acá no es un problema de formato.
       */
      const esta = Number(ev.numberValue);
      const neto = netoDeLaRecepcion(r).toneladas;
      if (neto !== null && Math.abs(esta - cantidadComoSeEscribe(neto)) > 0.011) {
        discrepan.push(
          `fila ${fila}: la celda tiene ${esta} y el neto de la recepción es ` +
            `${cantidadComoSeEscribe(neto)} — es número pero no coincide ` +
            `(bruto ${r.peso_bruto_kg} kg − tara ${r.peso_tara_kg} kg, orden ${r.odoo_purchase_name ?? "—"})`
        );
        if (TAMBIEN_VALORES) {
          aCorregir.push({ fila, dice: String(esta), valor: cantidadComoSeEscribe(neto) });
        }
      }
      continue;
    }
    if (!("stringValue" in ev)) continue;

    const dice = String(celda?.formattedValue ?? "");
    const neto = netoDeLaRecepcion(r).toneladas;
    if (neto === null) {
      discrepan.push(`fila ${fila}: la celda dice «${dice}» y la recepción no tiene neto`);
      continue;
    }
    const valor = cantidadComoSeEscribe(neto);

    // Lo que dice la celda, leído como lo escribió el sistema: coma decimal.
    const comoTexto = Number(dice.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(comoTexto) || Math.abs(comoTexto - valor) > 0.011) {
      discrepan.push(
        `fila ${fila}: la celda dice «${dice}» y el neto de la recepción es ${valor} — no se toca`
      );
      continue;
    }
    aCorregir.push({ fila, dice, valor });
  }

  console.log(`  ya estaban como número: ${yaNumero}`);
  console.log(`  texto que se puede corregir: ${aCorregir.length}`);
  console.log(`  texto que NO se toca: ${discrepan.length}`);
  for (const d of discrepan) console.log(`    ${d}`);
  if (repetidas.length > 0) {
    console.log(`  filas que dos recepciones reclaman, salteadas: ${repetidas.join(", ")}`);
    for (const f of repetidas) {
      for (const r of recepciones.filter((x) => x.sheets_fila === f)) {
        console.log(
          `    fila ${f}: ${r.id.slice(0, 8)} · ${r.fecha} · neto ${netoDeLaRecepcion(r).toneladas} · ` +
            `orden ${r.odoo_purchase_name ?? "—"}`
        );
      }
    }
  }

  if (aCorregir.length === 0) {
    console.log("\nNo hay nada que corregir.");
    return;
  }

  console.log("\nFilas a corregir (fila · dice · queda):");
  for (const c of aCorregir) console.log(`  ${String(c.fila).padStart(5)}  «${c.dice}»  ->  ${c.valor}`);

  if (!APLICAR) {
    console.log("\nSin --aplicar no se escribió nada.");
    return;
  }

  await escribirCeldas(
    PLANILLA,
    aCorregir.map((c) => ({
      pestana: PESTANA_DEL_DETALLE,
      columna: COLUMNA_CANTIDAD,
      fila: c.fila,
      valor: c.valor,
    }))
  );
  console.log(`\nEscritas ${aCorregir.length} celdas.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
