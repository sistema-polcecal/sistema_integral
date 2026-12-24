"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { comoSeLee } from "@/lib/core/fechas";
import { elDiaDe } from "@/lib/calidad/noConformidades/correoDeLaNoConformidad";
import { leerLaRespuesta } from "@/lib/calidad/noConformidades/leerLaRespuesta";

interface NC {
  id: string;
  numero: number;
  origen: "interna" | "externa";
  estado: "abierta" | "cerrada";
  producto: string | null;
  muestra_id: string | null;
  cliente: string | null;
  remito: string | null;
  fecha_carga: string | null;
  descripcion: string;
  detectada_el: string;
  que_se_hizo: string | null;
  respondida_el: string | null;
  cerrada_el: string | null;
}

export default function FichaClient({
  nc,
  cruza,
  faltaProducto,
  rango,
  cercanas,
  puedeEditar,
}: {
  nc: NC;
  cruza: boolean;
  faltaProducto: boolean;
  rango: string | null;
  cercanas: { id: string; fecha: string; fuera: boolean }[];
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [queSeHizo, setQueSeHizo] = useState(nc.que_se_hizo ?? "");
  const [respondida, setRespondida] = useState(nc.respondida_el ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [correo, setCorreo] = useState<{
    asunto: string;
    cuerpo: string;
    configurado: boolean;
  } | null>(null);
  const [para, setPara] = useState("");

  async function abrirElCorreo() {
    if (correo) {
      setCorreo(null);
      return;
    }
    setError(null);
    const r = await fetch(`/api/calidad/no-conformidades/${nc.id}/compartir`);
    const leida = await leerLaRespuesta(r, "No se pudo armar el correo");
    if (!leida.ok) {
      setError(leida.error);
      return;
    }
    setCorreo(leida.datos as unknown as typeof correo);
  }

  async function enviar() {
    setGuardando(true);
    setError(null);
    setListo(null);
    const r = await fetch(`/api/calidad/no-conformidades/${nc.id}/compartir`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ para }),
    });
    const leida = await leerLaRespuesta(r, "No se pudo enviar");
    setGuardando(false);
    if (!leida.ok) {
      setError(leida.error);
      return;
    }
    const enviados = leida.datos.enviados as number;
    setListo(`Enviado a ${enviados} destinatario${enviados === 1 ? "" : "s"}`);
    setCorreo(null);
    setPara("");
  }

  async function mandar(cuerpo: Record<string, unknown>, exito: string) {
    setGuardando(true);
    setError(null);
    setListo(null);
    const r = await fetch(`/api/calidad/no-conformidades/${nc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const leida = await leerLaRespuesta(r, "No se pudo guardar");
    setGuardando(false);
    if (!leida.ok) {
      setError(leida.error);
      return;
    }
    setListo(exito);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/calidad/no-conformidades" className="text-sm underline">
          ← Volver al registro
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">
          No conformidad N° {nc.numero}
          <span
            className="ml-3 text-base font-normal"
            style={{ color: nc.estado === "abierta" ? "#b45309" : "#15803d" }}
          >
            {/* `cerrada_el` es timestamptz y no una fecha: va por `elDiaDe`,
                que lo lee en Argentina. `comoSeLee` solo imprimiría
                «12T14:03:11.123+00:00/11/2026». */}
            {nc.estado === "abierta"
              ? "Abierta"
              : nc.cerrada_el
                ? `Cerrada el ${elDiaDe(nc.cerrada_el)}`
                : "Cerrada"}
          </span>
        </h1>
      </div>

      {error && (
        <div className="card text-sm" style={{ borderColor: "#fca5a5", color: "#b91c1c" }}>
          {error}
        </div>
      )}
      {listo && (
        <div className="card text-sm" style={{ color: "#15803d" }}>
          {listo}
        </div>
      )}

      <div className="card space-y-2 text-sm">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <span className="text-slate-600">Origen: </span>
            {nc.origen === "interna" ? "Interna (ensayo de laboratorio)" : "Queja de un cliente"}
          </div>
          <div>
            <span className="text-slate-600">Fecha: </span>
            {comoSeLee(nc.detectada_el)}
          </div>
          <div>
            <span className="text-slate-600">Producto: </span>
            {nc.producto ?? "—"}
          </div>
          {nc.origen === "externa" && (
            <>
              <div>
                <span className="text-slate-600">Cliente: </span>
                {nc.cliente ?? "—"}
              </div>
              <div>
                <span className="text-slate-600">Remito: </span>
                {nc.remito ?? "—"}
              </div>
              <div>
                <span className="text-slate-600">Fecha de carga: </span>
                {nc.fecha_carga ? comoSeLee(nc.fecha_carga) : "—"}
              </div>
            </>
          )}
        </div>
        <div className="border-t border-slate-200 pt-2">
          <span className="text-slate-600">Qué pasó: </span>
          {nc.descripcion}
        </div>
        {nc.muestra_id && (
          <div>
            <Link href={`/calidad/ensayos/${nc.muestra_id}`} className="underline">
              Ver la muestra
            </Link>
          </div>
        )}
      </div>

      <div className="card space-y-3">
        <h2 className="font-medium">La intervención</h2>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">Qué se hizo</span>
          <textarea
            className="input"
            rows={4}
            value={queSeHizo}
            onChange={(e) => setQueSeHizo(e.target.value)}
            disabled={!puedeEditar}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">
            {/* El SdG no manda ese correo: sólo registra que alguien contestó. */}
            Se le respondió al cliente el
          </span>
          <div className="w-48">
            <input
              type="date"
              className="input"
              value={respondida}
              onChange={(e) => setRespondida(e.target.value)}
              disabled={!puedeEditar}
            />
          </div>
        </label>

        {puedeEditar && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={guardando}
              onClick={() =>
                mandar(
                  { que_se_hizo: queSeHizo, respondida_el: respondida || null },
                  "Guardado"
                )
              }
            >
              Guardar
            </button>
            {nc.estado === "abierta" ? (
              <button
                type="button"
                className="btn-primary"
                disabled={guardando}
                onClick={() => mandar({ accion: "cerrar", que_se_hizo: queSeHizo }, "Cerrada")}
              >
                Cerrar
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                disabled={guardando}
                onClick={() => mandar({ accion: "reabrir" }, "Reabierta")}
              >
                Reabrir
              </button>
            )}
          </div>
        )}
      </div>

      {/* A pedido y nunca solo: no hay push ni correo automático en este
          módulo. El texto se muestra tal cual va a salir antes de mandarlo,
          como en /rrhh/correo-novedades. */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Compartir por correo</h2>
          <button type="button" className="btn-secondary" onClick={abrirElCorreo}>
            {correo ? "Ocultar" : "Ver el texto"}
          </button>
        </div>

        {correo && (
          <div className="space-y-3">
            {!correo.configurado && (
              <p className="text-sm" style={{ color: "#b45309" }}>
                El correo no está configurado en este entorno, así que no se puede enviar.
              </p>
            )}
            <div className="text-sm">
              <div className="font-medium">{correo.asunto}</div>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-slate-700">
                {correo.cuerpo}
              </pre>
            </div>
            <label className="block">
              <span className="mb-1 block text-sm text-slate-600">
                A quién — separá varios con comas
              </span>
              <input
                className="input"
                value={para}
                onChange={(e) => setPara(e.target.value)}
                placeholder="nombre@polcecal.com"
              />
            </label>
            {/* Ver el texto es leer; mandarlo sale del sistema, así que pide
                el mismo permiso que cerrar. Sin él no se ofrece un botón que
                va a dar 403. */}
            {puedeEditar ? (
              <button
                type="button"
                className="btn-primary"
                disabled={guardando || !correo.configurado}
                onClick={enviar}
              >
                {guardando ? "Enviando…" : "Enviar"}
              </button>
            ) : (
              <p className="text-sm text-slate-600">
                Para mandarlo hace falta permiso de edición en Calidad.
              </p>
            )}
          </div>
        )}
      </div>

      {nc.origen === "externa" && (
        <div className="card space-y-2">
          <h2 className="font-medium">Los ensayos de esos días</h2>
          {faltaProducto ? (
            // Una lista vacía afirma que no hubo ensayos. La verdad es que
            // nadie preguntó: sin producto no hay contra qué cruzar.
            <p className="text-sm text-slate-600">
              Elegí un producto para ver los ensayos de esos días.
            </p>
          ) : !cruza ? (
            <p className="text-sm text-slate-600">No hay nada que cruzar.</p>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                {nc.producto} · {rango}
                {" — "}
                la ventana se abre tres días para cada lado porque no todos los días hay muestra
                de cada producto.
              </p>
              {cercanas.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No hubo ninguna muestra de {nc.producto} en esos días.
                </p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {cercanas.map((m) => (
                    <li key={m.id}>
                      <Link href={`/calidad/ensayos/${m.id}`} className="underline">
                        {comoSeLee(m.fecha)}
                      </Link>
                      {m.fuera && (
                        <span className="ml-2" style={{ color: "#b91c1c" }}>
                          fuera de límite
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
