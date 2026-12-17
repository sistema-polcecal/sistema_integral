import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { puedeEditarInventario } from "@/lib/inventario/auth";
import { espejarMovimiento } from "@/lib/inventario/espejo";
import { loQueFalta, cantidadDelMovimiento, sectorDelMovimiento, avisoDeStockNegativo, avisoDeStockBajo, necesitaSaberSiEstaPedido, type TipoMovimiento } from "@/lib/inventario/movimiento";
import {
  pedidosAbiertosPorCodigo, riAbiertoDe, riConEntrada,
  type RequerimientoConCodigo, type RiAbierto, type EntradaDeRequerimiento,
} from "@/lib/inventario/reponer";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { auditar, nombreParaAuditoria } from "@/lib/core/auditoria";

/**
 * Registrar una entrada, una salida o un ajuste.
 *
 * Dos pasos y los dos importan:
 *
 * 1. El **RPC**, que baja o sube el stock con bloqueo de fila. Es lo que evita
 *    que dos salidas simultáneas del mismo artículo dejen el stock mal.
 * 2. El **espejo a la planilla**, que no es opcional aunque lo parezca. La
 *    planilla manda: un movimiento que no llega allá se revierte solo en la
 *    próxima sincronización, porque el stock sale de sus fórmulas.
 *
 * Por eso el espejo **no corre en segundo plano**. El repo de origen lo mandaba
 * a `after()` para responder al instante, y el precio era que su fallo terminaba
 * en un `console.warn` que nadie mira. Acá se espera el resultado, se anota el
 * pendiente si falló, y se le dice a quien cargó. Es un segundo más de espera a
 * cambio de saber si lo que cargaste existe.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // El texto no repite al del RPC a propósito. Los dos decían exactamente lo
  // mismo, así que el error que llegaba a la pantalla no permitía saber cuál de
  // las dos comprobaciones había fallado — y era siempre la otra.
  if (!(await puedeEditarInventario(supabase, user.id))) {
    return NextResponse.json(
      { error: "Tu usuario no tiene nivel de edición en Inventario" },
      { status: 403 }
    );
  }

  const b = await request.json().catch(() => null);
  const articulo_id = String(b?.articulo_id ?? "").trim();
  const tipo = String(b?.tipo ?? "").trim();
  // La misma lectura que el formulario, que es el punto: hasta el 05/11/2026
  // acá había un `Number(b?.cantidad)` que daba NaN con "1,5".
  const leida = cantidadDelMovimiento(b?.cantidad);

  if (!["entrada", "salida", "ajuste"].includes(tipo)) {
    return NextResponse.json({ error: "Tipo de movimiento inválido" }, { status: 400 });
  }

  // La misma regla que el formulario, aplicada de nuevo acá: nada obliga a
  // pasar por el formulario, y una fila incompleta en la planilla la lee gente
  // que no entra al sistema y no la puede arreglar.
  const faltan = loQueFalta({
    articuloId: articulo_id,
    tipo: tipo as TipoMovimiento,
    cantidad: b?.cantidad,
    solicitanteId: b?.solicitante_id,
    motivo: b?.motivo,
  });
  if (faltan.length > 0) {
    return NextResponse.json({ error: faltan.join(" ") }, { status: 400 });
  }

  // `loQueFalta` ya se negó si no se pudo leer, así que acá es un número.
  const cantidad = leida as number;

  const texto = (v: unknown) => String(v ?? "").trim() || null;
  const admin = createAdminClient();

  // Quién retira y a dónde va se resuelven **acá contra la lista**, no se toman
  // del cuerpo del pedido. Lo que se escriba en las columnas F y J de la
  // planilla tiene que ser una palabra que su validación acepte, y el cliente
  // no es quien puede garantizarlo: alcanza con una pestaña vieja abierta.
  const solicitanteId = texto(b?.solicitante_id);
  const { data: solicitante } = solicitanteId
    ? await admin
        .from("inventario_solicitantes")
        .select("id, nombre, destino_id, empleado_id")
        .eq("id", solicitanteId)
        .maybeSingle()
    : { data: null };

  if (solicitanteId && !solicitante) {
    return NextResponse.json(
      { error: "Quien lo pidió no está en la lista del pañol" },
      { status: 400 }
    );
  }

  // El elegido a mano gana; si no, el de quien retira. Misma regla que la
  // pantalla, y por eso sale de la misma función.
  const destinoId = sectorDelMovimiento(b?.destino_id, solicitante?.destino_id);
  const { data: destino } = destinoId
    ? await admin
        .from("inventario_destinos")
        .select("id, nombre, sector_id")
        .eq("id", destinoId)
        .maybeSingle()
    : { data: null };

  if (destinoId && !destino) {
    return NextResponse.json({ error: "Ese destino no está en la lista" }, { status: 400 });
  }

  // El equipo se resuelve **contra la lista**, igual que quien retira y el
  // destino. En la planilla la K es un desplegable que un `onEdit` arma con los
  // equipos del sector: escribir ahí un texto que ese desplegable no ofrece deja
  // una celda que nadie puede volver a elegir, y el cliente no es quien puede
  // garantizarlo — alcanza con una pestaña vieja abierta.
  const equipoId = texto(b?.equipo_id);
  const { data: equipo } = equipoId
    ? await admin
        .from("inventario_equipos")
        .select("id, nombre, destino_id, equipment_id")
        .eq("id", equipoId)
        .eq("activo", true)
        .maybeSingle()
    : { data: null };

  if (equipoId && !equipo) {
    return NextResponse.json(
      { error: "Ese equipo no está en la lista del pañol" },
      { status: 400 }
    );
  }

  // Sin sector no hay equipo posible, y eso se dice aparte. `destino_id` en
  // `inventario_equipos` es `not null`, así que si acá no hay destino resuelto
  // —nadie eligió sector y quien retira tampoco tiene— la comparación de abajo
  // rechaza igual, pero diciendo "no es un equipo de ese sector", que manda a
  // revisar el sector del equipo cuando el problema es que no hay ninguno. Es
  // el mismo error que esta ruta ya se tomó el trabajo de arreglar con los dos
  // mensajes de permisos: un diagnóstico que no se distingue de otro no es un
  // diagnóstico.
  if (equipo && !destinoId) {
    return NextResponse.json(
      { error: "Este movimiento no tiene sector: elegí uno para poder cargar el equipo" },
      { status: 400 }
    );
  }

  // Y tiene que ser un equipo **de ese sector**: es la comprobación que hace el
  // desplegable de la planilla. Sin esto, una lista desactualizada en el cliente
  // —o cambiar el sector después de elegir el equipo— mete en la K un equipo que
  // el sector de la J no ofrece, y ahí el dato aparece en el lugar que no es.
  if (equipo && equipo.destino_id !== destinoId) {
    return NextResponse.json(
      { error: `${equipo.nombre} no es un equipo de ese sector` },
      { status: 400 }
    );
  }

  // El RPC va con el cliente de la sesión y NO con el admin. Adentro comprueba
  // `puede_editar_inventario()`, que se resuelve con `auth.uid()`, y el cliente
  // admin usa la service role: no lleva JWT, así que ahí `auth.uid()` es null y
  // la función devuelve false **siempre**. Con el admin, todo movimiento moría
  // con "Registrar movimientos requiere nivel de edición en Inventario" aunque
  // quien lo cargara fuera admin_sistema. Y la comprobación de arriba devolvía
  // ese mismo texto, así que el error no decía cuál de las dos había fallado:
  // por eso ahora dicen cosas distintas.
  //
  // Es `security definer`, así que con la sesión de la persona igual puede
  // bloquear la fila y bajar el stock; lo único que cambia es que ahora sabe
  // quién es.
  const { data: mov, error } = await supabase.rpc("inventario_registrar_movimiento", {
    p_articulo_id: articulo_id,
    p_tipo: tipo,
    p_cantidad: cantidad,
    p_creado_por: user.id,
    p_solicitante: solicitante?.nombre ?? null,
    // El sector del núcleo sale del destino, y la mayoría de los destinos no
    // son sectores: MECÁNICO y TALLER VIAL no están en `sectores` y ahí queda
    // en null a propósito. El destino de verdad viaja en `destino_id`.
    p_sector_id: destino?.sector_id ?? null,
    // Del equipo de la lista y NO del cuerpo del pedido. Antes venía de `b`,
    // donde nadie lo mandaba: siempre era null, y era una puerta para colgar el
    // movimiento de cualquier máquina del núcleo.
    p_equipment_id: equipo?.equipment_id ?? null,
    p_proveedor_id: texto(b?.proveedor_id),
    p_empleado_id: solicitante?.empleado_id ?? null,
    p_ri: Number.isInteger(Number(b?.ri)) && Number(b?.ri) > 0 ? Number(b?.ri) : null,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Lo que la planilla necesita en texto: nombres, no ids. Y `stock_seguridad`,
  // que es contra lo que se compara para saber si quedó bajo el mínimo: va en
  // este mismo `select` y no en una consulta aparte.
  const { data: articulo } = await admin
    .from("inventario_articulos")
    .select("descripcion, stock_seguridad")
    .eq("id", articulo_id)
    .single();

  // Los nombres tal como van a quedar escritos en la planilla. Se guardan
  // también en las columnas `_raw`, que es de donde el kardex de la app lee el
  // sector y el proveedor: sin esto, un movimiento cargado acá se muestra sin
  // sector hasta que la sincronización vuelva a leer su propia fila.
  const sector_raw = destino?.nombre ?? null;

  // El nombre tal como va a quedar escrito en la K. Se guarda también en
  // `equipo_raw`, que es de donde el kardex de la app lee el equipo: sin esto,
  // un movimiento cargado acá se muestra sin equipo hasta que la sincronización
  // vuelva a leer su propia fila.
  const equipo_raw = equipo?.nombre ?? null;

  const { data: proveedor } = texto(b?.proveedor_id)
    ? await admin
        .from("proveedores")
        .select("nombre")
        .eq("id", texto(b?.proveedor_id) as string)
        .maybeSingle()
    : { data: null };
  const proveedor_raw = proveedor?.nombre ?? null;

  const espejo = await espejarMovimiento({
    ri: mov.ri,
    codigo: mov.codigo,
    descripcion: articulo?.descripcion ?? null,
    tipo: tipo as TipoMovimiento,
    cantidad,
    stock_anterior: mov.stock_anterior,
    stock_resultante: mov.stock_resultante,
    solicitante: mov.solicitante,
    proveedor: proveedor_raw,
    sector: sector_raw,
    equipo: equipo_raw,
    fecha: mov.fecha,
  });

  // El pendiente se anota o se limpia; nunca queda a medias.
  await admin
    .from("inventario_movimientos")
    .update({
      sector_raw,
      equipo_raw,
      equipo_id: equipo?.id ?? null,
      proveedor_raw,
      solicitante_id: solicitante?.id ?? null,
      destino_id: destino?.id ?? null,
      ...(espejo.ok
        ? { sheets_fila: espejo.fila, sheets_pendiente: null, sheets_pendiente_en: null }
        : { sheets_pendiente: espejo.error ?? "no se pudo escribir", sheets_pendiente_en: new Date().toISOString() }),
    })
    .eq("id", mov.id);

  /*
   * Un **ajuste** va a la auditoría; una entrada y una salida no.
   *
   * No es que las otras dos no importen: ya tienen su registro. El kardex es
   * append-only desde la 046 —"un kardex que se puede reescribir no es un
   * kardex"— y guarda `creado_por`, el antes y el después. Lo que le falta es
   * el **porqué**, y eso sólo hace falta cuando el movimiento contradice lo
   * anotado, que es exactamente el ajuste. Duplicar entradas y salidas acá
   * sería escribir dos veces lo mismo y ensuciar la tabla.
   *
   * Por eso también `loQueFalta` exige motivo sólo en el ajuste.
   */
  let auditoriaError: string | null = null;
  if (tipo === "ajuste") {
    const { data: quien } = await admin
      .from("usuarios")
      .select("nombre, apellido, email")
      .eq("id", user.id)
      .maybeSingle();

    const registro = await auditar(supabase, {
      modulo: "inventario",
      entidad: "inventario_articulos",
      entidadId: articulo_id,
      accion: "ajustar",
      usuario: { id: user.id, nombre: nombreParaAuditoria(quien) },
      valorAnterior: String(mov.stock_anterior),
      valorNuevo: String(mov.stock_resultante),
      motivo: texto(b?.motivo),
      contexto: { codigo: mov.codigo, movimiento_id: mov.id, conto: mov.solicitante ?? null },
    });
    if (!registro.ok) auditoriaError = registro.error ?? "no se pudo registrar en la auditoría";
  }

  /*
   * ¿Quedó bajo el mínimo? Se contesta **acá y no en la pantalla**, por lo
   * mismo que `stock_negativo`: el número que vale es el que devolvió el RPC
   * después de bloquear la fila, y el RI abierto el navegador no lo tiene.
   *
   * Si hace falta preguntar por el pedido abierto lo contesta
   * `necesitaSaberSiEstaPedido()`, **la misma función que después usa
   * `avisoDeStockBajo` para sus cortes**. Escrito acá como un `if` propio
   * funcionaba igual hoy, pero el día que la regla se afloje de un solo lado
   * esta ruta dejaría de consultar y el cartel afirmaría «No tiene ningún
   * pedido en curso» sobre un código que nadie preguntó.
   */
  const stockSeguridad = Number(articulo?.stock_seguridad ?? 0);
  const codigo = String(mov.codigo ?? "").trim();
  const cortes = {
    tipo: tipo as TipoMovimiento,
    stockResultante: mov.stock_resultante,
    stockSeguridad,
  };
  let riAbierto: RiAbierto | null = null;
  let errorPedidos: string | null = null;

  if (codigo && necesitaSaberSiEstaPedido(cortes)) {
    // Un código, no cincuenta: sin `traerTodo()` y sin `.in()`, por lo mismo
    // que lo razona `app/api/inventario/articulos/route.ts`.
    const { data: ris, error: errorRis } = await supabase
      .from("compras_requerimientos")
      .select("id, nro_ri, codigo, fecha, estado_aprobacion, estado_compra")
      .eq("codigo", codigo);

    if (errorRis) {
      // No voltea nada: el movimiento ya quedó registrado. Lo que no se hace es
      // tragárselo callado — "no hay pedido" y "no se pudo saber" son dos cosas
      // distintas, y por eso `avisoDeStockBajo` no ofrece pedir con esto puesto.
      errorPedidos = errorRis.message;
    } else {
      /*
       * Qué llegó ya al pañol contra alguno de esos pedidos.
       *
       * **Se filtra por los ids de los RI y no por el código**, que era lo
       * cómodo porque el código ya estaba en la mano. Es lo medido en
       * `app/api/inventario/articulos/route.ts`: de las 766 entradas que
       * nombran un requerimiento, 16 llevan un código distinto al del RI que
       * dicen traer, así que filtrar por código perdería esas entradas y esta
       * ruta ofrecería «ya está pedido» sobre un pedido que llegó hace meses
       * —el RI 2082 y sus 8 correas—, mientras `/inventario/reponer` dice lo
       * contrario.
       *
       * Sin lotes y sin `traerTodo()`: son los RI de **un** código. El que más
       * tiene es el 00666, con tres.
       */
      const idsDeLosRi = (ris ?? []).map((r) => r.id);
      let entradas: EntradaDeRequerimiento[] = [];

      if (idsDeLosRi.length > 0) {
        const { data: lote, error: errorEntradas } = await supabase
          .from("inventario_movimientos")
          .select("requerimiento_id, tipo")
          .in("requerimiento_id", idsDeLosRi);

        // Mismo criterio que el error de los RI: no voltea nada, pero no se
        // traga callado. Sin esto la tarjeta diría «ya pedido» de algo que
        // llegó, que es peor que no decir nada.
        if (errorEntradas) errorPedidos = errorEntradas.message;
        else entradas = (lote ?? []) as EntradaDeRequerimiento[];
      }

      if (!errorPedidos) {
        // La misma definición de "abierto" que usan el stock y el catálogo, no
        // una nueva: dos definiciones de esto se separan sin que nadie lo note.
        // `riConEntrada` es la tercera condición, y no tiene valor por defecto
        // a propósito: un conjunto vacío revive el RI 2082.
        const abiertos = pedidosAbiertosPorCodigo(
          (ris ?? []) as RequerimientoConCodigo[],
          hoyEnArgentina(),
          riConEntrada(entradas)
        );
        const pedido = abiertos.get(codigo);
        riAbierto = pedido ? riAbiertoDe(pedido) : null;
      }
    }
  }

  return NextResponse.json({
    data: { ...mov, sheets_fila: espejo.ok ? espejo.fila : null },
    stock_resultante: mov.stock_resultante,
    // Que la pantalla pueda decirlo. Sin esto, quien cargó se va convencido de
    // que quedó, y el stock vuelve atrás en la próxima sincronización.
    planilla_error: espejo.ok ? null : espejo.error,
    // El stock quedó bajo cero. **Se informa, no se rechaza**, y el movimiento
    // queda registrado igual: el material ya salió del pañol, y la planilla
    // manda —su stock es una fórmula sobre el kardex—, así que negarse acá no
    // arreglaría nada y sí escondería el error de carga que lo causó.
    //
    // El número sale del RPC, o sea del stock real después de bloquear la fila,
    // y no del que el navegador tenía cargado. Es la diferencia que importa: el
    // formulario ya avisaba, pero contra un número que podía estar viejo, y la
    // comprobación no existía de este lado. Una pestaña abierta desde ayer, o
    // un POST a mano, dejaban el stock negativo sin que nadie se enterara.
    stock_negativo: avisoDeStockNegativo(mov.stock_resultante),
    // El stock quedó bajo el mínimo, y qué hacer con eso: un cartel que ofrece
    // pedirlo, o sólo un texto cuando ya está pedido —que es más de la mitad de
    // los casos— o cuando no se pudo comprobar. `null` es que no hay nada que
    // decir. Mismo criterio que `stock_negativo`: el número sale del RPC y no
    // del que el navegador tenía cargado, que puede ser de hace horas.
    stock_bajo: avisoDeStockBajo({
      ...cortes,
      descripcion: articulo?.descripcion ?? null,
      riAbierto,
      errorPedidos,
    }),
    // El mínimo con el que se decidió todo lo de arriba.
    //
    // Va de vuelta por lo mismo que `stock_resultante`: el pedido que la
    // pantalla arma con «Pedirlo» toma de acá su cantidad y su detalle, y el
    // `stock_seguridad` que el navegador tiene cargado puede ser de cuando se
    // eligió el artículo. Sin esto, el cartel podía decir "con un mínimo de 10"
    // y el formulario abrirse un cuadro después pidiendo 0 "de un mínimo de 0".
    stock_seguridad: stockSeguridad,
    ...(auditoriaError ? { auditoria_error: auditoriaError } : {}),
  });
}
