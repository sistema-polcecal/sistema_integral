"use client";

import { useConfirm } from "@/components/ConfirmProvider";
import { useState } from "react";
import { useRouter } from "next/navigation";
import InfoTip from "@/components/InfoTip";
import { urlDePlanilla } from "@/lib/compras/vincular";
import type { Cotizacion, RequerimientoConRelaciones } from "@/lib/compras/types";
import SelectorComparativa from "./SelectorComparativa";
import PresupuestoForm from "./PresupuestoForm";
import CargarPresupuesto from "./CargarPresupuesto";
import {
  totalesEnPesosDe, minimoEnPesos, eleccionDeLaPlanilla, type ProveedorElegible,
} from "@/lib/compras/comparativa";
import { moneda } from "@/lib/compras/constants";
import { comparativaCongelada, ESTADOS_DECIDIDOS } from "@/lib/compras/congelada";
import { loQueFaltaSubir } from "@/lib/compras/subirALaPlanilla";
import type { CotizacionDolar } from "@/lib/compras/dolar";
import ComparativaTabla from "./ComparativaTabla";
import ComparativaDecision from "./ComparativaDecision";

/**
 * La comparativa de un requerimiento.
 *
 * Compras adjunta la planilla de Drive, carga los presupuestos y designa a
 * quién le toca. La persona asignada aprueba la compra eligiendo uno: elegir es
 * el acto de aprobar, no un paso previo.
 *
 * Los mismos datos se muestran de dos maneras, porque son dos trabajos
 * distintos y el circuito ya los distingue:
 *
 *   - mientras Compras arma la comparativa, una fila por proveedor: compacta y
 *     con la acción de borrar a mano (ComparativaTabla).
 *   - cuando le toca decidir a la persona asignada, la comparación atributo por
 *     atributo (ComparativaDecision).
 *
 * Al aprobarse la compra la comparativa se congela: es el respaldo de por qué se
 * eligió ese precio.
 */
export default function Comparativa({
  requerimiento: r, cotizaciones, proveedores, empresas, puedeEditar, esAsignado, dolar,
}: {
  requerimiento: RequerimientoConRelaciones;
  cotizaciones: Cotizacion[];
  proveedores: ProveedorElegible[];
  /** Para el alta de un proveedor desde el presupuesto. */
  empresas: { id: string; nombre: string }[];
  puedeEditar: boolean;
  esAsignado: boolean;
  /** Con qué convertir los presupuestos que vinieron en dólares. */
  dolar: CotizacionDolar | null;
}) {
  const confirmar = useConfirm();
  const router = useRouter();
  const [selector, setSelector] = useState(false);
  const [cargando, setCargando] = useState(false);
  /** Cargar leyendo el archivo que mandó el proveedor, en vez de tipear. */
  const [desdeArchivo, setDesdeArchivo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [eligiendo, setEligiendo] = useState<string | null>(null);
  const [trayendo, setTrayendo] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  /** El presupuesto que se está corrigiendo, si hay alguno. */
  const [corrigiendo, setCorrigiendo] = useState<Cotizacion | null>(null);

  /*
   * Congelada = hay una decisión que proteger, no que el estado diga que sí. La
   * regla vive en `lib/compras/congelada.ts` y la usan también las tres rutas
   * que tocan la comparativa: cuando estaba copiada en cada lado, la pantalla
   * mostró un botón que la ruta rechazaba.
   */
  const congelada = comparativaCongelada({
    estadoCompra: r.estado_compra,
    proveedorId: r.proveedor_id,
    hayPresupuestoElegido: cotizaciones.some((c) => c.elegida),
  });

  /** El estado dice que se decidió y no hay nada decidido: son 35 así. */
  const trabada = ESTADOS_DECIDIDOS.includes(r.estado_compra) && !congelada;

  // Todo en pesos, calculado una sola vez. El orden, el más barato y la
  // diferencia porcentual salen de los mismos números: si cada uno convirtiera
  // por su cuenta, la comparativa podría decir una cosa y el resaltado otra.
  const enPesos = totalesEnPesosDe(cotizaciones, dolar?.venta ?? null);

  // Ordenadas por total. Es información, no una decisión: el plazo, la
  // disponibilidad y la marca también pesan.
  const ordenadas = [...cotizaciones].sort(
    (a, b) => (enPesos[a.id] ?? Infinity) - (enPesos[b.id] ?? Infinity)
  );
  const minimo = minimoEnPesos(enPesos);

  /*
   * Qué dice la casilla de la columna ELECCIÓN de la planilla.
   *
   * Se muestra pero no se aplica: marcar la casilla no aprueba la compra, y no
   * es una limitación técnica sino la decisión que se tomó. Aprobar exige estar
   * en `compras_aprobadores` y tener el RI asignado, y una planilla de Drive no
   * puede saltear eso. Así que la planilla propone y una persona confirma.
   *
   * Sólo tiene sentido mostrarlo mientras la compra no esté decidida: después
   * la comparativa queda congelada y el aviso sería ruido.
   */
  const enLaPlanilla = eleccionDeLaPlanilla(cotizaciones);

  /*
   * ¿La compra está decidida de verdad?
   *
   * No es lo mismo que `congelada`. `congelada` mira el estado, y hay **35
   * requerimientos** cuyo estado dice APROBADO sin proveedor ni presupuesto
   * elegido: el estado vino de la columna de la planilla, no de que alguien
   * eligiera acá. En ésos la pantalla se congelaba y escondía todo lo que
   * permitía resolverlo, incluido este aviso — justo donde más sirve, porque 33
   * de los 35 tienen comparativa adjunta y la planilla probablemente ya tiene
   * la respuesta.
   */
  const puedeCargar = puedeEditar && !congelada && r.estado_aprobacion === "APROBADA";

  /** El libro lo eligió el sistema por parecido y nadie lo miró todavía. */
  const esSugerida = r.comparativa_origen === "sugerida";

  /**
   * Cómo nombrar la planilla cuando no se sabe cómo se llama.
   *
   * `comparativa_nombre` sale de adentro del archivo, así que está en null
   * mientras nadie lo haya abierto — y eso pasa con las dos vías que enlazan
   * sin abrir: la celda de la planilla y la sugerencia del sistema. Decir «la
   * que enlaza la planilla» en el segundo caso sería mentir sobre el origen,
   * que es justo lo que no puede pasar.
   */
  const nombreDeRespaldo = esSugerida
    ? "la que eligió el sistema"
    : "la que enlaza la planilla";

  /*
   * Los presupuestos que se cargaron acá y nunca llegaron a la planilla.
   *
   * Pasa cuando se carga la respuesta del proveedor antes de que el pedido
   * tenga comparativa vinculada: la carga escribe sólo la fila que crea, y
   * vincular después lee la planilla pero no sube nada. El botón aparece sólo
   * si hay algo que subir —si no, sería un botón que no hace nada— y la cuenta
   * sale de la misma función que usa la ruta.
   */
  const faltanSubir = loQueFaltaSubir(cotizaciones);
  const puedeElegir = esAsignado && (r.estado_compra === "PARA_COMPRAR" || trabada);

  function refrescar(mensaje: string | null) {
    setAviso(mensaje);
    setSelector(false);
    setCargando(false);
    setDesdeArchivo(false);
    setCorrigiendo(null);
    router.refresh();
  }

  /**
   * Relee la planilla adjunta.
   *
   * Se borran los presupuestos que habían venido de Drive —sobre esos manda la
   * planilla— y quedan intactos los que se cargaron acá. Lo resuelve la misma
   * ruta que adjuntar: es idempotente a propósito.
   */
  async function volverATraer() {
    if (!r.comparativa_drive_id) return;
    setTrayendo(true);
    setError("");

    const res = await fetch(`/api/compras/requerimientos/${r.id}/comparativa`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drive_id: r.comparativa_drive_id, nombre: r.comparativa_nombre }),
    });
    const body = await res.json().catch(() => ({}));
    setTrayendo(false);

    if (!res.ok) {
      setError(body.error ?? "No se pudo releer la planilla.");
      return;
    }
    refrescar(`Se releyó la planilla: ${body.traidas} presupuesto(s).`);
  }

  /**
   * Sube a la planilla los presupuestos que quedaron sólo en el sistema.
   *
   * La ruta no reescribe lo que ya está: cruza los ids contra la columna
   * `ID SISTEMA` antes de agregar nada.
   */
  async function subir() {
    setSubiendo(true);
    setError("");

    const res = await fetch(`/api/compras/requerimientos/${r.id}/comparativa/subir`, {
      method: "POST",
    });
    const body = await res.json().catch(() => ({}));
    setSubiendo(false);

    if (!res.ok) {
      setError(body.error ?? "No se pudo escribir en la planilla.");
      return;
    }

    // Qué pasó con cada uno, y no sólo cuántos se escribieron: "0 subidos"
    // sobre un pedido que mostraba el botón es indistinguible de un fallo.
    const partes: string[] = [];
    if (body.subidas > 0) partes.push(`${body.subidas} presupuesto(s) subido(s) a la planilla`);
    if (body.ya_estaban > 0) partes.push(`${body.ya_estaban} ya estaba(n) escrito(s) ahí`);
    if (partes.length === 0) partes.push("No quedó nada por subir");
    refrescar([partes.join(" · "), ...(body.avisos ?? [])].join(" · "));
  }

  /**
   * «Sí, ésta es la planilla».
   *
   * Destraba las cuatro escrituras al libro y, de paso, mete este pedido en lo
   * que el sistema aprende: una suposición entra a la historia recién cuando
   * alguien la avala.
   */
  async function confirmarPlanilla() {
    setConfirmando(true);
    setError("");
    const res = await fetch(`/api/compras/requerimientos/${r.id}/comparativa/confirmar`, {
      method: "POST",
    });
    const body = await res.json().catch(() => ({}));
    setConfirmando(false);
    if (!res.ok) {
      setError(body.error ?? "No se pudo confirmar la planilla.");
      return;
    }
    refrescar("Planilla confirmada. Ya se puede escribir en ella.");
  }

  async function elegir(cotizacion: Cotizacion) {
    setEligiendo(cotizacion.id);
    setError("");
    const res = await fetch(`/api/compras/cotizaciones/${cotizacion.id}/elegir`, { method: "POST" });
    const body = await res.json().catch(() => ({}));
    setEligiendo(null);
    if (!res.ok) {
      setError(body.error ?? "No se pudo aprobar la compra.");
      return;
    }
    refrescar(body.aviso_drive ?? null);
  }

  async function borrar(cotizacion: Cotizacion) {
    const ok = await confirmar({
      title: "Borrar presupuesto",
      message: `¿Borrar el presupuesto de ${cotizacion.proveedores?.nombre ?? "ese proveedor"}?`,
      confirmText: "Borrar",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/compras/cotizaciones/${cotizacion.id}`, { method: "DELETE" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error ?? "No se pudo borrar.");
      return;
    }
    refrescar(body.aviso_drive ?? null);
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Comparativa de proveedores
            </h2>
            <InfoTip text="El total de cada presupuesto es unitario por cantidad, más el IVA sobre ese neto, menos el descuento (que no lleva IVA), más el envío. Los presupuestos en dólares se pasan a pesos con el dólar oficial de venta: mientras se compara, el del día; una vez elegido, el que quedó grabado, así que lo que se pagó no cambia." />
          </div>
          {/* Alcanza con el id del archivo: el nombre puede no saberse
              todavía. La sincronización enlaza la planilla que anotó la hoja de
              área —el link escondido detrás del "LINK" de la celda— y para eso
              no abre el archivo, así que no sabe cómo se llama. Antes esto
              colgaba del nombre y una comparativa recién sincronizada no se
              veía en ninguna parte de la ficha. */}
          {(r.comparativa_drive_id || r.comparativa_nombre) && (
            <p className="mt-0.5 text-sm text-slate-600">
              Planilla:{" "}
              {r.comparativa_drive_id ? (
                <a
                  href={urlDePlanilla(r.comparativa_drive_id)}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  {r.comparativa_nombre ?? nombreDeRespaldo}
                </a>
              ) : (
                r.comparativa_nombre
              )}
            </p>
          )}

          {/* Un enlace que eligió el sistema tiene que decirlo.
            *
            * Acierta cerca de 2 de cada 3, y ese error sólo es tolerable si
            * quien mira sabe que hay algo que revisar: un enlace que parece
            * una decisión humana y no lo es, no lo revisa nadie. Hasta que se
            * confirme, las cuatro rutas que escriben en el libro se niegan —y
            * ese rechazo trae a la persona justo acá—. */}
          {esSugerida && puedeCargar && (
            <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm text-slate-700">
                Esta planilla <strong>la eligió el sistema</strong> por parecido con
                pedidos anteriores, así que puede no ser la correcta. Hasta que la
                confirmes no se puede escribir en ella.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  onClick={confirmarPlanilla}
                  disabled={confirmando}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {confirmando ? "Confirmando…" : "Es ésta"}
                </button>
                <button
                  onClick={() => setSelector(true)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  No, es otra
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Si la cambiás, el sistema aprende: el próximo pedido parecido va a
                ir a la que elijas.
              </p>
            </div>
          )}

          {/* Que no haya ninguna no es lo mismo que que el sistema no haya
            * corrido, y callarse las vuelve indistinguibles. */}
          {!r.comparativa_drive_id && r.estado_compra === "EN_COMPARATIVA" && puedeCargar && (
            <p className="mt-1 text-sm text-slate-500">
              No se encontró ninguna comparativa parecida a este pedido: hay que
              elegirla a mano.
            </p>
          )}
        </div>

        {puedeCargar && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSelector(true)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {r.comparativa_drive_id ? "Cambiar planilla" : "Elegir comparativa de Drive"}
            </button>
            {r.comparativa_drive_id && faltanSubir.length > 0 && (
              <button
                onClick={subir}
                disabled={subiendo}
                className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-amber-50 disabled:opacity-50"
                title="Estos presupuestos se cargaron cuando el pedido no tenía planilla vinculada, así que no se escribieron en ninguna."
              >
                {subiendo
                  ? "Subiendo…"
                  : `Subir a la planilla (${faltanSubir.length})`}
              </button>
            )}
            {r.comparativa_drive_id && (
              <button
                onClick={volverATraer}
                disabled={trayendo}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {trayendo ? "Trayendo…" : "Volver a traer"}
              </button>
            )}
            {!desdeArchivo && (
              <button
                onClick={() => { setCargando(false); setCorrigiendo(null); setDesdeArchivo(true); }}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cargar desde un archivo
              </button>
            )}
            {!cargando && (
              <button
                onClick={() => { setDesdeArchivo(false); setCargando(true); }}
                className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-dark)]"
              >
                Cargar presupuesto
              </button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-3 p-5">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        {aviso && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {aviso}
          </div>
        )}

        {!congelada && enLaPlanilla.tipo === "una" && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-3 text-sm text-sky-900">
            <p>
              <strong>En la planilla eligieron a{" "}
              {enLaPlanilla.cotizacion.proveedores?.nombre ?? "un proveedor"}</strong>
              {enLaPlanilla.cotizacion.precio_total !== null &&
                ` — ${moneda(enLaPlanilla.cotizacion.precio_total)}`}
              .
            </p>
            {puedeElegir ? (
              <button
                onClick={() => elegir(enLaPlanilla.cotizacion)}
                disabled={eligiendo !== null}
                className="mt-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50"
              >
                {eligiendo ? "Confirmando…" : "Confirmar esta elección"}
              </button>
            ) : trabada ? (
              <p className="mt-1 text-xs text-sky-800">
                El estado dice <strong>compra aprobada</strong> pero no hay ningún
                presupuesto elegido, así que el sistema no deja confirmar. Para
                resolverlo, pasá el estado de la compra a <strong>Para comprar</strong> y
                volvé acá.
              </p>
            ) : (
              <p className="mt-1 text-xs text-sky-800">
                La confirma quien tenga la compra asignada: marcarla en la planilla no
                aprueba el gasto.
              </p>
            )}
          </div>
        )}

        {!congelada && enLaPlanilla.tipo === "varias" && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <p>
              <strong>La planilla tiene {enLaPlanilla.cotizaciones.length} elecciones
              marcadas para este requerimiento:</strong>{" "}
              {enLaPlanilla.cotizaciones
                .map((c) => c.proveedores?.nombre ?? "sin proveedor")
                .join(", ")}
              .
            </p>
            {/*
              No se ofrece confirmar con un click: el requerimiento guarda un
              presupuesto elegido, así que quedarse con uno haría desaparecer el
              costo del otro sin que nadie se entere. Lo resuelve una persona,
              eligiendo abajo o corrigiendo la planilla.
            */}
            <p className="mt-1 text-xs text-amber-800">
              El sistema guarda un presupuesto elegido por requerimiento. Hay que elegir
              uno acá abajo, o dejar una sola casilla marcada en la planilla.
            </p>
          </div>
        )}

        {puedeElegir && ordenadas.length > 0 && (
          <p className="text-sm text-slate-600">
            Esta compra espera tu decisión. Elegir un presupuesto aprueba la compra.
          </p>
        )}

        {desdeArchivo && (
          <CargarPresupuesto
            requerimiento={r}
            proveedores={proveedores}
            empresas={empresas}
            empresaDelPedido={r.empresa_id}
            pedidoPagaAmbas={r.paga_ambas}
            onListo={(a) => refrescar(a)}
            onCancelar={() => setDesdeArchivo(false)}
          />
        )}

        {cargando && (
          <PresupuestoForm
            dolar={dolar}
            requerimientoId={r.id}
            proveedores={proveedores}
            empresas={empresas}
            empresaDelPedido={r.empresa_id}
            pedidoPagaAmbas={r.paga_ambas}
            cantidadSugerida={r.cantidad}
            onListo={(a) => refrescar(a)}
            onCancelar={() => setCargando(false)}
          />
        )}

        {/*
          Corregir usa el MISMO formulario, precargado. Se monta con `key` para
          que React lo rearme al pasar de un presupuesto a otro: sin eso, el
          estado inicial —que sale de la cotización— se calcula una sola vez y
          el segundo que se abriera mostraría los datos del primero.
        */}
        {corrigiendo && (
          <PresupuestoForm
            key={corrigiendo.id}
            cotizacion={corrigiendo}
            dolar={dolar}
            requerimientoId={r.id}
            proveedores={proveedores}
            empresas={empresas}
            empresaDelPedido={r.empresa_id}
            pedidoPagaAmbas={r.paga_ambas}
            cantidadSugerida={r.cantidad}
            onListo={(a) => refrescar(a)}
            onCancelar={() => setCorrigiendo(null)}
          />
        )}

        {ordenadas.length === 0 ? (
          <p className="text-sm text-slate-400">Todavía no hay presupuestos cargados.</p>
        ) : puedeElegir ? (
          <ComparativaDecision
            enPesos={enPesos}
            cotizaciones={ordenadas}
            minimo={minimo}
            onElegir={elegir}
            eligiendo={eligiendo}
          />
        ) : (
          <ComparativaTabla
            enPesos={enPesos}
            cotizaciones={ordenadas}
            minimo={minimo}
            puedeBorrar={puedeCargar}
            onBorrar={borrar}
            onCorregir={(c) => { setCargando(false); setCorrigiendo(c); }}
          />
        )}

        {congelada && cotizaciones.length > 0 && (
          <p className="text-xs text-slate-400">
            La comparativa quedó congelada al aprobarse la compra.
          </p>
        )}
      </div>

      {selector && (
        <SelectorComparativa
          requerimientoId={r.id}
          onListo={(mensaje) => refrescar(mensaje)}
          onCerrar={() => setSelector(false)}
        />
      )}
    </section>
  );
}
