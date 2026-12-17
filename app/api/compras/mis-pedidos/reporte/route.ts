import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { traerTodo } from "@/lib/core/paginado";
import { xlsxMultiSheetResponse } from "@/lib/core/xlsxExport";
import {
  conLoTrabado,
  esEstadoQueEspera,
  type Filtrable,
  type RecorteDeMisPedidos,
} from "@/lib/compras/filtroDeMisPedidos";
import {
  hojaDelDetalle,
  hojaDelResumen,
  type FilaDeTrabado,
} from "@/lib/compras/reporteDeTrabados";
import type { ColorDelPedido } from "@/lib/compras/semaforo";

/**
 * El `.xlsx` de los pedidos trabados que está mirando quien lo pide.
 *
 * ## Por qué no tiene tests
 *
 * Todo lo que decide ya está probado: el filtro en `filtroDeMisPedidos.ts` y
 * las dos hojas en `reporteDeTrabados.ts`. Lo que queda acá es hablar con
 * PostgREST, que es lo que este repo no testea — y por eso lo que queda acá
 * tiene que ser lo más chico posible.
 *
 * ## Siempre `conLoTrabado`, nunca `conElRecorte`
 *
 * El reporte es de trabados aunque la pantalla no tenga ningún filtro puesto.
 * Sin filtros la lista muestra los 2.385 requerimientos —`RECIBIDO`, `PEDIDO`
 * y `EN_ESPERA` incluidos— y el reporte lleva los 127 que esperan a Compras.
 * Por eso el botón de la pantalla se habilita con la suma de los cuatro
 * conteos de estado y no con el total de la lista.
 *
 * ## Las áreas salen de la sesión
 *
 * Nunca de la querystring. No es por secreto —`compras_requerimientos` es de
 * lectura abierta a todo autenticado desde la migración 018, y quien quiera
 * puede pedir las mismas filas por su cuenta— sino porque un parámetro que
 * elige el cliente se desincroniza: el día que alguien cambie de área, el
 * reporte seguiría saliendo con la lista vieja que el navegador tenía cargada.
 *
 * Y con el **cliente de sesión**, no el admin: así RLS corre y esto no necesita
 * ningún permiso nuevo.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });

  const url = new URL(request.url);
  const crudoColor = url.searchParams.get("color");
  const crudoEstado = url.searchParams.get("estado");

  /*
   * Lo que llega por la URL lo escribe quien quiera: un enlace viejo, alguien
   * editando la barra de direcciones. Un valor cualquiera metido en un `.in()`
   * devolvería un reporte vacío, que se lee como «no hay nada trabado» — que es
   * lo contrario de lo que pasó. Lo que no se reconoce es `null`, y `null`
   * quiere decir «sin ese filtro».
   */
  const estado = esEstadoQueEspera(crudoEstado) ? crudoEstado : null;
  const color = (["verde", "amarillo", "rojo"] as const).includes(crudoColor as ColorDelPedido)
    ? (crudoColor as ColorDelPedido)
    : null;

  // De qué áreas es esta persona, y cómo se llaman. El nombre va al encabezado
  // del Resumen; traerlo en el mismo embed evita una segunda consulta.
  const { data: mias } = await supabase
    .from("usuario_areas_compras")
    .select("area_id, compras_areas(nombre)")
    .eq("usuario_id", user.id);

  const misAreas = (mias ?? []).map((a) => a.area_id as string);
  const nombreDeMisAreas = (mias ?? [])
    .map((a) => (a.compras_areas as unknown as { nombre: string } | null)?.nombre)
    .filter(Boolean)
    .join(", ");

  const recorte: RecorteDeMisPedidos = {
    alcance: url.searchParams.get("alcance") === "mios" ? "mios" : "todos",
    misAreas,
    busqueda: (url.searchParams.get("busqueda") ?? "").trim(),
    color,
    estado,
    // Siempre `null`: este reporte es de lo trabado, y lo que ya se pidió no
    // está trabado — es la otra población. `conLoTrabado` tampoco lo mira.
    // El día que haga falta un reporte de entregas atrasadas, será otra ruta
    // con otras columnas: ahí «cuántos días lleva» se cuenta desde la fecha
    // prometida y no desde que se pidió.
    entrega: null,
  };

  const hoy = new Date();

  /*
   * Sin áreas asignadas no hay «mi área» que reportar.
   *
   * Son seis personas hoy, y la pantalla ya les esconde ese botón — pero la
   * ruta es alcanzable por URL. Se corta **antes de consultar**: un `.in()` de
   * lista vacía arma un `area_id=in.()` cuyo comportamiento contra PostgREST no
   * está comprobado, y una descarga no es el lugar para averiguarlo. El libro
   * sale igual, con la grilla en cero.
   */
  let filas: FilaDeTrabado[] = [];

  if (!(recorte.alcance === "mios" && misAreas.length === 0)) {
    /*
     * La cadena del `select` va **literal** —en una variable Supabase pierde la
     * inferencia— y los dos embeds llevan su FK: `compras_odoo_ordenes` abre un
     * segundo camino hasta `empresas` y `compras_requerimiento_proveedores`
     * hasta `proveedores`, y sin nombrarlas PostgREST contesta 300 PGRST201.
     */
    const crudas = await traerTodo<Record<string, unknown>>((desde, hasta) =>
      conLoTrabado(
        supabase
          .from("compras_requerimientos")
          .select(
            "id, nro_ri, fecha, estado_compra, descripcion, codigo, cantidad, solicitante_nombre, compras_areas(nombre), empresas!empresa_id(nombre), proveedores!proveedor_id(nombre)"
          ) as unknown as Filtrable,
        recorte,
        hoy
      ).range(desde, hasta) as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>
    );

    const ultimoMensaje = await ultimosMensajes(
      supabase,
      crudas.map((r) => String(r.id))
    );

    filas = crudas.map((r) => ({
      nro_ri: r.nro_ri as number,
      fecha: r.fecha as string,
      // El `.in()` de `conLoQueEspera` ya acotó la columna a esos cuatro.
      estado_compra: r.estado_compra as FilaDeTrabado["estado_compra"],
      descripcion: (r.descripcion as string | null) ?? null,
      codigo: (r.codigo as string | null) ?? null,
      cantidad: (r.cantidad as number | null) ?? null,
      solicitante_nombre: (r.solicitante_nombre as string | null) ?? null,
      compras_areas: r.compras_areas as { nombre: string } | null,
      proveedores: r.proveedores as { nombre: string } | null,
      empresas: r.empresas as { nombre: string } | null,
      ultimoMensaje: ultimoMensaje.get(String(r.id)) ?? null,
    }));
  }

  return await xlsxMultiSheetResponse("pedidos-trabados.xlsx", [
    { name: "Resumen", rows: hojaDelResumen(filas, recorte, nombreDeMisAreas, hoy) },
    {
      name: "Detalle",
      rows: hojaDelDetalle(filas, hoy),
      // Sin anchos, una descripción larga se ve como `#####` hasta que quien
      // abre el archivo arrastra la columna a mano.
      anchos: [8, 16, 14, 16, 18, 18, 48, 16, 10, 22, 24, 14, 16],
    },
  ]);
}

/**
 * Cuándo fue el último mensaje de cada pedido.
 *
 * Sirve para no reclamar dos veces lo mismo, que es lo que la pantalla ya
 * muestra en el renglón: sacarlo del reporte haría que el Excel sepa menos que
 * la fila que lo originó.
 *
 * Va **de a lotes de 200**: un `.in()` con muchos ids arma una URL que
 * PostgREST rechaza con un 400 sin decir por qué. Y si falla, devuelve el mapa
 * vacío en vez de tirar la descarga — es un agregado, no el reporte.
 */
async function ultimosMensajes(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: string[]
): Promise<Map<string, string>> {
  const ultimo = new Map<string, string>();

  for (let i = 0; i < ids.length; i += 200) {
    const lote = ids.slice(i, i + 200);
    if (lote.length === 0) continue;

    const data = await traerTodo<{ entidad_id: string; creado_en: string }>((desde, hasta) =>
      supabase
        .from("mensajes")
        .select("entidad_id, creado_en")
        .eq("entidad_tipo", "requerimiento")
        .in("entidad_id", lote)
        .order("creado_en", { ascending: false })
        .range(desde, hasta)
    ).catch(() => null);

    if (!data) return new Map();

    // Vienen del más nuevo al más viejo: el primero de cada pedido gana.
    for (const m of data) if (!ultimo.has(m.entidad_id)) ultimo.set(m.entidad_id, m.creado_en);
  }

  return ultimo;
}
