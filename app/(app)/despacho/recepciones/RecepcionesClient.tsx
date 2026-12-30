"use client";

import { useConfirm } from "@/components/ConfirmProvider";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ETIQUETA_DEL_BOTON,
  ETIQUETA_DE_ESTADO,
  LUGARES_DE_DESCARGA,
  estadoDeLaRecepcion,
  netoDeLaRecepcion,
  proximoPaso,
} from "@/lib/despacho/recepcion";
import { nombreDeLaCabecera } from "@/lib/core/descarga";
import {
  destinoDelPdf,
  sigueSiendoMio,
  type PdfEnCurso,
  type QuePapel,
  type QueSePidio,
} from "@/lib/despacho/papelDeLaOrden";
import type { FilaDeRecepcion, ProveedorParaElAlta } from "./page";
import Select from "@/components/Select";
import InfoTip from "@/components/InfoTip";

/**
 * Los dos papeles de una recepción, y de dónde sale cada uno.
 *
 * Son dos documentos distintos de Odoo del mismo camión: la orden de compra y
 * el recibo de entrega del remito de entrada. `ruta` es el único dato de los
 * tres que cambia a dónde se pide; los otros dos son lo que se lee mientras se
 * espera y lo que dice el error.
 */
const PAPELES = {
  orden: { ruta: "pdf", titulo: "Orden de compra", de: "de la orden" },
  recibo: { ruta: "remito", titulo: "Recibo de entrega", de: "del recibo de entrega" },
} as const satisfies Record<QuePapel, { ruta: string; titulo: string; de: string }>;

/**
 * La balanza.
 *
 * **Un solo botón por fila**, el del próximo paso. Con un camión esperando,
 * tres botones son tres oportunidades de apretar el que no es, y un peso en el
 * campo equivocado no se ve hasta que la orden ya está confirmada en Odoo.
 *
 * Al cerrar, el número de orden se muestra **en grande**: es lo que el
 * carbonillero se lleva anotado y el motivo por el que la orden se crea en el
 * momento y no después.
 */
export default function RecepcionesClient({
  fecha,
  hoy,
  esHoy,
  puedeEditar,
  puedeDarDeAlta,
  esAdmin,
  puedeVerLaOrden,
  filas,
  proveedores,
  empresas,
}: {
  fecha: string;
  hoy: string;
  esHoy: boolean;
  puedeEditar: boolean;
  /**
   * Es `puedeEditar` **y además** que se esté mirando hoy. Son dos cosas
   * distintas a propósito: quien puede editar sigue pudiendo cerrar y corregir
   * una recepción de otro día, pero crear una nueva es siempre de hoy.
   */
  puedeDarDeAlta: boolean;
  esAdmin: boolean;
  /** La orden de compra trae precios: sólo con el módulo entero. */
  puedeVerLaOrden: boolean;
  filas: FilaDeRecepcion[];
  proveedores: ProveedorParaElAlta[];
  empresas: { id: string; nombre: string }[];
}) {
  const confirmar = useConfirm();
  const router = useRouter();
  const [error, setError] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);
  const [ordenReciente, setOrdenReciente] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [pdf, setPdf] = useState<PdfEnCurso | null>(null);
  const [pesando, setPesando] = useState<{ id: string; campo: "peso_bruto_kg" | "peso_tara_kg" } | null>(null);
  const [peso, setPeso] = useState("");
  const [creando, setCreando] = useState(false);

  async function llamar(url: string, metodo: string, cuerpo: Record<string, unknown>) {
    setError("");
    setAvisos([]);
    const res = await fetch(url, {
      method: metodo,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error ?? "No se pudo guardar.");
      return null;
    }
    if (json.aviso) setAvisos([json.aviso]);
    if (json.avisos) setAvisos(json.avisos);
    return json;
  }

  async function guardarPeso() {
    if (!pesando) return;
    setOcupado(pesando.id);
    const json = await llamar(`/api/despacho/recepciones/${pesando.id}`, "PATCH", {
      [pesando.campo]: peso,
    });
    setOcupado(null);
    if (json) {
      setPesando(null);
      setPeso("");
      router.refresh();
    }
  }

  /**
   * Un papel de la recepción —la orden o el recibo de entrega—: verlo o
   * guardarlo.
   *
   * **El documento viaja hasta el `finally`** y no sólo hasta la URL: los dos
   * botones de descarga de una fila comparten `que: "bajar"`, así que sin él
   * `sigueSiendoMio` no los distingue y el primero que vuelve apaga el
   * «Generando…» del otro.
   *
   * Hoy el recibo se pide siempre con `que: "bajar"`, así que nunca llega a los
   * dos avisos de `destinoDelPdf` que nombran «la orden». El día que alguien le
   * agregue un «Ver recibo», esos textos hay que parametrizarlos.
   *
   * Va por `fetch` y no por un `<a href>` porque la ruta contesta **JSON**
   * cuando Odoo falla: con un enlace común, un fallo abriría una pestaña con
   * `{"error":…}` en vez de decirlo acá, que es donde se apretó el botón.
   *
   * **La pestaña de «ver» se abre en el clic, antes del `await`.** Odoo tarda
   * unos ocho segundos en renderizar el PDF, y para cuando vuelve el navegador
   * ya no considera que haya un gesto del usuario detrás: un `window.open`
   * de ahí en adelante lo bloquea el bloqueador de ventanas. Si el pedido
   * falla, esa pestaña se cierra.
   *
   * El nombre del archivo lo pone Odoo —`Orden de compra - P02619.pdf`— y sale
   * de la cabecera, no se arma acá.
   */
  async function abrirPdf(
    id: string,
    que: QueSePidio,
    doc: QuePapel,
    odooNombre: string | null
  ) {
    const papel = PAPELES[doc];
    const pestana = que === "ver" ? window.open("", "_blank") : null;

    /*
     * La pestaña nueva se lleva el foco y va a estar ocho segundos en blanco,
     * así que dice qué está pasando. Una pantalla vacía es lo que hace que
     * alguien la cierre, y cerrarla era quedarse sin nada.
     */
    pestana?.document.write(
      `<title>${papel.titulo}</title><p style='font:16px system-ui;padding:24px'>Generando el PDF ` +
        `${papel.de} en Odoo…</p>`
    );

    setPdf({ id, que, doc });
    setError("");
    setAvisos([]);

    let url: string | null = null;
    try {
      const res = await fetch(`/api/despacho/recepciones/${id}/${papel.ruta}`);

      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? `No se pudo traer el PDF ${papel.de}.`);
        pestana?.close();
        return;
      }

      const nombre = nombreDeLaCabecera(res.headers.get("Content-Disposition"));
      url = URL.createObjectURL(await res.blob());

      const destino = destinoDelPdf(que, pestana);
      if (destino.accion === "pestana" && pestana) {
        pestana.location.href = url;
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = nombre ?? `${odooNombre ?? papel.titulo}.pdf`;
        a.click();
      }
      if (destino.aviso) setAvisos([destino.aviso]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      pestana?.close();
    } finally {
      /*
       * El object URL no se libera en el acto cuando se abrió una pestaña: la
       * pestaña todavía lo está cargando y revocarlo la deja en blanco. Se
       * libera un rato después, que es lo que hace la diferencia entre ver el
       * PDF y ver una pestaña vacía.
       */
      if (url) setTimeout(() => URL.revokeObjectURL(url as string), 60_000);
      /*
       * Sólo apago **mi** «Generando…». El estado es uno para toda la pantalla,
       * así que un `setPdf(null)` a secas apagaba el de otra fila que todavía
       * estaba corriendo, y quien mira lo lee como «no pasó nada».
       */
      setPdf((actual) => (sigueSiendoMio(actual, { id, que, doc }) ? null : actual));
    }
  }

  /**
   * Cancelar una recepción abierta: el camión que se fue sin descargar.
   *
   * Pide confirmación nombrando al proveedor y el peso, porque es lo único que
   * se pierde — ni Odoo ni la planilla guardan el bruto y la tara, así que
   * después de esto ese pesaje sólo queda en la auditoría.
   */
  async function cancelar(id: string, proveedor: string, bruto: number | null) {
    const pesaje = bruto === null ? "sin pesar todavía" : `con ${bruto} kg de bruto`;
    // Los dos botones dicen qué hacen: con «Cancelar» de un lado y
    // «Confirmar» del otro, en una pregunta que ya es sobre cancelar, no
    // se sabe cuál de los dos cancela la recepción.
    const ok = await confirmar({
      title: "Cancelar la recepción",
      message: `¿Cancelar la recepción de ${proveedor}, ${pesaje}? No se puede deshacer.`,
      confirmText: "Cancelar la recepción",
      cancelText: "No, dejarla",
      danger: true,
    });
    if (!ok) return;

    setOcupado(id);
    setError("");
    setAvisos([]);
    const res = await fetch(`/api/despacho/recepciones/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    setOcupado(null);
    if (!res.ok) {
      setError(json.error ?? "No se pudo cancelar la recepción.");
      return;
    }
    router.refresh();
  }

  async function cerrar(id: string) {
    setOcupado(id);
    const json = await llamar(`/api/despacho/recepciones/${id}`, "PATCH", { accion: "cerrar" });
    setOcupado(null);
    if (json) {
      setOrdenReciente(json.orden ?? null);
      router.refresh();
    }
  }

  /**
   * Volver a anotar en el stock de carbonilla un camión que no entró.
   *
   * No vuelve a cerrar la recepción: la orden de compra ya está creada y
   * confirmada en Odoo, y cerrar de nuevo crearía una segunda. Lo que falta es
   * sólo el último tramo, el del libro de Calidad.
   */
  async function reintentarStock(id: string) {
    /*
     * La pregunta no es ceremonia. El anti-duplicado reconoce lo que escribió
     * el sistema —el id de la línea de Odoo y el id del movimiento en la
     * columna `K`—, y una fila tipeada a mano en la planilla no tiene ninguna
     * de las dos: no choca con nada. Si alguien del sector vio el saldo corto y
     * cargó el camión allá, este botón mete el **segundo**, y un saldo inflado
     * no se nota nunca, al revés que uno corto.
     *
     * Y el caso es probable, no teórico: el motivo más común lo arregla
     * Calidad, así que entre el fallo y este botón suele pasar más de un día.
     */
    const ok = await confirmar({
      title: "Antes de reintentar",
      message:
        "¿Alguien cargó este camión a mano en la planilla de carbonilla?\n\n" +
        "Si ya está cargado allá, esto lo mete por segunda vez y el saldo queda inflado.\n\n" +
        "Seguí sólo si NO está cargado a mano.",
      confirmText: "No está cargado: reintentar",
      cancelText: "Volver",
      danger: true,
    });
    if (!ok) return;

    setOcupado(id);
    const json = await llamar(`/api/despacho/recepciones/${id}/stock`, "POST", {});
    setOcupado(null);
    if (json) {
      // `llamar()` ya muestra `json.aviso` si quedó un motivo. Lo que falta
      // decir es cuando salió bien: sin esto, apretar el botón y que funcione
      // se ve igual que apretarlo y que no pase nada.
      if (!json.aviso && json.mensaje) setAvisos([json.mensaje]);
      router.refresh();
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-2">
            <h1 className="text-xl font-bold text-slate-900">Recepción de material</h1>
            <InfoTip text="El estado se despeja de lo cargado, no se guarda: Esperando el bruto es sin peso bruto; Descargando, con bruto y sin tara; Lista para cerrar, con los dos pesos; Cerrada, que ya tiene su orden de compra en Odoo, aunque falte validar la recepción. El neto es bruto menos tara en toneladas, con dos decimales; si la tara es igual o mayor que el bruto no hay neto y se avisa en rojo." />
          </div>
          <p className="text-sm text-slate-500">
            El camión en la balanza: bruto, descarga, tara. Al cerrar se crea la
            orden de compra en Odoo y se escribe la planilla.
          </p>
        </div>
        {puedeDarDeAlta && (
          <button
            onClick={() => setCreando(true)}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)]"
          >
            + Llegó un camión
          </button>
        )}
      </div>

      {/*
        * El día que se mira. Va a la URL y no a un estado en memoria: así
        * «las recepciones del 27» se manda por chat y volver de otra pantalla
        * no lo pierde, que es el mismo motivo que los filtros del histórico.
        */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-700">Día</span>
          <input
            type="date"
            value={fecha}
            max={hoy}
            onChange={(e) =>
              router.push(
                e.target.value && e.target.value !== hoy
                  ? `/despacho/recepciones?fecha=${e.target.value}`
                  : "/despacho/recepciones"
              )
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        {!esHoy && (
          <>
            <button onClick={() => router.push("/despacho/recepciones")} className="btn-secondary">
              Volver a hoy
            </button>
            <span className="text-xs text-slate-500">
              Estás viendo un día pasado: podés sacar{" "}
              {puedeVerLaOrden ? "el papel de sus órdenes" : "sus recibos de entrega"}, pero un
              camión nuevo se carga desde hoy.
            </span>
          </>
        )}
      </div>

      {ordenReciente && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4">
          <p className="text-sm text-emerald-800">Orden creada en Odoo. El número para el remito:</p>
          <p className="text-3xl font-bold tracking-wide text-emerald-900">{ordenReciente}</p>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {avisos.map((a, i) => (
        <div key={i} className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {a}
        </div>
      ))}

      {creando && (
        <Alta
          proveedores={proveedores}
          empresas={empresas}
          fecha={hoy}
          onCerrar={() => setCreando(false)}
          onCreado={(aviso) => {
            setCreando(false);
            if (aviso) setAvisos([aviso]);
            router.refresh();
          }}
          onError={setError}
        />
      )}

      {filas.length === 0 ? (
        <p className="card px-4 py-10 text-center text-sm text-slate-400">
          {esHoy ? "Hoy todavía no entró ningún camión." : `No hay recepciones del ${fecha}.`}
        </p>
      ) : (
        <div className="space-y-2">
          {filas.map(({ recepcion, proveedor, atrasada }) => {
            const estado = estadoDeLaRecepcion(recepcion);
            const paso = proximoPaso(recepcion);
            const neto = netoDeLaRecepcion(recepcion);
            return (
              <div
                key={recepcion.id}
                className={`rounded-xl border bg-white px-4 py-3 ${
                  atrasada ? "border-amber-300" : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">
                      {proveedor}
                      {recepcion.odoo_product_nombre && (
                        <span className="ml-2 text-sm font-normal text-slate-500">
                          {recepcion.odoo_product_nombre.trim()}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {atrasada && <span className="text-amber-700">{recepcion.fecha} · </span>}
                      {ETIQUETA_DE_ESTADO[estado]}
                      {recepcion.peso_bruto_kg !== null && ` · bruto ${recepcion.peso_bruto_kg} kg`}
                      {recepcion.peso_tara_kg !== null && ` · tara ${recepcion.peso_tara_kg} kg`}
                      {neto.toneladas !== null && ` · neto ${neto.toneladas} t`}
                      {recepcion.lugar_descarga && ` · ${recepcion.lugar_descarga}`}
                    </div>
                    {recepcion.odoo_purchase_name && (
                      <div className="text-xs font-semibold text-emerald-700">
                        {recepcion.odoo_purchase_name}
                        {recepcion.odoo_picking_id === null && " · sin recepción validada"}
                      </div>
                    )}
                    {recepcion.odoo_error && (
                      <div className="mt-1 text-xs text-red-700">Odoo: {recepcion.odoo_error}</div>
                    )}
                    {recepcion.sheets_pendiente && (
                      <div className="mt-1 text-xs text-red-700">
                        Planilla: {recepcion.sheets_pendiente}
                      </div>
                    )}
                    {/*
                      * El camión que no entró al stock de carbonilla. Esto
                      * tiene que verse: desde que la recepción es la única
                      * entrada de esos proveedores, nadie más lo levanta, y
                      * un saldo corto no se nota hasta que falta material.
                      */}
                    {recepcion.stock_error && (
                      <div className="mt-1 text-xs text-red-700">
                        Stock: {recepcion.stock_error}
                      </div>
                    )}
                    {neto.problema && (
                      <div className="mt-1 text-xs text-red-700">{neto.problema}</div>
                    )}
                  </div>

                  {/*
                    * Los papeles, sólo cuando ya no hay próximo paso. Esta
                    * pantalla tiene **un solo botón por fila** mientras el
                    * camión se pesa, y eso no cambia: con un camión esperando,
                    * varios botones son varias oportunidades de apretar el que
                    * no es. Una recepción cerrada ya no tiene próximo paso, así
                    * que acá no le quitan el lugar a nada.
                    *
                    * Desde el 04/12/2026 son tres —la orden se ve y se baja, y
                    * el recibo de entrega se baja—, y por eso la fila envuelve:
                    * en un teléfono el ancho útil son 343 px y tres botones no
                    * entran en uno solo.
                    */}
                  {!paso && recepcion.odoo_purchase_order_id && (
                    <div className="flex flex-wrap items-center gap-2">
                      {/* La orden trae precios: a un permiso limitado a
                          secciones no se le ofrece, y la ruta le da 403. */}
                      {puedeVerLaOrden && (
                        <>
                          <button
                            onClick={() =>
                              abrirPdf(recepcion.id, "ver", "orden", recepcion.odoo_purchase_name)
                            }
                            disabled={pdf?.id === recepcion.id}
                            className="btn-secondary"
                          >
                            {pdf?.id === recepcion.id && pdf.que === "ver" ? "Generando…" : "Ver orden"}
                          </button>
                          <button
                            onClick={() =>
                              abrirPdf(recepcion.id, "bajar", "orden", recepcion.odoo_purchase_name)
                            }
                            disabled={pdf?.id === recepcion.id}
                            className="btn-secondary"
                          >
                            {pdf?.id === recepcion.id && pdf.que === "bajar" && pdf.doc === "orden"
                              ? "Generando…"
                              : "Descargar"}
                          </button>
                        </>
                      )}
                      {/*
                        * El recibo de entrega, el papel del remito. La
                        * condición es `odoo_picking_id` y **no** la orden: un
                        * cierre puede crear la orden y fallar al validar el
                        * remito, y ahí este papel no existe todavía. Ofrecerlo
                        * sería prometer un archivo que va a fallar.
                        */}
                      {recepcion.odoo_picking_id && (
                        <button
                          onClick={() => abrirPdf(recepcion.id, "bajar", "recibo", null)}
                          disabled={pdf?.id === recepcion.id}
                          className="btn-secondary"
                        >
                          {pdf?.id === recepcion.id && pdf.doc === "recibo"
                            ? "Generando…"
                            : "Descargar recibo"}
                        </button>
                      )}
                      {/*
                        * Sólo si quedó algo por anotar. La regla de arriba —un
                        * solo botón por fila mientras el camión se pesa— no se
                        * rompe: una recepción con `stock_error` ya está
                        * cerrada, así que acá no le quita el lugar a nada.
                        */}
                      {puedeEditar && recepcion.stock_error && (
                        <button
                          onClick={() => reintentarStock(recepcion.id)}
                          disabled={ocupado === recepcion.id}
                          className="btn-secondary"
                        >
                          {ocupado === recepcion.id ? "Reintentando…" : "Reintentar stock"}
                        </button>
                      )}
                    </div>
                  )}

                  {/*
                    * Los dos botones de una recepción abierta, juntos: el del
                    * próximo paso y el de cancelar. Van en su propio contenedor
                    * porque la fila es `justify-between` y sueltos se irían uno
                    * a cada punta, con «Cancelar» pegado al borde.
                    *
                    * Cancelar existe sólo mientras `paso` no es null, que es lo
                    * mismo que decir que todavía no tiene orden en Odoo. Una
                    * cerrada arrastra orden, remito, fila de planilla y
                    * movimiento de stock, y la ruta la rechaza con un 409
                    * aunque alguien llegue por otro lado.
                    */}
                  {puedeEditar && paso && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() =>
                          paso === "lista"
                            ? cerrar(recepcion.id)
                            : (setPesando({
                                id: recepcion.id,
                                campo: paso === "esperando_bruto" ? "peso_bruto_kg" : "peso_tara_kg",
                              }),
                              setPeso(""))
                        }
                        disabled={ocupado === recepcion.id}
                        className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50"
                      >
                        {ocupado === recepcion.id ? "Guardando…" : ETIQUETA_DEL_BOTON[paso]}
                      </button>
                      {/*
                        El «no hay botón para reintentar» se acota al fallo de Odoo a
                        propósito: el de carbonilla sí tiene el suyo (`reintentarStock`),
                        que llegó después de escribirse este texto. Un (i) que diga que no
                        hay botón al lado de un botón es peor que no tener el (i).
                      */}
                      {paso === "lista" && <InfoTip text="Cerrar y crear la orden no se deshace desde el sistema. Crea en Odoo la orden de compra con el neto pesado, la confirma (ahí recibe su número) y valida la recepción del remito, que mueve stock de verdad. Además, si el proveedor es un carbonillero de Calidad, anota el camión en el stock de carbonilla, y escribe la fila en la planilla de Despacho. Si Odoo no deja confirmar la orden o validar el remito, la recepción figura igual como «Cerrada» y avisa lo que falló, y para ese fallo no hay botón de reintento acá: el aviso no se equivoca en que la orden quedó a medias, y vos no te equivocás en que no ves cómo seguir. El que sí se reintenta desde esta pantalla es el del stock de carbonilla, con su propio botón. Queda registrado quién cerró, la orden y las toneladas." />}
                      <button
                        onClick={() => cancelar(recepcion.id, proveedor, recepcion.peso_bruto_kg)}
                        disabled={ocupado === recepcion.id}
                        className="btn-secondary"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>

                {pesando?.id === recepcion.id && (
                  <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                    <label className="block">
                      <span className="text-xs font-medium text-slate-700">
                        {pesando.campo === "peso_bruto_kg" ? "Peso bruto" : "Peso tara"} (kg)
                      </span>
                      <input
                        value={peso}
                        onChange={(e) => setPeso(e.target.value)}
                        inputMode="decimal"
                        autoFocus
                        className="mt-1 w-40 rounded-lg border border-slate-300 px-3 py-2 text-lg"
                      />
                    </label>
                    <button
                      onClick={guardarPeso}
                      disabled={ocupado === recepcion.id || peso.trim() === ""}
                      className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Guardar
                    </button>
                    <button
                      onClick={() => setPesando(null)}
                      className="px-2 py-2 text-sm text-slate-500 hover:text-slate-700"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {esAdmin && (
        <p className="text-xs text-slate-500">
          Qué producto de Odoo y qué nombre de planilla le corresponde a cada
          proveedor se carga en{" "}
          <Link href="/despacho/recepciones/proveedores" className="underline">
            proveedores de recepción
          </Link>
          .
        </p>
      )}
    </div>
  );
}

function Alta({
  proveedores,
  empresas,
  fecha,
  onCerrar,
  onCreado,
  onError,
}: {
  proveedores: ProveedorParaElAlta[];
  empresas: { id: string; nombre: string }[];
  fecha: string;
  onCerrar: () => void;
  onCreado: (aviso?: string) => void;
  onError: (e: string) => void;
}) {
  const [proveedorId, setProveedorId] = useState("");
  const [empresaId, setEmpresaId] = useState(empresas[0]?.id ?? "");
  const [lugar, setLugar] = useState("");
  const [notas, setNotas] = useState("");
  const [bruto, setBruto] = useState("");
  const [guardando, setGuardando] = useState(false);

  const elegido = proveedores.find((p) => p.id === proveedorId);

  async function guardar() {
    setGuardando(true);
    const res = await fetch("/api/despacho/recepciones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fecha,
        proveedor_id: proveedorId,
        empresa_id: empresaId,
        lugar_descarga: lugar || null,
        notas: notas || null,
        peso_bruto_kg: bruto || null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setGuardando(false);
    if (!res.ok) {
      onError(json.error ?? "No se pudo cargar el camión.");
      return;
    }
    onCreado(json.aviso);
  }

  return (
    <div className="space-y-3 card p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-semibold text-slate-900">Llegó un camión</h2>
        <button onClick={onCerrar} className="text-sm text-slate-500 hover:text-slate-700">
          Cancelar
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Proveedor</span>
          <Select
            value={proveedorId}
            onChange={(e) => setProveedorId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Elegir…</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
                {p.producto ? "" : " (sin producto configurado)"}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Empresa</span>
          <Select
            value={empresaId}
            onChange={(e) => setEmpresaId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {empresas.map((e) => (
              <option key={e.id} value={e.id}>{e.nombre}</option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Dónde descarga</span>
          <Select
            value={lugar}
            onChange={(e) => setLugar(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Todavía no se sabe</option>
            {LUGARES_DE_DESCARGA.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Peso bruto (kg)</span>
          <input
            value={bruto}
            onChange={(e) => setBruto(e.target.value)}
            inputMode="decimal"
            placeholder="Se puede pesar después"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      </div>

      <label className="block">
        <span className="text-xs font-medium text-slate-700">Notas</span>
        <input
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Lo que va en la columna Notas de la planilla"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      {elegido && !elegido.producto && (
        <p className="text-xs text-amber-700">
          Ese proveedor no tiene cargado qué producto de Odoo le corresponde: se
          va a poder pesar, pero no cerrar.
        </p>
      )}

      <button
        onClick={guardar}
        disabled={guardando || !proveedorId || !empresaId}
        className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50"
      >
        {guardando ? "Guardando…" : "Cargar el camión"}
      </button>
    </div>
  );
}
