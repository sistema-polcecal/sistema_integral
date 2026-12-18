import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PATCH as patchDeUno } from "../[id]/route";
import {
  ACCIONES_DE_LOTE, MAXIMO_POR_TANDA, destinoDeLote, motivoQueNoEntra,
  type AccionDeLote, type FilaDeLote,
} from "@/lib/compras/lote";

/**
 * Mover varios pedidos con una sola acción: poner en espera o sacar de la
 * espera. La decisión de qué entra está en
 * [lib/compras/lote.ts](../../../../../lib/compras/lote.ts).
 *
 * ── ACÁ NO SE AVANZA DE ETAPA ───────────────────────────────────────────────
 *
 * Las dos acciones frenan y destraban, y ninguna mueve el pedido al paso
 * siguiente. El único paso que podría moverse de a muchos es
 * `SIN_INICIAR → EN_COMPARATIVA`, y ése lo hace
 * `compras/requerimientos/pasar-a-comparativa`, que tiene la cadencia medida
 * para Google —anota el pendiente de todos primero, exporta diez por vez,
 * espera un segundo entre una y otra y comparte un solo caché—. Esta ruta no
 * la tiene: hace `exportarRequerimiento` + `exportarSeguimiento` por id, cada
 * uno con su caché y sin pausa. Por eso `avanzar` no es una acción válida y
 * llega como 400. El porqué completo está en `entraAlLote`.
 *
 * ── CADA ID SE HACE COMO LA ACCIÓN DE UNO SOLO, PORQUE ES ESA ACCIÓN ────────
 *
 * Se recorren **de a uno** y por cada uno se llama al `PATCH` de
 * `requerimientos/[id]`, no a una copia: así el permiso de esa fila —en
 * `PARA_COMPRAR` el paso es de quien la tiene asignada y de nadie más—, el
 * guardado, el historial con autor y la exportación a las dos planillas son
 * exactamente los de la acción individual y no hay una segunda versión de
 * esas reglas que se pueda desalinear. La exportación, por lo mismo, la
 * protege el `PATCH` (que anota el pendiente si Google falla) y no esta ruta.
 *
 * **Un fallo no cancela a los demás.** Un lote que se deshace entero porque la
 * séptima fila era de otro es peor que uno que mueve seis y dice cuál no pudo:
 * cada id contesta su propio `ok` y su propio error.
 *
 * Lo que no hace, a propósito: avanzar de etapa, y con eso los destinos que
 * piden un dato del diálogo (proveedor, costos, a quién le toca aprobar) o una
 * advertencia que alguien tiene que leer. Esos se hacen de a uno.
 */

export const maxDuration = 300;

// El tope vive en `lote.ts` (primera estimación, sin medir) para que la
// pantalla lo respete y no prometa un número que acá se rechaza.
const MAXIMO = MAXIMO_POR_TANDA;

/** Primera estimación también. Se corta antes de `maxDuration` para poder contestar lo que sí se hizo. */
const PRESUPUESTO_MS = 240_000;

interface Resultado {
  id: string;
  ok: boolean;
  error?: string;
  aviso?: string;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const ids: string[] = Array.isArray(body?.ids)
    ? [...new Set(body.ids.filter((x: unknown): x is string => typeof x === "string"))] as string[]
    : [];
  const accion = body?.accion as AccionDeLote;

  if (!ACCIONES_DE_LOTE.includes(accion)) {
    return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
  }
  if (ids.length === 0) {
    return NextResponse.json({ error: "No se eligió ningún pedido" }, { status: 400 });
  }
  if (ids.length > MAXIMO) {
    return NextResponse.json(
      { error: `De a ${MAXIMO} como mucho: cada pedido escribe en la planilla.` },
      { status: 400 }
    );
  }

  const { data: filas, error: errorLectura } = await createAdminClient()
    .from("compras_requerimientos")
    .select("id, nro_ri, estado_compra, estado_aprobacion, etapa_previa, compra_asignada_a")
    .in("id", ids);
  if (errorLectura) return NextResponse.json({ error: errorLectura.message }, { status: 400 });

  const porId = new Map((filas ?? []).map((f) => [f.id as string, f as FilaDeLote]));
  const resultados: Resultado[] = [];
  const arranque = Date.now();

  for (const id of ids) {
    const fila = porId.get(id);
    if (!fila) {
      resultados.push({ id, ok: false, error: "El requerimiento no existe" });
      continue;
    }

    const motivo = motivoQueNoEntra(accion, fila);
    if (motivo) {
      resultados.push({ id, ok: false, error: motivo });
      continue;
    }

    if (Date.now() - arranque > PRESUPUESTO_MS) {
      resultados.push({ id, ok: false, error: "No alcanzó el tiempo: repetilo con éste" });
      continue;
    }

    try {
      const respuesta = await patchDeUno(
        new Request(request.url, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", cookie: request.headers.get("cookie") ?? "" },
          body: JSON.stringify({ estado_compra: destinoDeLote(accion, fila) }),
        }),
        { params: Promise.resolve({ id }) }
      );
      const datos = await respuesta.json().catch(() => ({}));

      if (!respuesta.ok) {
        resultados.push({ id, ok: false, error: datos.error ?? "No se pudo actualizar el estado." });
      } else {
        const aviso = [datos.aviso_sheets, datos.aviso_odoo].filter(Boolean).join(" ");
        resultados.push({ id, ok: true, ...(aviso ? { aviso } : {}) });
      }
    } catch (e) {
      resultados.push({ id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  return NextResponse.json({ resultados });
}
