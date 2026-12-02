"use client";

import {
  LineChart, Line, BarChart, Bar, ComposedChart, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  PieChart, Pie, Cell, LabelList,
} from "recharts";
import type { FilaSerieMensual } from "@/lib/cantera/informe";
import type { GraficoDelInforme } from "@/lib/cantera/informeTablas";

/**
 * Los gráficos de la variación mes a mes. Aparte del resto de la pantalla para
 * que el tablero los cargue con `next/dynamic`: `recharts` son ~350 KB que no
 * hace falta bajar para ver las tablas.
 *
 * Molde de `app/(app)/compras/GraficosCompras.tsx`.
 */

const num = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const ejeNum = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : num.format(v));

export function TendenciaToneladas({ datos }: { datos: FilaSerieMensual[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={datos} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
        <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} tickFormatter={ejeNum} />
        <Tooltip formatter={(v) => num.format(Number(v))} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
        <Bar dataKey="toneladas" name="Toneladas" fill="#1E7D34" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TendenciaUsdPorTon({ datos }: { datos: FilaSerieMensual[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={datos} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
        <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} tickFormatter={ejeNum} />
        <Tooltip formatter={(v) => (v == null ? "—" : num.format(Number(v)))} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
        <Line type="monotone" dataKey="usdPorTon" name="USD/ton" stroke="#2563EB" strokeWidth={2} dot={{ r: 3 }} connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function TendenciaGrExplosivoPorTon({ datos }: { datos: FilaSerieMensual[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={datos} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
        <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} tickFormatter={ejeNum} />
        <Tooltip formatter={(v) => (v == null ? "—" : num.format(Number(v)))} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
        <Line type="monotone" dataKey="grExplosivoPorTon" name="Gr expl./ton" stroke="#DC2626" strokeWidth={2} dot={{ r: 3 }} connectNulls />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function TendenciaCostoUsd({ datos }: { datos: FilaSerieMensual[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={datos} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
        <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} tickFormatter={ejeNum} />
        <Tooltip formatter={(v) => `US$ ${num.format(Number(v))}`} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {/* Verde y violeta, nunca azul con amarillo. */}
        <Bar dataKey="perforacionUsd" name="Perforación" stackId="c" fill="#1E7D34" />
        <Bar dataKey="voladuraUsd" name="Voladura" stackId="c" fill="#7E22CE" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * El adelanto de la página de inicio del módulo: toneladas (barras) y
 * USD/ton (línea, eje derecho) en un solo gráfico, para que se vea de un
 * vistazo que se cargó más y salió más caro/barato en el mismo golpe de
 * vista — es la lectura que en el informe completo exige mirar dos gráficos
 * separados.
 */
export function ResumenMensualMini({ datos }: { datos: FilaSerieMensual[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={datos} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
        <XAxis dataKey="mes" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="ton" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} tickFormatter={ejeNum} width={36} />
        <YAxis yAxisId="usd" orientation="right" tick={{ fontSize: 11, fill: "#94A3B8" }} axisLine={false} tickLine={false} tickFormatter={ejeNum} width={30} />
        <Tooltip
          formatter={(v, n) => [n === "USD/ton" ? (v == null ? "—" : `US$ ${num.format(Number(v))}`) : num.format(Number(v)), n]}
          contentStyle={{ fontSize: 12, borderRadius: 8 }}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar yAxisId="ton" dataKey="toneladas" name="Toneladas" fill="#1E7D34" radius={[4, 4, 0, 0]} />
        <Line yAxisId="usd" type="monotone" dataKey="usdPorTon" name="USD/ton" stroke="#7E22CE" strokeWidth={2} dot={{ r: 3 }} connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/**
 * Los seis gráficos del informe generado — los mismos de la hoja
 * `INFORME <MES> <AÑO>` de la planilla (y los que lleva el Excel exportado),
 * dibujados desde la definición que arma `informeTablas.ts`: tipo, título, eje,
 * etiquetas y colores salen de ahí, así que pantalla y Excel no pueden diferir.
 */
const numGrafico = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2, useGrouping: "always" as unknown as boolean });
const ESTILO_TOOLTIP = { fontSize: 12, borderRadius: 8 };
const TICK = { fontSize: 11, fill: "#666666" };

export function GraficoDelInformeVista({ grafico }: { grafico: GraficoDelInforme }) {
  const { tipo, datos, etiquetas, ejeTitulo } = grafico;
  const colores = grafico.colores.map((c) => `#${c}`);
  const series = datos.encabezados.slice(1);
  const filas = datos.filas.map((f) => {
    const fila: Record<string, string | number | null> = { cantera: String(f[0] ?? "") };
    series.forEach((nombre, i) => {
      fila[nombre] = (f[i + 1] as number | null) ?? null;
    });
    return fila;
  });

  if (tipo === "torta") {
    const clave = series[0];
    return (
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={filas}
            dataKey={clave}
            nameKey="cantera"
            outerRadius="75%"
            label={etiquetas ? (e: { percent?: number }) => `${((e.percent ?? 0) * 100).toFixed(1).replace(".", ",")}%` : false}
            labelLine={false}
          >
            {filas.map((_, i) => <Cell key={i} fill={colores[i % colores.length]} stroke="#FFFFFF" strokeWidth={2} />)}
          </Pie>
          <Tooltip formatter={(v) => numGrafico.format(Number(v))} contentStyle={ESTILO_TOOLTIP} />
          <Legend layout="vertical" align="right" verticalAlign="middle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  if (tipo === "barras") {
    // Barras horizontales: la primera cantera arriba, como en la planilla.
    const clave = series[0];
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={filas} layout="vertical" margin={{ top: 4, right: 36, left: 8, bottom: 18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" horizontal={false} />
          <XAxis
            type="number"
            tick={TICK}
            axisLine={false}
            tickLine={false}
            label={ejeTitulo ? { value: ejeTitulo, position: "insideBottom", offset: -10, fontSize: 11, fill: "#666666" } : undefined}
          />
          <YAxis type="category" dataKey="cantera" tick={TICK} axisLine={{ stroke: "#BDBDBD" }} tickLine={false} width={40} />
          <Tooltip formatter={(v) => numGrafico.format(Number(v))} contentStyle={ESTILO_TOOLTIP} />
          <Bar dataKey={clave} name={clave} fill={colores[0]}>
            {etiquetas && <LabelList dataKey={clave} position="right" formatter={(v: unknown) => (v == null ? "" : numGrafico.format(Number(v)))} style={{ fontSize: 11, fill: "#444444" }} />}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  // columnasApiladas
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={filas} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" vertical={false} />
        <XAxis dataKey="cantera" tick={TICK} axisLine={{ stroke: "#BDBDBD" }} tickLine={false} />
        <YAxis
          tick={TICK}
          axisLine={false}
          tickLine={false}
          tickFormatter={ejeNum}
          label={ejeTitulo ? { value: ejeTitulo, angle: -90, position: "insideLeft", fontSize: 11, fill: "#666666" } : undefined}
        />
        <Tooltip formatter={(v) => numGrafico.format(Number(v))} contentStyle={ESTILO_TOOLTIP} />
        <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 12 }} />
        {series.map((nombre, i) => (
          <Bar key={nombre} dataKey={nombre} name={nombre} stackId="costo" fill={colores[i % colores.length]}>
            {etiquetas && (
              <LabelList
                dataKey={nombre}
                position="center"
                formatter={(v: unknown) => (v == null || Number(v) === 0 ? "" : numGrafico.format(Number(v)))}
                style={{ fontSize: 10, fill: "#FFFFFF" }}
              />
            )}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
