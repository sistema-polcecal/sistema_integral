"use client";

import { useState } from "react";
import { comoLeLlego, ETIQUETA_CUMPLIO, tiempoEnStock } from "@/lib/compras/seguimiento";
import { fecha as enPantalla } from "@/lib/compras/constants";
import type { Cumplio } from "@/lib/compras/types";
import Select from "@/components/Select";

const OPCIONES: Cumplio[] = ["SI", "MAS_O_MENOS", "NO"];

/**
 * El único formulario que carga una recepción.
 *
 * Lo usan la lista de seguimiento y la ficha del RI. Vive acá, aparte de las
 * dos, porque dos formularios que escriben los mismos campos terminan
 * diciendo cosas distintas.
 */
export default function FormularioRecepcion({
  requerimiento,
  alGuardar,
}: {
  /*
   * El subconjunto que este formulario lee, y no `RequerimientoConRelaciones`
   * entero: la lista de seguimiento ya no trae las 71 columnas —le mandaba
   * 4,6 MB al navegador— y la ficha del RI, que sí las tiene, satisface esto
   * igual por ser un supertipo.
   */
  requerimiento: {
    id: string;
    cantidad: number | null;
    cantidad_comprada: number | null;
    cantidad_recibida: number | null;
    fecha_estimada_recepcion: string | null;
    fecha_estimada_omitida_motivo: string | null;
    fecha_recepcion: string | null;
    observaciones_compra: string | null;
    cumplio_compras: Cumplio | null;
    cumplio_proveedor: Cumplio | null;
    se_aplico: "SI" | "NO" | null;
    fecha_aplicacion: string | null;
  };
  /**
   * Se llama SIEMPRE que el guardado sale bien, con el aviso de la planilla
   * si vino uno (o `null` si no). El formulario no decide qué hacer con eso
   * —cerrar, refrescar, dónde mostrarlo—: lo decide quien lo puso en pantalla,
   * porque cada uno lo hace distinto y quedarse con el aviso acá lo pierde
   * apenas el padre cierra o desmonta este formulario.
   */
  alGuardar: (avisoSheets: string | null) => void;
}) {
  const [campos, setCampos] = useState({
    cantidad_comprada: String(requerimiento.cantidad_comprada ?? requerimiento.cantidad ?? ""),
    cantidad_recibida: requerimiento.cantidad_recibida !== null ? String(requerimiento.cantidad_recibida) : "",
    // La fecha estimada se carga también acá y no sólo al registrar el pedido.
    // Ésta es la bandeja: los que entraron a PEDIDO por la planilla nunca
    // pasaron por el modal, así que sin esto no hay forma de cargársela sin
    // mover el estado. Son 390 de 413.
    fecha_estimada_recepcion: requerimiento.fecha_estimada_recepcion ?? "",
    fecha_estimada_omitida_motivo: requerimiento.fecha_estimada_omitida_motivo ?? "",
    observaciones_compra: requerimiento.observaciones_compra ?? "",
    fecha_recepcion: requerimiento.fecha_recepcion ?? "",
    cumplio_compras: requerimiento.cumplio_compras ?? ("" as Cumplio | ""),
    cumplio_proveedor: requerimiento.cumplio_proveedor ?? ("" as Cumplio | ""),
    se_aplico: requerimiento.se_aplico ?? ("" as "SI" | "NO" | ""),
    fecha_aplicacion: requerimiento.fecha_aplicacion ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // El dato duro se recalcula con lo que hay escrito ahora, no con lo
  // guardado: la idea es que la persona vea "llegó 9 días tarde" mientras
  // elige el juicio, no después de guardarlo.
  // Igual que `dato`: se recalcula con lo que hay escrito ahora, así se ve
  // "3 días en stock" mientras se carga la fecha y no después de guardar. Y es
  // lo que denuncia las 13 filas del histórico que dicen que el material se
  // aplicó antes de recibirse.
  const enStock = tiempoEnStock(campos.fecha_recepcion || null, campos.fecha_aplicacion || null);

  const dato = comoLeLlego({
    // Lo escrito ahora y no lo guardado, igual que las cantidades y las otras
    // fechas: desde que la estimada se puede editar acá, leerla del
    // requerimiento mostraría «llegó 9 días tarde» contra una fecha que la
    // persona acaba de corregir en la pantalla.
    fecha_estimada_recepcion: campos.fecha_estimada_recepcion || null,
    fecha_recepcion: campos.fecha_recepcion || null,
    cantidad: requerimiento.cantidad,
    cantidad_comprada: campos.cantidad_comprada === "" ? null : Number(campos.cantidad_comprada),
    cantidad_recibida: campos.cantidad_recibida === "" ? null : Number(campos.cantidad_recibida),
  });

  async function guardar() {
    setGuardando(true);
    setError(null);
    const res = await fetch(`/api/compras/requerimientos/${requerimiento.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cantidad_comprada: campos.cantidad_comprada === "" ? null : Number(campos.cantidad_comprada),
        cantidad_recibida: campos.cantidad_recibida === "" ? null : Number(campos.cantidad_recibida),
        fecha_estimada_recepcion: campos.fecha_estimada_recepcion || null,
        // Con fecha cargada no hay nada que justificar: dejar el motivo viejo
        // colgado haría que la ficha diga a la vez cuándo llega y por qué no
        // se sabe.
        fecha_estimada_omitida_motivo: campos.fecha_estimada_recepcion
          ? null
          : campos.fecha_estimada_omitida_motivo.trim() || null,
        observaciones_compra: campos.observaciones_compra.trim() || null,
        fecha_recepcion: campos.fecha_recepcion || null,
        cumplio_compras: campos.cumplio_compras || null,
        cumplio_proveedor: campos.cumplio_proveedor || null,
        se_aplico: campos.se_aplico || null,
        fecha_aplicacion: campos.fecha_aplicacion || null,
        // La fecha de recepción es lo que define el estado, en los dos
        // sentidos: ponerla lo da por recibido y borrarla lo devuelve a la
        // espera. Sólo agregar la clave cuando había fecha dejaba un RI
        // RECIBIDO sin fecha de recepción, en la solapa equivocada y sin forma
        // de sacarlo de ahí. El formulario sólo se muestra en PEDIDO o
        // RECIBIDO, así que esto no puede pisar ningún otro estado.
        estado_compra: campos.fecha_recepcion ? "RECIBIDO" : "PEDIDO",
      }),
    });
    const cuerpo = await res.json().catch(() => ({}));
    setGuardando(false);

    if (!res.ok) {
      setError(cuerpo.error ?? "No se pudo guardar la recepción.");
      return;
    }

    // El cambio ya está guardado: de acá para arriba no es decisión de este
    // formulario. Quien lo puso en pantalla sabe si cierra, si refresca y
    // dónde mostrar el aviso — quedarse con el aviso acá lo pierde apenas el
    // padre cierra o desmonta este formulario.
    alGuardar(cuerpo.aviso_sheets ?? null);
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); guardar(); }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="Cantidad comprada">
          <input
            type="number" step="0.01" min="0"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.cantidad_comprada}
            onChange={(e) => setCampos({ ...campos, cantidad_comprada: e.target.value })}
          />
        </Campo>
        <Campo label="Cantidad recibida">
          <input
            type="number" step="0.01" min="0"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.cantidad_recibida}
            onChange={(e) => setCampos({ ...campos, cantidad_recibida: e.target.value })}
          />
        </Campo>
        {/*
          Para cuándo se espera que llegue.

          Está acá además de en el modal de «Registrar el pedido» porque ésta
          es la bandeja: los 390 que entraron a PEDIDO por la planilla nunca
          pasaron por ese modal, y sin este campo no habría forma de cargarles
          la fecha sin mover el estado.

          Guardar acá no tropieza con el 409 de la ruta: `faltaLaFechaEstimada`
          sólo exige al ENTRAR a PEDIDO, y este formulario se abre sobre un RI
          que ya está ahí.
        */}
        <Campo label="Fecha estimada de recepción">
          <input
            type="date"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.fecha_estimada_recepcion}
            onChange={(e) => setCampos({ ...campos, fecha_estimada_recepcion: e.target.value })}
          />
        </Campo>
        <Campo label="Fecha de recepción">
          <input
            type="date"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.fecha_recepcion}
            onChange={(e) => setCampos({ ...campos, fecha_recepcion: e.target.value })}
          />
        </Campo>
      </div>

      {/*
        Y si no hay fecha estimada, por qué. Sólo cuando falta: con fecha
        cargada no hay nada que justificar.
      */}
      {!campos.fecha_estimada_recepcion && (
        <Campo label="Por qué no hay fecha estimada">
          <textarea
            rows={2}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.fecha_estimada_omitida_motivo}
            onChange={(e) =>
              setCampos({ ...campos, fecha_estimada_omitida_motivo: e.target.value })
            }
            placeholder="El proveedor no confirma fecha…"
          />
        </Campo>
      )}

      <Campo label="Observaciones">
        <textarea
          rows={2}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          value={campos.observaciones_compra}
          onChange={(e) => setCampos({ ...campos, observaciones_compra: e.target.value })}
          placeholder="Lo que el proveedor dijo sobre la entrega"
        />
      </Campo>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo label="¿Cumplió Compras?">
          {/*
            La fecha estimada ya no se carga acá —se pide al registrar el
            pedido, que es cuando todavía sirve—, pero se sigue mostrando:
            es contra esto que se juzga si Compras cumplió, y sin verla ese
            juicio se da a ciegas. Si hay que corregirla, se hace en la ficha.
          */}
          <p className="mb-1 text-xs text-slate-500">
            {requerimiento.fecha_estimada_recepcion
              ? `Se esperaba el ${enPantalla(requerimiento.fecha_estimada_recepcion)}.`
              : "Se cargó sin fecha estimada."}
          </p>
          {dato.demora && <p className="mb-1 text-xs text-slate-500">{dato.demora}</p>}
          <Select
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.cumplio_compras}
            onChange={(e) => setCampos({ ...campos, cumplio_compras: e.target.value as Cumplio })}
          >
            <option value="">Sin responder</option>
            {OPCIONES.map((o) => <option key={o} value={o}>{ETIQUETA_CUMPLIO[o]}</option>)}
          </Select>
        </Campo>
        <Campo label="¿Cumplió el proveedor?">
          {dato.cantidad && <p className="mb-1 text-xs text-slate-500">{dato.cantidad}</p>}
          <Select
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={campos.cumplio_proveedor}
            onChange={(e) => setCampos({ ...campos, cumplio_proveedor: e.target.value as Cumplio })}
          >
            <option value="">Sin responder</option>
            {OPCIONES.map((o) => <option key={o} value={o}>{ETIQUETA_CUMPLIO[o]}</option>)}
          </Select>
        </Campo>
      </div>

      {/*
        La aplicación es el otro momento del circuito y casi siempre la carga
        otra persona: Compras registra que llegó, el área que se usó. Va en su
        propia sección para que se lea como lo que es.

        El permiso es el mismo que el del resto de la pantalla a propósito:
        `usuario_areas_compras` tiene UNA fila, así que un gate por área hoy no
        protegería a nadie y le cerraría la puerta a todos.
      */}
      <div>
        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Aplicación
        </h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo label="¿Se aplicó?">
            {enStock && <p className="mb-1 text-xs text-slate-500">{enStock}</p>}
            <Select
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={campos.se_aplico}
              onChange={(e) => setCampos({ ...campos, se_aplico: e.target.value as "SI" | "NO" })}
            >
              <option value="">Sin responder</option>
              <option value="SI">Si</option>
              <option value="NO">No</option>
            </Select>
          </Campo>
          <Campo label="Fecha de aplicación">
            <input
              type="date"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={campos.fecha_aplicacion}
              onChange={(e) => setCampos({ ...campos, fecha_aplicacion: e.target.value })}
            />
          </Campo>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <button
        type="submit"
        disabled={guardando}
        className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50"
      >
        {guardando ? "Guardando…" : "Guardar"}
      </button>
    </form>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  );
}
