"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { comoSeLee } from "@/lib/core/fechas";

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

  async function mandar(cuerpo: Record<string, unknown>, exito: string) {
    setGuardando(true);
    setError(null);
    setListo(null);
    const r = await fetch(`/api/calidad/no-conformidades/${nc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const datos = await r.json();
    setGuardando(false);
    if (!r.ok) {
      setError(datos.error ?? "No se pudo guardar");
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
            {nc.estado === "abierta" ? "Abierta" : `Cerrada el ${comoSeLee(nc.cerrada_el ?? "")}`}
          </span>
        </h1>
      </div>

      {error && (
        <div className="card border-red-300 text-sm" style={{ color: "#b91c1c" }}>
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
