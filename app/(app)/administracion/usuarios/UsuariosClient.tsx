"use client";

import { useRef, useState } from "react";
import { useConfirm } from "@/components/ConfirmProvider";
import { MODULOS_ORDEN, SECCIONES } from "@/lib/core/access";
import type { Modulo } from "@/lib/core/types";
import Select from "@/components/Select";
import { Modal, PieDeModal } from "@/components/Modal";
import InfoTip from "@/components/InfoTip";

type Rol = "admin_sistema" | "encargado" | "operario";
type Nivel = "lectura" | "edicion" | "admin";

interface UsuarioModulo {
  id: string;
  modulo: Modulo;
  nivel: Nivel;
  /** null = el módulo entero. Si trae algo, el permiso es de lectura y sólo a esas secciones. */
  secciones: string[] | null;
}

/**
 * Lo que el modal edita por módulo. `secciones` viaja siempre, también cuando
 * nadie la tocó: la ruta reemplaza el set entero y un permiso limitado que se
 * reenvía sin ella vuelve al módulo entero sin que nada avise.
 */
interface GrantEnEdicion {
  nivel: Nivel | "";
  secciones: string[] | null;
}

/** «Stock», o la clave tal cual si el catálogo ya no la tiene. */
function etiquetaDeSeccion(modulo: Modulo, clave: string): string {
  return SECCIONES[modulo]?.find((s) => s.clave === clave)?.label ?? clave;
}

/** Las áreas de Compras del usuario, como las devuelve la relación. */
interface AreaDelUsuario { area_id: string }

interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  rol: Rol;
  activo: boolean;
  puede_usar_asistente: boolean;
  usuario_modulos: UsuarioModulo[];
  usuario_areas_compras: AreaDelUsuario[];
}

type Area = { id: string; nombre: string };

// De acá sale el desplegable de roles, así que lo que no esté acá no se puede
// asignar. `admin` salió el 10/09/2026 al unificarse con `encargado`.
const ROL_LABEL: Record<Rol, string> = {
  admin_sistema: "Admin sistema",
  encargado: "Encargado",
  operario: "Operario",
};

// Sale de MODULOS_ORDEN y no de una lista propia: cuando se sumó Compras, esta
// copia quedó desactualizada y no había forma de asignar el módulo a nadie.
const MODULOS = MODULOS_ORDEN;
const MODULO_LABEL: Record<Modulo, string> = {
  rrhh: "RRHH",
  remises: "Remises",
  mantenimiento: "Mantenimiento",
  compras: "Compras",
  inventario: "Inventario",
  produccion: "Producción",
  despacho: "Despacho",
  facturacion: "Facturación",
  cantera: "Cantera",
  calidad: "Calidad",
  taller_vial: "Taller Vial",
  trituracion: "Trituración",
  seguridad_higiene: "Seguridad e Higiene",
  ventas: "Ventas",
};
const NIVEL_LABEL: Record<Nivel, string> = { lectura: "Lectura", edicion: "Edición", admin: "Admin" };

export default function UsuariosClient({
  usuariosIniciales, areas, sinBuzonInicial, sinBuzonComprobadoInicial,
}: {
  usuariosIniciales: Usuario[];
  areas: Area[];
  /** La casilla que Google no reconoce, por id de usuario. */
  sinBuzonInicial: Record<string, string>;
  /** `false` = no se pudo leer la tabla. No es lo mismo que «no hay ninguna». */
  sinBuzonComprobadoInicial: boolean;
}) {
  const confirmar = useConfirm();
  const [usuarios, setUsuarios] = useState<Usuario[]>(usuariosIniciales);
  const [sinBuzon, setSinBuzon] = useState(sinBuzonInicial);
  const [sinBuzonComprobado, setSinBuzonComprobado] = useState(sinBuzonComprobadoInicial);
  const [modalNuevo, setModalNuevo] = useState(false);
  const [editando, setEditando] = useState<Usuario | null>(null);
  const [error, setError] = useState<string | null>(null);
  // El aviso vive acá y no en el modal porque el modal se cierra al guardar:
  // dibujarlo adentro es calcularlo para nadie.
  const [aviso, setAviso] = useState<string | null>(null);

  async function recargar() {
    const res = await fetch("/api/administracion/usuarios");
    if (!res.ok) return;
    const data = await res.json();
    setUsuarios(data.usuarios ?? []);
    setSinBuzon(data.sinBuzon ?? {});
    setSinBuzonComprobado(data.sinBuzonComprobado === true);
  }

  async function eliminar(u: Usuario) {
    const ok = await confirmar({
      title: "Eliminar usuario",
      message: `¿Eliminar a "${u.nombre} ${u.apellido}" (${u.email})? Esta acción no se puede deshacer.`,
      confirmText: "Eliminar",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/administracion/usuarios/${u.id}`, { method: "DELETE" });
    if (res.ok) {
      setError(null);
      recargar();
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "No se pudo eliminar el usuario");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Usuarios</h1>
        <button onClick={() => setModalNuevo(true)} className="btn-primary">
          Nuevo usuario
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {aviso && <p className="text-sm text-amber-700">{aviso}</p>}

      {/*
        Callar acá sería afirmar que todas las casillas están bien, que es la
        clase de silencio que este aviso vino a sacar. Pasa entre el deploy y
        la migración `20261204090526`, que la corre una persona a mano.
      */}
      {!sinBuzonComprobado && (
        <p className="text-sm text-amber-700">
          No se pudo comprobar qué casillas existen en el Workspace, así que esta lista no las marca.
        </p>
      )}

      <div className="card overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Email</th>
              <th>Nombre</th>
              <th>Rol</th>
              <th>Módulos</th>
              <th>Activo</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td>
                <td>{u.nombre} {u.apellido}</td>
                <td>{ROL_LABEL[u.rol]}</td>
                <td>
                  {u.usuario_modulos.length === 0 ? (
                    <span className="text-slate-400">—</span>
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      {u.usuario_modulos.map((m) => (
                        <span key={m.id} className="badge badge-mant">
                          {MODULO_LABEL[m.modulo]}: {NIVEL_LABEL[m.nivel]}
                          {m.secciones && m.secciones.length > 0 &&
                            ` (${m.secciones.map((s) => etiquetaDeSeccion(m.modulo, s)).join(", ")})`}
                        </span>
                      ))}
                    </span>
                  )}
                </td>
                <td>
                  {u.activo ? "Sí" : "No"}
                  {/*
                    `badge-rep` y no un borde al lado: `.badge` no declara
                    `border`, así que un `borderColor` suelto ahí no pintaría
                    nada y la marca quedaría invisible sin que nada avise.
                  */}
                  {sinBuzon[u.id] && (
                    <span
                      className="badge badge-rep ml-2"
                      title={
                        `Google no reconoce «${sinBuzon[u.id]}» como casilla del Workspace. ` +
                        "Mientras siga activo, el cron de la Agenda falla en cada corrida. " +
                        "El email no se edita: desactivalo y creá el usuario de nuevo con la casilla buena."
                      }
                    >
                      Sin casilla
                    </span>
                  )}
                </td>
                <td className="text-right whitespace-nowrap">
                  <button onClick={() => setEditando(u)} className="btn-ghost">Editar</button>
                  <button onClick={() => eliminar(u)} className="btn-ghost-danger">Eliminar</button>
                </td>
              </tr>
            ))}
            {usuarios.length === 0 && (
              <tr><td colSpan={6} className="py-6 text-center text-slate-400">Todavía no hay usuarios</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {modalNuevo && (
        <NuevoUsuarioModal
          onClose={() => setModalNuevo(false)}
          onSaved={() => { setModalNuevo(false); recargar(); }}
        />
      )}

      {editando && (
        <EditarUsuarioModal
          usuario={editando}
          areas={areas}
          onClose={() => setEditando(null)}
          onSaved={(avisoDelGuardado) => { setEditando(null); setAviso(avisoDelGuardado); recargar(); }}
        />
      )}
    </div>
  );
}

function NuevoUsuarioModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ email: "", nombre: "", apellido: "", rol: "operario" as Rol });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ link: string; aviso: string | null } | null>(null);
  const confirmar = useConfirm();
  const preguntando = useRef(false);

  // Fondo, X y Escape. No usa `tocado` del `Modal`: su cartel promete que lo
  // cargado se encuentra al volver a abrir, y un link de un solo uso no vuelve.
  async function salir() {
    // Mientras se crea no se sale: el usuario se crea igual, y el modal
    // desmontado nunca mostraría el link, que es la única forma de entrar si
    // el correo no salió.
    if (guardando) return;
    if (!resultado) { onClose(); return; }
    if (preguntando.current) return;
    preguntando.current = true;
    try {
      const salgo = await confirmar({
        title: "¿Cerrar sin copiar el link?",
        message:
          "El link no se vuelve a mostrar. Si todavía no se lo pasaste a la persona, no vas a poder recuperarlo desde acá.",
        confirmText: "Cerrar",
        cancelText: "Volver al link",
      });
      if (salgo) onSaved();
    } finally {
      preguntando.current = false;
    }
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    let res: Response;
    let data: { error?: string; link_acceso?: string; aviso?: string };
    try {
      res = await fetch("/api/administracion/usuarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      data = await res.json().catch(() => ({}));
    } catch (err) {
      // Sin esto, un fallo de red dejaba `guardando` en true para siempre y,
      // con las salidas bloqueadas mientras guarda, el modal sin salida.
      setGuardando(false);
      setError(`No se pudo crear el usuario: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    // Se baja `guardando` recién con la respuesta leída: entre una cosa y la otra
    // salir tiene que seguir frenado.
    setGuardando(false);
    if (!res.ok) {
      setError(data.error ?? "No se pudo crear el usuario");
      return;
    }
    // El usuario ya existe. Si el correo no salió, el link es la única forma de
    // que la persona entre, así que se muestra en vez de cerrar el modal.
    if (data.link_acceso) {
      setResultado({ link: data.link_acceso, aviso: data.aviso ?? null });
      return;
    }
    onSaved();
  }

  return (
    <Modal titulo="Nuevo usuario" alSalir={() => void salir()}>
        {resultado ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">
              Usuario creado. Pasale este link para que defina su contraseña:
            </p>
            <textarea
              readOnly
              rows={3}
              value={resultado.link}
              onClick={(e) => e.currentTarget.select()}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <p className="text-xs text-amber-700">
              Es de un solo uso y caduca. Tratalo como una contraseña temporal.
            </p>
            {resultado.aviso && <p className="text-xs text-slate-500">{resultado.aviso}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(resultado.link)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                Copiar
              </button>
              <button type="button" onClick={onSaved} className="btn-primary px-4 py-2 text-sm">
                Listo
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={crear} className="space-y-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Email</label>
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Nombre</label>
              <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className="input" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Apellido</label>
              <input required value={form.apellido} onChange={(e) => setForm({ ...form, apellido: e.target.value })} className="input" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Rol</label>
            <Select value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value as Rol })} className="input">
              {(Object.keys(ROL_LABEL) as Rol[]).map((r) => (
                <option key={r} value={r}>{ROL_LABEL[r]}</option>
              ))}
            </Select>
          </div>
          <p className="text-xs text-slate-500">
            Se le va a mandar un email a esa dirección para que defina su propia contraseña.
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <PieDeModal>
            <button type="button" onClick={onClose} disabled={guardando} className="btn-secondary">Cancelar</button>
            <button type="submit" disabled={guardando} className="btn-primary disabled:opacity-50">
              {guardando ? "Creando..." : "Crear usuario"}
            </button>
          </PieDeModal>
        </form>
        )}
    </Modal>
  );
}

function EditarUsuarioModal({
  usuario, areas, onClose, onSaved,
}: {
  usuario: Usuario;
  areas: Area[];
  onClose: () => void;
  /** El aviso que devolvió el `PUT`, si lo hubo: lo dibuja la pantalla de atrás. */
  onSaved: (aviso: string | null) => void;
}) {
  const [form, setForm] = useState({
    nombre: usuario.nombre,
    apellido: usuario.apellido,
    rol: usuario.rol,
    activo: usuario.activo,
    puede_usar_asistente: usuario.puede_usar_asistente,
  });
  const [grants, setGrants] = useState<Record<Modulo, GrantEnEdicion>>(() => {
    const base = Object.fromEntries(
      MODULOS.map((m) => [m, { nivel: "", secciones: null }])
    ) as Record<Modulo, GrantEnEdicion>;
    for (const m of usuario.usuario_modulos) {
      base[m.modulo] = {
        nivel: m.nivel,
        secciones: m.secciones && m.secciones.length > 0 ? [...m.secciones] : null,
      };
    }
    return base;
  });

  function cambiarNivel(m: Modulo, nivel: Nivel | "") {
    // Las secciones sólo existen con Lectura (el `check` de la base): al pasar
    // a otro nivel se borran, y volver a Lectura arranca en el módulo entero.
    setGrants((prev) => ({
      ...prev,
      [m]: { nivel, secciones: nivel === "lectura" ? prev[m].secciones : null },
    }));
  }

  function cambiarSecciones(m: Modulo, secciones: string[] | null) {
    setGrants((prev) => ({ ...prev, [m]: { ...prev[m], secciones } }));
  }

  // «Todo el módulo» desmarcado sin ninguna sección no es un permiso: la base
  // lo rechaza y la ruta también. Se frena acá para decir cuál.
  const sinSecciones = MODULOS.filter(
    (m) => grants[m].nivel === "lectura" && grants[m].secciones !== null && grants[m].secciones!.length === 0
  );
  const [areasElegidas, setAreasElegidas] = useState<string[]>(
    () => (usuario.usuario_areas_compras ?? []).map((a) => a.area_id)
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (sinSecciones.length > 0) {
      setError(
        `${sinSecciones.map((m) => MODULO_LABEL[m]).join(", ")}: elegí al menos una sección o marcá «Todo el módulo».`
      );
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await guardarTodo();
    } catch (err) {
      // Un fallo de red en cualquiera de los tres pedidos no puede dejar
      // `guardando` pegado: con las salidas bloqueadas, el modal quedaría sin
      // salida. Puede haber guardado los primeros: se dice.
      setGuardando(false);
      setError(`No se pudo terminar de guardar (los primeros cambios pueden haber quedado): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function guardarTodo() {
    const resUsuario = await fetch(`/api/administracion/usuarios/${usuario.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const delUsuario = await resUsuario.json().catch(() => ({}));
    if (!resUsuario.ok) {
      setGuardando(false);
      setError(delUsuario.error ?? "No se pudo actualizar el usuario");
      return;
    }
    // El `PUT` devuelve `aviso` cuando reactivó a alguien y no pudo comprobar
    // su casilla contra Google. Se lo lleva la pantalla de atrás porque este
    // modal se cierra en `onSaved`.
    const aviso: string | null = delUsuario.aviso ?? null;

    const grantsList = MODULOS.filter((m) => grants[m].nivel).map((m) => ({
      modulo: m,
      nivel: grants[m].nivel,
      secciones: grants[m].nivel === "lectura" ? grants[m].secciones : null,
    }));
    const resModulos = await fetch(`/api/administracion/usuarios/${usuario.id}/modulos`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grants: grantsList }),
    });
    if (!resModulos.ok) {
      setGuardando(false);
      const data = await resModulos.json().catch(() => ({}));
      setError(data.error ?? "No se pudieron actualizar los permisos");
      return;
    }

    const resAreas = await fetch(`/api/administracion/usuarios/${usuario.id}/areas`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ areas: areasElegidas }),
    });
    setGuardando(false);
    if (resAreas.ok) onSaved(aviso);
    else {
      const data = await resAreas.json().catch(() => ({}));
      setError(data.error ?? "No se pudieron actualizar las áreas");
    }
  }

  return (
    // Mientras guarda no se sale: son tres pedidos seguidos y cerrar a mitad
    // dejaría los permisos a medio escribir sin que la pantalla se entere.
    <Modal titulo="Editar usuario" alSalir={() => { if (!guardando) onClose(); }}>
        <p className="text-xs text-slate-500 mb-4">{usuario.email}</p>
        <form onSubmit={guardar} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Nombre</label>
              <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className="input" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Apellido</label>
              <input required value={form.apellido} onChange={(e) => setForm({ ...form, apellido: e.target.value })} className="input" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Rol</label>
            <Select value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value as Rol })} className="input">
              {(Object.keys(ROL_LABEL) as Rol[]).map((r) => (
                <option key={r} value={r}>{ROL_LABEL[r]}</option>
              ))}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />
            Activo
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={form.puede_usar_asistente}
              onChange={(e) => setForm({ ...form, puede_usar_asistente: e.target.checked })}
            />
            <span>
              Puede usar el asistente
              <span className="block text-xs text-slate-400">
                Sólo ve lo que ya puede ver. Se concede de a poco porque cada pregunta cuesta.
              </span>
            </span>
          </label>

          <div className="pt-2 border-t">
            <h3 className="mb-2 flex items-center gap-1 text-sm font-medium text-slate-700">
              Módulos
              <InfoTip text="Guardar reemplaza todos los permisos de módulo de esta persona por los que ves marcados: lo que quedó en «Sin acceso» se quita. El sistema no guarda historial de permisos; lo único que dice cómo estaban antes, cómo quedaron y quién lo cambió es el registro de auditoría, que se escribe después de aplicar el cambio. Lo llama «conceder» si la persona termina con igual o más módulos que antes y «quitar» si termina con menos, contando módulos y no niveles. Guardar no pide confirmación, y si el registro no se pudiera escribir el cambio ya está hecho y esta pantalla no lo avisa." />
            </h3>
            <div className="space-y-2">
              {MODULOS.map((m) => {
                const g = grants[m];
                const catalogo = SECCIONES[m] ?? [];
                const conSecciones = g.nivel === "lectura" && catalogo.length > 0;
                return (
                <div key={m}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-slate-600">{MODULO_LABEL[m]}</span>
                  {/* El ancho va acá y no en el `Select`: `.input` declara
                      `width: 100%` sin capa y le gana a cualquier `w-*`, que
                      vive en `@layer utilities` (la regla está en CLAUDE.md).
                      Con el ancho suelto, estos doce desplegables se estiraban
                      hasta donde llegara el nombre del módulo y ninguno medía
                      lo mismo que el de al lado. */}
                  <div className="w-40">
                    <Select
                      value={g.nivel}
                      onChange={(e) => cambiarNivel(m, e.target.value as Nivel | "")}
                      className="input"
                    >
                      <option value="">Sin acceso</option>
                      {(Object.keys(NIVEL_LABEL) as Nivel[]).map((n) => (
                        <option key={n} value={n}>{NIVEL_LABEL[n]}</option>
                      ))}
                    </Select>
                  </div>
                </div>
                {/* Sólo Lectura se puede limitar a secciones, y sólo en los
                    módulos que tienen catálogo en `SECCIONES`. */}
                {conSecciones && (
                  <div className="mt-1 ml-3 space-y-1">
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        checked={g.secciones === null}
                        onChange={(e) => cambiarSecciones(m, e.target.checked ? null : [])}
                      />
                      Todo el módulo
                    </label>
                    {g.secciones !== null && (
                      <div className="ml-5 grid grid-cols-1 sm:grid-cols-2 gap-1">
                        {catalogo.map((s) => (
                          <label key={s.clave} className="flex items-center gap-2 text-sm text-slate-600">
                            <input
                              type="checkbox"
                              checked={g.secciones!.includes(s.clave)}
                              onChange={(e) =>
                                cambiarSecciones(
                                  m,
                                  e.target.checked
                                    ? [...g.secciones!, s.clave]
                                    : g.secciones!.filter((x) => x !== s.clave)
                                )
                              }
                            />
                            {s.label}
                          </label>
                        ))}
                      </div>
                    )}
                    {g.secciones !== null && g.secciones.length === 0 && (
                      <p className="text-xs text-red-600">Elegí al menos una sección o marcá «Todo el módulo».</p>
                    )}
                  </div>
                )}
                </div>
                );
              })}
            </div>
          </div>

          {/* No es un permiso y conviene que se lea así: decide qué
              requerimientos ve primero en Mis pedidos, y esa pantalla tiene un
              botón para ver todos igual. Son varias porque una persona puede
              cubrir dos áreas —Mantenimiento y Taller Vial las mira la misma
              gente— y obligar a elegir una perdería la otra en silencio. */}
          <div className="pt-2 border-t">
            <h3 className="text-sm font-medium text-slate-700">Áreas de Compras</h3>
            <p className="mb-2 text-xs text-slate-500">
              Qué requerimientos ve en Mis pedidos. No le da ni le quita acceso a nada.
            </p>
            <div className="grid grid-cols-2 gap-1">
              {areas.map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={areasElegidas.includes(a.id)}
                    onChange={(e) =>
                      setAreasElegidas((prev) =>
                        e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id)
                      )
                    }
                  />
                  {a.nombre}
                </label>
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          <PieDeModal>
            <button type="button" onClick={onClose} disabled={guardando} className="btn-secondary">Cancelar</button>
            <button type="submit" disabled={guardando || sinSecciones.length > 0} className="btn-primary disabled:opacity-50">
              {guardando ? "Guardando..." : "Guardar"}
            </button>
          </PieDeModal>
        </form>
    </Modal>
  );
}
