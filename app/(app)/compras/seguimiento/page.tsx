import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { permisosComprasActuales } from "@/lib/compras/sesion";
import { traerTodo } from "@/lib/core/paginado";
import SeguimientoClient, { type FilaDeSeguimiento } from "./SeguimientoClient";

export default async function SeguimientoPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  const { puedeEditar } = await permisosComprasActuales();
  if (!puedeEditar) redirect("/compras");

  /*
   * Los dos estados en una sola consulta: son la misma pantalla y traerlos por
   * separado duplica el viaje.
   *
   * ── Por qué las columnas van nombradas y no `*` ──────────────────────────
   *
   * Son 2.366 pedidos y la tabla tiene 71 columnas: medido el 24/12/2026, con
   * `*` esta pantalla le mandaba **4,6 MB** al navegador, de los cuales la
   * pantalla y el formulario leen dieciséis columnas. No es una optimización
   * prematura — es la diferencia entre una pantalla que abre y una que el
   * teléfono no termina de cargar.
   *
   * ── Y por qué el orden lleva un desempate ────────────────────────────────
   *
   * `fecha_pedido` **no desempata**: 2.299 de las 2.366 filas lo tienen en
   * null, así que el `order` deja un único empate gigante y Postgres lo
   * resuelve como quiere, distinto en cada consulta. Como `traerTodo` pagina
   * de a 1.000, las tres consultas barajaban distinto y al pegarlas **venían
   * 2.363 filas pero sólo 2.305 distintas**: 58 pedidos duplicados y otros 58
   * que no aparecían nunca —y cuáles, cambiaba en cada recarga—.
   *
   * Eso rompía los filtros por los dos lados: había pedidos imposibles de
   * encontrar, y las tarjetas repetidas compartían `key`, con lo cual React
   * reconciliaba mal la lista al cambiar un filtro. `nro_ri` es único, así que
   * alcanza con nombrarlo segundo para que el orden sea total.
   *
   * La regla general: **cualquier `order` que alimente a `traerTodo` tiene que
   * terminar en una columna única.** Sin eso el paginado no es estable y la
   * pérdida es silenciosa.
   *
   * ── Y el proveedor sale de la tabla hija ─────────────────────────────────
   *
   * No de `proveedor_id`, que desde el 21/12/2026 es un reflejo que vale null
   * cuando se le compró a varios: medido, eso son **22 pedidos** que la
   * pantalla mostraba como «Sin proveedor» y que el filtro de proveedor no
   * podía alcanzar. La hija los cubre a todos —0 pedidos tienen reflejo sin
   * fila hija— así que nombra 2.333 contra 2.311.
   *
   * `empresas` estaba en el select y no lo leía nadie.
   */
  const requerimientos = await traerTodo<FilaDeSeguimiento>((desde, hasta) =>
    supabase
      .from("compras_requerimientos")
      // El select va en un solo literal: partido en dos, Supabase no lo puede
      // analizar y el tipo del resultado se cae a GenericStringError.
      .select("id, nro_ri, descripcion, estado_compra, fecha_pedido, fecha_estimada_recepcion, fecha_estimada_omitida_motivo, fecha_recepcion, cantidad, cantidad_comprada, cantidad_recibida, cumplio_compras, cumplio_proveedor, observaciones_compra, se_aplico, fecha_aplicacion, prioridad, fecha, updated_at, compras_areas(nombre), compras_requerimiento_proveedores(proveedores!compras_requerimiento_proveedores_proveedor_id_fkey(nombre))")
      .in("estado_compra", ["PEDIDO", "RECIBIDO"])
      .order("fecha_pedido", { ascending: false, nullsFirst: false })
      .order("nro_ri", { ascending: false })
      .range(desde, hasta)
  );

  return <SeguimientoClient requerimientos={requerimientos} />;
}
