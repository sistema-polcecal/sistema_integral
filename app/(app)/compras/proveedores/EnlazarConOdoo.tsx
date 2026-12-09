"use client";

import { useRef, useState } from "react";
import { Modal, PieDeModal } from "@/components/Modal";
import Select from "@/components/Select";
import { useConfirm } from "@/components/ConfirmProvider";
import { useBorrador } from "@/lib/core/useBorrador";
import { claveDelBorrador } from "@/lib/core/borradorDeFormulario";
import type { EnlaceDeEmpresa } from "@/lib/compras/enlacesDeOdoo";
import type { CandidatoParaEnlazar } from "@/lib/compras/enlaceAMano";
import {
  OPCION_AMBAS, consultaValida, declaraEmpresa, empresaParaEnviar, empresasDelModal, juzgarCandidato,
  leerRespuestaDelEnlace, textoDelAvisoDeBusqueda, textoSinCandidatos,
  type EmpresaDeLaPantalla, type ProveedorDeLaPantalla,
} from "@/lib/compras/pantallaDelEnlace";

interface Busqueda {
  candidatos: CandidatoParaEnlazar[];
  hayMas: boolean;
  avisoDeLaBusquedaExacta: string | null;
}

/**
 * Enlazar a mano un proveedor con su `res.partner` de Odoo.
 *
 * Acá no se decide nada de fondo: qué se bloquea y qué se avisa sale de
 * `lib/compras/enlaceAMano.ts` y se vuelve a decidir en la ruta al escribir. La
 * lista queda en el orden en que vino de Odoo y **sin ningún candidato
 * preseleccionado**: elegir uno es lo que la persona viene a hacer, y uno
 * puesto de antemano se confirma sin mirar. Por la misma razón, de qué empresa
 * es el proveedor no arranca con ninguna opción: casi nunca se sabe (202 de los
 * 203 sin enlace no la declaran) y una por omisión escribiría a ciegas.
 */
export function EnlazarConOdoo({
  proveedor, empresas, enlaces, onCerrar,
}: {
  proveedor: ProveedorDeLaPantalla & { id: string };
  empresas: EmpresaDeLaPantalla[];
  enlaces: EnlaceDeEmpresa[];
  /** `true` si algo cambió en la base: el llamador refresca la lista. */
  onCerrar: (cambio: boolean) => void;
}) {
  /*
   * La clave lleva el proveedor: lo escrito para uno no puede reaparecer sobre
   * otro. El hook vive acá, que se monta y se desmonta con el modal, y la clave
   * no cambia con el hook vivo (otro proveedor es otro montaje).
   */
  const { valores, cambiar, tocado, tirar } = useBorrador(
    claveDelBorrador("compras-enlazar-con-odoo", { tipo: "proveedor", id: proveedor.id }),
    { eleccion: "", q: proveedor.cuit ?? proveedor.nombre },
  );
  const { eleccion, q } = valores;
  const setEleccion = (v: string) => cambiar({ eleccion: v });
  const setQ = (v: string) => cambiar({ q: v });
  const [buscando, setBuscando] = useState(false);
  const [busqueda, setBusqueda] = useState<Busqueda | null>(null);
  const [elegido, setElegido] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [paraConfirmar, setParaConfirmar] = useState<string[] | null>(null);
  const [hecho, setHecho] = useState<{ enlaces: { empresa: string; partnerId: number }[]; avisos: string[]; cuitCopiado: string | null } | null>(null);
  /*
   * Si se llegó a mandar el POST. El refresco al cerrar depende de esto y no de
   * que haya terminado bien, por lo mismo que en `ModalCruceConOdoo`: desde que
   * sale, la lista puede estar vieja aunque falle a mitad. Con «las dos
   * empresas» la ruta escribe una fila por empresa, así que un 500 en la
   * segunda vuelve con la primera ya enlazada y `hecho` en null.
   */
  const [intentoEnlazar, setIntentoEnlazar] = useState(false);
  // Una búsqueda lenta no puede pisar a la que se pidió después.
  const pedido = useRef(0);

  const { faltaElegir, pendientes, yaEnlazadas } = empresasDelModal(
    proveedor, eleccion, empresas, enlaces.map((e) => e.empresaId)
  );
  const declara = declaraEmpresa(proveedor);
  // `tocado` es lo del borrador, que es lo único que se puede prometer al salir:
  // la empresa elegida y el texto buscado. Los resultados de Odoo y el candidato
  // marcado no se guardan a propósito: pueden haber cambiado y un candidato
  // marcado sobre una lista que todavía no volvió no significa nada.
  // Mientras envía no pregunta: salir no corta el POST.

  async function buscar() {
    if (!consultaValida(q) || buscando) return;
    const este = ++pedido.current;
    setBuscando(true);
    setError("");
    setElegido(null);
    setParaConfirmar(null);
    try {
      const res = await fetch(`/api/compras/proveedores/${proveedor.id}/odoo?q=${encodeURIComponent(q.trim())}`);
      const body = await res.json().catch(() => ({}));
      if (este !== pedido.current) return;
      if (!res.ok) {
        setBusqueda(null);
        setError(body.error ?? `Odoo no contestó (${res.status}).`);
        return;
      }
      // Un 200 sin la lista se mira acá y no en el render: `candidatos.map`
      // corre fuera del `try` y reventaría la pantalla entera en vez de decirlo.
      const cuerpo = body as Partial<Busqueda>;
      if (!Array.isArray(cuerpo.candidatos)) {
        setBusqueda(null);
        setError("El servidor contestó bien pero sin la lista de proveedores de Odoo. Probá de nuevo.");
        return;
      }
      setBusqueda({
        candidatos: cuerpo.candidatos,
        hayMas: cuerpo.hayMas === true,
        avisoDeLaBusquedaExacta: cuerpo.avisoDeLaBusquedaExacta ?? null,
      });
    } catch (e) {
      if (este === pedido.current) setError(e instanceof Error ? e.message : "No se pudo llamar al servidor.");
    } finally {
      if (este === pedido.current) setBuscando(false);
    }
  }

  async function enlazar(confirmar: boolean) {
    if (elegido === null || enviando) return;
    setEnviando(true);
    setIntentoEnlazar(true);
    setError("");
    try {
      const res = await fetch(`/api/compras/proveedores/${proveedor.id}/odoo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          odoo_partner_id: elegido,
          ...empresaParaEnviar(proveedor, eleccion),
          ...(confirmar ? { confirmar: true } : {}),
        }),
      });
      const r = leerRespuestaDelEnlace(res.status, await res.json().catch(() => ({})));
      if (r.tipo === "confirmar") setParaConfirmar(r.motivos);
      else if (r.tipo === "error") { setParaConfirmar(null); setError(r.mensaje); }
      else {
        // El guardado cerró el formulario: es `tirar()` y no `asentar()`. Lo
        // elegido ya quedó en la ficha, y un borrador con la empresa vieja
        // reaparecería sobre un proveedor que ahora la declara.
        tirar();
        setParaConfirmar(null);
        setHecho(r);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo llamar al servidor.");
    } finally {
      setEnviando(false);
    }
  }

  const salir = () => { if (!enviando) onCerrar(intentoEnlazar); };

  if (hecho) {
    return (
      <Modal titulo="Enlazar con Odoo" alSalir={salir} ancho="medio">
        <div className="space-y-3 text-sm text-slate-700">
          <p className="font-semibold text-emerald-800">Enlazado.</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {hecho.enlaces.map((e) => (
              <li key={e.empresa}>{e.empresa}: proveedor de Odoo <span className="font-mono">{e.partnerId}</span></li>
            ))}
          </ul>
          {hecho.cuitCopiado && (
            <p>Se le copió a {proveedor.nombre} el CUIT <span className="font-mono">{hecho.cuitCopiado}</span>, que no tenía.</p>
          )}
          {hecho.avisos.map((a) => (
            <p key={a} className="break-words rounded-lg border px-3 py-2 text-xs text-amber-900"
              style={{ borderColor: "var(--borde-aviso)", background: "#FFFBEB" }}>{a}</p>
          ))}
          <PieDeModal>
            <button type="button" onClick={salir}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)]">
              Cerrar
            </button>
          </PieDeModal>
        </div>
      </Modal>
    );
  }

  const aviso = busqueda ? textoDelAvisoDeBusqueda(busqueda.avisoDeLaBusquedaExacta) : null;
  const juicios = busqueda
    ? busqueda.candidatos.map((c) => ({ c, j: juzgarCandidato(c, pendientes, proveedor.cuit) }))
    : [];
  const juicioDelElegido = juicios.find((x) => x.c.id === elegido)?.j ?? null;

  return (
    <Modal titulo={`Enlazar con Odoo: ${proveedor.nombre}`} alSalir={salir} tocado={tocado && !enviando} ancho="ancho">
      <div className="space-y-4 text-sm text-slate-700">
        <p>
          CUIT en el SdG:{" "}
          {proveedor.cuit
            ? <span className="font-mono">{proveedor.cuit}</span>
            : <span className="text-slate-500">no tiene</span>}
        </p>

        {!declara && (
          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              ¿De qué empresa es este proveedor?
            </span>
            <Select
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={eleccion}
              onChange={(e) => { setEleccion(e.target.value); setElegido(null); setParaConfirmar(null); }}
              aria-label="Empresa del proveedor"
            >
              <option value="">Elegí una…</option>
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              <option value={OPCION_AMBAS}>Las dos</option>
            </Select>
            <p className="mt-1 text-xs text-slate-500">
              El proveedor no la tiene declarada. Lo que elijas queda guardado en su ficha, y es
              en la empresa donde se enlaza y donde se le genera la orden de compra.
            </p>
          </div>
        )}

        {yaEnlazadas.length > 0 && (
          <p className="text-xs text-slate-500">Ya está enlazado en {yaEnlazadas.join(" y ")}: ahí no se cambia desde acá.</p>
        )}

        {faltaElegir ? (
          <p className="text-slate-500">Elegí la empresa para buscar en Odoo.</p>
        ) : pendientes.length === 0 ? (
          <p className="text-slate-500">No hay ninguna empresa donde enlazar: ya está enlazado en todas las que corresponden.</p>
        ) : (
          <>
            <form
              onSubmit={(e) => { e.preventDefault(); buscar(); }}
              className="flex flex-wrap gap-2"
            >
              <input
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="Nombre o CUIT en Odoo…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Buscar en Odoo"
              />
              <button type="submit" disabled={!consultaValida(q) || buscando}
                className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50">
                {buscando ? "Buscando…" : "Buscar"}
              </button>
            </form>
            {!consultaValida(q) && q.trim() !== "" && (
              <p className="text-xs text-slate-500">Escribí al menos tres letras o el CUIT.</p>
            )}

            {aviso && (
              <p className="break-words rounded-lg border px-3 py-2 text-xs text-amber-900"
                style={{ borderColor: "var(--borde-aviso)", background: "#FFFBEB" }}>
                {aviso}
              </p>
            )}

            {busqueda && (
              juicios.length === 0 ? (
                <p className="text-slate-500">{textoSinCandidatos(busqueda.avisoDeLaBusquedaExacta)}</p>
              ) : (
                <ul className="space-y-2" role="radiogroup" aria-label="Proveedores de Odoo">
                  {juicios.map(({ c, j }) => {
                    const bloqueado = j.tipo === "bloquea";
                    const marcado = elegido === c.id;
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={marcado}
                          disabled={bloqueado}
                          onClick={() => { setElegido(c.id); setParaConfirmar(null); setError(""); }}
                          className={`block w-full rounded-lg border px-3 py-2 text-left ${
                            marcado ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white hover:bg-slate-50"
                          } ${bloqueado ? "cursor-not-allowed opacity-60" : ""}`}
                        >
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="font-semibold text-slate-900">{c.nombre}</span>
                            <span className="font-mono text-xs text-slate-600">{c.vat ?? "sin CUIT"}</span>
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-500">
                            {c.empresa === null ? "Compartido entre las dos empresas" : `Empresa ${nombreDeLaEmpresa(empresas, c.empresa)}`}
                            {" · "}{c.activo ? "activo" : "archivado"}
                            {c.esContactoDeOtro && " · contacto de otro proveedor"}
                            {" · "}{c.usos === 0 ? "nunca usado como proveedor" : `usado ${c.usos} ${c.usos === 1 ? "vez" : "veces"} como proveedor`}
                          </span>
                          {j.motivos.map((m) => (
                            <span key={m} className={`mt-1 block text-xs ${bloqueado ? "text-red-700" : "text-amber-800"}`}>{m}</span>
                          ))}
                          {j.salteadas.map((m) => (
                            <span key={m} className="mt-1 block text-xs text-slate-500">No se enlazaría en {m}</span>
                          ))}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            )}
            {busqueda?.hayMas && (
              <p className="text-xs text-slate-500">Hay más resultados que los mostrados: escribí algo más específico, como el CUIT entero.</p>
            )}
          </>
        )}

        {paraConfirmar && (
          <div className="space-y-1 break-words rounded-lg border px-3 py-2 text-sm text-amber-900"
            style={{ borderColor: "var(--borde-aviso)", background: "#FFFBEB" }}>
            <p className="font-semibold">Antes de enlazar, mirá esto:</p>
            {paraConfirmar.map((m) => <p key={m}>{m}</p>)}
          </div>
        )}

        {error && (
          <div className="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}

        <PieDeModal>
          {/* «Cancelar» es lo único que tira el borrador; la X y el fondo conservan. */}
          <button type="button" onClick={() => { tirar(); salir(); }} disabled={enviando}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => enlazar(paraConfirmar !== null)}
            disabled={elegido === null || enviando || juicioDelElegido?.tipo === "bloquea"}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50"
          >
            {enviando ? "Enlazando…" : paraConfirmar ? "Enlazar igual" : "Enlazar"}
          </button>
        </PieDeModal>
      </div>
    </Modal>
  );
}

function nombreDeLaEmpresa(empresas: EmpresaDeLaPantalla[], odooCompanyId: number): string {
  return empresas.find((e) => e.odoo_company_id === odooCompanyId)?.nombre ?? `(Odoo ${odooCompanyId})`;
}

/**
 * Desenlazar un proveedor de una empresa. Pregunta antes: no borra nada de
 * Odoo, pero el proveedor deja de poder recibir una orden de compra ahí, y la
 * ruta lo registra como cualquier cambio de enlace.
 */
export function BotonDesenlazar({
  proveedorId, enlace, onListo,
}: {
  proveedorId: string;
  enlace: EnlaceDeEmpresa;
  onListo: () => void;
}) {
  const confirm = useConfirm();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");

  async function desenlazar() {
    const sigo = await confirm({
      title: "¿Desenlazar de Odoo?",
      message: `El proveedor deja de estar enlazado con el partner ${enlace.odooPartnerId} de ${enlace.nombre}. No se toca nada en Odoo.`,
      confirmText: "Desenlazar",
      danger: true,
    });
    if (!sigo) return;
    setTrabajando(true);
    setError("");
    try {
      const res = await fetch(`/api/compras/proveedores/${proveedorId}/odoo`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ empresa_id: enlace.empresaId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? `No se pudo desenlazar (${res.status}).`);
        /*
         * El 409 dice que la fila ya no es la que esta pantalla muestra —la
         * tocó alguien más—, así que además de decirlo hay que refrescar: el
         * partner que se ve al lado del error es justo el dato que acaba de
         * dejar de ser cierto, y sin esto un segundo clic contesta otro 409.
         * Es la misma regla que el `intentoEnlazar` de arriba, por la otra
         * punta: desde que la respuesta dice que la base no está como
         * creíamos, la pantalla está vieja. Los demás errores no refrescan
         * porque no cambiaron nada.
         *
         * Si lo que pasó fue un desenlace, el renglón entero desaparece con el
         * refresco y se lleva este mensaje puesto. Está bien: el renglón que ya
         * no está dice lo mismo que el texto, y dejarlo colgado al lado de un
         * enlace que no existe sería el error de nuevo.
         */
        if (res.status === 409) onListo();
        return;
      }
      onListo();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo llamar al servidor.");
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <>
      <button type="button" onClick={desenlazar} disabled={trabajando}
        className="ml-2 text-xs text-red-700 hover:underline disabled:opacity-50">
        {trabajando ? "Desenlazando…" : "Desenlazar"}
      </button>
      {error && <span className="ml-2 break-words text-xs text-red-700">{error}</span>}
    </>
  );
}
