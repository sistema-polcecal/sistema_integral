"use client";

import { useMemo, useState } from "react";
import Select from "@/components/Select";
import { useConfirm } from "@/components/ConfirmProvider";
import { useCargar } from "@/lib/core/useCargar";
import { comoSeLee, semanaDe, sumarDias } from "@/lib/core/fechas";
import { filtrarRenglones } from "@/lib/rrhh/turnosDeLaSemana/filtrar";

/**
 * La grilla de los turnos de la semana.
 *
 * ## TRES COSAS QUE NO SE VEN LEYENDO EL JSX
 *
 * 1. **Cada cambio se guarda solo, renglón por renglón.** No hay «Guardar
 *    todo»: un PUT de la semana entera pisaría en silencio lo que otro cargó
 *    mientras tanto, y acá pueden estar cargando RR.HH. y Producción a la vez.
 *
 * 2. **El contador cuenta lo que el filtro deja a la vista**, no los 69
 *    empleados. De esos, 9 son del taller y nunca pueden tener fila, y ~16 son
 *    de oficina sin turno rotativo: un «38 de 69» no llegaría nunca a
 *    completarse, y un indicador que no se pone en verde se deja de mirar.
 *
 * 3. **Un puesto o un turno con su fila dada de baja se muestran igual**, con
 *    «(inactivo)» al lado. El servidor los manda a propósito: si el desplegable
 *    sólo tuviera los activos, ese valor desaparecería de la lista, el renglón
 *    se leería como «sin cargar» y se perdería al reguardarlo por cualquier
 *    otra cosa. La regla vive en `lib/rrhh/turnosDeLaSemana/catalogos.ts`.
 *
 * 4. **El filtro por puesto no vive acá**, sino en
 *    `lib/rrhh/turnosDeLaSemana/filtrar.ts`, y mira el puesto **efectivo** —el
 *    de esta semana, y si no el de la ficha—. Mirando sólo el cargado dejaba
 *    afuera, por construcción, a todos los renglones que faltan: el contador
 *    decía siempre «N de N».
 */

interface NoViene {
  dia: string;
  motivo: string | null;
}

interface Renglon {
  empleadoId: string;
  nombre: string;
  legajo: string | null;
  sectorDeLaFicha: string | null;
  sectorDeLaFichaId: string | null;
  jornadaId: string | null;
  turnoDelTaller: string | null;
  bloqueado: boolean;
  pisadoPorElTaller: boolean;
  sectorId: string | null;
  observaciones: string | null;
  noViene: NoViene[];
}

interface Semana {
  lunes: string;
  dias: string[];
  renglones: Renglon[];
  jornadas: { id: string; nombre: string; hora_inicio: string; hora_fin: string; activo: boolean }[];
  sectores: { id: string; nombre: string; activo: boolean }[];
  puedeCargar: boolean;
  veElMotivo: boolean;
}

const MOTIVOS_EN_CASTELLANO: Record<string, string> = {
  ENFERMEDAD_ACCIDENTE_INCULPABLE: "Enfermedad",
  LICENCIA_ART: "ART",
  SUSPENSION: "Suspensión",
  VACACIONES: "Vacaciones",
  FRANCO: "Franco",
  PERMISO_PERSONAL: "Permiso personal",
  FALTA_INJUSTIFICADA: "Falta",
};

const comoSeLeeCorto = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);

export default function TurnosSemanalesClient({
  lunesInicial,
  puedeCargar,
}: {
  lunesInicial: string;
  puedeCargar: boolean;
}) {
  const confirmar = useConfirm();

  const [lunes, setLunes] = useState(lunesInicial);
  const [semana, setSemana] = useState<Semana | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);

  const [filtroPuesto, setFiltroPuesto] = useState("");
  const [filtroTurno, setFiltroTurno] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [soloLosQueFaltan, setSoloLosQueFaltan] = useState(false);

  const recargar = useCargar(
    async (vigente) => {
      setCargando(true);
      setError(null);
      try {
        const res = await fetch(`/api/rrhh/turnos-semanales?lunes=${lunes}`);
        const datos = await res.json();
        if (!vigente()) return;
        if (!res.ok) {
          setError(datos.error ?? "No se pudo traer la semana");
          setSemana(null);
          return;
        }
        setSemana(datos);
      } catch (e) {
        if (vigente()) setError(String((e as Error)?.message ?? e));
      } finally {
        if (vigente()) setCargando(false);
      }
    },
    [lunes]
  );

  const visibles = useMemo(
    () =>
      semana
        ? filtrarRenglones(semana.renglones, {
            puesto: filtroPuesto,
            turno: filtroTurno,
            texto: busqueda,
            soloLosQueFaltan,
          })
        : [],
    [semana, filtroPuesto, filtroTurno, busqueda, soloLosQueFaltan]
  );

  // Sobre lo filtrado y sin los bloqueados: ver el encabezado.
  const cuenta = useMemo(() => {
    const cuentan = visibles.filter((r) => !r.bloqueado);
    return { cargados: cuentan.filter((r) => r.jornadaId !== null).length, total: cuentan.length };
  }, [visibles]);

  async function guardar(
    renglon: Renglon,
    cambio: { jornadaId?: string; sectorId?: string | null; observaciones?: string | null }
  ) {
    const jornadaId = cambio.jornadaId ?? renglon.jornadaId;
    if (!jornadaId) {
      // Vaciar el turno es sacar el renglón de la semana.
      await sacar(renglon);
      return;
    }
    setGuardando(renglon.empleadoId);
    setAviso(null);
    try {
      const res = await fetch("/api/rrhh/turnos-semanales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lunes,
          empleado_id: renglon.empleadoId,
          jornada_id: jornadaId,
          sector_id: cambio.sectorId !== undefined ? cambio.sectorId : renglon.sectorId,
          observaciones: cambio.observaciones !== undefined ? cambio.observaciones : renglon.observaciones,
        }),
      });
      const datos = await res.json().catch(() => ({}));
      if (!res.ok) setAviso(datos.error ?? "No se pudo guardar");
    } finally {
      setGuardando(null);
      recargar();
    }
  }

  /**
   * Saca el renglón de la semana.
   *
   * `aunqueEsteBloqueado` existe por la fila que el taller tapa: ahí
   * `jornadaId` llega null —`armarLaSemana()` descarta la fila cargada— pero
   * la fila **existe en la base**, y es justo la que hay que poder borrar.
   */
  async function sacar(renglon: Renglon, opciones?: { aunqueEsteBloqueado?: boolean }) {
    if (renglon.jornadaId === null && !opciones?.aunqueEsteBloqueado) return;
    setGuardando(renglon.empleadoId);
    setAviso(null);
    try {
      const res = await fetch(
        `/api/rrhh/turnos-semanales?lunes=${lunes}&empleado_id=${renglon.empleadoId}`,
        { method: "DELETE" }
      );
      if (!res.ok && res.status !== 404) {
        const datos = await res.json().catch(() => ({}));
        setAviso(datos.error ?? "No se pudo sacar");
      }
    } finally {
      setGuardando(null);
      recargar();
    }
  }

  async function copiarLaAnterior() {
    const anterior = sumarDias(lunes, -7);
    const sigue = await confirmar({
      message:
        `Se va a copiar la semana del ${comoSeLee(anterior)} sobre ésta. ` +
        "Lo que ya esté cargado no se toca.",
    });
    if (!sigue) return;
    setAviso(null);
    const res = await fetch("/api/rrhh/turnos-semanales/copiar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hacia: lunes }),
    });
    const datos = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAviso(datos.error ?? "No se pudo copiar");
    } else if (datos.enElOrigen === 0) {
      setAviso(`La semana del ${comoSeLee(anterior)} no tiene nada cargado.`);
    } else {
      setAviso(
        `Se copiaron ${datos.copiadas} de ${datos.enElOrigen}` +
          (datos.yaEstaban ? `; ${datos.yaEstaban} ya estaban cargados y no se tocaron.` : ".")
      );
    }
    recargar();
  }

  const dias = semana?.dias ?? semanaDe(lunes);

  return (
    <div>
      <h1 className="page-title">Turnos de la semana</h1>
      <p className="mb-4 text-sm text-slate-600">
        En qué turno y en qué puesto va cada uno. Lo del taller de Mantenimiento se ve acá pero se
        carga allá.
      </p>

      {/* La semana */}
      <div className="card mb-4">
        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setLunes(sumarDias(lunes, -7))}
            aria-label="Semana anterior"
          >
            ←
          </button>
          <div className="w-44">
            <label className="label" htmlFor="dia">
              Semana
            </label>
            <input
              id="dia"
              type="date"
              className="input"
              value={lunes}
              onChange={(e) => {
                // Se elija el día que se elija, la semana se pide por su lunes.
                if (e.target.value) setLunes(semanaDe(e.target.value)[0]);
              }}
            />
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setLunes(sumarDias(lunes, 7))}
            aria-label="Semana siguiente"
          >
            →
          </button>
          <div className="text-sm text-slate-600">
            Del <strong>{comoSeLee(dias[0])}</strong> al <strong>{comoSeLee(dias[6])}</strong>
          </div>
          {semana?.puedeCargar && puedeCargar && (
            <button type="button" className="btn-secondary ml-auto" onClick={copiarLaAnterior}>
              Copiar la semana anterior
            </button>
          )}
        </div>
      </div>

      {/* Los filtros */}
      <div className="card mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label className="label" htmlFor="f-puesto">
              Puesto
            </label>
            <Select id="f-puesto" value={filtroPuesto} onChange={(e) => setFiltroPuesto(e.target.value)}>
              <option value="">Todos</option>
              {(semana?.sectores ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                  {s.activo ? "" : " (inactivo)"}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="f-turno">
              Turno
            </label>
            <Select id="f-turno" value={filtroTurno} onChange={(e) => setFiltroTurno(e.target.value)}>
              <option value="">Todos</option>
              {(semana?.jornadas ?? []).map((j) => (
                <option key={j.id} value={j.id}>
                  {j.nombre}
                  {j.activo ? "" : " (inactiva)"}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="f-persona">
              Persona
            </label>
            <input
              id="f-persona"
              className="input"
              placeholder="Apellido o legajo"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={soloLosQueFaltan}
                onChange={(e) => setSoloLosQueFaltan(e.target.checked)}
              />
              Sólo los que faltan
            </label>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          <strong>
            {cuenta.cargados} de {cuenta.total}
          </strong>{" "}
          cargados{visibles.length !== (semana?.renglones.length ?? 0) ? " (de lo filtrado)" : ""}
        </p>
      </div>

      {aviso && <div className="card mb-4 text-sm">{aviso}</div>}
      {error && <div className="card mb-4 text-sm text-red-700">{error}</div>}
      {cargando && <p className="text-sm text-slate-500">Cargando…</p>}

      {/*
        La grilla. El mínimo de la tabla va en `rem` y no en px, igual que la
        programación del taller: cinco columnas no entran en los 343 px útiles
        del teléfono, así que se desborda a propósito y el contenedor la hace
        scrollear. `revisar-responsive` marca el `min-w-[Npx]` suelto, que es
        el que no tiene salida; éste la tiene y es el contenedor.
      */}
      {semana && !cargando && (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[52rem] text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-2 pr-3">Empleado</th>
                <th className="py-2 pr-3">Sector</th>
                <th className="py-2 pr-3">Turno</th>
                <th className="py-2 pr-3">Puesto</th>
                <th className="py-2 pr-3">Notas</th>
                <th className="py-2">Esa semana</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((r) => (
                <tr key={r.empleadoId} className="border-t border-slate-200 align-top">
                  <td className="py-2 pr-3">
                    <div>{r.nombre}</div>
                    {r.legajo && <div className="text-xs text-slate-500">{r.legajo}</div>}
                  </td>
                  <td className="py-2 pr-3 text-slate-600">{r.sectorDeLaFicha ?? "—"}</td>
                  <td className="py-2 pr-3">
                    {r.bloqueado ? (
                      <div>
                        <span>🔒 {r.turnoDelTaller ?? "sin turno"}</span>
                        <div className="text-xs text-slate-500">viene de Mantenimiento</div>
                        {r.pisadoPorElTaller && (
                          <button
                            type="button"
                            className="btn-ghost text-xs"
                            disabled={!semana.puedeCargar || guardando === r.empleadoId}
                            onClick={() => sacar(r, { aunqueEsteBloqueado: true })}
                          >
                            Hay un turno cargado a mano que esto tapa — sacarlo
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="w-44">
                        <Select
                          aria-label={`Turno de ${r.nombre}`}
                          value={r.jornadaId ?? ""}
                          disabled={!semana.puedeCargar || guardando === r.empleadoId}
                          onChange={(e) => guardar(r, { jornadaId: e.target.value })}
                        >
                          <option value="">— sin cargar —</option>
                          {semana.jornadas.map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.nombre}
                              {j.activo ? "" : " (inactiva)"}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {r.bloqueado ? (
                      <span className="text-slate-500">—</span>
                    ) : (
                      <div className="w-52">
                        <Select
                          aria-label={`Puesto de ${r.nombre}`}
                          value={r.sectorId ?? ""}
                          disabled={!semana.puedeCargar || !r.jornadaId || guardando === r.empleadoId}
                          onChange={(e) => guardar(r, { sectorId: e.target.value || null })}
                        >
                          <option value="">— sin puesto —</option>
                          {semana.sectores.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.nombre}
                              {s.activo ? "" : " (inactivo)"}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {r.bloqueado ? (
                      <span className="text-slate-500">—</span>
                    ) : (
                      <div className="w-48">
                        <input
                          type="text"
                          className="input"
                          aria-label={`Notas de ${r.nombre}`}
                          maxLength={500}
                          defaultValue={r.observaciones ?? ""}
                          disabled={!semana.puedeCargar || !r.jornadaId || guardando === r.empleadoId}
                          placeholder="—"
                          // Al salir del campo y sólo si cambió: un guardado por
                          // tecla mandaría un POST por letra sobre una tabla que
                          // dos personas pueden estar cargando a la vez.
                          onBlur={(e) => {
                            const texto = e.target.value.trim();
                            if (texto === (r.observaciones ?? "")) return;
                            guardar(r, { observaciones: texto || null });
                          }}
                        />
                      </div>
                    )}
                  </td>
                  <td className="py-2">
                    {r.noViene.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span>
                        {r.noViene.map((n) => comoSeLeeCorto(n.dia)).join(" · ")}
                        {semana.veElMotivo && r.noViene[0].motivo && (
                          <span className="text-slate-600">
                            {" "}
                            ({MOTIVOS_EN_CASTELLANO[r.noViene[0].motivo] ?? r.noViene[0].motivo})
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {visibles.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No hay nadie con esos filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
