"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import InfoTip from "@/components/InfoTip";
import Select from "@/components/Select";
import { MODULOS_ORDEN, NOMBRE_DEL_MODULO } from "@/lib/core/access";
import { comoSeLee } from "@/lib/core/fechas";
import type { Modulo } from "@/lib/core/types";
import { useCargar } from "@/lib/core/useCargar";
import { loQueAbre, type Paso, type TareaCompleta } from "@/lib/tareas/ficha";
import {
  NOMBRE_DEL_ESTADO, elTablero, lasQueSeDibujan, losPasos,
} from "@/lib/tareas/tablero";
import { COLUMNAS, estaVencida, type Estado } from "@/lib/tareas/tarea";
import FichaDeTarea, { TareaQueNoEsta, type Persona } from "./FichaDeTarea";

/** La ficha abierta. `id` en `null` es el alta. */
interface Abierta {
  id: string | null;
  porElEnlace: boolean;
  aviso: string;
}

const desdeElEnlace = (id: string): Abierta => ({ id, porElEnlace: true, aviso: "" });

/**
 * Las cuatro columnas del tablero.
 *
 * Una tarjeta cambia de columna con su desplegable, que anda igual en un
 * teléfono y en la computadora. No se arrastra: en 343 px el gesto pelea con el
 * scroll horizontal del propio tablero.
 *
 * Cancelar no está en ese desplegable porque pide un motivo, y una cancelada no
 * lo tiene porque reabrirla borra ese motivo: las dos cosas se hacen en la ficha.
 *
 * `?tarea=<id>` abre esa ficha al cargar: es a donde lleva el correo.
 */
export default function TableroClient({ hoy, usuarios, yoId }: { hoy: string; usuarios: Persona[]; yoId: string }) {
  const [tareas, setTareas] = useState<TareaCompleta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorDeLectura, setErrorDeLectura] = useState("");
  const [error, setError] = useState("");
  const [moviendo, setMoviendo] = useState<string | null>(null);
  const [area, setArea] = useState("");
  const [verCanceladas, setVerCanceladas] = useState(false);
  const [todasLasHechas, setTodasLasHechas] = useState(false);

  const pedida = useSearchParams().get("tarea");
  const [abierta, setAbierta] = useState<Abierta | null>(pedida ? desdeElEnlace(pedida) : null);
  const [pedidaVista, setPedidaVista] = useState(pedida);
  // Con la pantalla ya montada, otro enlace sólo cambia la URL.
  if (pedida !== pedidaVista) {
    setPedidaVista(pedida);
    if (pedida) setAbierta(desdeElEnlace(pedida));
  }
  // Ya se abrió: sacarlo de la URL evita que recargar la vuelva a abrir.
  useEffect(() => {
    if (pedida) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [pedida]);

  const recargar = useCargar(async (vigente) => {
    try {
      const res = await fetch("/api/tareas");
      const cuerpo = await res.json().catch(() => ({}));
      if (!vigente()) return;
      // Con la sesión vencida el proxy redirige al login y `fetch` devuelve esa
      // página con un 200: sin mirar `data`, el tablero se dibujaba vacío.
      if (!res.ok || !Array.isArray(cuerpo.data)) setErrorDeLectura(cuerpo.error ?? "No se pudieron leer las tareas.");
      else {
        setTareas(cuerpo.data);
        setErrorDeLectura("");
      }
    } catch {
      if (!vigente()) return;
      setErrorDeLectura("No se pudieron leer las tareas: no hay conexión con el servidor.");
    }
    setCargando(false);
  }, []);

  async function mover(tarea: TareaCompleta, estado: Estado) {
    setMoviendo(tarea.id);
    setError("");
    try {
      const res = await fetch(`/api/tareas/${tarea.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estado }),
      });
      const cuerpo = await res.json().catch(() => ({}));
      // Sin `data` no se guardó nada, aunque el estado sea 200 (ver la lectura).
      if (!res.ok || !cuerpo.data) setError(`No se pudo mover la tarea N° ${tarea.numero}. ${cuerpo.error ?? ""}`.trim());
      // La respuesta trae el estado y la fecha de cierre, que es lo que la ordena.
      else setTareas((todas) => todas.map((t) => (t.id === tarea.id ? { ...t, ...cuerpo.data } : t)));
    } catch {
      setError(`No se pudo mover la tarea N° ${tarea.numero}: no hay conexión con el servidor.`);
    }
    setMoviendo(null);
  }

  const { columnas, canceladas } = elTablero(tareas, hoy, { area, verCanceladas });

  const queAbre = loQueAbre(abierta?.id ?? null, tareas, { cargando, error: errorDeLectura });
  const cerrar = () => setAbierta(null);
  const cambiarPasos = (id: string, cambio: (pasos: Paso[]) => Paso[]) =>
    setTareas((todas) => todas.map((t) => (t.id === id ? { ...t, pasos: cambio(t.pasos) } : t)));

  const ficha = (tarea: TareaCompleta | null) => (
    <FichaDeTarea
      // Otra tarjeta es otra ficha: el borrador se lee al montar.
      key={tarea?.id ?? "nueva"}
      tarea={tarea}
      usuarios={usuarios}
      yoId={yoId}
      avisoInicial={abierta?.aviso ?? ""}
      porElEnlace={abierta?.porElEnlace ?? false}
      onCerrar={cerrar}
      onCreada={(nueva, aviso) => {
        setTareas((todas) => [...todas, nueva]);
        setAbierta({ id: nueva.id, porElEnlace: false, aviso });
      }}
      onGuardada={(cambio, aviso) => {
        setTareas((todas) => todas.map((t) => (t.id === cambio.id ? { ...t, ...cambio } : t)));
        setError(aviso);
      }}
      onBorrada={(id) => {
        setTareas((todas) => todas.filter((t) => t.id !== id));
        cerrar();
      }}
      onPasos={cambiarPasos}
    />
  );

  const tarjeta = (t: TareaCompleta) => (
    <Tarjeta
      key={t.id}
      tarea={t}
      hoy={hoy}
      ocupada={moviendo === t.id}
      onMover={(e) => mover(t, e)}
      onAbrir={() => setAbierta({ id: t.id, porElEnlace: false, aviso: "" })}
    />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="flex w-full items-center gap-2 text-xl font-bold text-slate-900 sm:w-auto sm:flex-1">
          Tareas
          <InfoTip text="En cada columna va arriba lo vencido, después lo que tiene fecha (la más próxima primero) y al final lo que no tiene. «Hecho» muestra arriba lo último que se cerró. Las canceladas se ven sólo tildando «Ver canceladas»." />
        </h1>
        <div className="w-64 max-w-full">
          <Select className="input" aria-label="Filtrar por área" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Todas las áreas</option>
            {MODULOS_ORDEN.map((m) => (
              <option key={m} value={m}>{NOMBRE_DEL_MODULO[m]}</option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={verCanceladas} onChange={(e) => setVerCanceladas(e.target.checked)} />
          Ver canceladas
        </label>
        <button
          type="button"
          className="btn-primary"
          disabled={cargando}
          onClick={() => setAbierta({ id: null, porElEnlace: false, aviso: "" })}
        >
          + Nueva tarea
        </button>
      </div>

      {errorDeLectura && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {errorDeLectura}{" "}
          <button type="button" className="underline" onClick={recargar}>Volver a leer</button>
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{error}</div>
      )}

      {cargando ? (
        <p className="text-sm text-slate-400">Buscando…</p>
      ) : (
        // Con una lectura fallida y nada en pantalla no se dibujan columnas
        // vacías: dirían que no hay tareas.
        !(errorDeLectura && tareas.length === 0) && (
          <>
            <div className="flex items-start gap-3 overflow-x-auto pb-2">
              {columnas.map(({ estado, tareas: deLaColumna }) => {
                const dibujadas = lasQueSeDibujan(estado, deLaColumna, todasLasHechas);
                const escondidas = deLaColumna.length - dibujadas.length;
                return (
                  <section key={estado} className="w-[260px] shrink-0 space-y-2 rounded-xl bg-slate-100 p-2 lg:w-auto lg:min-w-0 lg:flex-1">
                    <h2 className="px-1 text-sm font-semibold text-slate-700">
                      {NOMBRE_DEL_ESTADO[estado]} <span className="font-normal text-slate-400">{deLaColumna.length}</span>
                    </h2>
                    {dibujadas.map(tarjeta)}
                    {deLaColumna.length === 0 && <p className="px-1 py-2 text-xs text-slate-400">Nada acá.</p>}
                    {escondidas > 0 && (
                      <button type="button" className="px-1 text-xs text-slate-500 underline" onClick={() => setTodasLasHechas(true)}>
                        Ver las {escondidas} anteriores
                      </button>
                    )}
                  </section>
                );
              })}
            </div>

            {verCanceladas && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-700">
                  Canceladas <span className="font-normal text-slate-400">{canceladas.length}</span>
                </h2>
                {canceladas.length === 0 ? (
                  <p className="text-xs text-slate-400">No hay ninguna.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">{canceladas.map(tarjeta)}</div>
                )}
              </section>
            )}
          </>
        )
      )}

      {abierta && abierta.id === null && ficha(null)}
      {queAbre === "ficha" && ficha(tareas.find((t) => t.id === abierta?.id) ?? null)}
      {queAbre === "no-esta" && abierta?.id && <TareaQueNoEsta id={abierta.id} onCerrar={cerrar} />}
    </div>
  );
}

function Tarjeta({
  tarea, hoy, ocupada, onMover, onAbrir,
}: {
  tarea: TareaCompleta;
  hoy: string;
  ocupada: boolean;
  onMover: (estado: Estado) => void;
  onAbrir: () => void;
}) {
  const vencida = estaVencida(tarea, hoy);
  const pasos = losPasos(tarea.pasos);
  const { responsable } = tarea;
  return (
    <article className="card space-y-2 p-3" style={vencida ? { borderColor: "var(--borde-alerta)" } : undefined}>
      <button type="button" className="block w-full text-left hover:underline" onClick={onAbrir}>
        <span className="block text-xs text-slate-400">N° {tarea.numero}</span>
        <span className="block break-words text-sm font-medium text-slate-900">{tarea.titulo}</span>
      </button>
      <div className="space-y-0.5 text-xs text-slate-500">
        <p>{responsable ? `${responsable.nombre} ${responsable.apellido}`.trim() : "Sin responsable"}</p>
        {tarea.vence && (
          <p className={vencida ? "font-semibold text-red-700" : undefined}>
            {vencida ? "Venció el" : "Vence el"} {comoSeLee(tarea.vence)}
          </p>
        )}
        <p>
          {NOMBRE_DEL_MODULO[tarea.area as Modulo] ?? tarea.area}
          {pasos && ` · ${pasos} pasos`}
        </p>
      </div>
      {tarea.estado === "CANCELADA" ? (
        <p className="line-clamp-2 break-words text-xs text-slate-500">Cancelada: {tarea.motivo_cancelacion}</p>
      ) : (
        <Select
          className="input"
          aria-label={`Estado de la tarea N° ${tarea.numero}`}
          value={tarea.estado}
          disabled={ocupada}
          onChange={(e) => onMover(e.target.value as Estado)}
        >
          {COLUMNAS.map((e) => (
            <option key={e} value={e}>{NOMBRE_DEL_ESTADO[e]}</option>
          ))}
        </Select>
      )}
    </article>
  );
}
