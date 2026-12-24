"use client";

import { useState } from "react";
import { leerLaRespuesta } from "@/lib/calidad/noConformidades/leerLaRespuesta";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Select from "@/components/Select";

export default function QuejaClient({
  productos,
}: {
  productos: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [cliente, setCliente] = useState("");
  const [remito, setRemito] = useState("");
  const [fechaCarga, setFechaCarga] = useState("");
  const [productoId, setProductoId] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [problemas, setProblemas] = useState<string[]>([]);

  async function guardar() {
    setGuardando(true);
    setProblemas([]);
    const r = await fetch("/api/calidad/no-conformidades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cliente,
        remito: remito || null,
        fecha_carga: fechaCarga || null,
        producto_id: productoId || null,
        descripcion,
      }),
    });
    const leida = await leerLaRespuesta(r, "No se pudo guardar");
    setGuardando(false);
    if (!leida.ok) {
      // `validar()` informa todos los problemas juntos y ésa es la vara del
      // repo, así que si la ruta mandó la lista se muestra entera. Cuando el
      // cuerpo no era JSON —la sesión vencida— no hay lista y queda el
      // mensaje, que es el que dice qué hacer.
      const problemas = leida.datos?.problemas;
      setProblemas(Array.isArray(problemas) && problemas.length > 0 ? (problemas as string[]) : [leida.error]);
      return;
    }
    router.push(`/calidad/no-conformidades/${leida.datos.id as string}`);
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/calidad/no-conformidades" className="text-sm underline">
          ← Volver al registro
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Cargar una queja</h1>
        <p className="mt-1 text-sm text-slate-600">
          Lo que reclamó un cliente. Lo que detecta el laboratorio se registra solo al cargar la
          muestra.
        </p>
      </div>

      {problemas.length > 0 && (
        <div className="card text-sm" style={{ borderColor: "#fca5a5", color: "#b91c1c" }}>
          <ul className="space-y-1">
            {problemas.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="card space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">Cliente</span>
          <input
            className="input"
            value={cliente}
            onChange={(e) => setCliente(e.target.value)}
            placeholder="Quién reclamó"
          />
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Remito</span>
            <input className="input" value={remito} onChange={(e) => setRemito(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Fecha de carga</span>
            <input
              type="date"
              className="input"
              value={fechaCarga}
              onChange={(e) => setFechaCarga(e.target.value)}
            />
          </label>
        </div>

        {/* El dato se guarda y no se cruza, y decirlo evita que alguien lo
            tipee con cuidado esperando que el sistema encuentre el despacho:
            Despacho dejó de cargarse el 01/10/2026, y su cliente y su producto
            son texto libre con 487 y 218 formas distintas. */}
        <p className="text-sm text-slate-600">
          El cliente, el remito y la fecha de carga se guardan como referencia: hoy no se cruzan
          con Despacho.
        </p>

        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">
            Producto — es lo único que se cruza con los ensayos
          </span>
          <Select value={productoId} onChange={(e) => setProductoId(e.target.value)}>
            <option value="">Sin especificar</option>
            {productos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Select>
        </label>

        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">Qué pasó</span>
          <textarea
            className="input"
            rows={4}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Lo que dijo el cliente"
          />
        </label>

        <button type="button" className="btn-primary" disabled={guardando} onClick={guardar}>
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </div>
  );
}
