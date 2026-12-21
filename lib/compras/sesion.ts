import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { nivelEnModulo } from "@/lib/core/access";
import type { Rol, UsuarioModulo } from "@/lib/core/types";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import { armarPermisosCompras, comprasLimitado, type PermisosCompras } from "./auth";

const SIN_ACCESO: PermisosCompras = armarPermisosCompras(null, false, false, false);

/**
 * Los permisos de Compras de quien está mirando, una sola vez por request.
 *
 * El layout del módulo los calculaba, y después cada página los volvía a
 * calcular con las mismas dos consultas. Sumado al `getUser()` repetido, una
 * navegación a Requerimientos hacía diez viajes a Supabase de los cuales cuatro
 * eran la misma pregunta.
 *
 * Además pide las cuatro cosas en paralelo. El rol, los grants y las dos listas
 * de aprobadores no dependen entre sí, y en serie eran cuatro esperas donde
 * alcanza con una.
 *
 * `cache()` memoiza dentro del render, no entre requests: no hay riesgo de
 * mostrarle a alguien los permisos de otro.
 *
 * Las rutas de API siguen usando `permisosComprasDe(supabase, userId)`, que
 * recibe el cliente y el usuario explícitos. Ahí no hay un render que
 * compartir, y el usuario puede no ser el de la sesión.
 */
export const permisosComprasActuales = cache(async (): Promise<PermisosCompras> => {
  const user = await usuarioActual();
  if (!user) return SIN_ACCESO;

  const supabase = await createClient();
  const [{ data: usuario }, { data: grants }, { data: enLaLista }, { data: enLaDeOS }] =
    await Promise.all([
      supabase.from("usuarios").select("rol").eq("id", user.id).single(),
      supabase.from("usuario_modulos").select("id, usuario_id, modulo, nivel, secciones").eq("usuario_id", user.id),
      // Aprobar es más estricto que el resto: exige estar en la lista, no un
      // nivel. Ser admin del sistema no alcanza.
      supabase.from("compras_aprobadores").select("usuario_id").eq("usuario_id", user.id).maybeSingle(),
      // La de las órdenes de servicio es otra lista: aprobar un servicio y
      // aprobar un material no los decide necesariamente la misma persona.
      supabase.from("os_aprobadores").select("usuario_id").eq("usuario_id", user.id).maybeSingle(),
    ]);

  if (!usuario) return SIN_ACCESO;

  // La ruta del pedido: un permiso limitado a secciones tiene lectura dentro de
  // las suyas y nada afuera. La regla que arma el resultado es la misma que la
  // de las rutas de API (`armarPermisosCompras`), para que no se separen.
  const rol = usuario.rol as Rol;
  const lista = (grants ?? []) as UsuarioModulo[];
  const nivel = nivelEnModulo(rol, lista, "compras", await rutaDelPedido());

  return armarPermisosCompras(nivel, comprasLimitado(rol, lista), Boolean(enLaLista), Boolean(enLaDeOS));
});
