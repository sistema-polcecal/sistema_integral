"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { comoLeLlego, ETIQUETA_CUMPLIO } from "@/lib/compras/seguimiento";
import { fecha, ordenarRequerimientos } from "@/lib/compras/constants";
import FormularioRecepcion from "./FormularioRecepcion";
import { comoSeLlamaElProveedor } from "@/lib/compras/comoSeLlamaElProveedor";
import type { Cumplio, EstadoCompra, Prioridad } from "@/lib/compras/types";
import Select from "@/components/Select";
import InfoTip from "@/components/InfoTip";

const SIN_FILTRO = "TODAS";

/** Cuántas tarjetas se dibujan antes de pedir «ver más». */
const DE_A = 50;

/**
 * Lo que esta pantalla necesita de un pedido, y nada más.
 *
 * Es un subconjunto de `RequerimientoConRelaciones` escrito a mano, en lugar
 * de ese tipo entero, porque el tipo entero obligaba al `select("*")` que le
 * mandaba 4,6 MB al navegador. Lo que lo mantiene honesto es que `page.tsx`
 * nombra exactamente estas columnas: si alguien agrega un campo acá sin
 * agregarlo allá, llega `undefined` y `tsc` no lo ve —es el único contrato
 * de este archivo que no comprueba nada—.
 */
export interface FilaDeSeguimiento {
  id: string;
  nro_ri: number;
  descripcion: string;
  estado_compra: EstadoCompra;
  fecha_pedido: string | null;
  fecha_estimada_recepcion: string | null;
  fecha_estimada_omitida_motivo: string | null;
  fecha_recepcion: string | null;
  cantidad: number | null;
  cantidad_comprada: number | null;
  cantidad_recibida: number | null;
  cumplio_compras: Cumplio | null;
  cumplio_proveedor: Cumplio | null;
  observaciones_compra: string | null;
  // Los tres de abajo no se muestran: los pide `ordenarRequerimientos()`, que
  // es genérico sobre `Ordenable`. Se ordena con él y no a mano para que «por
  // número» quiera decir lo mismo acá y en el tablero.
  prioridad: Prioridad | null;
  fecha: string;
  updated_at: string;
  se_aplico: "SI" | "NO" | null;
  fecha_aplicacion: string | null;
  // El tipo inferido del embed es un arreglo aunque llegue un objeto.
  compras_areas: { nombre: string } | { nombre: string }[] | null;
  compras_requerimiento_proveedores:
    | { proveedores: { nombre: string | null } | { nombre: string | null }[] | null }[]
    | null;
}

/**
 * Cómo se nombra al proveedor de un pedido.
 *
 * Mira la tabla hija y NO `proveedor_id`, porque desde el 21/12/2026 esa
 * columna es un reflejo que vale null cuando se le compró a varios: leerla
 * sola decía «Sin proveedor» sobre 22 pedidos que sí lo tienen, y el filtro de
 * proveedor no podía alcanzarlos. Es el mismo criterio que el listado de
 * requerimientos.
 */
/** El área, sorteando que el embed se infiera como arreglo. */
function nombreDelArea(r: FilaDeSeguimiento): string {
  const a = r.compras_areas;
  if (!a) return "";
  return (Array.isArray(a) ? a[0]?.nombre : a.nombre) ?? "";
}

function nombreDelProveedor(r: FilaDeSeguimiento): string {
  return comoSeLlamaElProveedor(
    (r.compras_requerimiento_proveedores ?? []).map((h) => {
      const prov = h.proveedores;
      if (!prov) return null;
      return Array.isArray(prov) ? prov[0]?.nombre : prov.nombre;
    })
  );
}

/**
 * Cómo se ordena la lista.
 *
 * `PEDIDO_RECIENTE` es lo que la pantalla hizo siempre, y **no ordena nada**:
 * respeta el orden en que `page.tsx` trajo las filas (`fecha_pedido` desc,
 * nulos al final). Reordenar acá para dejar lo mismo sería escribir dos veces
 * el mismo criterio, y el día que uno de los dos cambie van a decir cosas
 * distintas.
 *
 * `NUMERO` delega en `ordenarRequerimientos()`, el mismo ayudante que ordena
 * las columnas del tablero: así "por número" quiere decir lo mismo en las dos
 * pantallas —del más nuevo al más viejo— y ya tiene sus tests.
 */
type Orden = "PEDIDO_RECIENTE" | "NUMERO";

/**
 * Seguimiento de la compra: qué está esperando llegar y qué ya llegó.
 *
 * La maqueta sale de `para-aprobar/BandejaClient.tsx`, la pantalla más
 * parecida: mismas tarjetas, mismos colores, mismo criterio de "abrir para
 * decidir". El juicio (`Cumplió Compras?` / `Cumplió PROV?`) lo carga la
 * persona; lo que hace `comoLeLlego()` es poner el dato duro al lado para que
 * decida mirándolo, no calcularlo por ella.
 */
export default function SeguimientoClient({
  requerimientos,
}: {
  requerimientos: FilaDeSeguimiento[];
}) {
  const router = useRouter();
  const [solapa, setSolapa] = useState<"PEDIDO" | "RECIBIDO">("PEDIDO");
  const [busqueda, setBusqueda] = useState("");
  const [area, setArea] = useState(SIN_FILTRO);
  const [proveedor, setProveedor] = useState(SIN_FILTRO);
  const [orden, setOrden] = useState<Orden>("PEDIDO_RECIENTE");
  const [abierto, setAbierto] = useState<string | null>(null);
  /*
   * Cuántas tarjetas se dibujan. Sin esto «Recibidos» montaba 1.819 de una, y
   * cada tecla del buscador las volvía a dibujar todas: el filtro parecía no
   * responder cuando en realidad estaba trabajando.
   *
   * Se reinicia al cambiar de solapa o de filtro, porque «ver más» 40 veces en
   * Recibidos y después cambiar a Esperando dejaría un tope sin sentido.
   */
  const [tope, setTope] = useState(DE_A);
  // Vive acá y no en el formulario: cerrar la tarjeta desmonta el formulario,
  // y con el aviso adentro se perdía antes de que alguien lo leyera. Acá
  // arriba sobrevive al cierre, igual que en `BandejaClient.tsx`.
  const [aviso, setAviso] = useState<string | null>(null);

  const areas = useMemo(
    () => [...new Set(requerimientos.map(nombreDelArea).filter(Boolean))].sort(),
    [requerimientos]
  );
  const proveedores = useMemo(
    () => [...new Set(requerimientos.map(nombreDelProveedor).filter(Boolean))].sort(),
    [requerimientos]
  );

  const filtrados = requerimientos.filter((r) => {
    if (area !== SIN_FILTRO && nombreDelArea(r) !== area) return false;
    if (proveedor !== SIN_FILTRO && nombreDelProveedor(r) !== proveedor) return false;

    const texto = busqueda.trim().toLowerCase();
    if (texto) {
      const enNumero = String(r.nro_ri).includes(texto);
      const enDescripcion = r.descripcion?.toLowerCase().includes(texto);
      const enProveedor = nombreDelProveedor(r).toLowerCase().includes(texto);
      if (!enNumero && !enDescripcion && !enProveedor) return false;
    }
    return true;
  });

  const esperando = filtrados.filter((r) => r.estado_compra === "PEDIDO");
  const recibidos = filtrados.filter((r) => r.estado_compra === "RECIBIDO");
  const enLaSolapa = solapa === "PEDIDO" ? esperando : recibidos;
  const ordenados =
    orden === "NUMERO" ? ordenarRequerimientos(enLaSolapa, "numero") : enLaSolapa;
  const visibles = ordenados.slice(0, tope);
  const faltan = ordenados.length - visibles.length;

  /** Cualquier cambio que altere la lista vuelve el tope al principio. */
  function cambiar<T>(set: (v: T) => void) {
    return (v: T) => { set(v); setTope(DE_A); };
  }

  function guardado(avisoSheets: string | null) {
    setAbierto(null);
    setAviso(avisoSheets);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-baseline gap-2">
          <h1 className="text-xl font-bold text-slate-900">Seguimiento de la compra</h1>
          <InfoTip text="«Cumplió Compras» y «Cumplió el proveedor» los carga una persona: no hay ninguna regla que los calcule, y medido sobre el histórico muchos «Sí» habían llegado tarde. Al lado, el sistema muestra el dato duro —cuántos días de demora y cuánto llegó— para que decidas mirándolo. La demora sólo aparece si el pedido tiene fecha estimada y fecha de recepción." />
        </div>
        <p className="text-sm text-slate-500">
          Lo que ya se compró y espera llegar, y lo que ya llegó.
        </p>
      </div>

      {aviso && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{aviso}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-2">
          <button
            onClick={() => cambiar(setSolapa)("PEDIDO")}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
              solapa === "PEDIDO"
                ? "bg-[var(--primary)] text-white"
                : "border border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            Esperando ({esperando.length})
          </button>
          <button
            onClick={() => cambiar(setSolapa)("RECIBIDO")}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
              solapa === "RECIBIDO"
                ? "bg-[var(--primary)] text-white"
                : "border border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            Recibidos ({recibidos.length})
          </button>
        </nav>

        <div className="flex flex-wrap gap-2">
          <input
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            placeholder="Buscar texto o N° de RI…"
            value={busqueda}
            onChange={(e) => cambiar(setBusqueda)(e.target.value)}
          />
          <Select
            aria-label="Filtrar por área"
            value={area}
            onChange={(e) => cambiar(setArea)(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value={SIN_FILTRO}>Todas las áreas</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </Select>
          <Select
            aria-label="Filtrar por proveedor"
            value={proveedor}
            onChange={(e) => cambiar(setProveedor)(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value={SIN_FILTRO}>Todos los proveedores</option>
            {proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
          <Select
            aria-label="Ordenar"
            value={orden}
            onChange={(e) => cambiar(setOrden)(e.target.value as Orden)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="PEDIDO_RECIENTE">Pedido más reciente</option>
            <option value="NUMERO">N° de RI, del más nuevo al más viejo</option>
          </Select>
        </div>
      </div>

      <section className="space-y-3">
        {visibles.length === 0 ? (
          <p className="text-sm text-slate-400">
            {solapa === "PEDIDO" ? "No hay compras esperando llegar." : "No hay compras recibidas."}
          </p>
        ) : (
          visibles.map((r) => (
            <Fila
              key={r.id}
              r={r}
              abierto={abierto === r.id}
              onAbrir={() => setAbierto(abierto === r.id ? null : r.id)}
              onGuardar={guardado}
            />
          ))
        )}

        {/* El número va en el botón y no sólo en el contador de la solapa: sin
            decir cuántas faltan, una lista cortada en 50 se lee como la lista
            entera y el pedido que falta parece no existir. */}
        {faltan > 0 && (
          <div className="pt-1 text-center">
            <button
              onClick={() => setTope((t) => t + DE_A)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Ver {Math.min(faltan, DE_A)} más (quedan {faltan})
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function Fila({
  r, abierto, onAbrir, onGuardar,
}: {
  r: FilaDeSeguimiento;
  abierto: boolean;
  onAbrir: () => void;
  onGuardar: (avisoSheets: string | null) => void;
}) {
  const dato = comoLeLlego(r);

  return (
    <article className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-2 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/compras/requerimientos/${r.id}`}
              className="font-mono text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              RI {r.nro_ri}
            </Link>
            <span className="text-xs text-slate-500">
              {nombreDelArea(r) || "Sin área"} · {nombreDelProveedor(r) || "Sin proveedor"}
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-900">{r.descripcion}</p>
          <p className="mt-1 text-xs text-slate-500">
            Pedido el {fecha(r.fecha_pedido)}
            {dato.demora && ` · ${dato.demora}`}
            {dato.cantidad && ` · ${dato.cantidad}`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Cumplió Compras: {r.cumplio_compras ? ETIQUETA_CUMPLIO[r.cumplio_compras as Cumplio] : "—"}
            {" · "}
            Cumplió el proveedor: {r.cumplio_proveedor ? ETIQUETA_CUMPLIO[r.cumplio_proveedor as Cumplio] : "—"}
          </p>
        </div>

        <button
          onClick={onAbrir}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {abierto ? "Cerrar" : "Registrar recepción"}
        </button>
      </div>

      {abierto && (
        <div className="border-t border-slate-100 px-5 py-4">
          <FormularioRecepcion requerimiento={r} alGuardar={onGuardar} />
        </div>
      )}
    </article>
  );
}
