"use client";

import { useRef, useState } from "react";
import Select from "@/components/Select";
import SelectorProveedor from "../../SelectorProveedor";
import NuevoProveedorModal from "./NuevoProveedorModal";
import type { ProveedorElegible } from "@/lib/compras/comparativa";
import type { RenglonDePresupuesto } from "@/lib/compras/presupuestoLectura";
import { sugerirRenglon } from "@/lib/compras/sugerirDelPresupuesto";
import { leerCampo } from "@/lib/compras/numeroDeCampo";
import {
  renglonYaTomado, textoDeLoYaUsado, type RenglonTomado, type UsoDelArchivo,
} from "@/lib/compras/archivoYaUsado";
import { MONEDAS } from "@/lib/compras/cuerpoDeCotizacion";

/**
 * Cargar el presupuesto que mandó un proveedor desde el pedido en el que se está.
 *
 * El archivo (PDF, foto o texto pegado de WhatsApp) lo lee un modelo, y la
 * persona tilda **cuáles de sus renglones son de este pedido**. Cuatro cosas
 * que no se negocian, porque son la regla que pidió quien lo usa:
 *
 *   - La unidad de carga es siempre el pedido desde el que se entró. El sistema
 *     nunca decide a cuál pedido pertenece un renglón: lo dice el lugar.
 *   - Lo que no se tilda no se guarda en ninguna parte: ni borrador, ni
 *     «pendiente de asignar». Desaparece. El mismo archivo se vuelve a subir
 *     desde cada pedido al que le toca algo.
 *   - Nada arranca tildado. El renglón que se parece al pedido sólo se resalta.
 *   - Un renglón que no se pudo leer no se puede tildar hasta que alguien
 *     corrija el precio a mano: guardar un cero o un número inventado elige
 *     proveedor sin que nadie se entere.
 */

type Respuesta = {
  archivo_id: string;
  hash: string;
  renglones: RenglonDePresupuesto[];
  problemas: string[];
  proveedor_sugerido: string | null;
  /** En qué pedidos ya se guardó algo de este archivo. */
  ya_usado?: UsoDelArchivo[];
  /** Lo que se guardó, para reconocer el renglón al volver. */
  ya_tomados?: RenglonTomado[];
};

type Fase = "inicio" | "leyendo" | "lista";

/** Cómo se ve un número en el campo: el formato que `leerCampo` entiende. */
function comoSeEscribe(n: number | null): string {
  return n === null ? "" : n.toLocaleString("es-AR", { maximumFractionDigits: 4 });
}

/**
 * Una fracción como se escribe en un campo de porcentaje: 0,21 → «21».
 *
 * Se redondea a dos decimales antes de mostrarla porque `0,21 * 100` da
 * 21,000000000000004 y nadie quiere ver eso en una celda de IVA.
 */
function comoPorcentaje(fraccion: number | null): string {
  return fraccion === null ? "" : comoSeEscribe(Math.round(fraccion * 10000) / 100);
}

/**
 * Y al revés: lo que la persona tipeó como porcentaje, vuelto fracción, que es
 * como lo guarda la base.
 *
 * **Vacío vale 0** —es la misma regla que `numerosDelRenglon`: un papel que no
 * nombra el IVA quiere decir cero—, y por eso no se puede usar `positivo()`,
 * que descarta el cero. Lo que no es un número devuelve `null` y frena el
 * guardado del renglón: un «21%» tipeado con el signo no se adivina.
 */
function porcentajeTipeado(texto: string): number | null {
  const lectura = leerCampo(texto);
  if (lectura.estado === "vacio") return 0;
  return lectura.estado === "numero" ? lectura.valor / 100 : null;
}

/** La moneda tal como la trajo el papel, sólo en mayúsculas y sin espacios. */
const monedaDelPapel = (r: RenglonDePresupuesto) => (r.moneda || "ARS").trim().toUpperCase();

/**
 * ¿Es una de las dos que la base acepta?
 *
 * «EUR», «U$S», «DOLARES» y «PESOS» son transcripciones plausibles de un papel
 * y ninguna se puede guardar: la columna tiene un `check` de dos valores.
 * Hasta que esto existió, ese texto llegaba al insert y volvía como un
 * `violates check constraint` en inglés, sin decir qué columna, **y cortaba el
 * guardado de los renglones que venían atrás**.
 *
 * Lo que no se hace es acomodarla a la que se le parece: elegir dólares porque
 * dice «U$S» es enlazar al que se le parece con la moneda de un presupuesto, y
 * equivocarse ahí es un error de un orden de magnitud. Lo elige una persona.
 */
const seReconoce = (m: string) => (MONEDAS as readonly string[]).includes(m);

export default function CargarPresupuesto({
  requerimiento, proveedores, empresas, empresaDelPedido, pedidoPagaAmbas, onListo, onCancelar,
}: {
  requerimiento: { id: string; nro_ri: number; descripcion: string; cantidad: number | null };
  proveedores: ProveedorElegible[];
  empresas: { id: string; nombre: string }[];
  empresaDelPedido: string | null;
  pedidoPagaAmbas: boolean;
  /** Se llama con el aviso a mostrar cuando algo se guardó. */
  onListo: (aviso: string | null) => void;
  onCancelar: () => void;
}) {
  const [fase, setFase] = useState<Fase>("inicio");
  const [error, setError] = useState("");
  const [texto, setTexto] = useState("");
  const [arrastrando, setArrastrando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  const [lectura, setLectura] = useState<Respuesta | null>(null);
  const [nombreDelArchivo, setNombreDelArchivo] = useState("");
  const [segundos, setSegundos] = useState(0);

  const [proveedorId, setProveedorId] = useState("");
  // La que elige la persona cuando el papel trae una moneda que no se reconoce.
  // Vacía quiere decir «todavía no la eligió», y esos renglones no se pueden tildar.
  const [monedaElegida, setMonedaElegida] = useState("");
  const [nuevos, setNuevos] = useState<ProveedorElegible[]>([]);
  const [abrirAlta, setAbrirAlta] = useState(false);
  const lista = [...proveedores, ...nuevos];

  // Nada arranca tildado: el conjunto parte vacío.
  const [tildados, setTildados] = useState<Set<number>>(new Set());
  const [precios, setPrecios] = useState<Record<number, string>>({});
  const [cantidades, setCantidades] = useState<Record<number, string>>({});
  // El IVA y el descuento se ven y se corrigen en **todos** los renglones, no
  // sólo en los dudosos: un papel que dice «IVA incluido» no deja un número
  // ilegible sino ninguno, así que ese renglón no es dudoso y su IVA 0 pasaba
  // sin marca y sin forma de arreglarlo.
  const [ivas, setIvas] = useState<Record<number, string>>({});
  const [descuentos, setDescuentos] = useState<Record<number, string>>({});
  const [corregidos, setCorregidos] = useState<Set<number>>(new Set());
  const [guardados, setGuardados] = useState<Set<number>>(new Set());
  const [guardando, setGuardando] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);

  const renglones = lectura?.renglones ?? [];
  const textoYaUsado = lectura ? textoDeLoYaUsado(lectura.ya_usado ?? [], requerimiento.nro_ri) : null;
  const sugerido = lectura ? sugerirRenglon(requerimiento.descripcion, renglones) : null;

  const positivo = (texto: string): number | null => {
    const l = leerCampo(texto);
    return l.estado === "numero" && l.valor > 0 ? l.valor : null;
  };

  /** El precio que va a viajar, o null si el renglón no se puede guardar así. */
  function precioDe(i: number): number | null {
    const r = renglones[i];
    // Un renglón dudoso necesita que alguien haya tocado el precio.
    if (r.dudoso && !corregidos.has(i)) return null;
    return positivo(precios[i] ?? "");
  }

  /**
   * La cantidad que va a viajar. En un renglón dudoso se puede corregir pero
   * **no se exige**: un presupuesto puede cotizar sólo el precio unitario, y
   * pedir un número que el papel no dice sería inventarlo. Vacía viaja null.
   */
  function cantidadDe(i: number): number | null {
    const r = renglones[i];
    if (!r.dudoso) return r.cantidad;
    return positivo(cantidades[i] ?? "");
  }

  /** Vacía está bien; escrita, tiene que ser un número (si no, no se adivina). */
  const cantidadOk = (i: number) =>
    !renglones[i].dudoso || (cantidades[i] ?? "").trim() === "" || cantidadDe(i) !== null;

  /** El IVA y el descuento que van a viajar, como fracción. `null` si lo tipeado no es un número. */
  const ivaDe = (i: number) => porcentajeTipeado(ivas[i] ?? "");
  const descuentoDe = (i: number) => porcentajeTipeado(descuentos[i] ?? "");
  /** Vacíos están bien —valen 0—; escritos, tienen que ser un número. */
  const porcentajesOk = (i: number) => ivaDe(i) !== null && descuentoDe(i) !== null;

  /** La moneda con la que va a viajar el renglón, o `null` si todavía no se sabe cuál es. */
  function monedaDe(i: number): string | null {
    const delPapel = monedaDelPapel(renglones[i]);
    if (seReconoce(delPapel)) return delPapel;
    return monedaElegida === "" ? null : monedaElegida;
  }

  /** Las que trajo el papel y el sistema no reconoce, para nombrarlas tal cual. */
  const monedasSinReconocer = [
    ...new Set(renglones.map(monedaDelPapel).filter((m) => !seReconoce(m))),
  ];

  const sePuedeTildar = (i: number) =>
    !guardados.has(i) && precioDe(i) !== null && cantidadOk(i) && porcentajesOk(i)
    && monedaDe(i) !== null;
  const aGuardar = [...tildados].filter((i) => sePuedeTildar(i)).sort((a, b) => a - b);

  const monedasAGuardar = [...new Set(aGuardar.map((i) => monedaDe(i)))]
    .filter((m): m is string => m !== null && m !== "ARS");

  async function leer(cuerpo: { archivo?: File; texto?: string }) {
    setFase("leyendo");
    setError("");
    const inicio = Date.now();
    try {
      const url = `/api/compras/requerimientos/${requerimiento.id}/presupuestos/leer`;
      const res = cuerpo.archivo
        ? await fetch(url, { method: "POST", body: (() => { const f = new FormData(); f.append("archivo", cuerpo.archivo!); return f; })() })
        : await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ texto: cuerpo.texto }),
          });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "No se pudo leer el presupuesto.");
        setFase("inicio");
        return;
      }
      const leida = body as Respuesta;
      setLectura(leida);
      setNombreDelArchivo(cuerpo.archivo?.name ?? "Texto pegado");
      setSegundos(Math.max(1, Math.round((Date.now() - inicio) / 1000)));
      setProveedorId(leida.proveedor_sugerido ?? "");
      // La moneda de un archivo no vale para el siguiente.
      setMonedaElegida("");
      setTildados(new Set());
      setCorregidos(new Set());
      // En un dudoso la cantidad se ve y se puede corregir, pero no se exige:
      // un renglón puede legítimamente no traerla, y lo que nadie sabe queda null.
      setCantidades(Object.fromEntries(leida.renglones.map((r, i) => [i, comoSeEscribe(r.cantidad)])));
      // Un porcentaje que no se pudo leer llega en null y el campo arranca
      // vacío, igual que el precio de un dudoso: un «0 %» que nadie leyó se
      // ve exactamente igual que uno que el papel dice.
      setIvas(Object.fromEntries(leida.renglones.map((r, i) => [i, comoPorcentaje(r.iva)])));
      setDescuentos(Object.fromEntries(leida.renglones.map((r, i) => [i, comoPorcentaje(r.descuento)])));
      setGuardados(new Set());
      setAvisos([]);
      // El precio arranca con lo que se leyó, salvo en lo dudoso: ahí el número
      // leído es una conjetura y el campo parte vacío para que lo escriba una
      // persona mirando el papel.
      setPrecios(
        Object.fromEntries(
          leida.renglones.map((r, i) => [i, r.dudoso ? "" : comoSeEscribe(r.precio_unitario)])
        )
      );
      setFase("lista");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el presupuesto.");
      setFase("inicio");
    }
  }

  function volverAEmpezar() {
    setLectura(null);
    setError("");
    setTexto("");
    setFase("inicio");
  }

  function tildar(i: number) {
    setTildados((previos) => {
      const siguientes = new Set(previos);
      if (siguientes.has(i)) siguientes.delete(i);
      else siguientes.add(i);
      return siguientes;
    });
  }

  /** Si el renglón deja de poder tildarse, se saca su casilla: arreglarlo después no la vuelve a marcar sola. */
  function soltarSiNoSePuede(i: number, sePuede: boolean) {
    if (sePuede) return;
    setTildados((previos) => {
      if (!previos.has(i)) return previos;
      const siguientes = new Set(previos);
      siguientes.delete(i);
      return siguientes;
    });
  }

  function corregirPrecio(i: number, valor: string) {
    setPrecios((p) => ({ ...p, [i]: valor }));
    setCorregidos((c) => new Set(c).add(i));
    soltarSiNoSePuede(i, positivo(valor) !== null && cantidadOk(i) && porcentajesOk(i));
  }

  function corregirCantidad(i: number, valor: string) {
    setCantidades((c) => ({ ...c, [i]: valor }));
    soltarSiNoSePuede(
      i,
      precioDe(i) !== null && (valor.trim() === "" || positivo(valor) !== null) && porcentajesOk(i)
    );
  }

  /**
   * La moneda del presupuesto, cuando el papel trajo una que no se reconoce.
   *
   * Es una sola para todos esos renglones porque la moneda es del presupuesto
   * entero, como en la carga a mano. Volver a «sin elegir» les quita la moneda
   * y por eso suelta sus casillas: la misma regla que un precio borrado.
   */
  function elegirMoneda(valor: string) {
    setMonedaElegida(valor);
    if (valor !== "") return;
    setTildados((previos) => {
      const siguientes = new Set(
        [...previos].filter((i) => seReconoce(monedaDelPapel(renglones[i])))
      );
      return siguientes.size === previos.size ? previos : siguientes;
    });
  }

  /**
   * El IVA y el descuento se corrigen igual que la cantidad: se ven, se pueden
   * escribir y **no se exigen** —vacío vale 0—, pero un texto que no es un
   * número suelta la casilla, porque la alternativa es guardar un porcentaje
   * inventado.
   */
  function corregirPorcentaje(cual: "iva" | "descuento", i: number, valor: string) {
    (cual === "iva" ? setIvas : setDescuentos)((p) => ({ ...p, [i]: valor }));
    const elOtro = cual === "iva" ? descuentoDe(i) : ivaDe(i);
    soltarSiNoSePuede(
      i,
      precioDe(i) !== null && cantidadOk(i) && porcentajeTipeado(valor) !== null && elOtro !== null
    );
  }

  async function guardar() {
    if (!proveedorId || aGuardar.length === 0) return;
    setGuardando(true);
    setError("");
    const hechos = new Set(guardados);
    const nuevosAvisos = [...avisos];
    // Lo que no entró, uno por renglón. **No se corta en el primero**: un
    // renglón que la ruta rechaza —una moneda que no existe, un número que no
    // es un número— dejaba sin intentar a todos los que venían atrás, y la
    // pantalla no decía cuáles eran. Lo que no se puede es reintentar los que
    // sí entraron, y para eso están `hechos`.
    const fallos: string[] = [];
    // De a uno y en orden: cada alta escribe una fila en la planilla y calcula
    // «la primera libre», así que en paralelo se pisarían.
    for (const i of aGuardar) {
      const r = renglones[i];
      const res = await fetch(`/api/compras/requerimientos/${requerimiento.id}/cotizaciones`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proveedor_id: proveedorId,
          marca: r.marca,
          cantidad: cantidadDe(i),
          precio_unitario: precioDe(i),
          descuento: descuentoDe(i),
          iva: ivaDe(i),
          moneda: monedaDe(i),
          archivo_id: lectura?.archivo_id,
        }),
      }).catch(() => null);
      const body = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok) {
        fallos.push(`«${r.descripcion}»: ${body.error ?? "no hubo respuesta del servidor"}`);
        continue;
      }
      hechos.add(i);
      if (body.aviso_drive) nuevosAvisos.push(body.aviso_drive);
      if (body.aviso_sheets) nuevosAvisos.push(body.aviso_sheets);
    }
    setGuardando(false);
    setGuardados(hechos);
    setAvisos(nuevosAvisos);

    if (fallos.length > 0) {
      // Los que ya entraron quedan marcados y bloqueados: la ruta no es
      // idempotente, y volver a apretar el botón los duplicaría. Los que
      // fallaron siguen tildados y se pueden reintentar.
      const cuantos = hechos.size - guardados.size;
      setError(
        `No se ${fallos.length === 1 ? "guardó 1 renglón" : `guardaron ${fallos.length} renglones`}: ` +
        fallos.join(" · ") + ". " +
        (cuantos > 0
          ? (cuantos === 1 ? "El otro sí quedó guardado; " : `Los otros ${cuantos} sí quedaron guardados; `)
          : "") +
        "corregí y volvé a guardar los que faltan."
      );
      return;
    }
    const cuantos = hechos.size;
    onListo(
      [`Se guardó ${cuantos === 1 ? "1 presupuesto" : `${cuantos} presupuestos`} en el pedido ${requerimiento.nro_ri}.`, ...new Set(nuevosAvisos)].join(" · ")
    );
  }

  function cerrar() {
    if (guardados.size > 0) {
      onListo([`Se guardó ${guardados.size === 1 ? "1 presupuesto" : `${guardados.size} presupuestos`} en el pedido ${requerimiento.nro_ri}.`, ...new Set(avisos)].join(" · "));
    } else {
      onCancelar();
    }
  }

  const encabezado = (
    <div>
      <h3 className="text-sm font-semibold text-slate-800">Cargar presupuesto al pedido {requerimiento.nro_ri}</h3>
      <p className="text-sm text-slate-600">
        «{requerimiento.descripcion}»{requerimiento.cantidad !== null && ` · cantidad ${requerimiento.cantidad}`}
      </p>
    </div>
  );

  // ── 1. Soltar el archivo o pegar el texto ───────────────────
  if (fase === "inicio" || fase === "leyendo") {
    const leyendo = fase === "leyendo";
    return (
      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        {encabezado}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}

        {leyendo ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-600">
            Leyendo el presupuesto… puede tardar un minuto si tiene varias páginas.
          </div>
        ) : (
          <>
            <div
              onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastrando(false);
                const archivo = e.dataTransfer.files?.[0];
                if (archivo) void leer({ archivo });
              }}
              className={`rounded-lg border border-dashed px-4 py-8 text-center text-sm ${
                arrastrando ? "border-emerald-400 bg-emerald-50" : "border-slate-300 bg-white"
              }`}
            >
              <p className="text-slate-600">Soltá acá el PDF o la foto que mandó el proveedor</p>
              <button type="button" className="btn-secondary mt-3" onClick={() => entrada.current?.click()}>
                Elegir un archivo
              </button>
              <input
                ref={entrada}
                type="file"
                accept="application/pdf,image/*,text/plain"
                className="hidden"
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  e.target.value = "";
                  if (archivo) void leer({ archivo });
                }}
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
                O pegá el texto (por ejemplo, de WhatsApp)
              </label>
              <textarea
                className="input min-h-24"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Pegá acá lo que escribió el proveedor"
              />
            </div>
          </>
        )}

        <div className="flex flex-wrap gap-2">
          {!leyendo && (
            <button
              type="button"
              className="btn-primary"
              disabled={texto.trim() === ""}
              onClick={() => void leer({ texto })}
            >
              Leer el texto
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onCancelar} disabled={leyendo}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  // ── Lista para tildar ───────────────────────────────────────
  const sinRenglones = renglones.length === 0;
  const etiquetaDeMonedas = monedasAGuardar.length > 0 ? ` (en ${monedasAGuardar.join(" y ")})` : "";
  const textoDelBoton = guardando
    ? "Guardando…"
    : aGuardar.length === 0
      ? "Guardar en el pedido " + requerimiento.nro_ri
      : `Guardar ${aGuardar.length === 1 ? "1 presupuesto" : `${aGuardar.length} presupuestos`} en el pedido ${requerimiento.nro_ri}${etiquetaDeMonedas}`;

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      {encabezado}

      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-800">{nombreDelArchivo}</p>
          <p className="text-xs text-slate-500">
            leído en {segundos} s · {renglones.length === 1 ? "1 renglón encontrado" : `${renglones.length} renglones encontrados`}
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={volverAEmpezar} disabled={guardando}>
          Cambiar archivo
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}

      {textoYaUsado && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">{textoYaUsado}</p>
      )}

      {(lectura?.problemas?.length ?? 0) > 0 && (
        <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {(lectura?.problemas ?? []).map((p, k) => <li key={k}>{p}</li>)}
        </ul>
      )}

      {sinRenglones ? (
        <div className="space-y-2 text-sm text-slate-700">
          {/* Una lista vacía parecería que no hay nada que hacer; lo que pasó
              es que no se entendió el archivo, y eso se dice. */}
          <p>No se encontró ningún renglón en este archivo. Probá con otro, con una foto más nítida o pegando el texto.</p>
          <button type="button" className="btn-primary" onClick={volverAEmpezar}>Probar con otro archivo</button>
        </div>
      ) : (
        <>
          <div className="flex items-end gap-1.5">
            <div className="min-w-0 flex-1">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Proveedor
              </label>
              <SelectorProveedor proveedores={lista} valor={proveedorId} onCambio={setProveedorId} />
            </div>
            <button
              type="button"
              onClick={() => setAbrirAlta(true)}
              className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Nuevo
            </button>
          </div>
          {lectura?.proveedor_sugerido && proveedorId === lectura.proveedor_sugerido && (
            <p className="text-xs text-slate-500">Es el que dice el papel; cambialo si no es.</p>
          )}

          {/* Una moneda que el sistema no reconoce se resuelve ACÁ y no en el
              servidor: si llega al insert, Postgres la rechaza con un
              «violates check constraint» en inglés. Es una sola para todos
              esos renglones porque la moneda es del presupuesto entero, igual
              que en la carga a mano. */}
          {monedasSinReconocer.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
              <label
                htmlFor="moneda-del-presupuesto"
                className="block text-xs font-semibold uppercase tracking-wide text-amber-900"
              >
                ¿En qué moneda está este presupuesto?
              </label>
              <p className="text-xs text-amber-800">
                El papel dice «{monedasSinReconocer.join("», «")}» y el sistema guarda pesos o
                dólares. Elegilo vos: equivocar la moneda cambia el total por un orden de
                magnitud, así que no se adivina. Mientras no la elijas, esos renglones no se
                pueden tildar.
              </p>
              <Select
                id="moneda-del-presupuesto"
                className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
                value={monedaElegida}
                onChange={(e) => elegirMoneda(e.target.value)}
              >
                <option value="">Elegí la moneda</option>
                <option value="ARS">ARS · pesos</option>
                <option value="USD">USD · dólares</option>
              </Select>
            </div>
          )}

          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            ¿Cuál de estos es el de este pedido?
          </p>

          <ul className="space-y-2">
            {renglones.map((r, i) => {
              const guardado = guardados.has(i);
              const puede = sePuedeTildar(i);
              const marcado = tildados.has(i) && puede;
              const esElSugerido = sugerido === i;
              const sinLeer = r.dudoso && !corregidos.has(i);
              // `moneda` en null es «el papel trajo una que no se reconoce y
              // nadie eligió todavía»: se muestra la del papel con un signo de
              // pregunta, y el renglón no se puede tildar.
              const moneda = monedaDe(i);
              const monedaCruda = monedaDelPapel(r);
              // En gris, no deshabilitado: el mismo artículo puede cotizarse para
              // dos pedidos y decidirlo es de la persona.
              const yaTomado = !guardado && renglonYaTomado(r, lectura?.ya_tomados ?? []);
              return (
                <li
                  key={i}
                  className="rounded-lg border px-3 py-2.5"
                  style={{
                    opacity: yaTomado ? 0.6 : 1,
                    borderColor: r.dudoso ? "#fcd34d" : esElSugerido ? "#86efac" : "#e2e8f0",
                    background: guardado ? "#f1f5f9" : r.dudoso ? "#fffbeb" : esElSugerido ? "#f0fdf4" : "#ffffff",
                  }}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0"
                      checked={marcado || guardado}
                      disabled={!puede || guardando}
                      onChange={() => tildar(i)}
                      aria-label={`Tomar «${r.descripcion}» para el pedido ${requerimiento.nro_ri}`}
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{r.descripcion}</p>
                        {r.marca && <p className="text-xs text-slate-500">{r.marca}</p>}
                        {esElSugerido && !guardado && (
                          <p className="text-xs" style={{ color: "#15803d" }}>se parece a lo que pide este pedido</p>
                        )}
                        {guardado && <p className="text-xs text-slate-500">guardado en este pedido</p>}
                        {yaTomado && <p className="text-xs text-slate-500">ya tomado de este archivo en un pedido</p>}
                        {!guardado && !marcado && !r.dudoso && !esElSugerido && (
                          <p className="text-xs text-slate-400">Si no es de este pedido, dejalo sin tildar: no se guarda.</p>
                        )}
                        {r.dudoso && !guardado && (
                          <p className="text-xs" style={{ color: "#b45309" }}>
                            No se entendió
                            {r.loQueDecia.length > 0 && <> — el papel dice: «{r.loQueDecia.join(" · ")}»</>}.
                            {sinLeer && " Escribí el precio para poder tildarlo."}
                          </p>
                        )}
                        {moneda === null && !guardado && (
                          <p className="text-xs" style={{ color: "#b91c1c" }}>
                            El papel dice «{monedaCruda}», que no es una moneda del sistema. Elegí
                            arriba en cuál está para poder tildarlo.
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        <div>
                          <p className="text-xs text-slate-500">Cantidad</p>
                          {r.dudoso ? (
                            <input
                              className="input"
                              inputMode="decimal"
                              value={cantidades[i] ?? ""}
                              disabled={guardado || guardando}
                              onChange={(e) => corregirCantidad(i, e.target.value)}
                              placeholder="revisar"
                              aria-label={`Cantidad de «${r.descripcion}»`}
                            />
                          ) : (
                            <p className="text-sm text-slate-800">{r.cantidad ?? "—"}</p>
                          )}
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                          <p className="text-xs text-slate-500">
                            Precio unitario ({moneda ?? `${monedaCruda}?`})
                          </p>
                          <div className="flex items-center gap-2">
                            <div className="w-36">
                              <input
                                className="input"
                                inputMode="decimal"
                                value={precios[i] ?? ""}
                                disabled={guardado || guardando}
                                onChange={(e) => corregirPrecio(i, e.target.value)}
                                placeholder="revisar"
                                aria-label={`Precio de «${r.descripcion}»`}
                              />
                            </div>
                            {moneda === null ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-xs font-semibold"
                                style={{ background: "#fee2e2", color: "#b91c1c" }}
                              >
                                {monedaCruda}?
                              </span>
                            ) : moneda !== "ARS" ? (
                              <span
                                className="rounded px-1.5 py-0.5 text-xs font-semibold"
                                style={{ background: "#fef3c7", color: "#92400e" }}
                              >
                                {moneda}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        {/* El IVA y el descuento se escriben como porcentaje y
                            se guardan como fracción. Son campos y no texto
                            porque un IVA que el modelo no pudo leer entraba
                            como 0 y no había dónde arreglarlo: en una
                            comparativa donde gana el más barato, eso le hace
                            ganar a ese renglón por un 21%. */}
                        <div>
                          <p className="text-xs text-slate-500">IVA %</p>
                          <input
                            className="input"
                            inputMode="decimal"
                            value={ivas[i] ?? ""}
                            disabled={guardado || guardando}
                            onChange={(e) => corregirPorcentaje("iva", i, e.target.value)}
                            placeholder="21"
                            aria-label={`IVA de «${r.descripcion}», en porcentaje`}
                          />
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Descuento %</p>
                          <input
                            className="input"
                            inputMode="decimal"
                            value={descuentos[i] ?? ""}
                            disabled={guardado || guardando}
                            onChange={(e) => corregirPorcentaje("descuento", i, e.target.value)}
                            placeholder="0"
                            aria-label={`Descuento de «${r.descripcion}», en porcentaje`}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
            Los renglones que dejás sin tildar <strong>no se guardan en ningún lado</strong>. Cuando abras
            el pedido que les corresponde, subí este mismo archivo y tildá el que va ahí.
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={guardando || aGuardar.length === 0 || !proveedorId}
              onClick={() => void guardar()}
            >
              {textoDelBoton}
            </button>
            <button type="button" className="btn-secondary" onClick={cerrar} disabled={guardando}>
              {guardados.size > 0 ? "Cerrar" : "Cancelar"}
            </button>
          </div>
          {aGuardar.length > 0 && !proveedorId && (
            <p className="text-xs" style={{ color: "#b45309" }}>Elegí el proveedor para poder guardar.</p>
          )}
        </>
      )}

      {abrirAlta && (
        <NuevoProveedorModal
          requerimientoId={requerimiento.id}
          empresas={empresas}
          empresaDelPedido={empresaDelPedido}
          pedidoPagaAmbas={pedidoPagaAmbas}
          onCerrar={() => setAbrirAlta(false)}
          onUsarExistente={(id) => { setProveedorId(id); setAbrirAlta(false); }}
          onCreado={(proveedor) => {
            setNuevos((previos) => [...previos, proveedor]);
            setProveedorId(proveedor.id);
            setAbrirAlta(false);
          }}
        />
      )}
    </div>
  );
}
