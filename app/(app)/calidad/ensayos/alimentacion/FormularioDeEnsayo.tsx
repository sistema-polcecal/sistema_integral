"use client";

import { useMemo, useState } from "react";
import Select from "@/components/Select";
import { Modal, PieDeModal } from "@/components/Modal";
import { useBorrador } from "@/lib/core/useBorrador";
import { claveDelBorrador } from "@/lib/core/borradorDeFormulario";
import type { EnsayoDeLaBase, EstadoDeLaPlanilla } from "@/lib/calidad/alimentacion/consultas";
import {
  MOLINOS,
  cuerpoDelEnsayo,
  desenlaceDelGuardado,
  porcentajeLegible,
  valoresDeUnEnsayo,
  valoresVacios,
  vistaPrevia,
} from "@/lib/calidad/alimentacion/pantalla";
import { TAMICES } from "@/lib/calidad/alimentacion/tamices";

/**
 * Cargar o corregir un ensayo de alimentación: el molino, el día, la muestra
 * inicial y los gramos que quedaron en cada uno de los doce tamices.
 *
 * El laboratorio carga **gramos** y el sistema calcula los porcentajes. Mientras
 * se tipea se ve lo que va a dar de piedra, binder y arena con las mismas cuentas
 * del servidor, que es lo que permite darse cuenta en el momento de que se
 * escribió el peso en el tamiz equivocado.
 *
 * Un tamiz vacío es «no se pesó» y un cero es «no quedó nada»: no son lo mismo y
 * el formulario no convierte uno en el otro.
 *
 * Este componente se monta al abrirse y se desmonta al cerrarse: el borrador
 * (`useBorrador`) tiene que vivir acá y no en la pantalla, y su clave lleva el
 * ensayo que se corrige para que lo tipeado sobre uno no reaparezca sobre otro.
 */
export default function FormularioDeEnsayo({
  ensayo,
  hoy,
  onCerrar,
  onGuardado,
  onGuardadoAMedias,
}: {
  /** El ensayo que se corrige; sin él es una carga nueva. */
  ensayo?: EnsayoDeLaBase;
  hoy: string;
  onCerrar: () => void;
  /** `planilla` es lo que contestó la ruta sobre la planilla de gerencia. */
  onGuardado: (planilla: EstadoDeLaPlanilla) => void;
  /** El encabezado se guardó, los retenidos no y no se pudo devolver: el formulario sigue abierto, pero la pantalla de fondo tiene que refrescarse. */
  onGuardadoAMedias: (error: string) => void;
}) {
  const { valores: v, cambiar, tocado, tirar } = useBorrador(
    claveDelBorrador("alimentacion-ensayo", ensayo ? { tipo: "alimentacion-ensayo", id: ensayo.id } : null),
    ensayo ? valoresDeUnEnsayo(ensayo) : valoresVacios(hoy)
  );
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const previa = useMemo(() => vistaPrevia(v), [v]);

  function cambiarRetenido(i: number, texto: string) {
    cambiar({ retenidos: v.retenidos.map((r, j) => (j === i ? texto : r)) });
  }

  async function guardar() {
    setError(null);
    setGuardando(true);
    try {
      const res = await fetch(
        ensayo ? `/api/calidad/alimentacion/ensayos/${ensayo.id}` : "/api/calidad/alimentacion/ensayos",
        {
          method: ensayo ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpoDelEnsayo(v)),
        }
      );
      const cuerpo = await res.json().catch(() => ({}));
      const desenlace = desenlaceDelGuardado(res.ok, cuerpo);
      if (desenlace.tipo !== "guardado") {
        setError(desenlace.error);
        // Un PATCH que ni pudo devolver lo anterior contesta 400 con `inconsistente`: el
        // formulario sigue abierto con el error y lo tipeado ahí, pero la pantalla de fondo
        // ya no muestra lo que hay en la base. Cualquier otro 400 es un rechazo limpio.
        if (desenlace.tipo === "a-medias") onGuardadoAMedias(desenlace.error);
        return;
      }
      // Guardó y cierra: `tirar()` y no `asentar()`, porque al reabrirlo se monta de
      // nuevo contra el registro ya actualizado.
      tirar();
      onGuardado(desenlace.planilla);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      titulo={ensayo ? "Corregir ensayo de alimentación" : "Cargar ensayo de alimentación"}
      alSalir={onCerrar}
      tocado={tocado}
      ancho="ancho"
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="text-slate-600">Molino</span>
            <Select
              value={v.molino}
              onChange={(e) => cambiar({ molino: e.target.value })}
              className="input mt-0.5"
              required
            >
              <option value="">Elegir…</option>
              {MOLINOS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Fecha</span>
            <input
              type="date"
              value={v.fecha}
              onChange={(e) => cambiar({ fecha: e.target.value })}
              className="input mt-0.5"
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Muestra inicial (g)</span>
            <input
              value={v.muestra_inicial_g}
              onChange={(e) => cambiar({ muestra_inicial_g: e.target.value })}
              inputMode="decimal"
              className="input mt-0.5"
              required
            />
          </label>
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">Retenido en cada tamiz (g)</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TAMICES.map((t, i) => (
              <label key={t.abertura_mm} className="block text-sm">
                <span className="text-slate-600">
                  {t.rotulo} <span className="text-xs text-slate-400">({t.abertura_mm} mm)</span>
                </span>
                <input
                  value={v.retenidos[i]}
                  onChange={(e) => cambiarRetenido(i, e.target.value)}
                  inputMode="decimal"
                  className="input mt-0.5"
                />
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Dejá vacío el tamiz que no se pesó. Un cero quiere decir que se tamizó y no quedó nada.
          </p>
        </div>

        <label className="block text-sm">
          <span className="text-slate-600">Observaciones</span>
          <input
            value={v.observaciones}
            onChange={(e) => cambiar({ observaciones: e.target.value })}
            className="input mt-0.5"
          />
        </label>

        {previa && (
          <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <p className="text-slate-700">
              Con lo que va cargado: piedra <b>{porcentajeLegible(previa.piedra)}</b> % · binder{" "}
              <b>{porcentajeLegible(previa.binder)}</b> % · arena <b>{porcentajeLegible(previa.arena)}</b> %
            </p>
            {previa.problema && <p className="mt-1 text-amber-700">{previa.problema}</p>}
          </div>
        )}

        {error && (
          <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <PieDeModal>
          {/* El botón negativo es el único que tira lo tipeado. */}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              tirar();
              onCerrar();
            }}
          >
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={guardando}>
            {guardando ? "Guardando…" : ensayo ? "Guardar cambios" : "Guardar ensayo"}
          </button>
        </PieDeModal>
      </form>
    </Modal>
  );
}
