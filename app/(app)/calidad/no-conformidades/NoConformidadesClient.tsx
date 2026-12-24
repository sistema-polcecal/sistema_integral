"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { leerLaRespuesta } from "@/lib/calidad/noConformidades/leerLaRespuesta";
import Select from "@/components/Select";
import { comoSeLee } from "@/lib/core/fechas";

interface Fila {
  id: string;
  numero: number;
  origen: "interna" | "externa";
  estado: "abierta" | "cerrada";
  producto: string | null;
  cliente: string | null;
  descripcion: string;
  detectada_el: string;
}

interface Suelta {
  muestraId: string;
  fecha: string;
  producto: string;
  resumen: string;
}

export default function NoConformidadesClient({
  noConformidades,
  sueltas,
  productos,
  sinLimite,
  totalProductos,
  puedeEditar,
}: {
  noConformidades: Fila[];
  sueltas: Suelta[];
  productos: { id: string; nombre: string }[];
  sinLimite: number;
  totalProductos: number;
  puedeEditar: boolean;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState("abierta");
  const [producto, setProducto] = useState("");
  const [registrando, setRegistrando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtradas = useMemo(
    () =>
      noConformidades.filter(
        (nc) =>
          (estado === "" || nc.estado === estado) &&
          (producto === "" || nc.producto === producto)
      ),
    [noConformidades, estado, producto]
  );

  const abiertas = noConformidades.filter((nc) => nc.estado === "abierta").length;

  async function registrar(s: Suelta) {
    setRegistrando(s.muestraId);
    setError(null);
    const r = await fetch("/api/calidad/no-conformidades/desde-muestra", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muestra_id: s.muestraId }),
    });
    const leida = await leerLaRespuesta(r, "No se pudo registrar");
    setRegistrando(null);
    if (!leida.ok) {
      setError(leida.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">No conformidades</h1>
          <p className="mt-1 text-sm text-slate-600">
            {abiertas === 0 ? "Ninguna abierta" : `${abiertas} abierta${abiertas === 1 ? "" : "s"}`}
            {" · "}
            {/* Un registro vacío puede querer decir dos cosas muy distintas:
                que todo salió bien, o que no hay contra qué medir. */}
            {sinLimite === 0
              ? `los ${totalProductos} productos tienen límites cargados`
              : `${sinLimite} de ${totalProductos} productos no tienen ningún límite cargado`}
          </p>
        </div>
        {/* NO va detrás de `puedeEditar`. El POST de una queja usa el cliente
            admin justamente para que la cargue cualquiera con acceso a
            Calidad —esta pantalla existe como soporte a Ventas—, y esconderle
            el botón a esa gente dejaba el costo de esa decisión sin su
            beneficio: sólo se llegaba tipeando la URL. Quien ve esta pantalla
            ya pasó por `nivelCalidadDe`, así que puede cargarla. */}
        <Link href="/calidad/no-conformidades/nueva" className="btn-primary">
          Cargar una queja
        </Link>
      </div>

      {error && (
        <div className="card text-sm" style={{ borderColor: "#fca5a5", color: "#b91c1c" }}>
          {error}
        </div>
      )}

      {sueltas.length > 0 && (
        <div className="card space-y-3">
          <div>
            <h2 className="font-medium">
              {sueltas.length} muestra{sueltas.length === 1 ? "" : "s"} fuera de límite sin registro
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Se fueron de un límite y todavía no tienen su no conformidad. Abrilas de a una.
            </p>
          </div>
          <div className="space-y-2">
            {sueltas.map((s) => (
              <div
                key={s.muestraId}
                className="flex flex-col gap-2 border-t border-slate-200 pt-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-sm">
                  <span className="font-medium">{comoSeLee(s.fecha)}</span> · {s.producto}
                  <div className="text-slate-600">{s.resumen}</div>
                </div>
                {puedeEditar && (
                  <button
                    type="button"
                    className="btn-secondary shrink-0"
                    disabled={registrando !== null}
                    onClick={() => registrar(s)}
                  >
                    {registrando === s.muestraId ? "Registrando…" : "Registrar"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">Estado</span>
          <Select value={estado} onChange={(e) => setEstado(e.target.value)}>
            <option value="abierta">Abiertas</option>
            <option value="cerrada">Cerradas</option>
            <option value="">Todas</option>
          </Select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-slate-600">Producto</span>
          <Select value={producto} onChange={(e) => setProducto(e.target.value)}>
            <option value="">Todos</option>
            {productos.map((p) => (
              <option key={p.id} value={p.nombre}>
                {p.nombre}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {filtradas.length === 0 ? (
        <p className="text-sm text-slate-600">No hay ninguna con ese filtro.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="py-2 pr-3">N°</th>
                <th className="py-2 pr-3">Fecha</th>
                <th className="py-2 pr-3">Origen</th>
                <th className="py-2 pr-3">Producto</th>
                <th className="py-2 pr-3">Qué pasó</th>
                <th className="py-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((nc) => (
                <tr key={nc.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3">
                    <Link href={`/calidad/no-conformidades/${nc.id}`} className="underline">
                      {nc.numero}
                    </Link>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">{comoSeLee(nc.detectada_el)}</td>
                  <td className="py-2 pr-3">
                    {nc.origen === "interna" ? "Interna" : `Queja${nc.cliente ? ` · ${nc.cliente}` : ""}`}
                  </td>
                  <td className="py-2 pr-3">{nc.producto ?? "—"}</td>
                  <td className="py-2 pr-3">{nc.descripcion}</td>
                  <td className="py-2">
                    <span style={{ color: nc.estado === "abierta" ? "#b45309" : "#15803d" }}>
                      {nc.estado === "abierta" ? "Abierta" : "Cerrada"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
