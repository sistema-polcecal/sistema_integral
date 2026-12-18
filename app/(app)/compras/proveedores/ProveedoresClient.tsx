"use client";

import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { moneda } from "@/lib/compras/constants";
import type { Proveedor } from "@/lib/compras/types";
import { sinEnlace, type EnlaceDeEmpresa } from "@/lib/compras/enlacesDeOdoo";
import Select from "@/components/Select";
import { Modal, PieDeModal } from "@/components/Modal";
import { EnlazarConOdoo, BotonDesenlazar } from "./EnlazarConOdoo";

type Estadistica = { pedidos: number; monto: number };

/** Lo que vale el desplegable de empresa cuando el proveedor es de las dos. */
const AMBAS = "ambas";

export default function ProveedoresClient({
  proveedores, estadisticas, empresas, canEdit, puedeFusionar, enlacesOdoo, puedeEnlazar,
}: {
  proveedores: Proveedor[];
  estadisticas: Record<string, Estadistica>;
  /** Las dos empresas del grupo, que en Odoo son dos perfiles separados. */
  empresas: { id: string; nombre: string; odoo_company_id: number | null }[];
  canEdit: boolean;
  /** Admin del núcleo: es el único que entra a fusionar duplicados. */
  puedeFusionar: boolean;
  /** proveedor_id → sus enlaces a Odoo, uno por empresa. Sin clave: sin enlace. */
  enlacesOdoo: Record<string, EnlaceDeEmpresa[]>;
  /** Quién puede enlazar: el mismo criterio que `puedeFusionar`. */
  puedeEnlazar: boolean;
}) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<"monto" | "nombre">("monto");
  /*
   * Filtrar por empresa. «sinDeclarar» es una opción de verdad y no un
   * descarte: son 393 de las 484 filas —las que nadie declaró—, y es la lista
   * que hay que mirar para completarlas.
   */
  const [empresa, setEmpresa] = useState("");
  // todos / enlazados / sin enlace a Odoo. «Sin enlace» es la lista de trabajo:
  // son los que no pueden recibir una orden de compra.
  const [enlace, setEnlace] = useState<"" | "enlazados" | "sinEnlace">("");
  // Qué proveedor tiene desplegados sus datos. Uno por vez: son ocho campos y
  // varios abiertos a la vez convierten la lista en una pared de texto.
  const [abierto, setAbierto] = useState<string | null>(null);
  const [editando, setEditando] = useState<Proveedor | null>(null);
  const [creando, setCreando] = useState(false);
  const [cruzando, setCruzando] = useState(false);
  const [enlazando, setEnlazando] = useState<Proveedor | null>(null);

  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const porTexto = q
      ? proveedores.filter(
          (p) =>
            p.nombre.toLowerCase().includes(q) ||
            (p.rubro ?? "").toLowerCase().includes(q) ||
            (p.contacto ?? "").toLowerCase().includes(q)
        )
      : proveedores;

    /*
     * Pedir una empresa trae también a los de las dos: si se busca «quién le
     * vende a POLYSAN», el que le vende a las dos le vende a POLYSAN. Lo que
     * no entra es el que no lo declaró, que tiene su propia opción.
     */
    const base =
      empresa === ""
        ? porTexto
        : empresa === "sinDeclarar"
          ? porTexto.filter((p) => !p.trabaja_con_ambas && !p.empresa_id)
          : porTexto.filter((p) => p.trabaja_con_ambas || p.empresa_id === empresa);

    const porEnlace =
      enlace === ""
        ? base
        : base.filter((p) => sinEnlace(enlacesOdoo[p.id]) === (enlace === "sinEnlace"));

    return [...porEnlace].sort((a, b) =>
      orden === "nombre"
        ? a.nombre.localeCompare(b.nombre, "es")
        : (estadisticas[b.id]?.monto ?? 0) - (estadisticas[a.id]?.monto ?? 0)
    );
  }, [proveedores, busqueda, empresa, enlace, enlacesOdoo, orden, estadisticas]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Proveedores</h1>
          <p className="text-sm text-slate-500">
            {proveedores.length} proveedores. El padrón lo comparten Compras y Mantenimiento.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {puedeFusionar && (
            <Link
              href="/compras/proveedores/duplicados"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cargados dos veces
            </Link>
          )}
          {puedeEnlazar && (
            <button
              onClick={() => setCruzando(true)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Buscar enlaces en Odoo
            </button>
          )}
          {canEdit && (
            <button
              onClick={() => setCreando(true)}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)]"
            >
              + Nuevo proveedor
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          className="w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm"
          placeholder="Buscar proveedor, rubro o contacto…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <Select
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          value={empresa}
          onChange={(e) => setEmpresa(e.target.value)}
          aria-label="Empresa"
        >
          <option value="">Las dos empresas</option>
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          <option value="sinDeclarar">Sin declarar</option>
        </Select>
        <Select
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          value={enlace}
          onChange={(e) => setEnlace(e.target.value as typeof enlace)}
          aria-label="Enlace a Odoo"
        >
          <option value="">Con y sin enlace a Odoo</option>
          <option value="enlazados">Enlazados con Odoo</option>
          <option value="sinEnlace">Sin enlace a Odoo</option>
        </Select>
        <Select
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          value={orden}
          onChange={(e) => setOrden(e.target.value as typeof orden)}
        >
          <option value="monto">Ordenar por monto comprado</option>
          <option value="nombre">Ordenar por nombre</option>
        </Select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">Proveedor</th>
                <th className="px-3 py-2 text-left">Rubro</th>
                <th className="px-3 py-2 text-left">Contacto</th>
                <th className="px-3 py-2 text-left">Teléfono</th>
                <th className="px-3 py-2 text-right">Pedidos</th>
                <th className="px-3 py-2 text-right">Monto</th>
                {canEdit && <th className="px-3 py-2"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="px-3 py-10 text-center text-slate-400">
                    Ningún proveedor coincide con la búsqueda.
                  </td>
                </tr>
              ) : (
                filas.map((p) => {
                  const stat = estadisticas[p.id];
                  const desplegado = abierto === p.id;
                  return (
                    <Fragment key={p.id}>
                    <tr
                      onClick={() => setAbierto(desplegado ? null : p.id)}
                      className={`cursor-pointer hover:bg-slate-50 ${p.activo ? "" : "opacity-50"} ${desplegado ? "bg-slate-50" : ""}`}
                    >
                      <td className="px-3 py-2 font-medium text-slate-900">
                        {p.nombre}
                        {p.es_contratista && (
                          <span className="ml-1.5 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                            contratista
                          </span>
                        )}
                        {/*
                          La empresa sólo se muestra cuando el proveedor es de
                          una sola: «las dos» es lo normal —91 de los 130
                          enlazados— y un cartelito en casi todas las filas no
                          informa nada. Y «no se sabe» tampoco se pinta: para
                          eso está el filtro «Sin declarar».
                        */}
                        {!p.trabaja_con_ambas && p.empresa_id && (
                          <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {empresas.find((e) => e.id === p.empresa_id)?.nombre ?? "otra empresa"}
                          </span>
                        )}
                        {/*
                          Enlazado dice con qué empresas. «Sin Odoo» va apagado y
                          sin alarma: son 203 de 333, y un rojo acá convertiría la
                          pantalla en una pared que deja de significar algo.
                        */}
                        {sinEnlace(enlacesOdoo[p.id]) ? (
                          <span className="ml-1.5 text-[11px] text-slate-400">sin Odoo</span>
                        ) : (
                          <span className="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Odoo · {enlacesOdoo[p.id].map((en) => en.nombre).join(" y ")}
                          </span>
                        )}
                        {!p.activo && <span className="ml-1.5 text-xs text-slate-400">(inactivo)</span>}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{p.rubro ?? "—"}</td>
                      <td className="px-3 py-2 text-slate-600">{p.contacto ?? "—"}</td>
                      <td className="px-3 py-2 text-slate-600">{p.telefono ?? "—"}</td>
                      <td className="px-3 py-2 text-right text-slate-600">{stat?.pedidos ?? 0}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700">
                        {stat ? moneda(stat.monto) : "—"}
                      </td>
                      {canEdit && (
                        <td className="px-3 py-2">
                          <button
                            // Sin esto, tocar Editar también despliega la fila.
                            onClick={(e) => { e.stopPropagation(); setEditando(p); }}
                            className="text-xs text-slate-500 hover:text-slate-900"
                          >
                            Editar
                          </button>
                        </td>
                      )}
                    </tr>

                    {desplegado && (
                      <tr className="bg-slate-50">
                        <td colSpan={canEdit ? 7 : 6} className="px-3 pb-3">
                          <DatosDelProveedor p={p} enlaces={enlacesOdoo[p.id] ?? []} />
                          {puedeEnlazar && (
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                              <button
                                type="button"
                                onClick={() => setEnlazando(p)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Enlazar con Odoo
                              </button>
                              {(enlacesOdoo[p.id] ?? []).map((en) => (
                                <span key={en.empresaId} className="text-xs text-slate-600">
                                  {en.nombre}
                                  <BotonDesenlazar proveedorId={p.id} enlace={en} onListo={() => router.refresh()} />
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {cruzando && (
        <ModalCruceConOdoo
          onClose={(guardo) => { setCruzando(false); if (guardo) router.refresh(); }}
        />
      )}

      {enlazando && (
        <EnlazarConOdoo
          proveedor={enlazando}
          empresas={empresas}
          enlaces={enlacesOdoo[enlazando.id] ?? []}
          onCerrar={(cambio) => { setEnlazando(null); if (cambio) router.refresh(); }}
        />
      )}

      {(editando || creando) && (
        <ModalProveedor
          proveedor={editando}
          empresas={empresas}
          onClose={() => { setEditando(null); setCreando(false); }}
          onSaved={() => { setEditando(null); setCreando(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

/**
 * Lo que hace falta para pagarle a un proveedor.
 *
 * Vive escondido detrás de un toque y no en la tabla porque son nueve campos
 * más: en la fila no entran, y en el 90% de las visitas a esta pantalla nadie
 * los está buscando. Cuando se los busca, se los busca de a uno.
 *
 * Los campos vacíos no se dibujan. Una grilla llena de guiones se lee como
 * "esto está roto"; que falte lo que falta se ve mejor por ausencia.
 */
function DatosDelProveedor({ p, enlaces }: { p: Proveedor; enlaces: EnlaceDeEmpresa[] }) {
  const campos: [string, string | null][] = [
    ["CUIT", p.cuit],
    ["Plazo de pago", p.plazo_pago_dias === null ? null : `${p.plazo_pago_dias} días`],
    ["Forma de pago", p.forma_pago],
    ["Condición", p.condicion_pago],
    ["CBU", p.cbu],
    ["Alias", p.alias_bancario],
    ["Teléfono alternativo", p.telefono_alt],
    ["Email", p.email],
    ["Dirección", p.direccion],
    ["Sitio web", p.sitio_web],
  ];
  const cargados = campos.filter(([, v]) => v !== null && v !== "");

  if (cargados.length === 0 && !p.notas && !p.comentario && enlaces.length === 0) {
    return (
      <p className="card bg-white px-3 py-2.5 text-xs text-slate-400">
        De este proveedor no hay más datos cargados. Los trae la base de datos de
        administración, y ahí todavía no figuran.
      </p>
    );
  }

  return (
    <div className="space-y-2 card bg-white px-3 py-2.5">
      <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
        {cargados.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">{etiqueta}</dt>
            <dd
              className={`text-slate-800 ${
                // El CBU y el CUIT se copian y se comparan dígito a dígito.
                etiqueta === "CBU" || etiqueta === "CUIT" ? "font-mono break-all" : "break-words"
              }`}
            >
              {valor}
            </dd>
          </div>
        ))}
      </dl>

      {enlaces.length > 0 && (
        <ul className="space-y-0.5 border-t border-slate-100 pt-2 text-xs text-slate-700">
          {enlaces.map((en) => (
            <li key={en.empresaId}>
              <span className="font-semibold">{en.nombre}</span>: partner de Odoo{" "}
              <span className="font-mono">{en.odooPartnerId}</span>
              {/*
                * No dice «enlazado con el CUIT X»: `proveedores_odoo.cuit` es el
                * `vat` que tenía el partner al enlazar, y un enlace hecho a mano
                * pudo hacerse con un CUIT que no coincidía —ése es justamente su
                * caso central—. Afirmar una coincidencia que no hubo es peor que
                * no decir nada.
                */}
              {en.cuit ? (
                <> · CUIT en Odoo al enlazar: <span className="font-mono">{en.cuit}</span></>
              ) : (
                <> · sin CUIT en Odoo al enlazar</>
              )}
            </li>
          ))}
        </ul>
      )}

      {(p.notas || p.comentario) && (
        <p className="border-t border-slate-100 pt-2 text-xs text-slate-500">
          {[p.notas, p.comentario].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}

function ModalProveedor({
  proveedor, empresas, onClose, onSaved,
}: {
  proveedor: Proveedor | null;
  empresas: { id: string; nombre: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    nombre: proveedor?.nombre ?? "",
    cuit: proveedor?.cuit ?? "",
    rubro: proveedor?.rubro ?? "",
    contacto: proveedor?.contacto ?? "",
    telefono: proveedor?.telefono ?? "",
    email: proveedor?.email ?? "",
    notas: proveedor?.notas ?? "",
    es_contratista: proveedor?.es_contratista ?? false,
    activo: proveedor?.activo ?? true,
  });

  /*
   * De qué empresa es. Vive aparte del resto del formulario porque son dos
   * columnas excluyentes —`empresa_id` y `trabaja_con_ambas`— que acá se
   * manejan como un solo desplegable de tres opciones, y el servidor las
   * vuelve a separar con `empresaParaGuardar()`.
   */
  const [empresa, setEmpresa] = useState(
    proveedor?.trabaja_con_ambas ? AMBAS : (proveedor?.empresa_id ?? "")
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError("");

    const res = await fetch(
      proveedor ? `/api/compras/proveedores/${proveedor.id}` : "/api/compras/proveedores",
      {
        method: proveedor ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          empresa_id: empresa === AMBAS || empresa === "" ? null : empresa,
          trabaja_con_ambas: empresa === AMBAS,
          nombre: form.nombre.trim(),
          cuit: form.cuit.trim() || null,
          rubro: form.rubro.trim() || null,
          contacto: form.contacto.trim() || null,
          telefono: form.telefono.trim() || null,
          email: form.email.trim() || null,
          notas: form.notas.trim() || null,
        }),
      }
    );

    setGuardando(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "No se pudo guardar el proveedor.");
      return;
    }
    onSaved();
  }

  return (
    // El fondo, la X y Escape salen conservando porque no hay nada que tirar:
    // este formulario no pasa por `useBorrador` y pierde lo cargado al salir,
    // como antes. Hoy los dos llaman a `onClose`.
    <Modal titulo={proveedor ? "Editar proveedor" : "Nuevo proveedor"} alSalir={onClose} ancho="ancho">
        <form onSubmit={enviar} className="space-y-4">
          <Campo label="Nombre" requerido>
            <input
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={form.nombre}
              onChange={(e) => set("nombre", e.target.value)}
              required
              autoFocus
            />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-2">
            {([
              ["cuit", "CUIT", ""],
              ["rubro", "Rubro", "Rodamientos, hierros…"],
              ["contacto", "Contacto", ""],
              ["telefono", "Teléfono", ""],
              ["email", "Email", ""],
            ] as const).map(([campo, label, ph]) => (
              <Campo key={campo} label={label}>
                <input
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  value={form[campo] as string}
                  onChange={(e) => set(campo, e.target.value)}
                  placeholder={ph}
                />
              </Campo>
            ))}
          </div>

          <Campo label="Empresa">
            <Select
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={empresa}
              onChange={(e) => setEmpresa(e.target.value)}
            >
              <option value="">No se sabe</option>
              <option value={AMBAS}>Las dos</option>
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </Select>
            <span className="mt-1 block text-xs text-slate-500">
              En Odoo hay un perfil por empresa: esto decide en cuál se busca y se crea
              el proveedor al generarle una orden de compra.
            </span>
          </Campo>

          <Campo label="Notas">
            <textarea
              rows={3}
              className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={form.notas}
              onChange={(e) => set("notas", e.target.value)}
            />
          </Campo>

          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.es_contratista}
                onChange={(e) => set("es_contratista", e.target.checked)} />
              Presta servicios (aparece como contratista en Mantenimiento)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.activo} onChange={(e) => set("activo", e.target.checked)} />
              Proveedor activo
            </label>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
          )}

          {/* Pegados al pie: «Cancelar» y
              «Guardar» siempre están a mano. */}
          <PieDeModal>
            <button type="button" onClick={onClose} disabled={guardando}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Cancelar
            </button>
            <button type="submit" disabled={guardando || !form.nombre.trim()}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50">
              {guardando ? "Guardando…" : "Guardar"}
            </button>
          </PieDeModal>
        </form>
    </Modal>
  );
}

type MotivosDeAfuera = Record<"sin cuit" | "cuit invalido" | "no esta en odoo", number>;

type Ensayo = {
  padrones: { sdg: number; odoo: number };
  resultado: {
    enlazarian: number;
    deEsos_enLasDosEmpresas: number;
    propuestos: number;
    enlacesQueSeEscribirian: number;
    quedarianAfuera: number;
    porMotivo: MotivosDeAfuera;
    cuitRepetidoEnSdG: number;
    respetadasAMano: number;
    chocaronConOtro: ChoqueConOtro[];
  };
};

type ChoqueConOtro = { proveedor: string; partnerId: number };

type Guardado = {
  guardadas: number;
  propuestos: number;
  proveedoresEnlazados: number;
  enLasDosEmpresas: number;
  sinEnlazar: number;
  compartidoPisado: number;
  respetadasAMano: number;
  chocaronConOtro: ChoqueConOtro[];
};

/** Los choques, con nombre: es justo lo que alguien querría revisar a mano. */
function ListaDeChoques({ choques }: { choques: ChoqueConOtro[] }) {
  if (!choques.length) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <p className="font-semibold">
        {choques.length} {choques.length === 1 ? "no se enlazó" : "no se enlazaron"} porque el partner de Odoo ya
        es de otro proveedor:
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {choques.map((c, i) => (
          <li key={`${c.proveedor}-${c.partnerId}-${i}`}>{c.proveedor} (partner {c.partnerId})</li>
        ))}
      </ul>
    </div>
  );
}

/** Cada motivo en las palabras de quien mira la lista, no las de la ruta. */
const MOTIVO_DE_AFUERA: [keyof MotivosDeAfuera, string][] = [
  ["sin cuit", "no tienen CUIT cargado"],
  ["cuit invalido", "tienen un CUIT que no es válido"],
  ["no esta en odoo", "tienen CUIT pero ese CUIT no está en Odoo"],
];

/**
 * El cruce masivo, en dos pasos: primero se mira y recién después se escribe.
 * Por eso son dos rutas y no una con un parámetro: un enlace equivocado le manda
 * una orden de compra a otro proveedor. Acá no hay lógica de emparejamiento —eso
 * vive en las rutas—, sólo se llama, se muestra y se refresca.
 *
 * Lo que conteste Odoo al fallar se muestra tal cual, sin traducir: un
 * diagnóstico que no se distingue de otro no es un diagnóstico.
 */
function ModalCruceConOdoo({ onClose }: { onClose: (guardo: boolean) => void }) {
  const [ensayo, setEnsayo] = useState<Ensayo | null>(null);
  const [guardado, setGuardado] = useState<Guardado | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");
  /*
   * Si se llegó a mandar el POST. El refresco al cerrar depende de esto y no de
   * que haya terminado bien: desde que sale, la lista puede estar vieja aunque
   * falle a mitad (hay lotes ya escritos) o se cierre antes de ver el resultado.
   * El ensayo no escribe, así que después de buscar solo no hay nada que refrescar.
   */
  const [intentoGuardar, setIntentoGuardar] = useState(false);

  async function llamar<T>(url: string, metodo: "GET" | "POST"): Promise<T | null> {
    setTrabajando(true);
    setError("");
    try {
      const res = await fetch(url, { method: metodo });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const parcial =
          typeof body.guardadasAntesDeFallar === "number" && body.guardadasAntesDeFallar > 0
            ? ` (antes de fallar ya se habían guardado ${body.guardadasAntesDeFallar} enlaces)`
            : "";
        setError((body.error ?? `Odoo no contestó (${res.status}).`) + parcial);
        return null;
      }
      return body as T;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo llamar al servidor.");
      return null;
    } finally {
      setTrabajando(false);
    }
  }

  async function buscar() {
    const r = await llamar<Ensayo>("/api/odoo/proveedores/preview", "GET");
    if (r) setEnsayo(r);
  }

  async function guardar() {
    setIntentoGuardar(true);
    const r = await llamar<Guardado>("/api/odoo/proveedores/enlazar", "POST");
    if (r) setGuardado(r);
  }

  const r = ensayo?.resultado;

  return (
    <Modal titulo="Enlazar proveedores con Odoo" alSalir={() => { if (!trabajando) onClose(intentoGuardar); }} ancho="ancho">
      <div className="space-y-4 text-sm text-slate-700">
        {guardado ? (
          <div className="space-y-2">
            <p className="font-semibold text-emerald-800">Enlaces guardados.</p>
            <ul className="space-y-1">
              <li>
                Se guardaron {guardado.guardadas} enlaces (un enlace es un proveedor con una empresa):
                {" "}{guardado.proveedoresEnlazados} proveedores, {guardado.enLasDosEmpresas} de ellos con las dos empresas.
              </li>
              {guardado.compartidoPisado > 0 && (
                <li>
                  En {guardado.compartidoPisado} casos Odoo tenía un partner compartido y
                  otro propio de la empresa: se guardó el propio.
                </li>
              )}
              {guardado.respetadasAMano > 0 && (
                <li>
                  {guardado.respetadasAMano} {guardado.respetadasAMano === 1 ? "enlace se respetó" : "enlaces se respetaron"}{" "}
                  porque los hizo una persona a mano: el cruce no los toca.
                </li>
              )}
            </ul>
            <p className="text-xs text-slate-500">
              Cuentan así: {guardado.propuestos} enlaces propuestos = {guardado.guardadas} guardados
              + {guardado.respetadasAMano} respetados + {guardado.chocaronConOtro.length} que chocaron.
            </p>
            <ListaDeChoques choques={guardado.chocaronConOtro} />
            <p className="text-xs text-slate-500">
              {guardado.sinEnlazar} proveedores siguen sin enlace: es lo esperado, muchos
              no tienen CUIT cargado y no hay con qué buscarlos.
            </p>
          </div>
        ) : r ? (
          <div className="space-y-3">
            <p>
              Esto es sólo un ensayo: todavía no se guardó nada. Se compararon{" "}
              {ensayo!.padrones.sdg} proveedores del SdG con {ensayo!.padrones.odoo} de Odoo, por CUIT.
            </p>
            <p>
              Se escribirían <strong>{r.enlacesQueSeEscribirian}</strong> enlaces (un enlace es un
              proveedor con una empresa): {r.enlazarian} proveedores, {r.deEsos_enLasDosEmpresas}{" "}
              de ellos con las dos empresas.
            </p>
            <p className="text-xs text-slate-500">
              {r.propuestos} enlaces propuestos = {r.enlacesQueSeEscribirian} a escribir
              + {r.respetadasAMano} respetados (los hizo una persona a mano) + {r.chocaronConOtro.length} que chocan.
            </p>
            <ListaDeChoques choques={r.chocaronConOtro} />
            <div>
              <p><strong>{r.quedarianAfuera}</strong> quedarían sin enlace:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600">
                {MOTIVO_DE_AFUERA.map(([clave, texto]) => (
                  <li key={clave}>{r.porMotivo[clave]} {texto}</li>
                ))}
              </ul>
            </div>
            {r.cuitRepetidoEnSdG > 0 && (
              <p className="text-xs text-slate-500">
                {r.cuitRepetidoEnSdG} CUIT figuran en más de un proveedor del SdG: esos proveedores no se enlazan.
              </p>
            )}
          </div>
        ) : (
          <p>
            Compara el CUIT de cada proveedor con los de Odoo y propone los enlaces. No
            guarda nada: primero se ve lo que haría.
          </p>
        )}

        {error && (
          <div className="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <PieDeModal>
          <button type="button" onClick={() => onClose(intentoGuardar)} disabled={trabajando}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            {guardado ? "Cerrar" : "Cancelar"}
          </button>
          {!guardado && !r && (
            <button type="button" onClick={buscar} disabled={trabajando}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50">
              {trabajando ? "Buscando…" : error ? "Reintentar" : "Buscar enlaces"}
            </button>
          )}
          {!guardado && r && (
            <button type="button" onClick={guardar} disabled={trabajando || r.enlacesQueSeEscribirian === 0}
              className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-dark)] disabled:opacity-50">
              {trabajando ? "Guardando…" : "Guardar los enlaces"}
            </button>
          )}
        </PieDeModal>
      </div>
    </Modal>
  );
}

function Campo({ label, requerido, children }: { label: string; requerido?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}{requerido && <span className="text-red-500"> *</span>}
      </span>
      {children}
    </label>
  );
}
