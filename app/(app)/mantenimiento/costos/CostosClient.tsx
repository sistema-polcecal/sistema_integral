"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { comoSeLee } from "@/lib/core/fechas";
import {
  CUENTAS_DE_MANTENIMIENTO,
  type Grilla,
  type FilaDeCosto,
} from "@/lib/mantenimiento/costoPorMaquina";
import type { EquipoNoMedible } from "@/lib/mantenimiento/gastoDeMantenimiento";

export interface CostosClientProps {
  desde: string;
  hasta: string;
  grilla?: Grilla;
  noMedibles?: EquipoNoMedible[];
  cuentasQueFaltan?: string[];
  /** Lo que dijo Odoo, sin traducir, si no se pudo leer. */
  error?: string;
}

const pesos = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

/** `"2026-10"` → `"oct 26"`, que es lo que entra en un encabezado de columna. */
const comoMes = (mes: string) => {
  const [anio, m] = mes.split("-");
  const nombres = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${nombres[Number(m) - 1] ?? m} ${anio.slice(2)}`;
};

export default function CostosClient({
  desde,
  hasta,
  grilla,
  noMedibles = [],
  cuentasQueFaltan = [],
  error,
}: CostosClientProps) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<string | null>(null);
  const [nuevoDesde, setNuevoDesde] = useState(desde);
  const [nuevoHasta, setNuevoHasta] = useState(hasta);

  const aplicar = () => {
    router.push(`/mantenimiento/costos?desde=${nuevoDesde}&hasta=${nuevoHasta}`);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-800">Costo por equipo</h1>
        <p className="text-sm text-slate-500">
          Lo facturado a cada máquina en la contabilidad, mes por mes. Sale de las cuentas de Odoo
          y va <strong>sin IVA</strong>, así que no es comparable con el costo de un requerimiento
          de compra.
        </p>
      </div>

      <div className="card p-3 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs text-slate-500 mb-1" htmlFor="desde">
            Desde
          </label>
          <div className="w-40">
            <input
              id="desde"
              type="date"
              className="input"
              value={nuevoDesde}
              onChange={(e) => setNuevoDesde(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1" htmlFor="hasta">
            Hasta
          </label>
          <div className="w-40">
            <input
              id="hasta"
              type="date"
              className="input"
              value={nuevoHasta}
              onChange={(e) => setNuevoHasta(e.target.value)}
            />
          </div>
        </div>
        <button type="button" className="btn-primary" onClick={aplicar}>
          Ver
        </button>
      </div>

      {error && (
        <div className="card p-4" style={{ borderLeftWidth: 4, borderLeftColor: "#dc2626" }}>
          <p className="text-sm font-medium text-slate-800">No se pudo leer la contabilidad.</p>
          <p className="text-sm text-slate-600 mt-1">{error}</p>
          <p className="text-xs text-slate-500 mt-2">
            No se muestran números en cero: una grilla vacía y una que no se pudo leer significan
            lo contrario.
          </p>
        </div>
      )}

      {cuentasQueFaltan.length > 0 && (
        <div className="card p-4" style={{ borderLeftWidth: 4, borderLeftColor: "#d97706" }}>
          <p className="text-sm font-medium text-slate-800">Falta una cuenta en una empresa.</p>
          <ul className="text-sm text-slate-600 mt-1 list-disc pl-5">
            {cuentasQueFaltan.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="text-xs text-slate-500 mt-2">
            El gasto de esa empresa en esa cuenta no está contado en la grilla.
          </p>
        </div>
      )}

      {grilla && (
        <>
          {grilla.filas.length === 0 ? (
            <p className="card p-4 text-sm text-slate-500">
              No hay nada facturado a ninguna máquina entre el {comoSeLee(desde)} y el{" "}
              {comoSeLee(hasta)}.
            </p>
          ) : (
            <div className="overflow-x-auto card">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium text-slate-600 whitespace-nowrap">
                      Equipo
                    </th>
                    <th className="px-3 py-2 text-right font-medium text-slate-600 whitespace-nowrap">
                      Total
                    </th>
                    {grilla.meses.map((m) => (
                      <th
                        key={m}
                        className="px-3 py-2 text-right font-medium text-slate-600 whitespace-nowrap"
                      >
                        {comoMes(m)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {grilla.filas.map((fila) => (
                    <FilaDeLaGrilla
                      key={fila.codigoDeEquipo}
                      fila={fila}
                      meses={grilla.meses}
                      abierta={abierta === fila.codigoDeEquipo}
                      onAbrir={() =>
                        setAbierta(abierta === fila.codigoDeEquipo ? null : fila.codigoDeEquipo)
                      }
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Conciliacion grilla={grilla} />
        </>
      )}

      {noMedibles.length > 0 && (
        <details className="card p-4">
          <summary className="text-sm font-medium text-slate-700 cursor-pointer">
            {noMedibles.length} equipos que no se pueden medir
          </summary>
          <p className="text-xs text-slate-500 mt-2">
            No tienen una única cuenta analítica en Odoo, así que su gasto no se puede separar.
            Figuran acá en vez de aparecer en la grilla con $0, que diría algo distinto.
          </p>
          <ul className="mt-2 space-y-1">
            {noMedibles.map((e) => (
              <li key={e.codigo} className="text-sm">
                <span className="font-medium text-slate-700">{e.codigo}</span>{" "}
                <span className="text-slate-500">{e.motivo}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function FilaDeLaGrilla({
  fila,
  meses,
  abierta,
  onAbrir,
}: {
  fila: FilaDeCosto;
  meses: string[];
  abierta: boolean;
  onAbrir: () => void;
}) {
  return (
    <>
      <tr className="hover:bg-slate-50 cursor-pointer" onClick={onAbrir}>
        <td className="px-3 py-2 whitespace-nowrap">
          <span className="text-slate-400 mr-1">{abierta ? "▾" : "▸"}</span>
          <span className="font-medium text-slate-800">{fila.codigoDeEquipo}</span>
          <span className="text-slate-500 ml-2 hidden sm:inline">{fila.nombreDelEquipo}</span>
        </td>
        <td className="px-3 py-2 text-right font-medium text-slate-900 whitespace-nowrap">
          {pesos(fila.total)}
        </td>
        {meses.map((m) => (
          <td
            key={m}
            className={`px-3 py-2 text-right whitespace-nowrap ${
              fila.porMes[m] ? "text-slate-700" : "text-slate-300"
            }`}
          >
            {fila.porMes[m] ? pesos(fila.porMes[m]) : "—"}
          </td>
        ))}
      </tr>
      {abierta && (
        <tr className="bg-slate-50">
          <td colSpan={meses.length + 2} className="px-3 py-3">
            <p className="text-xs text-slate-500 mb-2">Por cuenta contable</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {CUENTAS_DE_MANTENIMIENTO.map((c) => (
                <div key={c.codigo} className="flex justify-between gap-2 text-sm">
                  <span className={fila.porCuenta[c.codigo] ? "text-slate-600" : "text-slate-400"}>
                    {c.nombre}
                  </span>
                  <span
                    className={
                      fila.porCuenta[c.codigo]
                        ? "text-slate-900 font-medium whitespace-nowrap"
                        : "text-slate-400 whitespace-nowrap"
                    }
                  >
                    {pesos(fila.porCuenta[c.codigo])}
                  </span>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * Dónde quedó lo que no llegó a ninguna máquina.
 *
 * Medido: de lo facturado en estas seis cuentas, sólo el 15 % cae en la
 * analítica de una máquina. Sin decirlo, quien conozca el total de Combustibles
 * mira la grilla y concluye que miente.
 */
function Conciliacion({ grilla }: { grilla: Grilla }) {
  const { facturado, aMaquina, aOtraAnalitica, sinAnalitica } = grilla.conciliacion;
  const porcentaje = facturado ? ((100 * aMaquina) / facturado).toFixed(1) : "0";

  return (
    <div className="card p-4">
      <p className="text-sm font-medium text-slate-700 mb-2">De dónde sale este número</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <Renglon rotulo="Facturado en las seis cuentas" monto={facturado} />
        <Renglon rotulo={`Llegó a una máquina (${porcentaje} %)`} monto={aMaquina} fuerte />
        <Renglon rotulo="Quedó en un sector o un lugar" monto={aOtraAnalitica} />
        <Renglon rotulo="Sin imputar a ninguna analítica" monto={sinAnalitica} />
      </div>
      <p className="text-xs text-slate-500 mt-3">
        La grilla de arriba es sólo la segunda línea. Lo que quedó en un sector —Pañol, Taller
        eléctrico, Gral Filler 1— se compró sin decir para qué máquina era, así que no se le puede
        atribuir a ninguna sin inventar.
      </p>
    </div>
  );
}

function Renglon({ rotulo, monto, fuerte }: { rotulo: string; monto: number; fuerte?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-100 py-1">
      <span className={fuerte ? "text-slate-700 font-medium" : "text-slate-600"}>{rotulo}</span>
      <span
        className={
          fuerte
            ? "text-slate-900 font-semibold whitespace-nowrap"
            : "text-slate-700 whitespace-nowrap"
        }
      >
        {pesos(monto)}
      </span>
    </div>
  );
}
