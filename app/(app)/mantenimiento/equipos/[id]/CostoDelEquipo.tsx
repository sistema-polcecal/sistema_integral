"use client";

import InfoTip from "@/components/InfoTip";
import Link from "next/link";
import type { CostoDelEquipo as Costo } from "@/lib/mantenimiento/costoEquipo";
import { CUENTAS_DE_MANTENIMIENTO } from "@/lib/mantenimiento/costoPorMaquina";
import { comoSeLee } from "@/lib/core/fechas";

/** Un requerimiento, con lo justo para listarlo. */
export interface RequerimientoDelEquipo {
  id: string;
  nro_ri: number;
  descripcion: string;
  costo_iva: number | string | null;
  fecha_pedido: string | null;
  fecha: string | null;
}

export interface CostoDelEquipoProps {
  equipoId: string;
  costo: Costo;
  ultimos: RequerimientoDelEquipo[];
  /** Las ubicaciones de Compras que nombran a esta máquina. */
  ubicaciones: string[];
  /** Si hay alguna tarifa de la hora cargada. Sin ella no hay mano de obra. */
  hayTarifa: boolean;
  /** El sector de la máquina, si tiene compras propias a las que mandar. */
  sectorConCompras: { id: string; nombre: string; codigo: string | null } | null;
}

const pesos = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const horas = (n: number) =>
  `${n.toLocaleString("es-AR", { maximumFractionDigits: 0 })} h`;

export default function CostoDelEquipo({
  equipoId, costo, ultimos, ubicaciones, hayTarifa, sectorConCompras,
}: CostoDelEquipoProps) {
  const { huecos } = costo;
  const sinNada = costo.anios.length === 0;
  const lectura = costo.lecturaDeMateriales;
  /*
   * Cuando los materiales no se leyeron, el acumulado NO es cero: es un piso.
   * Imprimir `$ 0` ahí es la misma confusión que esta pantalla existe para
   * evitar, y encima en la celda que más se mira.
   */
  const hayMateriales = lectura.estado === "leido";
  const porCuenta = lectura.estado === "leido" ? lectura.porCuenta : {};
  const cuentasConPlata = CUENTAS_DE_MANTENIMIENTO.filter((c) => (porCuenta[c.codigo] ?? 0) !== 0);

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-slate-700">Costo de este equipo</h2>
        {ubicaciones.length > 0 && (
          <Link
            href={`/compras/requerimientos?equipo=${equipoId}`}
            className="text-xs text-blue-500 hover:underline"
          >
            Ver sus compras →
          </Link>
        )}
      </div>

      <div className="card overflow-hidden">
        {sinNada ? (
          <p className="px-4 py-4 text-sm text-slate-500">
            Todavía no hay nada costeado para esta máquina.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Año</th>
                    <th className="px-4 py-2 text-right font-medium">Materiales</th>
                    <th className="px-4 py-2 text-right font-medium">Terceros</th>
                    <th className="px-4 py-2 text-right font-medium">
                      Mano de obra
                      <InfoTip className="ml-1" text="Es la duración de cada orden por la cantidad de operarios anotados, a la tarifa de la hora que regía ese día; una orden sin operarios anotados no suma. «Ambos» cuenta como una sola persona, así que subestima. Una orden con contratista no suma mano de obra propia aunque tenga operarios." />
                    </th>
                    <th className="px-4 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {costo.anios.map((a) => (
                    <tr key={a.anio}>
                      <td className="px-4 py-2 font-mono text-slate-500">{a.anio}</td>
                      <td className="px-4 py-2 text-right text-slate-700">
                        {a.materiales ? pesos(a.materiales) : "—"}
                      </td>
                      <td className="px-4 py-2 text-right text-slate-700">
                        {a.terceros ? pesos(a.terceros) : "—"}
                      </td>
                      <td className="px-4 py-2 text-right text-slate-700">
                        {a.manoDeObra ? pesos(a.manoDeObra) : "—"}
                      </td>
                      <td className="px-4 py-2 text-right font-semibold text-slate-900">
                        {pesos(a.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50">
                  <tr>
                    <td className="px-4 py-2 text-slate-500">Acumulado</td>
                    <td className="px-4 py-2 text-right text-slate-600">
                      {hayMateriales ? pesos(costo.materiales) : "s/d"}
                    </td>
                    <td className="px-4 py-2 text-right text-slate-600">{pesos(costo.terceros)}</td>
                    <td className="px-4 py-2 text-right text-slate-600">{pesos(costo.manoDeObra)}</td>
                    <td className="px-4 py-2 text-right font-bold text-slate-900">
                      {hayMateriales ? pesos(costo.total) : `≥ ${pesos(costo.total)}`}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/*
              * «Discriminando repuestos, podés usar la cuenta contable para
              * diferenciar» fue el pedido textual. La grilla de
              * /mantenimiento/costos lo tenía por fila desde el principio y a
              * la ficha no había llegado: acá «Materiales» era un solo número
              * y no se podía saber cuánto de eso era combustible.
              *
              * Sólo las cuentas con algo. Seis filas en cero no son
              * información, y lo normal es que una máquina toque dos o tres.
              */}
            {cuentasConPlata.length > 0 && (
              <div className="border-t border-slate-100 px-4 py-3">
                <p className="text-xs uppercase tracking-wide text-slate-400 mb-1.5">
                  Materiales por cuenta
                </p>
                <ul className="space-y-1">
                  {cuentasConPlata.map((c) => (
                    <li key={c.codigo} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-slate-600 min-w-0">{c.nombre}</span>
                      <span className="text-slate-800 tabular-nums shrink-0">
                        {pesos(porCuenta[c.codigo] ?? 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {ultimos.length > 0 && (
              <div className="border-t border-slate-100 divide-y divide-slate-100">
                {ultimos.map((r) => (
                  <div key={r.id} className="px-4 py-2.5 flex items-start gap-3 text-sm">
                    <span className="text-xs font-mono text-slate-400 w-12 shrink-0 pt-0.5">
                      #{r.nro_ri}
                    </span>
                    <p className="flex-1 min-w-0 text-slate-800 leading-snug">{r.descripcion}</p>
                    <div className="text-right shrink-0">
                      <p className="text-slate-700">
                        {r.costo_iva === null || r.costo_iva === ""
                          ? "—"
                          : pesos(Number(r.costo_iva))}
                      </p>
                      {/* Las dos fechas se formatean distinto porque son
                          columnas distintas, y meterlas en un solo `new Date()`
                          —como estaban— daba mal una de las dos.
                          `fecha_pedido` es `date`: llega como "2026-10-26" y
                          `new Date()` la toma como medianoche UTC, que en
                          Argentina —UTC-3— es el día anterior, así que el
                          pedido se leía un día antes que en Compras. `fecha`
                          es `timestamptz`: ahí sí hay un instante que convertir
                          al huso de quien mira, y recortarle los diez primeros
                          caracteres daría el día **en UTC**, que para un
                          requerimiento cargado de noche es el de mañana. */}
                      {r.fecha_pedido ? (
                        <p className="text-xs text-slate-400">{comoSeLee(r.fecha_pedido)}</p>
                      ) : r.fecha ? (
                        <p className="text-xs text-slate-400">
                          {new Date(r.fecha).toLocaleDateString("es-AR")}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/**
       * Un costo que se presenta como completo y no lo es, es peor que no
       * mostrarlo. Todo lo que quedó afuera se dice acá, con su tamaño.
       */}
      <ul className="mt-2 space-y-0.5 text-xs text-slate-400">
        <li>
          Son pesos de cada momento, sin ajustar: el acumulado sirve para ordenar
          máquinas entre sí, no para comparar años.
        </li>

        {!hayTarifa && (
          <li className="text-amber-600">
            No hay tarifa de la hora cargada, así que la mano de obra propia no se
            cuenta —decir cero sería decir que es gratis—. Se define en{" "}
            <Link href="/mantenimiento/configuracion" className="underline">
              Configuración
            </Link>
            .
          </li>
        )}

        {huecos.horasSinTarifa > 0 && (
          <li>
            {horas(huecos.horasSinTarifa)} de trabajo propio son anteriores a la
            primera tarifa cargada y no se costearon.
          </li>
        )}

        {huecos.horasDeContratista > 0 && (
          <li>
            {horas(huecos.horasDeContratista)} las hizo un contratista y la orden de
            trabajo no guarda cuánto costaron. Parte de esa plata puede estar en las
            órdenes de servicio de arriba, sin forma de saber cuánta.
          </li>
        )}

        {/*
          * Tres estados y tres mensajes distintos. "No se pudo leer la
          * contabilidad" mandaba a mirar la conexión a los 28 equipos cuyo
          * problema es que no se los puede señalar en el catálogo de analíticas
          * de Odoo — y ninguno de esos 28 tenía un problema de conexión.
          */}
        {lectura.estado === "no-se-pudo-leer" && (
          <li className="text-amber-600">
            <strong>No se pudo leer la contabilidad</strong>, así que los materiales
            no están contados. No es que no se le haya comprado nada: es que no se
            sabe, y el total de arriba es un piso.
          </li>
        )}

        {lectura.estado === "sin-identificar" && (
          <li className="text-amber-600">
            <strong>Esta máquina no se puede señalar en la contabilidad</strong>, así
            que no se sabe cuánto se le compró y el total de arriba es un piso.{" "}
            {lectura.motivo} Se arregla en Odoo, nombrando la cuenta analítica con el
            código del equipo — no es un problema de conexión.
          </li>
        )}

        {lectura.estado === "leido" && (
          <li>
            Los materiales salen de la contabilidad de Odoo y van{" "}
            <strong>sin IVA</strong>, desde {costo.materialesDesde}: antes de ese año
            la contabilidad no separa el gasto por máquina, así que esos años no
            muestran materiales en vez de mostrar cero.
          </li>
        )}

        {(huecos.osSinCosto > 0 || huecos.otSinHoras > 0) && (
          <li>
            Sin dato de costo:{" "}
            {[
              huecos.osSinCosto > 0 && `${huecos.osSinCosto} órdenes de servicio`,
              huecos.otSinHoras > 0 && `${huecos.otSinHoras} órdenes de trabajo sin horas`,
            ]
              .filter(Boolean)
              .join(", ")}
            . No suman cero: no se cuentan.
          </li>
        )}

        {ubicaciones.length === 0 && (
          <li>
            Ninguna ubicación de Compras apunta a esta máquina, así que no aparecen
            sus requerimientos. <strong>Eso ya no afecta a los materiales</strong>,
            que salen de la contabilidad. Se enlaza desde{" "}
            <Link href="/compras/ubicaciones" className="underline">
              Compras → Ubicaciones
            </Link>
            .
          </li>
        )}

        {sectorConCompras && (
          <li>
            Lo que se compró para {sectorConCompras.nombre} sin nombrar una máquina
            no se reparte entre sus equipos.{" "}
            <Link
              href={`/compras/requerimientos?sector=${sectorConCompras.id}`}
              className="underline"
            >
              Verlo aparte
            </Link>
            .
          </li>
        )}
      </ul>
    </section>
  );
}
