"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ConfirmProvider";
import { nombreDelMolino } from "@/lib/produccion/molinos/formato";
import { fechaLegible, type EnsayoDeLaBase, type EstadoDeLaPlanilla } from "@/lib/calidad/alimentacion/consultas";
import {
  MOLINOS,
  RENGLONES_DE_LOS_SEIS,
  elEnsayoDeLaColumna,
  laFranja,
  type LoQueSeHizo,
  loQueHayQueRevisarEnLosSeis,
  mensajeDeBorrado,
  porcentajeLegible,
  type LosSeis,
  type TablaDeUnMolino,
} from "@/lib/calidad/alimentacion/pantalla";
import type { Molino } from "@/lib/calidad/alimentacion/tipos";
import FormularioDeEnsayo from "./FormularioDeEnsayo";
import FranjaDeLaPlanilla from "./FranjaDeLaPlanilla";

type Abierto = { tipo: "nuevo" } | { tipo: "corregir"; ensayo: EnsayoDeLaBase } | null;

function cuantosEnsayos(n: number): string {
  return n === 1 ? "1 ensayo" : `${n} ensayos`;
}

/**
 * La alimentación de los molinos.
 *
 * En este orden: la franja sobre la planilla (sólo si hay algo que decir), los
 * seis números que mira gerencia, y una tabla por molino con cada ensayo en su
 * columna. Los números van tal cual, con dos decimales en los dos molinos: no se
 * comparan con nada, así que no hay límites, colores ni alertas.
 *
 * Debajo de los seis va una línea de **procedencia** —cuántos de los ensayos
 * promediados tienen algo para revisar—, que no es ninguna de esas tres cosas: los
 * tres números de un molino suman cien por construcción, así que no pueden delatar
 * un ensayo que devolvió más de lo que se le dio (no que lo resistan: mueve hasta
 * 0,97 y 1,18 puntos, medido el 09/12/2026), y sin esa línea la superficie que
 * mira gerencia era la única que no podía decirlo. Va en el mismo gris del renglón
 * de al lado, a propósito.
 */
export default function AlimentacionClient({
  ensayos,
  losSeis,
  tablas,
  puedeEditar,
  hoy,
}: {
  ensayos: EnsayoDeLaBase[];
  losSeis: Record<Molino, LosSeis>;
  tablas: Record<Molino, TablaDeUnMolino>;
  puedeEditar: boolean;
  hoy: string;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [abierto, setAbierto] = useState<Abierto>(null);
  /**
   * Lo que contestó la última operación sobre la planilla **en esta sesión**. Trae
   * el porqué (Google, o el freno), que la base no guarda; recargar la página lo
   * pierde y queda sólo la marca `sheets_pendiente`, que sí es durable.
   */
  const [ultimo, setUltimo] = useState<EstadoDeLaPlanilla | null>(null);
  /** Lo último que hizo la persona, si dejó algo que decir. También se pierde al recargar. */
  const [loQueSeHizo, setLoQueSeHizo] = useState<LoQueSeHizo | null>(null);
  const [reintentando, setReintentando] = useState(false);
  const [errorDeBorrado, setErrorDeBorrado] = useState<string | null>(null);

  const franja = laFranja(ensayos, ultimo, loQueSeHizo);
  const hayQueRevisar = loQueHayQueRevisarEnLosSeis(tablas);

  function alGuardar(planilla: EstadoDeLaPlanilla) {
    setUltimo(planilla);
    setLoQueSeHizo(null);
    setAbierto(null);
    router.refresh();
  }

  /**
   * El guardado cambió el encabezado y no los retenidos: el formulario sigue abierto
   * con su error, pero lo de fondo tiene que mostrar lo que hay guardado. Se refresca
   * para que la tabla y la franja —que sale de `sheets_pendiente`— no esperen a recargar.
   * `ultimo` se limpia: lo que quedó de una operación anterior ya no describe nada. La
   * franja pasa a decir la causa real y a **no** ofrecer reintentar, que publicaría el
   * ensayo mezclado.
   */
  function alGuardarAMedias(error: string) {
    setUltimo(null);
    setLoQueSeHizo({ tipo: "a-medias", error });
    router.refresh();
  }

  async function reintentar() {
    setReintentando(true);
    setLoQueSeHizo(null);
    try {
      const res = await fetch("/api/calidad/alimentacion/planilla", { method: "POST" });
      const cuerpo = await res.json().catch(() => ({}));
      if (cuerpo.planilla) setUltimo(cuerpo.planilla as EstadoDeLaPlanilla);
      else setUltimo({ ok: false, reintentable: true, error: cuerpo.error ?? `Falló el reintento (${res.status}).` });
      router.refresh();
    } catch (e) {
      setUltimo({ ok: false, reintentable: true, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setReintentando(false);
    }
  }

  async function borrar(e: EnsayoDeLaBase) {
    const ok = await confirm({
      title: "¿Borrar el ensayo?",
      message: mensajeDeBorrado(e),
      danger: true,
    });
    if (!ok) return;
    setErrorDeBorrado(null);
    const res = await fetch(`/api/calidad/alimentacion/ensayos/${e.id}`, { method: "DELETE" });
    const cuerpo = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErrorDeBorrado(cuerpo.error ?? `No se pudo borrar (${res.status}).`);
      return;
    }
    const planilla = (cuerpo.planilla as EstadoDeLaPlanilla) ?? null;
    setUltimo(planilla);
    setLoQueSeHizo(planilla && !planilla.ok ? { tipo: "borrado", molino: e.molino, fecha: e.fecha } : null);
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Alimentación F1 y F2</h1>
          <p className="text-sm text-slate-500">
            La granulometría de la piedra que entra a cada molino, por fecha, con cuánta es piedra, binder y arena.
          </p>
        </div>
        {puedeEditar && (
          <button type="button" className="btn-primary" onClick={() => setAbierto({ tipo: "nuevo" })}>
            Cargar ensayo
          </button>
        )}
      </div>

      {franja && (
        <FranjaDeLaPlanilla
          franja={franja}
          puedeEditar={puedeEditar}
          reintentando={reintentando}
          onReintentar={() => void reintentar()}
        />
      )}

      {errorDeBorrado && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorDeBorrado}
        </p>
      )}

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Los seis números</h2>
        <div className="overflow-x-auto rounded border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2"></th>
                {MOLINOS.map((m) => (
                  <th key={m} className="px-3 py-2 text-right">
                    {nombreDelMolino(m)}
                    <span className="block font-normal normal-case tracking-normal text-slate-400">
                      {cuantosEnsayos(losSeis[m].cuantos)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {RENGLONES_DE_LOS_SEIS.map((r) => (
                <tr key={r.balde}>
                  <td className="px-3 py-2 text-slate-700">{r.rotulo}</td>
                  {MOLINOS.map((m) => (
                    <td key={m} className="px-3 py-2 text-right text-base font-semibold tabular-nums text-slate-900">
                      {losSeis[m].cuantos === 0 ? "—" : `${porcentajeLegible(losSeis[m][r.balde])} %`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">
          Promedio de los porcentajes de cada fecha. La arena incluye lo que pasó el último tamiz.
        </p>
        {/*
          De dónde salen los seis, y **no** un límite: no lleva color, ícono ni rol de
          alerta, porque se pidió que estos números no se comparen con nada. Está acá
          porque los tres de un molino suman cien por construcción —la arena es el
          complemento—, así que un ensayo que devolvió más de lo que se le dio no los
          mueve: la tabla de abajo lo señala y ésta era la única superficie que no
          podía.
        */}
        {hayQueRevisar && <p className="text-xs text-slate-500">{hayQueRevisar}</p>}
      </section>

      {MOLINOS.map((m) => {
        const tabla = tablas[m];
        return (
          <section key={m} className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">{nombreDelMolino(m)}</h2>
            {tabla.columnas.length === 0 ? (
              <p className="rounded border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-500">
                Todavía no hay ensayos de {nombreDelMolino(m)}.
              </p>
            ) : (
              <div className="overflow-x-auto rounded border border-slate-200 bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left uppercase tracking-wide">Tamiz (% de la muestra)</th>
                      {tabla.columnas.map((c) => {
                        // **Por el id de la columna y no por su índice.** La columna se dibuja
                        // desde `tabla.columnas` y hasta el 09/12/2026 los botones salían de un
                        // segundo arreglo filtrado acá, unidos sólo por la posición: hoy
                        // coinciden y nada obliga a que sigan coincidiendo, y el día que no, el
                        // fallo es silencioso y destructivo —«Borrar» se lleva el ensayo de al
                        // lado del que nombra el botón—. El `aria-label` dice sobre cuál actúa,
                        // que es lo que vuelve comprobable que sea el de su columna.
                        const ensayo = elEnsayoDeLaColumna(ensayos, c.id);
                        const cual = `el ensayo de ${nombreDelMolino(m)} del ${fechaLegible(c.fecha)}`;
                        return (
                        <th key={c.id} className="px-3 py-2 text-right align-top font-medium">
                          <span className="text-slate-800">{fechaLegible(c.fecha)}</span>
                          <span className="block font-normal text-slate-400">
                            {c.muestra_inicial_g.toLocaleString("es-AR")} g
                          </span>
                          {c.problema && (
                            <span className="mt-0.5 block max-w-36 whitespace-normal text-left font-normal text-amber-700">
                              Revisar: {c.problema}
                            </span>
                          )}
                          {puedeEditar && ensayo && (
                            <span className="mt-1 flex justify-end gap-1">
                              <button
                                type="button"
                                className="btn-ghost"
                                aria-label={`Corregir ${cual}`}
                                onClick={() => setAbierto({ tipo: "corregir", ensayo })}
                              >
                                Corregir
                              </button>
                              <button
                                type="button"
                                className="btn-ghost-danger"
                                aria-label={`Borrar ${cual}`}
                                onClick={() => void borrar(ensayo)}
                              >
                                Borrar
                              </button>
                            </span>
                          )}
                        </th>
                        );
                      })}
                      <th className="border-l border-slate-200 px-3 py-2 text-right">Promedio</th>
                      <th className="px-3 py-2 text-right">Ponderado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {tabla.filas.map((f) => (
                      <tr key={f.rotulo}>
                        <td className="px-3 py-1.5 text-left text-slate-700">
                          {f.rotulo} <span className="text-xs text-slate-400">{f.balde}</span>
                        </td>
                        {f.porEnsayo.map((p, i) => (
                          <td key={tabla.columnas[i].id} className="px-3 py-1.5 text-right">
                            {porcentajeLegible(p)}
                          </td>
                        ))}
                        <td className="border-l border-slate-200 px-3 py-1.5 text-right font-medium">
                          {porcentajeLegible(f.simple)}
                        </td>
                        <td className="px-3 py-1.5 text-right">{porcentajeLegible(f.ponderado)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50">
                      <td className="px-3 py-1.5 text-left text-slate-700">
                        Pasante <span className="text-xs text-slate-400">arena</span>
                      </td>
                      {tabla.pasante.porEnsayo.map((p, i) => (
                        <td key={tabla.columnas[i].id} className="px-3 py-1.5 text-right">
                          {porcentajeLegible(p)}
                        </td>
                      ))}
                      <td className="border-l border-slate-200 px-3 py-1.5 text-right font-medium">
                        {porcentajeLegible(tabla.pasante.simple)}
                      </td>
                      <td className="px-3 py-1.5 text-right">{porcentajeLegible(tabla.pasante.ponderado)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {abierto && (
        <FormularioDeEnsayo
          key={abierto.tipo === "corregir" ? abierto.ensayo.id : "nuevo"}
          ensayo={abierto.tipo === "corregir" ? abierto.ensayo : undefined}
          hoy={hoy}
          onCerrar={() => setAbierto(null)}
          onGuardado={alGuardar}
          onGuardadoAMedias={alGuardarAMedias}
        />
      )}
    </div>
  );
}
