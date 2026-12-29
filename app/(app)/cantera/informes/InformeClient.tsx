"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { FilaSerieMensual } from "@/lib/cantera/informe";
import { COLOR, mostrar, resolverCelda, type InformeCompleto, type Tabla } from "@/lib/cantera/informeTablas";
import Select from "@/components/Select";
import InfoTip from "@/components/InfoTip";
import { graficosAPng } from "@/lib/cantera/graficosPng";
import { GRAFICOS_DEL_INFORME } from "@/lib/cantera/informePeriodo";

/**
 * Lo que una columna del informe no dice con su rótulo.
 *
 * **La clave es la tabla y la columna, nunca la columna sola**: «Toneladas» y
 * «Total ARS» salen en varias tablas y no quieren decir lo mismo en todas, así
 * que un mapa por rótulo pegaría el texto de una en otra sin que nada avise.
 *
 * Eran seis y quedan tres. Los otros tres —«Costo total USD», «Servicio USD» y
 * «USD/Ton»— colgaban del «Resumen por cantera», la tabla a mano que las tablas
 * del Excel reemplazaron: sus columnas no sobrevivieron con la misma cuenta y
 * reatarlos pedía rehacer la medición, no mudar el texto. Los tres que quedan
 * sí se comprobaron contra `lib/cantera/informe.ts`.
 */
const INFO_DE_COLUMNA: { tabla: string; columna: string; texto: string }[] = [
  {
    tabla: "Tabla 1",
    columna: "Gr Expl./Ton",
    texto:
      "La suma de la cantidad de los insumos de tipo «detonador», que se carga en kilos, pasada a gramos y dividida por las toneladas. Sin toneladas no hay cuenta.",
  },
  {
    tabla: "Tabla 2",
    columna: "Total ARS",
    texto:
      "El monto que se pagó: metros × USD/m × tipo de cambio, más las noches de sereno por su monto, que son pesos y no pasan por el tipo de cambio. Por eso no es el Total USD por el tipo de cambio.",
  },
  {
    tabla: "Tabla 3",
    columna: "Toneladas",
    texto:
      "Son toneladas estimadas por la malla, no pesadas. Para una voladura que viene de la planilla histórica se usa la tonelada que ella cargó, y sólo las que se cargaron después usan la fórmula de cantera (metros × densidad × burden × espaciamiento), así que el tablero de Registros puede mostrar otro número para la misma voladura.",
  },
];

/** El (i) de esa columna de esa tabla, si lo tiene. */
function infoDe(tituloDeLaTabla: string, columna: string): string | undefined {
  return INFO_DE_COLUMNA.find(
    (i) => tituloDeLaTabla.startsWith(i.tabla) && i.columna === columna,
  )?.texto;
}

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
                {tabla.columnas.map((c, i) => {
                  const info = infoDe(tabla.titulo, c.titulo);
                  return (
                    <th key={i} className={`whitespace-nowrap px-3 py-2 text-xs font-semibold text-white ${i === 0 ? "text-left" : "text-center"}`}>
                      {c.titulo}
                      {info && <InfoTip className="ml-1" text={info} />}
                    </th>
                  );
                })}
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
      {tabla.aviso && tabla.filas.length > 0 && <p className="px-3 py-2 text-xs font-medium text-amber-700">⚠ {tabla.aviso}</p>}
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
  puedeCrearDocumento,
}: {
  serieTodas: FilaSerieMensual[];
  seriePorCantera: Record<string, FilaSerieMensual[]>;
  canteras: string[];
  informe: InformeCompleto | null;
  desde: string;
  hasta: string;
  /** `false` para un permiso limitado a secciones: crea o pisa un archivo en Drive. */
  puedeCrearDocumento: boolean;
}) {
  const router = useRouter();
  const [d, setD] = useState(desde);
  const [h, setH] = useState(hasta);
  const [canteraGrafico, setCanteraGrafico] = useState("");
  const [generandoDoc, setGenerandoDoc] = useState(false);
  const [doc, setDoc] = useState<{ url: string; nombre: string; sobrescrito: boolean; desde: string; hasta: string } | null>(null);
  const [errorDoc, setErrorDoc] = useState<string | null>(null);

  function generar() {
    if (!d || !h) return;
    router.push(`/cantera/informes?desde=${d}&hasta=${h}`);
  }

  /**
   * Arma el informe como Google Doc. Los gráficos se dibujan acá, en el
   * navegador, y viajan como PNG: el servidor no tiene tipografías para
   * dibujarlos (ver `lib/cantera/graficosPng.ts`).
   */
  async function generarEnDocs() {
    if (!informe || generandoDoc) return;
    setGenerandoDoc(true);
    setDoc(null);
    setErrorDoc(null);
    // La pestaña se abre ahora, mientras el clic todavía cuenta: si se abriera recién al
    // terminar, el navegador la bloquearía por no venir de un gesto. Después se le pone el Doc.
    const pestana = window.open("", "_blank");
    if (pestana) pestana.document.title = "Generando informe…";
    try {
      const graficos = graficosAPng(informe.graficos.filter((g) => (GRAFICOS_DEL_INFORME as readonly string[]).includes(g.id)));
      const res = await fetch("/api/cantera/informes/docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ desde: informe.desde, hasta: informe.hasta, graficos }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `No se pudo generar el documento (${res.status})`);
      setDoc({
        url: json.url,
        nombre: json.nombre,
        sobrescrito: Boolean(json.sobrescrito),
        desde: informe.desde,
        hasta: informe.hasta,
      });
      if (pestana) pestana.location.href = json.url;
    } catch (e) {
      pestana?.close();
      setErrorDoc(e instanceof Error ? e.message : "No se pudo generar el documento");
    } finally {
      setGenerandoDoc(false);
    }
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
          Arma las mismas tablas y gráficos de la hoja INFORME del Sheets, para el período que elijas.
          {puedeCrearDocumento &&
            " «Generar en Google Docs» arma el encabezado, las tablas y los gráficos en un documento con el formato del informe mensual; el texto lo escribís vos. Si ya había uno de ese mes en la carpeta, le reemplaza el contenido."}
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
          {informe && puedeCrearDocumento && (
            <button
              disabled={generandoDoc}
              onClick={generarEnDocs}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50"
            >
              {generandoDoc ? "Generando documento…" : "Generar en Google Docs"}
            </button>
          )}
        </div>
        {/* El link es del período con el que se generó: si se genera otro informe, deja de mostrarse. */}
        {doc && informe && doc.desde === informe.desde && doc.hasta === informe.hasta && (
          <p className="mt-3 text-sm text-slate-700">
            Documento listo (si no se abrió solo):{" "}
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-700 underline">
              abrir «{doc.nombre}» en Google Docs →
            </a>
            {doc.sobrescrito && <span className="text-slate-500"> · se actualizó el que ya estaba; lo anterior queda en el historial de versiones</span>}
          </p>
        )}
        {errorDoc && <p className="mt-3 text-sm text-red-600">{errorDoc}</p>}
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
            {[...informe.tablas, ...(informe.acarreo ?? [])].map((t) => <TablaDelInforme key={t.id} tabla={t} />)}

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
