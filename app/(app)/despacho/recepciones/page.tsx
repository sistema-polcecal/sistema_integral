import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { lecturaDeDespacho } from "@/lib/despacho/auth";
import { diaDeLaBalanza } from "@/lib/despacho/diaDeLaBalanza";
import {
  traerProveedoresDeRecepcion,
  traerRecepcionesAbiertasAnteriores,
  traerRecepcionesSinStockAnteriores,
  traerRecepcionesDelDia,
} from "@/lib/despacho/consultas";
import RecepcionesClient from "./RecepcionesClient";
import type { Recepcion } from "@/lib/despacho/types";

/**
 * La balanza: los camiones de material que entran al predio.
 *
 * Spec: docs/superpowers/specs/2026-09-11-despacho-recepcion-de-carbonilla-design.md
 *
 * Es la misma forma que la cola del día de las órdenes de carga, porque es el
 * mismo problema: alguien parado al lado de un camión. Una fila por recepción y
 * **un solo botón, el del próximo paso**.
 */

export interface ProveedorParaElAlta {
  id: string;
  nombre: string;
  /** Null si nadie cargó qué producto de Odoo le corresponde: no va a poder cerrarse. */
  producto: string | null;
}

export interface FilaDeRecepcion {
  recepcion: Recepcion;
  proveedor: string;
  /** De días anteriores y sin cerrar: va arriba y en ámbar. */
  atrasada: boolean;
}

export default async function RecepcionesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para las tablas `despacho_*`: a un permiso limitado a secciones
  // la base se las niega. Lo del núcleo sigue con la sesión.
  const lectura = await lecturaDeDespacho(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, nivel, limitado } = lectura;

  const hoy = hoyEnArgentina();

  /*
   * El día va en la URL y no en memoria, por lo mismo que los filtros del
   * histórico de órdenes: así «las recepciones del 27» se manda por chat, y
   * volver de una pantalla no lo pierde.
   */
  const crudos = await searchParams;
  const pedida = Array.isArray(crudos.fecha) ? crudos.fecha[0] : crudos.fecha;
  const dia = diaDeLaBalanza(pedida, hoy);

  const [delDia, abiertas, sinStock, config, proveedores, empresas] = await Promise.all([
    traerRecepcionesDelDia(db, dia.fecha),
    dia.muestraAtrasadas
      ? traerRecepcionesAbiertasAnteriores(db, dia.fecha)
      : Promise.resolve([]),
    /*
     * Las cerradas que no entraron al stock de carbonilla. Van con las
     * atrasadas porque son lo mismo: un pendiente, no historia. Y van acá y no
     * dentro de la consulta de arriba porque aquélla pide
     * `odoo_purchase_order_id is null` y éstas, por definición, lo tienen.
     */
    dia.muestraAtrasadas
      ? traerRecepcionesSinStockAnteriores(db, dia.fecha)
      : Promise.resolve([]),
    traerProveedoresDeRecepcion(db),
    // Los que traen material: los del rubro, más cualquiera que alguien haya
    // configurado aunque su rubro diga otra cosa.
    supabase
      .from("proveedores")
      .select("id, nombre, rubro")
      .eq("activo", true)
      .order("nombre"),
    supabase.from("empresas").select("id, nombre").eq("activo", true).order("nombre"),
  ]);

  const porProveedor = new Map(config.map((c) => [c.proveedor_id, c]));
  const todos = (proveedores.data ?? []) as { id: string; nombre: string; rubro: string | null }[];

  const paraElAlta: ProveedorParaElAlta[] = todos
    .filter((p) => porProveedor.has(p.id) || p.rubro === "CARBONILLA")
    .map((p) => ({
      id: p.id,
      nombre: p.nombre,
      producto: porProveedor.get(p.id)?.activo
        ? (porProveedor.get(p.id)?.odoo_product_nombre ?? null)
        : null,
    }));

  const nombreDe = new Map(todos.map((p) => [p.id, p.nombre]));
  const fila = (recepcion: Recepcion, atrasada: boolean): FilaDeRecepcion => ({
    recepcion,
    proveedor: nombreDe.get(recepcion.proveedor_id) ?? "—",
    atrasada,
  });

  return (
    <RecepcionesClient
      fecha={dia.fecha}
      hoy={hoy}
      esHoy={dia.esHoy}
      puedeEditar={nivel === "edicion" || nivel === "admin"}
      puedeDarDeAlta={dia.puedeDarDeAlta && (nivel === "edicion" || nivel === "admin")}
      esAdmin={nivel === "admin"}
      puedeVerLaOrden={!limitado}
      filas={[
        // Las de arriba son los pendientes de días anteriores: las que nunca se
        // cerraron y las que se cerraron sin entrar al stock. `delDia` puede
        // traer alguna de `sinStock` si el camión es de hoy, así que se saca
        // por id en vez de confiar en que las consultas no se pisen.
        ...[...abiertas, ...sinStock]
          .filter((r, i, todas) => todas.findIndex((o) => o.id === r.id) === i)
          .filter((r) => !delDia.some((d) => d.id === r.id))
          .map((r) => fila(r, true)),
        ...delDia.map((r) => fila(r, false)),
      ]}
      // Son para el alta, y llevan el producto de Odoo de cada uno, que es de una
      // pantalla de administradores: a un limitado no le viajan.
      proveedores={limitado ? [] : paraElAlta}
      empresas={(empresas.data ?? []) as { id: string; nombre: string }[]}
    />
  );
}
