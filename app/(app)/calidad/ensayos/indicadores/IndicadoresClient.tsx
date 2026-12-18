"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import InfoTip from "@/components/InfoTip";
import dynamic from "next/dynamic";
import Select from "@/components/Select";
import { limiteDe } from "@/lib/calidad/ensayos/limites";
import {
  fichaDelProducto,
  porMateriaPrima,
} from "@/lib/calidad/ensayos/fichaDeDeterminaciones";
import {
  mallasDelPeriodo,
  muestrasPorMes,
  resumenPorProducto,
  serieDe,
  type Estadistica,
  type MuestraResuelta,
} from "@/lib/calidad/ensayos/indicadores";
import {
  comoSeLeeElPeriodo,
  DIAS_POR_OMISION,
  type Periodo,
} from "@/lib/calidad/ensayos/periodo";
import { mesComoSeLee } from "@/lib/core/fechas";
import type { Determinacion, Limite } from "@/lib/calidad/ensayos/types";

const esqueleto = () => <div className="h-full w-full animate-pulse rounded-lg bg-slate-100" />;
const SerieDeLaDeterminacion = dynamic(
  () => import("./GraficosEnsayos").then((m) => m.SerieDeLaDeterminacion),
  { ssr: false, loading: esqueleto }
);
const MuestrasPorMes = dynamic(() => import("./GraficosEnsayos").then((m) => m.MuestrasPorMes), {
  ssr: false,
  loading: esqueleto,
});

const NOMBRE: Record<Determinacion, string> = {
  humedad: "Humedad",
  peso_volumetrico: "Peso volumétrico",
  cal_util_vial: "Cal útil vial",
  retenido: "Retenido",
  acumulado: "Acumulado",
};

const UNIDAD: Record<Determinacion, string> = {
  humedad: "%",
  peso_volumetrico: "g/l",
  cal_util_vial: "%",
  retenido: "%",
  acumulado: "%",
};

const LLEVA_MALLA: Determinacion[] = ["retenido", "acumulado"];

const RUTA = "/calidad/ensayos/indicadores";

const num = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/**
 * Un promedio con su dispersión y su `n`.
 *
 * Sin el `n`, tres ensayos y doscientos se leen igual. Y sin el desvío, un
 * promedio parejo y uno que salta no se distinguen: el acumulado #50 de
 * Despacho a Kartonsec promedia 0,48 con un desvío de 0,46, o sea que el
 * promedio no describe a ninguna muestra en particular.
 *
 * El desvío se omite cuando es `null`, que es n menor a dos. Escribir «± 0»
 * ahí diría que no hay variación, y lo que pasa es que no se sabe.
 */
function Estad({ e, unidad }: { e: Estadistica; unidad: string }) {
  if (e.n === 0) return <span className="text-slate-300">—</span>;
  return (
    <span>
      {num.format(e.promedio!)} <span className="text-xs text-slate-400">{unidad}</span>
      {e.desvio !== null && (
        <span className="text-xs text-slate-500"> ± {num.format(e.desvio)}</span>
      )}
      <span className="ml-1 text-xs text-slate-400">
        ({num.format(e.minimo!)}–{num.format(e.maximo!)}, n={e.n})
      </span>
    </span>
  );
}

/**
 * Qué ventana de tiempo se mira.
 *
 * **Navega en vez de filtrar acá.** Lo que se promedia se trae del servidor
 * acotado, así que cambiar el período es cambiar la consulta. De paso el
 * enlace queda con el período adentro y se puede mandar por chat.
 *
 * Los anchos van en un `div` que envuelve al campo y nunca en el propio
 * `input`: `.input` declara `width: 100%` fuera de toda capa y le gana a
 * cualquier `w-*` que se le ponga al lado.
 */
function SelectorDePeriodo({ periodo, meses }: { periodo: Periodo; meses: string[] }) {
  const router = useRouter();
  const [entreDosFechas, setEntreDosFechas] = useState(periodo.clave === "entre");
  const [desde, setDesde] = useState(periodo.desde ?? "");
  const [hasta, setHasta] = useState(periodo.hasta ?? "");

  function elegir(clave: string) {
    if (clave === "entre") {
      setEntreDosFechas(true);
      return;
    }
    setEntreDosFechas(false);
    if (clave === "todo") router.push(`${RUTA}?periodo=todo`);
    else if (clave === "doce-meses") router.push(RUTA);
    else router.push(`${RUTA}?mes=${clave}`);
  }

  function aplicarLasFechas() {
    // Sin ninguna de las dos no hay rango que pedir: vuelve al período de
    // siempre en vez de navegar a una URL que no dice nada.
    if (!desde && !hasta) {
      router.push(RUTA);
      return;
    }
    const params = new URLSearchParams();
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    router.push(`${RUTA}?${params}`);
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="block text-xs text-slate-500">Período</label>
        <Select
          value={entreDosFechas ? "entre" : periodo.clave}
          onChange={(e) => elegir(e.target.value)}
          className="rounded border border-slate-300 px-2 py-1.5 text-sm"
        >
          <option value="doce-meses">Últimos {DIAS_POR_OMISION} días</option>
          <option value="todo">Todo el historial</option>
          {meses.map((m) => (
            <option key={m} value={m}>
              {mesComoSeLee(m)}
            </option>
          ))}
          <option value="entre">Entre dos fechas…</option>
        </Select>
      </div>

      {entreDosFechas && (
        <>
          <div>
            <label className="block text-xs text-slate-500">Desde</label>
            <div className="w-40">
              <input
                type="date"
                className="input"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500">Hasta</label>
            <div className="w-40">
              <input
                type="date"
                className="input"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
              />
            </div>
          </div>
          <button type="button" className="btn-secondary" onClick={aplicarLasFechas}>
            Aplicar
          </button>
        </>
      )}
    </div>
  );
}

export default function IndicadoresClient({
  muestras,
  productos,
  limites,
  periodo,
  meses,
}: {
  muestras: MuestraResuelta[];
  productos: { id: string; nombre: string }[];
  limites: Limite[];
  periodo: Periodo;
  meses: string[];
}) {
  const [productoId, setProductoId] = useState(productos[0]?.id ?? "");
  const [determinacion, setDeterminacion] = useState<Determinacion>("humedad");
  const [malla, setMalla] = useState<number | null>(null);

  const delProducto = useMemo(
    () => muestras.filter((m) => m.producto_id === productoId),
    [muestras, productoId]
  );

  const mallas = useMemo(() => mallasDelPeriodo(delProducto), [delProducto]);
  const mallaElegida = LLEVA_MALLA.includes(determinacion) ? malla ?? mallas.at(-1) ?? null : null;

  const serie = useMemo(
    () => serieDe(delProducto, { determinacion, malla: mallaElegida }),
    [delProducto, determinacion, mallaElegida]
  );

  const ficha = useMemo(
    () => fichaDelProducto(muestras, limites, productoId),
    [muestras, limites, productoId]
  );

  // Se corta por la determinación que está elegida arriba, no por una fija:
  // así la pregunta «¿la dolomita viene más gruesa?» se contesta con el mismo
  // desplegable que ya se usó para mirar la serie.
  const porMateria = useMemo(
    () => porMateriaPrima(muestras, productoId, determinacion, mallaElegida),
    [muestras, productoId, determinacion, mallaElegida]
  );

  const resumen = useMemo(() => resumenPorProducto(muestras, productos), [muestras, productos]);
  const porMes = useMemo(() => muestrasPorMes(muestras), [muestras]);

  const limite = limiteDe(
    limites.filter((l) => l.producto_id === productoId),
    determinacion,
    mallaElegida
  );

  const producto = productos.find((p) => p.id === productoId);
  const delProductoResumen = resumen.find((r) => r.producto_id === productoId);

  // Sin un solo mes para ofrecer es que no hay ninguna muestra cargada en todo
  // el sistema. Es otra cosa que un mes vacío, y decirlas igual manda a buscar
  // un problema donde no lo hay.
  const nuncaSeCargoNada = meses.length === 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div className="space-y-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Indicadores de ensayo</h1>
          <p className="text-sm text-slate-500">
            {muestras.length} {muestras.length === 1 ? "muestra" : "muestras"} de{" "}
            {comoSeLeeElPeriodo(periodo)}.{" "}
            {limites.length === 0 && (
              <span className="text-amber-700">
                Sin límites cargados: los gráficos no dibujan ninguna línea de corte.
              </span>
            )}
          </p>
        </div>

        <SelectorDePeriodo periodo={periodo} meses={meses} />
      </div>

      {muestras.length === 0 ? (
        <p className="rounded border border-slate-200 bg-white px-3 py-8 text-center text-sm text-slate-500">
          {nuncaSeCargoNada
            ? "Todavía no hay muestras cargadas. Los indicadores aparecen cuando haya."
            : `No hay ninguna muestra en ${comoSeLeeElPeriodo(periodo)}. Probá con otro período.`}
        </p>
      ) : (
        <>
          <section className="space-y-3 rounded border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap gap-2">
              <Select
                value={productoId}
                onChange={(e) => setProductoId(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1.5 text-sm"
              >
                {productos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </Select>

              <Select
                value={determinacion}
                onChange={(e) => setDeterminacion(e.target.value as Determinacion)}
                className="rounded border border-slate-300 px-2 py-1.5 text-sm"
              >
                {(Object.keys(NOMBRE) as Determinacion[]).map((d) => (
                  <option key={d} value={d}>
                    {NOMBRE[d]}
                  </option>
                ))}
              </Select>

              {LLEVA_MALLA.includes(determinacion) && (
                <Select
                  value={String(mallaElegida ?? "")}
                  onChange={(e) => setMalla(e.target.value ? Number(e.target.value) : null)}
                  className="rounded border border-slate-300 px-2 py-1.5 text-sm"
                >
                  {mallas.length === 0 ? (
                    <option value="">sin granulometrías</option>
                  ) : (
                    mallas.map((m) => (
                      <option key={m} value={m}>
                        #{m}
                      </option>
                    ))
                  )}
                </Select>
              )}
            </div>

            <h2 className="text-sm font-semibold text-slate-700">
              {NOMBRE[determinacion]}
              {mallaElegida !== null && ` #${mallaElegida}`} · {producto?.nombre}
              <span className="ml-2 font-normal text-slate-400">
                {serie.length} {serie.length === 1 ? "muestra" : "muestras"} con este dato
              </span>
            </h2>

            <div className="h-64">
              {serie.length === 0 ? (
                <p className="flex h-full items-center justify-center rounded bg-slate-50 text-sm text-slate-400">
                  Ninguna muestra de {producto?.nombre} tiene esta determinación en el período.
                </p>
              ) : (
                <SerieDeLaDeterminacion
                  datos={serie}
                  unidad={UNIDAD[determinacion]}
                  minimo={limite?.minimo ?? null}
                  maximo={limite?.maximo ?? null}
                />
              )}
            </div>

            {delProductoResumen && (
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div className="rounded bg-slate-50 px-2 py-1">
                  <dt className="text-xs text-slate-500">Muestras</dt>
                  <dd className="font-semibold text-slate-900">{delProductoResumen.muestras}</dd>
                </div>
                <div className="rounded bg-slate-50 px-2 py-1">
                  <dt className="text-xs text-slate-500">
                    Fuera de límite
                    <InfoTip className="ml-1" text="Cuenta las muestras con alguna determinación fuera de un límite cargado. Un 0 no quiere decir que todo esté bien: sólo se marca contra lo que alguien cargó, producto por producto." />
                  </dt>
                  <dd
                    className={`font-semibold ${
                      delProductoResumen.fueraDeLimite > 0 ? "text-red-700" : "text-slate-900"
                    }`}
                  >
                    {delProductoResumen.fueraDeLimite}
                  </dd>
                </div>
                <div className="rounded bg-slate-50 px-2 py-1">
                  <dt className="text-xs text-slate-500">Humedad</dt>
                  <dd>
                    <Estad e={delProductoResumen.humedad} unidad="%" />
                  </dd>
                </div>
                <div className="rounded bg-slate-50 px-2 py-1">
                  <dt className="text-xs text-slate-500">Peso volumétrico</dt>
                  <dd>
                    <Estad e={delProductoResumen.pesoVolumetrico} unidad="g/l" />
                  </dd>
                </div>
              </dl>
            )}
          </section>

          {/*
            El corte por materia prima va pegado al panel del producto porque
            usa su misma determinación elegida. Aparece sólo cuando alguna
            muestra la tiene cargada: un cuadro de un solo renglón que diga
            «sin especificar: 40» no agrega nada sobre un producto que no
            distingue materiales.
          */}
          {porMateria.length > 1 && (
            <section className="space-y-2 rounded border border-slate-200 bg-white p-3">
              <h2 className="text-sm font-semibold text-slate-700">
                {NOMBRE[determinacion]}
                {mallaElegida !== null && ` #${mallaElegida}`} por materia prima
              </h2>
              <p className="text-xs text-slate-500">
                Partir el promedio del producto por el material del que salió. Mirar el{" "}
                <strong>n</strong> antes de concluir: un grupo de cuatro muestras muestra una
                tendencia, no la confirma.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">Materia prima</th>
                      <th className="py-1 pr-3">{NOMBRE[determinacion]}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {porMateria.map((g) => (
                      <tr key={g.materia ?? "—"}>
                        <td className="py-1 pr-3 text-slate-900">
                          {g.materia ?? (
                            <span className="italic text-slate-400">sin especificar</span>
                          )}
                          <span className="ml-1.5 text-xs text-slate-400">
                            {g.muestras} {g.muestras === 1 ? "muestra" : "muestras"}
                          </span>
                        </td>
                        <td className="py-1 pr-3">
                          <Estad e={g.estadistica} unidad={UNIDAD[determinacion]} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="space-y-2 rounded border border-slate-200 bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-700">
              Todas las determinaciones de {producto?.nombre}
            </h2>
            <p className="text-xs text-slate-500">
              Lo que se midió, cuántas veces, con cuánta dispersión y cuántas veces se fue del
              límite.{" "}
              {ficha.renglones.length > 0 && (
                <>
                  {ficha.conLimite === 0 ? (
                    <span className="text-amber-700">
                      Ninguna de estas {ficha.renglones.length} determinaciones tiene un límite
                      cargado, así que acá no puede aparecer ningún desvío.
                    </span>
                  ) : (
                    <>
                      {ficha.conLimite} de {ficha.renglones.length} tienen límite cargado; de las
                      otras no se puede decir si estuvieron adentro.
                    </>
                  )}
                </>
              )}
            </p>

            {ficha.renglones.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-400">
                {producto?.nombre} no tiene ninguna determinación cargada en el período.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-1 pr-3">Determinación</th>
                      <th className="py-1 pr-3 text-right">n</th>
                      <th className="py-1 pr-3 text-right">Promedio</th>
                      <th className="py-1 pr-3 text-right">Desvío</th>
                      <th className="py-1 pr-3 text-right">Mínimo</th>
                      <th className="py-1 pr-3 text-right">Máximo</th>
                      <th className="py-1 pr-3">Límite</th>
                      <th className="py-1 pr-3 text-right">Fuera</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ficha.renglones.map((r) => (
                      <tr key={r.clave} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap py-1 pr-3 text-slate-900">
                          {NOMBRE[r.determinacion]}
                          {r.malla !== null && (
                            <span className="text-slate-500"> #{r.malla}</span>
                          )}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums text-slate-500">
                          {r.estadistica.n}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums text-slate-900">
                          {num.format(r.estadistica.promedio!)}
                        </td>
                        {/* Un guión y no un cero: con una sola muestra no se
                            sabe nada de la dispersión. */}
                        <td className="py-1 pr-3 text-right tabular-nums text-slate-600">
                          {r.estadistica.desvio === null ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            num.format(r.estadistica.desvio)
                          )}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums text-slate-500">
                          {num.format(r.estadistica.minimo!)}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums text-slate-500">
                          {num.format(r.estadistica.maximo!)}
                        </td>
                        <td className="whitespace-nowrap py-1 pr-3 text-xs text-slate-500">
                          {r.limite === null ? (
                            <span className="italic text-slate-300">sin límite</span>
                          ) : (
                            <>
                              {r.limite.minimo !== null && `mín ${num.format(r.limite.minimo)}`}
                              {r.limite.minimo !== null && r.limite.maximo !== null && " · "}
                              {r.limite.maximo !== null && `máx ${num.format(r.limite.maximo)}`}
                            </>
                          )}
                        </td>
                        {/*
                          Tres estados y no dos: un guión gris es «no hay con
                          qué compararlo», que no es lo mismo que el cero de
                          «se comparó y estuvo adentro».
                        */}
                        <td
                          className={`py-1 pr-3 text-right tabular-nums ${
                            r.eventos === null
                              ? "text-slate-300"
                              : r.eventos > 0
                                ? "font-semibold text-red-700"
                                : "text-slate-400"
                          }`}
                        >
                          {r.eventos ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-2 rounded border border-slate-200 bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-700">Muestras por mes</h2>
            <p className="text-xs text-slate-500">
              Sirve para ver si un producto dejó de ensayarse: un mes en cero no se nota mirando el
              listado.
            </p>
            <div className="h-56">
              <MuestrasPorMes datos={porMes} />
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-700">Por producto</h2>
            <p className="text-xs text-slate-500">
              El promedio va con su rango y con <strong>n</strong>, que es sobre cuántas muestras se
              calculó. Sin eso, un promedio de tres ensayos y uno de doscientos se leen igual.
            </p>
            <div className="overflow-x-auto rounded border border-slate-200 bg-white">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Producto</th>
                    <th className="px-3 py-2 text-right">Muestras</th>
                    <th className="px-3 py-2 text-right">
                      Fuera
                      <InfoTip className="ml-1 normal-case tracking-normal" text="Cuenta las muestras con alguna determinación fuera de un límite cargado. Un 0 no quiere decir que todo esté bien: sólo se marca contra lo que alguien cargó, producto por producto." />
                    </th>
                    <th className="px-3 py-2">Humedad</th>
                    <th className="px-3 py-2">Peso vol.</th>
                    <th className="px-3 py-2">Cal útil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resumen.map((r) => (
                    <tr key={r.producto_id} className="hover:bg-slate-50">
                      <td className="px-3 py-1.5 text-slate-900">{r.nombre}</td>
                      <td className="px-3 py-1.5 text-right">{r.muestras}</td>
                      <td
                        className={`px-3 py-1.5 text-right ${
                          r.fueraDeLimite > 0 ? "font-semibold text-red-700" : "text-slate-400"
                        }`}
                      >
                        {r.fueraDeLimite}
                      </td>
                      <td className="px-3 py-1.5">
                        <Estad e={r.humedad} unidad="%" />
                      </td>
                      <td className="px-3 py-1.5">
                        <Estad e={r.pesoVolumetrico} unidad="g/l" />
                      </td>
                      <td className="px-3 py-1.5">
                        <Estad e={r.calUtilVial} unidad="%" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
