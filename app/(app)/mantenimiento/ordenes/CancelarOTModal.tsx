"use client";

import { useState } from "react";
import { Modal, PieDeModal } from "@/components/Modal";
import { useBorrador } from "@/lib/core/useBorrador";
import { claveDelBorrador } from "@/lib/core/borradorDeFormulario";
import { avisoDelPendiente } from "@/lib/mantenimiento/reintentoDePendientes";
import { MAXIMO_DE_NOTA } from "@/lib/mantenimiento/notas";
import { elCuerpoDeLaCancelacion } from "@/lib/mantenimiento/cancelacion";
import { comoSeLee } from "@/lib/core/fechas";

/**
 * Cancelar una orden: decir que no se va a hacer nunca, y por qué.
 *
 * Es el tercer estado que la pantalla no cambia con un «¿confirmás?» y ya, igual
 * que empezar y realizar, y por la misma razón: sin preguntar, lo que importa se
 * pierde. Acá lo que importa es el motivo. Una OT cancelada sin explicación
 * desaparece del tablero y nadie vuelve a saber qué pasó, así que el botón no
 * se habilita mientras el campo esté vacío.
 *
 * Manda un solo PATCH, y es el servidor el que guarda el motivo junto con el
 * cambio de estado: si la nota no entra, la orden no se cancela. Acá no se
 * repiten sus otras reglas (estado de partida, largo); se muestra lo que diga.
 *
 * ── POR QUÉ EL BOTÓN NEGATIVO NO SE LLAMA «CANCELAR» ────────────────────────
 *
 * Es el único modal del módulo donde esa palabra está tomada: «Cancelar» acá se
 * leería como «cancelá la orden», que es exactamente lo contrario de lo que el
 * botón hace. Sus siete hermanos lo llaman así porque ahí no hay ambigüedad. El
 * efecto es el mismo que en todos —cerrar tirando lo escrito—, y «Descartar» es
 * la palabra que ya usa el docstring de `useBorrador` para nombrarlo.
 *
 * ── LA ORDEN QUE YA TIENE FECHA DE CIERRE ───────────────────────────────────
 *
 * Una orden puede estar abierta **y** tener fecha de cierre: es el estado
 * «Parcial», lo que deja «Registrar el trabajo» cuando el trabajo no terminó.
 * Hasta el 04/12/2026 ésas no se podían cancelar desde acá —el modal omitía
 * `fecha_cierre` siempre y la ruta miraba el cierre guardado, así que contestaba
 * «una orden cancelada no lleva fecha de cierre» sin decir por dónde salir—. Qué
 * claves lleva el pedido lo decide ahora `elCuerpoDeLaCancelacion`, con el porqué
 * escrito; lo que le toca a esta pantalla es **decir lo que se va a borrar antes
 * de que alguien apriete**, porque vaciar el cierre se lleva también la
 * justificación del cierre adelantado y la celda de observaciones de la planilla.
 */
export default function CancelarOTModal({
  orden, onCerrar, onCancelada,
}: {
  orden: {
    id: string;
    ot_number: number | null;
    equipo_raw: string | null;
    descripcion: string | null;
    fecha_cierre?: string | null;
  };
  onCerrar: () => void;
  onCancelada: () => void;
}) {
  // El fondo, la X y Escape salen conservando el motivo; sólo «Descartar» lo
  // tira. Un toque distraído sobre el fondo no puede costar lo que se escribió.
  const { valores, cambiar, tocado, tirar } = useBorrador(
    claveDelBorrador("mantenimiento-cancelar-ot", { tipo: "ot", id: orden.id }),
    { motivo: "" },
  );
  const { motivo } = valores;

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  // El cierre que la pantalla vio al dibujar el listado, que es exactamente el
  // que `elCuerpoDeLaCancelacion` mira para decidir si manda la clave. Sale de
  // la misma fuente a propósito: el cartel y el pedido no pueden decir cosas
  // distintas. `comoSeLee` y no `new Date()`, porque es una columna `date` y en
  // Argentina eso cae al día anterior.
  const cierreQueSeBorra = orden.fecha_cierre?.trim() ? comoSeLee(orden.fecha_cierre) : null;

  async function cancelar() {
    setGuardando(true);
    setError("");

    const res = await fetch("/api/mantenimiento/ordenes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(elCuerpoDeLaCancelacion(orden, motivo)),
    });
    const body = await res.json().catch(() => ({}));
    setGuardando(false);

    if (!res.ok) {
      setError(body.error ?? "No se pudo cancelar la orden.");
      return;
    }

    // Recién con el PATCH en verde no hay nada que recordar. Va antes del aviso
    // a propósito: con el borrador tirado `tocado` queda en false, así que el
    // cartel de la planilla no se cruza con la pregunta de «¿salir del
    // formulario?» cuando alguien cierra por el fondo.
    tirar();

    // La orden ya quedó cancelada y con su motivo; lo único que puede faltar es
    // la planilla. Es el mismo aviso que dan el alta y el registro: si el
    // sistema va a insistir solo, no hay nada que completar a mano.
    const avisoDeLaPlanilla = avisoDelPendiente(
      body.planilla_error, Boolean(body.planilla_reintentando)
    );
    if (avisoDeLaPlanilla) {
      setAviso(`La orden quedó cancelada. ${avisoDeLaPlanilla}`);
      return;
    }
    onCancelada();
  }

  // Cerrada la cancelación no hay nada más que hacer acá: salir por donde sea
  // es «Entendido» (`onCancelada`) y no sólo ocultar, porque quien llama tiene
  // que refrescar el listado.
  const terminada = Boolean(aviso);

  return (
    <Modal
      titulo={`Cancelar la OT #${orden.ot_number ?? "—"}`}
      alSalir={terminada ? onCancelada : onCerrar}
      tocado={tocado}
    >
      <div className="space-y-4">
        <p className="-mt-2 text-xs text-slate-400">
          {orden.equipo_raw ?? orden.descripcion ?? ""}
        </p>

        <p className="text-sm text-slate-600">
          Cancelar quiere decir que esta orden <strong>no se va a hacer nunca</strong>.
          Si sólo se posterga, dejala abierta y justificá por qué todavía no se hizo.
          El motivo queda en el historial de la orden y en la planilla.
        </p>

        {/*
          Se dice antes de apretar y no después, que es la diferencia entre un
          aviso y una explicación de lo que ya pasó. Nombra las tres cosas que
          se van —la fecha, su justificación y la línea de observaciones de la
          planilla— y las dos que quedan, porque «se pierden datos» a secas
          hace dudar también de las horas, que no se tocan.
        */}
        {cierreQueSeBorra && !terminada && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Esta orden está abierta pero tiene fecha de cierre: <strong>{cierreQueSeBorra}</strong>.
            Una orden cancelada no lleva cierre, así que al cancelarla <strong>esa fecha se
            borra</strong>, y con ella la justificación del cierre adelantado y lo que la
            planilla tenga escrito en «Observaciones». Las horas y los operarios quedan.
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>
        )}
        {aviso && (
          <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p>{aviso}</p>
            <button onClick={onCancelada} className="font-semibold underline">Entendido</button>
          </div>
        )}

        {!terminada && (
          <>
            <label className="block space-y-1">
              <span className="block text-xs font-medium text-slate-600">Por qué se cancela</span>
              <textarea
                value={motivo}
                onChange={(e) => { cambiar({ motivo: e.target.value }); setError(""); }}
                maxLength={MAXIMO_DE_NOTA}
                rows={4}
                disabled={guardando}
                placeholder="El equipo se dio de baja y ya no hace falta el cambio de rodamiento."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <span className="block text-right text-xs text-slate-400">
                {motivo.length} / {MAXIMO_DE_NOTA}
              </span>
            </label>

            <PieDeModal className="flex gap-2">
              <button
                onClick={cancelar}
                disabled={guardando || !motivo.trim()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {guardando ? "Cancelando…" : "Cancelar la orden"}
              </button>
              {/* El único que tira. Ver el docstring: no se llama «Cancelar». */}
              <button
                onClick={() => { tirar(); onCerrar(); }}
                disabled={guardando}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Descartar
              </button>
            </PieDeModal>
          </>
        )}
      </div>
    </Modal>
  );
}
