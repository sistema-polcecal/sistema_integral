"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { FilaSerieMensual } from "@/lib/cantera/informe";
import { COLOR, mostrar, resolverCelda, type InformeCompleto, type Tabla } from "@/lib/cantera/informeTablas";
import Select from "@/components/Select";

const esqueleto = () => <div className="h-full w-full animate-pulse rounded-lg bg-slate-100" />;
const TendenciaToneladas = dynamic(() => import("./GraficosCantera").then((m) => m.TendenciaToneladas), { ssr: false, loading: esqueleto });
const TendenciaUsdPorTon = dynamic(() => import("./GraficosCantera").then((m) => m.TendenciaUsdPorTon), { ssr: false, loading: esqueleto });
const TendenciaGrExplosivoPorTon = dynamic(() => import("./GraficosCantera").then((m) => m.TendenciaGrExplosivoPorTon), { ssr: false, loading: esqueleto });
const TendenciaCostoUsd = dynamic(() => import("./GraficosCantera").then((m) => m.TendenciaCostoUsd), { ssr: false, loading: esqueleto });
const GraficoDelInformeVista = dynamic(() => import("./GraficosCantera").then((m) => m.GraficoDelInformeVista), { ssr: false, loading: esqueleto });

function Grafico({ titulo, children, alto = "h-56" }: { titulo: string; children: React.ReactNode; alto?: string }) {
  return (
    <div className="card p-3">
      <h3 className="text-xs font-semibold text-slate-600">{titulo}</h3>
      <div className={`mt-2 ${alto}`}>{children}</div>
    </div>
  );
}

/**
 * Una tabla del informe, tal como está en la planilla: barra de título y fila
 * de encabezado del color de su sección (verde o ámbar), cebra en el tono
 * claro, subtotales en negrita y fila de totales a todo color. Es la misma
 * `Tabla` que escribe el Excel, así que no hay una versión de pantalla aparte.
 */
function TablaDelInforme({ tabla }: { tabla: Tabla }) {
  const color = `#${COLOR[tabla.color]}`;
  const claro = `#${tabla.color === "verde" ? COLOR.verdeClaro : COLOR.ambarClaro}`;
  const colorTotal = `#${COLOR[tabla.colorTotal]}`;
  let indiceDeDato = 0;

  return (
    <section className="mt-6 overflow-hidden rounded-md border border-slate-200">
      <div style={{ backgroundColor: color }} className="px-3 py-2 text-sm font-semibold text-white">
        {tabla.titulo}
      </div>
      {tabla.filas.length === 0 ? (
        <p className="px-3 py-4 text-sm italic text-slate-400">{tabla.vacio}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ color: `#${COLOR.textoDato}` }}>
            <thead>
              <tr style={{ backgroundColor: color }}>
                {tabla.columnas.map((c, i) => (
                  <th key={i} className={`whitespace-nowrap px-3 py-2 text-xs font-semibold text-white ${i === 0 ? "text-left" : "text-center"}`}>
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tabla.filas.map((fila, k) => {
                const dato = fila.tipo === "dato";
                const fondo =
                  fila.tipo === "total" ? colorTotal : fila.tipo === "subtotal" ? claro : indiceDeDato % 2 === 1 ? claro : "#FFFFFF";
                if (dato) indiceDeDato++;
                return (
                  <tr key={k} style={{ backgroundColor: fondo }} className={fila.tipo === "total" ? "font-semibold text-white" : fila.tipo === "subtotal" ? "font-semibold" : ""}>
                    {fila.celdas.map((valor, i) => {
                      const { v, f, negrita } = resolverCelda(valor, tabla.columnas[i]);
                      const enNegrita = negrita || (i === 0 && tabla.negritaPrimeraColumna);
                      return (
                        <td
                          key={i}
                          className={`whitespace-nowrap px-3 py-1.5 ${typeof v === "number" ? "text-right" : i === 0 ? "text-left" : "text-center"} ${enNegrita ? "font-semibold" : ""}`}
                        >
                          {mostrar(v, f)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {tabla.nota && tabla.filas.length > 0 && <p className="px-3 py-2 text-xs italic text-slate-500">{tabla.nota}</p>}
    </section>
  );
}

export default function InformeClient({
  serieTodas,
  seriePorCantera,
  canteras,
  informe,
  desde,
  hasta,
}: {
  serieTodas: FilaSerieMensual[];
  seriePorCantera: Record<string, FilaSerieMensual[]>;
  canteras: string[];
  informe: InformeCompleto | null;
  desde: string;
  hasta: string;
}) {
  const router = useRouter();
  const [d, setD] = useState(desde);
  const [h, setH] = useState(hasta);
  const [canteraGrafico, setCanteraGrafico] = useState("");

  function generar() {
    if (!d || !h) return;
    router.push(`/cantera/informes?desde=${d}&hasta=${h}`);
  }

  const serie = canteraGrafico ? (seriePorCantera[canteraGrafico] ?? []) : serieTodas;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/cantera" className="text-xs text-slate-500 underline">← Cantera</Link>
      <h1 className="mt-1 text-xl font-semibold">Informe de cantera</h1>

      {/* ── Histórico: cómo viene variando ── */}
      <section className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-700">Variación mes a mes</h2>
          <Select
            className="rounded border border-slate-300 px-2 py-1 text-sm"
            value={canteraGrafico}
            onChange={(e) => setCanteraGrafico(e.target.value)}
          >
            <option value="">Todas las canteras</option>
            {canteras.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </div>
        {serie.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Todavía no hay datos suficientes para un histórico.</p>
        ) : (
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Grafico titulo="Toneladas voladas por mes"><TendenciaToneladas datos={serie} /></Grafico>
            <Grafico titulo="USD por tonelada"><TendenciaUsdPorTon datos={serie} /></Grafico>
            <Grafico titulo="Gramos de detonador por tonelada"><TendenciaGrExplosivoPorTon datos={serie} /></Grafico>
            <Grafico titulo="Costo en USD (perforación + voladura)"><TendenciaCostoUsd datos={serie} /></Grafico>
          </div>
        )}
      </section>

      {/* ── Generar informe de un período ── */}
      <section className="mt-8 card p-4">
        <h2 className="text-sm font-semibold text-slate-700">Generar informe por fecha</h2>
        <p className="mt-1 text-xs text-slate-500">
          Arma las mismas tablas y gráficos de la hoja INFORME del Sheets, para el período que elijas. El Excel exportado trae los mismos.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600">
            Desde
            <input type="date" className="mt-1 block rounded border border-slate-300 px-2 py-1 text-sm" value={d} onChange={(e) => setD(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            Hasta
            <input type="date" className="mt-1 block rounded border border-slate-300 px-2 py-1 text-sm" value={h} onChange={(e) => setH(e.target.value)} />
          </label>
          <button
            disabled={!d || !h}
            onClick={generar}
            className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            Generar informe
          </button>
          {informe && (
            <a
              href={`/api/cantera/informes/export?desde=${informe.desde}&hasta=${informe.hasta}`}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Exportar a Excel
            </a>
          )}
        </div>
      </section>

      {informe && (
        <div className="mt-6 overflow-hidden card">
          {/* ── Título y subtítulo, como los de la planilla ── */}
          <div style={{ backgroundColor: `#${COLOR.verde}` }} className="px-4 py-2 text-sm font-semibold text-white">
            {informe.titulo}
          </div>
          <div style={{ backgroundColor: `#${COLOR.verdeClaro}`, color: `#${COLOR.textoSubtitulo}` }} className="px-4 py-1.5 text-xs">
            {informe.subtitulo}
          </div>

          <div className="p-4">
            {/* ── Las siete tablas, en el orden de la planilla ── */}
            {informe.tablas.map((t) => <TablaDelInforme key={t.id} tabla={t} />)}

            {/* ── Los seis gráficos, debajo de las tablas, de a dos ── */}
            {informe.graficos.some((g) => g.datos.filas.length > 0) && (
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {informe.graficos.map((g) => (
                  <Grafico key={g.id} titulo={g.titulo} alto="h-72">
                    <GraficoDelInformeVista grafico={g} />
                  </Grafico>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
