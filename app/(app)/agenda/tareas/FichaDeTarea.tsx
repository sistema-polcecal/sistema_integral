"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ConfirmProvider";
import HiloDeMensajes from "@/components/HiloDeMensajes";
import { Modal } from "@/components/Modal";
import Select from "@/components/Select";
import { MODULOS_ORDEN, NOMBRE_DEL_MODULO } from "@/lib/core/access";
import { claveDelBorrador } from "@/lib/core/borradorDeFormulario";
import { useBorrador } from "@/lib/core/useBorrador";
import {
  cuerpoDelAlta, cuerpoDelCambio, loQueFalta, seBorraElMotivo, valoresDeLaFicha,
  type Paso, type TareaCompleta,
} from "@/lib/tareas/ficha";
import { NOMBRE_DEL_ESTADO } from "@/lib/tareas/tablero";
import { COLUMNAS, ESTADOS, type Estado } from "@/lib/tareas/tarea";

export interface Persona {
  id: string;
  nombre: string;
  apellido: string;
}

const nombreDe = (p: { nombre: string; apellido: string }) => `${p.nombre} ${p.apellido}`.trim();

const ACLARACION_DEL_HILO =
  "Es una conversación con otras personas: no cambia la tarea ni espera a «Guardar», cada mensaje " +
  "se envía solo. El enlace del correo abre esta tarjeta.";

/**
 * La ficha de una tarjeta: el alta si `tarea` es `null`, y si no su edición, sus
 * pasos y su conversación.
 *
 * Los campos esperan a «Guardar»; los pasos y los mensajes se guardan solos. El
 * fondo, la X y Escape salen conservando lo escrito, y sólo «Descartar» lo tira.
 * El botón no se llama «Cancelar» porque acá «Cancelada» es un estado de la
 * tarjeta.
 *
 * Es también el único lugar donde se cancela una tarjeta y donde se la reabre:
 * las dos cosas tocan el motivo, y acá se lo ve.
 */
export default function FichaDeTarea({
  tarea, usuarios, yoId, avisoInicial, porElEnlace, onCerrar, onCreada, onGuardada, onBorrada, onPasos,
}: {
  tarea: TareaCompleta | null;
  usuarios: Persona[];
  yoId: string;
  avisoInicial: string;
  /** Si se llegó por `?tarea=`, que es como llega el correo de una mención. */
  porElEnlace: boolean;
  onCerrar: () => void;
  onCreada: (tarea: TareaCompleta, aviso: string) => void;
  onGuardada: (cambio: Partial<TareaCompleta> & { id: string }, aviso: string) => void;
  onBorrada: (id: string) => void;
  onPasos: (tareaId: string, cambio: (pasos: Paso[]) => Paso[]) => void;
}) {
  const confirm = useConfirm();
  const origen = tarea ? { tipo: "tarea", id: tarea.id } : null;
  const { valores, cambiar, tocado, tirar, asentar } = useBorrador(
    claveDelBorrador("tarea", origen),
    valoresDeLaFicha(tarea),
  );
  // Aparte de los campos: un paso escrito y sin agregar sobrevive a «Guardar».
  const pasoNuevo = useBorrador(claveDelBorrador("tarea-paso", origen), { texto: "" });

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState(avisoInicial);
  // Lo escrito en la conversación y sin enviar vive adentro del hilo: se pierde
  // al desmontarlo, así que mientras lo haya la ficha no se cierra sola.
  const [hayMensaje, setHayMensaje] = useState(false);

  const hayAlgoEscrito = tocado || pasoNuevo.tocado;
  const sinCambios = tarea !== null && Object.keys(cuerpoDelCambio(valoresDeLaFicha(tarea), valores)).length === 0;
  const motivoQueSeBorra = tarea ? seBorraElMotivo(tarea, valores.estado) : null;

  // El responsable actual figura aunque ya no esté activo: si no, el desplegable
  // lo mostraría vacío.
  const actualAfuera =
    tarea?.responsable_id && tarea.responsable && !usuarios.some((u) => u.id === tarea.responsable_id)
      ? { id: tarea.responsable_id, ...tarea.responsable }
      : null;

  function poner(parcial: Parameters<typeof cambiar>[0]) {
    cambiar(parcial);
    setError("");
    setAviso("");
  }

  function descartar() {
    tirar();
    pasoNuevo.tirar();
    onCerrar();
  }

  async function guardar() {
    const faltas = loQueFalta(valores);
    if (faltas.length > 0) {
      setError(faltas.join(" "));
      return;
    }
    setGuardando(true);
    setError("");
    setAviso("");
    try {
      const res = await fetch(tarea ? `/api/tareas/${tarea.id}` : "/api/tareas", {
        method: tarea ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tarea ? cuerpoDelCambio(valoresDeLaFicha(tarea), valores) : cuerpoDelAlta(valores)),
      });
      const cuerpo = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(cuerpo.error ?? "No se pudo guardar la tarea.");
        setGuardando(false);
        return;
      }
      const data = cuerpo.data as TareaCompleta;
      const elegido = usuarios.find((u) => u.id === data.responsable_id) ?? actualAfuera;
      const responsable = elegido ? { nombre: elegido.nombre, apellido: elegido.apellido } : null;
      const falloDelCorreo = cuerpo.correo_fallo
        ? `La tarea N° ${data.numero} quedó guardada, pero el correo de aviso no salió: ${cuerpo.correo_fallo}`
        : "";

      if (!tarea) {
        tirar();
        const yo = usuarios.find((u) => u.id === yoId);
        // Queda abierta, ya como tarjeta, para sumarle los pasos.
        onCreada(
          { ...data, responsable, autor: yo ? { nombre: yo.nombre, apellido: yo.apellido } : null, pasos: [] },
          falloDelCorreo || `Quedó guardada como la tarea N° ${data.numero}. Ya podés sumarle pasos.`
        );
        return;
      }

      onGuardada({ ...data, responsable }, falloDelCorreo);
      if (hayMensaje) {
        // Cerrar se llevaría el mensaje sin enviar.
        asentar();
        setAviso(falloDelCorreo || "Guardado.");
        setGuardando(false);
        return;
      }
      tirar();
      onCerrar();
    } catch {
      setError("No se pudo guardar: no hay conexión con el servidor.");
      setGuardando(false);
    }
  }

  async function borrar() {
    if (!tarea) return;
    const seguro = await confirm({
      title: `¿Borrar la tarea N° ${tarea.numero}?`,
      message:
        "No se puede deshacer: se van la tarjeta y sus pasos. Es para la que se cargó por error; " +
        "si ya no corresponde, cancelala con su motivo.",
      confirmText: "Borrar",
      danger: true,
    });
    if (!seguro) return;
    setGuardando(true);
    setError("");
    try {
      const res = await fetch(`/api/tareas/${tarea.id}`, { method: "DELETE" });
      const cuerpo = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(cuerpo.error ?? "No se pudo borrar la tarea.");
        setGuardando(false);
        return;
      }
      tirar();
      pasoNuevo.tirar();
      onBorrada(tarea.id);
    } catch {
      setError("No se pudo borrar: no hay conexión con el servidor.");
      setGuardando(false);
    }
  }

  // Con un pedido en vuelo o un mensaje sin enviar, salir no cierra.
  const salir = () => { if (!guardando && !hayMensaje) onCerrar(); };
  const estados: readonly Estado[] = tarea ? ESTADOS : COLUMNAS;
  const autor = tarea ? tarea.autor : (usuarios.find((u) => u.id === yoId) ?? null);

  return (
    <Modal
      titulo={tarea ? `Tarea N° ${tarea.numero}` : "Nueva tarea"}
      alSalir={salir}
      tocado={hayAlgoEscrito && !hayMensaje}
      ancho="ancho"
    >
      <div className="space-y-4">
        <p className="-mt-2 text-xs text-slate-500">
          La pide {autor ? nombreDe(autor) : "alguien que ya no está"}.
        </p>

        <Campo titulo="Título">
          <input className="input" value={valores.titulo} onChange={(e) => poner({ titulo: e.target.value })} />
        </Campo>
        <Campo titulo="Descripción">
          <textarea
            className="input"
            rows={3}
            value={valores.descripcion}
            onChange={(e) => poner({ descripcion: e.target.value })}
          />
        </Campo>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo titulo="A qué área se le pide">
            <Select className="input" value={valores.area} onChange={(e) => poner({ area: e.target.value })}>
              <option value="">Elegir…</option>
              {MODULOS_ORDEN.map((m) => (
                <option key={m} value={m}>{NOMBRE_DEL_MODULO[m]}</option>
              ))}
            </Select>
          </Campo>
          <Campo titulo="Quién la hace">
            <Select
              className="input"
              value={valores.responsable_id}
              onChange={(e) => poner({ responsable_id: e.target.value })}
            >
              <option value="">Elegir…</option>
              {actualAfuera && <option value={actualAfuera.id}>{nombreDe(actualAfuera)} (inactivo)</option>}
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>{nombreDe(u)}</option>
              ))}
            </Select>
          </Campo>
          <Campo titulo="Vence (opcional)">
            <input className="input" type="date" value={valores.vence} onChange={(e) => poner({ vence: e.target.value })} />
          </Campo>
          <Campo titulo="Estado">
            <Select className="input" value={valores.estado} onChange={(e) => poner({ estado: e.target.value as Estado })}>
              {estados.map((e) => (
                <option key={e} value={e}>{NOMBRE_DEL_ESTADO[e]}</option>
              ))}
            </Select>
          </Campo>
        </div>

        {tarea && !tarea.responsable_id && (
          <p className="text-sm text-amber-700">
            Quien la tenía ya no está en el sistema. Para guardar cambios hay que elegir quién la hace.
          </p>
        )}
        {valores.estado === "CANCELADA" && (
          <Campo titulo="Por qué se cancela">
            <textarea
              className="input"
              rows={2}
              value={valores.motivo_cancelacion}
              onChange={(e) => poner({ motivo_cancelacion: e.target.value })}
            />
          </Campo>
        )}
        {motivoQueSeBorra && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm break-words text-amber-800">
            Estaba cancelada con este motivo: «{motivoQueSeBorra}». Al guardarla en otro estado, el motivo se borra.
          </p>
        )}

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        {aviso && <p role="status" className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{aviso}</p>}
        {hayMensaje && (
          <p className="text-sm text-amber-700">
            Hay un mensaje sin enviar: la tarjeta queda abierta hasta que lo envíes o la descartes.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" disabled={guardando || sinCambios} onClick={guardar}>
            {guardando ? "Guardando…" : tarea ? "Guardar cambios" : "Crear tarea"}
          </button>
          <button type="button" className="btn-secondary" disabled={guardando} onClick={descartar}>
            {hayAlgoEscrito || hayMensaje ? "Descartar" : "Cerrar"}
          </button>
          {tarea && tarea.creado_por === yoId && (
            <button type="button" className="btn-ghost-danger ml-auto" disabled={guardando} onClick={borrar}>
              Borrar
            </button>
          )}
        </div>

        {tarea && (
          <>
            <Pasos tareaId={tarea.id} pasos={tarea.pasos} borrador={pasoNuevo} onPasos={onPasos} />
            <HiloDeMensajes
              tipo="tarea"
              id={tarea.id}
              // Abrir el hilo es lo que marca las menciones como leídas.
              abiertoAlMontar={porElEnlace}
              alCambiarElBorrador={setHayMensaje}
              aclaracion={ACLARACION_DEL_HILO}
            />
          </>
        )}
      </div>
    </Modal>
  );
}

/**
 * Lo que abre un `?tarea=` que apunta a una tarjeta borrada. La conversación
 * sigue estando, y es a lo que venía quien llegó por el correo.
 */
export function TareaQueNoEsta({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  return (
    <Modal titulo="Esa tarea ya no está" alSalir={onCerrar} soloLectura ancho="ancho">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          El enlace apunta a una tarea que no existe: puede que la hayan borrado.
        </p>
        <HiloDeMensajes tipo="tarea" id={id} abiertoAlMontar />
      </div>
    </Modal>
  );
}

function Pasos({
  tareaId, pasos, borrador, onPasos,
}: {
  tareaId: string;
  pasos: Paso[];
  borrador: { valores: { texto: string }; cambiar: (p: { texto: string }) => void; tirar: () => void };
  onPasos: (tareaId: string, cambio: (pasos: Paso[]) => Paso[]) => void;
}) {
  const confirm = useConfirm();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { texto } = borrador.valores;

  /** Devuelve lo que contestó la ruta, o `null` si falló, con el error ya dicho. */
  async function pedir(clave: string, url: string, init: RequestInit, queCosa: string) {
    setOcupado(clave);
    setError("");
    try {
      const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      const cuerpo = await res.json().catch(() => ({}));
      if (res.ok) return cuerpo.data as Paso;
      setError(cuerpo.error ?? `No se pudo ${queCosa} el paso.`);
    } catch {
      setError(`No se pudo ${queCosa} el paso: no hay conexión con el servidor.`);
    } finally {
      setOcupado(null);
    }
    return null;
  }

  async function agregar() {
    if (!texto.trim() || ocupado) return;
    const paso = await pedir(
      "nuevo", `/api/tareas/${tareaId}/pasos`,
      { method: "POST", body: JSON.stringify({ texto }) }, "agregar"
    );
    if (!paso) return;
    borrador.tirar();
    onPasos(tareaId, (todos) => [...todos, paso]);
  }

  async function tildar(paso: Paso) {
    const guardado = await pedir(
      paso.id, `/api/tareas/${tareaId}/pasos/${paso.id}`,
      { method: "PATCH", body: JSON.stringify({ hecho: !paso.hecho }) }, "guardar"
    );
    if (guardado) onPasos(tareaId, (todos) => todos.map((p) => (p.id === paso.id ? guardado : p)));
  }

  async function sacar(paso: Paso) {
    const seguro = await confirm({ title: "¿Sacar el paso?", message: paso.texto, confirmText: "Sacar", danger: true });
    if (!seguro) return;
    const sacado = await pedir(
      paso.id, `/api/tareas/${tareaId}/pasos/${paso.id}`, { method: "DELETE" }, "sacar"
    );
    if (sacado) onPasos(tareaId, (todos) => todos.filter((p) => p.id !== paso.id));
  }

  return (
    <section className="space-y-2 border-t border-slate-200 pt-3">
      <h3 className="text-sm font-semibold text-slate-900">Pasos</h3>
      {pasos.length > 0 && (
        <ul className="space-y-1">
          {pasos.map((p) => (
            <li key={p.id} className="flex items-start gap-2">
              <label className="flex min-w-0 flex-1 items-start gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 shrink-0"
                  checked={p.hecho}
                  disabled={ocupado !== null}
                  onChange={() => tildar(p)}
                />
                <span className={`min-w-0 break-words ${p.hecho ? "text-slate-400 line-through" : "text-slate-700"}`}>
                  {p.texto}
                </span>
              </label>
              <button
                type="button"
                className="btn-ghost-danger shrink-0"
                disabled={ocupado !== null}
                onClick={() => sacar(p)}
              >
                Sacar
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <input
            className="input"
            aria-label="Paso nuevo"
            placeholder="Un paso más…"
            value={texto}
            onChange={(e) => { borrador.cambiar({ texto: e.target.value }); setError(""); }}
            onKeyDown={(e) => { if (e.key === "Enter") void agregar(); }}
          />
        </div>
        <button type="button" className="btn-secondary shrink-0" disabled={!texto.trim() || ocupado !== null} onClick={agregar}>
          Agregar
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </section>
  );
}

function Campo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1">
      <span className="block text-xs font-medium text-slate-600">{titulo}</span>
      {children}
    </label>
  );
}
