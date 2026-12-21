import { traerTodo } from "@/lib/core/paginado";
import { cambiosDeLasFilasHijas } from "./proveedoresDeUnPedido";

type Admin = {
  from: (tabla: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

/** De a cuántos ids se arma un `.in()`. Más que esto y PostgREST tira 400. */
const LOTE = 200;

/**
 * Deja `compras_requerimiento_proveedores` diciendo exactamente lo que dice
 * `deseadosPorPedido`, para los pedidos que ahí figuren. Los que no figuran no
 * se tocan.
 *
 * **Esta función existe porque hasta el 21/12/2026 esa tabla no la escribía
 * nadie.** El `insert` de la migración del 19/10 fue la única escritura que
 * hubo nunca, así que la tabla era una foto de ese día: 358 pedidos con
 * proveedor habían quedado afuera, y 2 de ellos eran compras repartidas que
 * el modelo no registró. Un espejo que nadie mantiene no es un modelo.
 *
 * Reconcilia en vez de insertar: un pedido que deja de estar repartido tiene
 * que perder la fila del proveedor que ya no participa. Lo que no toca es
 * `monto` ni `cantidad` de una fila que ya existe — eso lo carga una persona
 * y la planilla no lo sabe.
 */
export async function escribirLasFilasHijas(
  admin: Admin,
  deseadosPorPedido: Map<string, string[]>
): Promise<{ insertadas: number; borradas: number }> {
  const pedidos = [...deseadosPorPedido.keys()];
  if (pedidos.length === 0) return { insertadas: 0, borradas: 0 };

  // Lo que hay hoy, de a lotes: un `.in()` con miles de ids arma una URL que
  // PostgREST rechaza con un 400 que no explica por qué.
  const actuales = new Map<string, string[]>();
  for (let i = 0; i < pedidos.length; i += LOTE) {
    const lote = pedidos.slice(i, i + LOTE);
    const filas = await traerTodo<{ requerimiento_id: string; proveedor_id: string }>(
      (desde, hasta) =>
        admin
          .from("compras_requerimiento_proveedores")
          .select("requerimiento_id, proveedor_id")
          .in("requerimiento_id", lote)
          .range(desde, hasta)
    );
    for (const f of filas) {
      const ya = actuales.get(f.requerimiento_id);
      if (ya) ya.push(f.proveedor_id);
      else actuales.set(f.requerimiento_id, [f.proveedor_id]);
    }
  }

  const aInsertar: { requerimiento_id: string; proveedor_id: string }[] = [];
  const aBorrar: { requerimiento_id: string; proveedor_id: string }[] = [];

  for (const [pedido, deseados] of deseadosPorPedido) {
    const cambios = cambiosDeLasFilasHijas(actuales.get(pedido) ?? [], deseados);
    for (const proveedor_id of cambios.aInsertar) {
      aInsertar.push({ requerimiento_id: pedido, proveedor_id });
    }
    for (const proveedor_id of cambios.aBorrar) {
      aBorrar.push({ requerimiento_id: pedido, proveedor_id });
    }
  }

  for (let i = 0; i < aInsertar.length; i += LOTE) {
    const lote = aInsertar.slice(i, i + LOTE);
    /*
     * `ignoreDuplicates` y no `merge-duplicates`: si la fila ya está, su
     * `monto` y su `cantidad` son de una persona y acá no los sabemos. Un
     * merge los pisaría con null — que es exactamente la trampa del upsert en
     * lote con claves distintas por fila.
     */
    const { error } = await admin
      .from("compras_requerimiento_proveedores")
      .upsert(lote, { onConflict: "requerimiento_id,proveedor_id", ignoreDuplicates: true });
    if (error) throw new Error(`No se pudieron escribir los proveedores del pedido: ${error.message}`);
  }

  for (const fila of aBorrar) {
    const { error } = await admin
      .from("compras_requerimiento_proveedores")
      .delete()
      .eq("requerimiento_id", fila.requerimiento_id)
      .eq("proveedor_id", fila.proveedor_id);
    if (error) throw new Error(`No se pudo sacar un proveedor del pedido: ${error.message}`);
  }

  return { insertadas: aInsertar.length, borradas: aBorrar.length };
}
