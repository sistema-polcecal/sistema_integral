import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { generateObject, NoObjectGeneratedError } from "ai";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { traerTodo } from "@/lib/core/paginado";
import { puedeEditarCompras } from "@/lib/compras/auth";
import {
  esquemaDelPresupuesto, normalizarRenglones, PROMPT_DEL_PRESUPUESTO, rescatarDelTexto,
} from "@/lib/compras/presupuestoLectura";
import { sugerirProveedor } from "@/lib/compras/sugerirDelPresupuesto";
import type { RenglonTomado, UsoDelArchivo } from "@/lib/compras/archivoYaUsado";
import {
  ESPERA_MAXIMA_MS, TIPOS_ACEPTADOS, esCorteDeTiempo, mensajeDelFallo, tipoParaElModelo,
} from "@/lib/compras/presupuestoArchivo";

/**
 * Un presupuesto entra tal como lo mandó el proveedor (PDF, foto o texto pegado
 * de WhatsApp), el modelo lo lee y vuelve con sus renglones.
 *
 * **Esta ruta lee y no guarda ninguna cotización.** Guarda el ARCHIVO (es lo que
 * permite contestar «¿qué decía?» meses después) y devuelve lo que el modelo
 * entendió; la persona tilda en pantalla cuáles renglones son del pedido en el
 * que está parada, y los guarda la ruta de cotizaciones que ya existe. Lo leído y
 * no tildado no se persiste en ningún lado. Por eso acá **no hay ningún insert en
 * `compras_cotizaciones`** y no debe haberlo.
 *
 * Molde: `app/api/mantenimiento/cuaderno/fotos/route.ts`.
 */

// Un PDF o una foto de varias páginas con un modelo de visión tarda decenas de
// segundos; el default de la plataforma no alcanza.
export const maxDuration = 300;

/** Diez megas, el mismo límite del bucket. */
const MAXIMO = 10 * 1024 * 1024;

const BUCKET = "compras-presupuestos";

/**
 * El modelo sale de una variable para poder cambiarlo sin tocar código, igual
 * que `CUADERNO_MODELO`; es opcional. El default es el bueno a propósito: el
 * tier gratuito del AI Gateway no incluye Sonnet 5 (403) y para probar la
 * cañería se pasa a otro, pero **la calidad de la lectura no se juzga ahí**.
 */
const modeloDelPresupuesto = () =>
  process.env.COMPRAS_PRESUPUESTO_MODELO ?? "anthropic/claude-sonnet-5";

function extensionDe(nombre: string, tipo: string): string {
  const cruda = nombre.includes(".") ? (nombre.split(".").pop()?.toLowerCase() ?? "") : "";
  if (/^[a-z0-9]{1,5}$/.test(cruda)) return cruda;
  return (
    { "application/pdf": "pdf", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "text/plain": "txt" } as Record<string, string>
  )[tipo] ?? "jpg";
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCompras(supabase, user.id))) {
    return NextResponse.json({ error: "No tenés permiso para gestionar la compra" }, { status: 403 });
  }

  // ── Lo que entra: un archivo, o texto pegado ────────────────
  let bytes: Uint8Array;
  let tipo: string;
  let nombre: string;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => null);
    const texto = typeof body?.texto === "string" ? body.texto : "";
    if (!texto.trim()) {
      return NextResponse.json({ error: "Falta el texto del presupuesto." }, { status: 400 });
    }
    bytes = new TextEncoder().encode(texto);
    tipo = "text/plain";
    nombre = "texto-pegado.txt";
  } else {
    const formulario = await request.formData().catch(() => null);
    const archivo = formulario?.get("archivo") ?? null;
    if (!(archivo instanceof File)) {
      return NextResponse.json({ error: "Falta el archivo del presupuesto." }, { status: 400 });
    }
    // Antes de subir nada: lo que el bucket no acepta se vería como un 502 que no explica.
    if (!(TIPOS_ACEPTADOS as readonly string[]).includes(archivo.type)) {
      return NextResponse.json(
        {
          error:
            `"${archivo.name}" es de tipo "${archivo.type || "desconocido"}" y no se puede leer. ` +
            `Subí un PDF, una foto (JPG, PNG, WEBP o HEIC) o un texto.`,
        },
        { status: 400 }
      );
    }
    if (archivo.size > MAXIMO) {
      return NextResponse.json(
        { error: `"${archivo.name}" pesa ${Math.round(archivo.size / 1024 / 1024)} MB y el máximo son 10.` },
        { status: 400 }
      );
    }
    bytes = new Uint8Array(await archivo.arrayBuffer());
    tipo = archivo.type;
    nombre = archivo.name || `presupuesto.${extensionDe("", tipo)}`;
  }
  if (bytes.length === 0) {
    return NextResponse.json({ error: "El archivo está vacío." }, { status: 400 });
  }
  if (bytes.length > MAXIMO) {
    return NextResponse.json({ error: "El texto pesa más de 10 MB." }, { status: 400 });
  }

  // ── El pedido: tiene que existir y estar aprobado ───────────
  const admin = createAdminClient();
  const { data: ri } = await admin
    .from("compras_requerimientos")
    .select("id, estado_aprobacion")
    .eq("id", id)
    .single();
  if (!ri) return NextResponse.json({ error: "El requerimiento no existe" }, { status: 404 });
  if (ri.estado_aprobacion !== "APROBADA") {
    return NextResponse.json(
      { error: "El requerimiento tiene que estar aprobado antes de cargar presupuestos" },
      { status: 409 }
    );
  }

  // ── El archivo, al bucket, y su fila ────────────────────────
  const hash = createHash("sha256").update(bytes).digest("hex");
  // Estable por pedido y contenido: el mismo archivo desde el mismo pedido cae
  // siempre en la misma ruta.
  const ruta = `${id}/${hash}.${extensionDe(nombre, tipo)}`;
  // Una fila por (pedido, contenido): si ya se subió este mismo archivo desde
  // este pedido —releerlo, o reintentar tras un fallo del modelo— se reusa su
  // id. Con una fila por lectura, "el archivo que vuelve" (que lo reconoce por
  // el hash) contestaría lo mismo dos veces. Va un select y no un índice único
  // porque la migración ya está aplicada y no se edita.
  //
  // Queda una carrera: dos subidas simultáneas del mismo archivo pueden insertar
  // dos filas. Se acepta: una persona sube un archivo por vez y lo peor que pasa
  // es un duplicado. No se la defiende.
  const { data: previas, error: errorPrevias } = await admin
    .from("compras_presupuestos_archivos")
    .select("id")
    .eq("requerimiento_id", id)
    .eq("hash", hash)
    .order("created_at", { ascending: true })
    .limit(1);
  if (errorPrevias) {
    return NextResponse.json(
      { error: `No se pudo comprobar si el archivo ya estaba cargado: ${errorPrevias.message}` },
      { status: 500 }
    );
  }

  let archivoId: string;
  if (previas && previas.length > 0) {
    // El objeto ya está en el bucket (misma ruta, mismo contenido): no se vuelve a subir.
    archivoId = previas[0].id as string;
  } else {
    const { error: errorSubida } = await admin.storage
      .from(BUCKET)
      .upload(ruta, bytes, { contentType: tipo, upsert: true });
    if (errorSubida) {
      return NextResponse.json(
        { error: `No se pudo guardar el archivo: ${errorSubida.message}` },
        { status: 502 }
      );
    }
    const { data: fila, error: errorFila } = await admin
      .from("compras_presupuestos_archivos")
      .insert({ requerimiento_id: id, hash, ruta, nombre, tipo, subido_por: user.id })
      .select("id")
      .single();
    if (errorFila || !fila) {
      // El objeto quedó sin fila: se saca, para no dejarlo huérfano.
      await admin.storage.from(BUCKET).remove([ruta]);
      return NextResponse.json(
        { error: `No se pudo registrar el archivo: ${errorFila?.message ?? "sin respuesta"}` },
        { status: 500 }
      );
    }
    archivoId = fila.id as string;
  }

  // ── La lectura ──────────────────────────────────────────────
  const contenido =
    tipo === "text/plain"
      ? ({ type: "text", text: new TextDecoder().decode(bytes) } as const)
      : ({ type: "file", data: bytes, mediaType: tipoParaElModelo(tipo) } as const);

  let leido: unknown;
  let renglones: ReturnType<typeof normalizarRenglones>["renglones"];
  let problemas: string[];
  try {
    const resultado = await generateObject({
      model: modeloDelPresupuesto(),
      system: PROMPT_DEL_PRESUPUESTO,
      schema: esquemaDelPresupuesto,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: "Este es el presupuesto que mandó el proveedor. Devolvé todo lo que cotizó." },
          contenido,
        ],
      }],
      // Es transcribir, no redactar: el mismo archivo tiene que dar lo mismo.
      temperature: 0,
      // Cada reintento automático son otras decenas de segundos dentro de los
      // 300 de la función; uno alcanza.
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    });
    leido = resultado.object;
    ({ renglones, problemas } = normalizarRenglones(leido));
  } catch (e) {
    // Un modelo que no contestó (red, gateway, 403 del tier gratuito, corte por
    // tiempo) no deja nada que rescatar. El archivo ya quedó guardado.
    if (!NoObjectGeneratedError.isInstance(e) || typeof e.text !== "string" || !e.text.trim()) {
      return NextResponse.json(
        { error: mensajeDelFallo(e), archivo_id: archivoId },
        { status: esCorteDeTiempo(e) ? 413 : 502 }
      );
    }
    // El modelo contestó pero `generateObject` lo rechazó: se rescata lo que se
    // pueda para que el renglón raro entre dudoso y no se pierda.
    const rescate = rescatarDelTexto(e.text);
    if (!rescate.esJson) {
      return NextResponse.json(
        { error: `${rescate.problemas[0]} (terminó por: ${e.finishReason})`, archivo_id: archivoId },
        { status: 502 }
      );
    }
    leido = rescate.crudo;
    renglones = rescate.renglones;
    problemas = [
      `El modelo contestó una lista que no valida contra el esquema; se rescató lo que se pudo y los renglones dudosos llevan lo que dijo (${mensajeDelFallo(e)})`,
      ...rescate.problemas,
    ];
  }

  // ── El proveedor sugerido ───────────────────────────────────
  // La lista se lee acá y no en la pantalla: mandar los 273 proveedores al
  // cliente de la carga sólo para esto sería peso de más.
  const nombreLeido =
    leido !== null && typeof leido === "object" && typeof (leido as { proveedor?: unknown }).proveedor === "string"
      ? ((leido as { proveedor: string }).proveedor)
      : null;
  // Con `traerTodo`: PostgREST corta en 1000 filas sin avisar, y esta lista
  // sólo va a crecer.
  let proveedor_sugerido: string | null = null;
  try {
    const proveedores = await traerTodo((d, h) =>
      supabase.from("proveedores").select("id, nombre").eq("activo", true).order("nombre").range(d, h)
    );
    proveedor_sugerido = sugerirProveedor(nombreLeido, proveedores);
  } catch (e) {
    // No es motivo para perder la lectura: no se sugiere nada y se dice.
    problemas.push(`No se pudo sugerir el proveedor: ${e instanceof Error ? e.message : String(e)}`);
  }

  // ── ¿Este mismo archivo ya se usó en algún pedido? ──────────
  // Por hash y en todos los pedidos. «Usado» es que haya una cotización guardada
  // de él, no que se haya subido: se llega por `compras_cotizaciones.archivo_id`.
  // Tres consultas planas y no un embed: entre estas tablas puede haber más de un
  // camino y un embed sin nombrar el FK contesta 300. Sin `traerTodo` a
  // propósito: son las filas de un mismo archivo —una por pedido en el que se
  // subió—, que no pasan de unas pocas.
  let ya_usado: UsoDelArchivo[] = [];
  let ya_tomados: RenglonTomado[] = [];
  try {
    const { data: mismos, error: e1 } = await admin
      .from("compras_presupuestos_archivos").select("id").eq("hash", hash);
    if (e1) throw new Error(e1.message);
    const ids = (mismos ?? []).map((m) => m.id as string);
    if (ids.length > 0) {
      const { data: cotizadas, error: e2 } = await admin
        .from("compras_cotizaciones")
        .select("requerimiento_id, marca, precio_unitario, cantidad")
        .in("archivo_id", ids.slice(0, 200));
      if (e2) throw new Error(e2.message);
      const pedidos = [...new Set((cotizadas ?? []).map((c) => c.requerimiento_id as string))];
      if (pedidos.length > 0) {
        const { data: reqs, error: e3 } = await admin
          .from("compras_requerimientos").select("id, nro_ri, descripcion").in("id", pedidos.slice(0, 200));
        if (e3) throw new Error(e3.message);
        ya_usado = (reqs ?? [])
          .map((q) => ({ nro_ri: q.nro_ri as number, descripcion: q.descripcion as string }))
          .sort((a, b) => a.nro_ri - b.nro_ri);
        // Para poner en gris los renglones que ya se guardaron, en cualquier pedido.
        ya_tomados = (cotizadas ?? [])
          .filter((c) => c.precio_unitario !== null)
          .map((c) => ({ marca: (c.marca as string | null) ?? null, precio_unitario: Number(c.precio_unitario),
            cantidad: c.cantidad === null ? null : Number(c.cantidad),
          }));
      }
    }
  } catch (e) {
    // No es motivo para perder la lectura: se dice y se sigue sin el aviso.
    problemas.push(`No se pudo comprobar si el archivo ya se había usado: ${e instanceof Error ? e.message : String(e)}`);
  }

  return NextResponse.json({ archivo_id: archivoId, hash, renglones, problemas, proveedor_sugerido, ya_usado, ya_tomados });
}
