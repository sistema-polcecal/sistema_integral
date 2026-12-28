// Abre todas las pantallas en un teléfono de 375 px y dice cuáles se rompen.
//
// POR QUÉ EXISTE
//
// Casi todo el SdG está detrás del login, así que durante un año lo único que
// se comprobó de una pantalla fue que compilara. `revisar-responsive` lee el
// código y atrapa lo que se puede atrapar leyendo —una grilla de tres columnas
// sin breakpoint—, pero un desborde depende de lo que la pantalla dibuja: el
// 27/12/2026, recorriendo a mano, aparecieron once que el escaneo no podía
// ver, y siete de ellos **sólo los ve quien puede editar**, porque lo que se
// sale es el botón de «+ Nuevo». Este script es ese recorrido convertido en
// código.
//
// QUÉ HACE
//
// Entra con una cuenta de prueba, abre cada `page.tsx` de `app/` en el
// navegador instalado (Chrome o Edge, sin ventana) emulando un teléfono, y de
// cada una anota: qué contestó el servidor, si quedó en otra ruta, cuánto se
// sale de costado y qué elemento es, los errores de la consola, las respuestas
// de error, y lo que la pantalla quiso escribir al cargar. Qué se hace con
// todo eso lo decide `lib/core/recorridoDePantallas.ts`, que tiene tests.
//
// ESCRIBE EN LA BASE QUE DIGA `.env.local` — QUE ES LA DE PRODUCCIÓN
//
// Crea una cuenta (`auth.users` y una fila en `usuarios`; con `--rol=lectura`,
// además catorce en `usuario_modulos`) y **la borra al terminar**, también si
// se corta con Ctrl+C. No pasa por la ruta de permisos, así que **no deja
// registro en `auditoria`**: una cuenta de administrador existe unos minutos
// y lo único que lo dice es la salida de esta corrida. Por eso `--rol` no
// tiene valor por omisión: hay que pedirlo, y un agente tiene que preguntarle
// a una persona antes de correrlo.
//
// La contraseña se genera en cada corrida, vive en la memoria de este proceso
// y no se escribe en ningún lado. Si el proceso muere antes de borrar, la
// cuenta queda con una clave que nadie conoce; se saca con `--borrar-cuenta`,
// y la corrida siguiente la reusa y la borra igual.
//
// Fuera de esa cuenta no escribe nada: **todo pedido del navegador que no sea
// de lectura se frena antes de salir** y se cuenta como ROMPE, porque abrir
// una pantalla no puede escribir. Tampoco hace clic en nada.
//
// LO QUE NO COMPRUEBA
//
// - **Que un formulario guarde.** Abre y mide; no aprieta. Una pantalla puede
//   pasar este recorrido entera y no poder guardar.
// - **El código del disco.** Mide lo que sirve el servidor, y `next start`
//   sirve lo último que se construyó: después de tocar una pantalla hay que
//   volver a correr `npm run build`, o el recorrido da verde sobre lo viejo.
// - **Safari.** El navegador es Chromium: las tres cosas del iPhone que anota
//   `CLAUDE.md` no se ven desde acá.
// - **Lo que depende de dónde corre.** Desde una máquina de escritorio el Odoo
//   de staging no se alcanza y pueden faltar ids de planillas: esas pantallas
//   muestran su cartel de error y salen como MIRAR, que es leerlas, no
//   arreglarlas.
// - **Las pantallas que piden ser alguien.** `/compras/para-aprobar` y
//   `/mi-remis` sacan también al administrador (la lista está en
//   `REDIRECCIONES_ESPERADAS`).
//
// Uso — con el servidor ya levantado (`npm run build` y después
// `npx next start -p 3111`, y pararlo antes del próximo build):
//
//   npx tsx scripts/recorrer-pantallas.mts --rol=admin
//   npx tsx scripts/recorrer-pantallas.mts --rol=lectura
//   npx tsx scripts/recorrer-pantallas.mts --rol=admin --solo=/rrhh
//   npx tsx scripts/recorrer-pantallas.mts --sin-cuenta
//   npx tsx scripts/recorrer-pantallas.mts --borrar-cuenta
//
// `--sin-cuenta` no crea nada: mira sólo lo que se ve sin sesión —el login
// y las dos pantallas de la clave—, que es lo primero que abre cualquiera
// desde el teléfono.
//
//   --base=http://localhost:3111   dónde está el servidor (sólo local)
//   --solo=/rrhh                   sólo las rutas que empiezan así
//   --salida=recorrido.json        guarda todo lo medido
//   --de-a=4                       cuántas pestañas a la vez
//   --navegador=C:\…\chrome.exe    si no encuentra Chrome ni Edge
//
// Sale 0 si no hay ningún ROMPE, 1 si hay, y 2 si no se pudo recorrer.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createServerClient } from "@supabase/ssr";
import { hoyEnArgentina } from "../lib/core/fechas.ts";
import { MODULOS_ORDEN } from "../lib/core/access.ts";
import {
  ALTO_DEL_TELEFONO,
  ANCHO_DEL_TELEFONO,
  DE_DONDE_SALE,
  HOJAS_DE_IMPRESION,
  REDIRECCIONES_ESPERADAS,
  SIN_SESION,
  TOLERANCIA_PX,
  armarRuta,
  cartelesDeError,
  declaracionesHuerfanas,
  esEscritura,
  evaluar,
  mesAnterior,
  origenDe,
  parametrosDe,
  rutaDeLaPagina,
  type Medicion,
  type Problema,
  type RolDelRecorrido,
  type Veredicto,
} from "../lib/core/recorridoDePantallas.ts";

// ───────────────────────────── argumentos ─────────────────────────────

const args = process.argv.slice(2);
const valorDe = (nombre: string): string | undefined =>
  args.find((a) => a.startsWith(`--${nombre}=`))?.slice(nombre.length + 3);

const BORRAR = args.includes("--borrar-cuenta");
const SIN_CUENTA = args.includes("--sin-cuenta");
const rolPedido = valorDe("rol");
const BASE = (valorDe("base") ?? "http://localhost:3111").replace(/\/+$/, "");
const SOLO = valorDe("solo");
const SALIDA = valorDe("salida");
const DE_A = Math.max(1, Math.min(8, Number(valorDe("de-a") ?? 4) || 4));

function salirSinRecorrer(mensaje: string): never {
  console.error(mensaje);
  process.exit(2);
}

if (!BORRAR && !SIN_CUENTA && rolPedido !== "admin" && rolPedido !== "lectura") {
  salirSinRecorrer(
    [
      "Falta decir con qué cuenta: --rol=admin o --rol=lectura.",
      "",
      "No tiene valor por omisión a propósito: el script crea esa cuenta en la base que",
      "diga .env.local —la de producción— y la borra al terminar. Con --rol=admin es una",
      "cuenta de administrador que no deja registro en `auditoria`.",
      "",
      "  npx tsx scripts/recorrer-pantallas.mts --rol=admin",
      "  npx tsx scripts/recorrer-pantallas.mts --rol=lectura --solo=/rrhh",
      "  npx tsx scripts/recorrer-pantallas.mts --sin-cuenta     (sólo el login; no crea nada)",
      "  npx tsx scripts/recorrer-pantallas.mts --borrar-cuenta",
    ].join("\n")
  );
}
// Sin cuenta se evalúa como el administrador: ahí ninguna redirección es «el
// permiso andando».
const ROL: RolDelRecorrido = rolPedido === "lectura" ? "lectura" : "admin";

/*
 * Sólo local. La cuenta de prueba entra con su clave, y esa clave no se le
 * manda a un servidor que no sea el de esta máquina; además lo que se quiere
 * medir es el árbol que uno acaba de construir, no lo que ya está desplegado.
 */
const servidor = new URL(BASE);
if (!["localhost", "127.0.0.1", "[::1]"].includes(servidor.hostname)) {
  salirSinRecorrer(`--base tiene que ser local (localhost o 127.0.0.1) y es ${servidor.hostname}.`);
}

const rutaEnv = new URL("../.env.local", import.meta.url);
if (!existsSync(rutaEnv)) salirSinRecorrer("No hay .env.local: sin las claves de Supabase no se puede entrar.");
for (const linea of readFileSync(rutaEnv, "utf-8").split("\n")) {
  const m = linea.match(/^([A-Z_0-9]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { normalizarUrlSupabase } = await import("../lib/supabase/url.ts");
const admin = createAdminClient();

// ───────────────────────────── la cuenta ─────────────────────────────

const EMAIL = "prueba.recorrido@polcecal.com";

async function idEnAuth(): Promise<string | null> {
  // La cuenta puede existir en auth sin su fila en `usuarios` si una corrida
  // murió justo entre las dos escrituras. Son pocas cuentas: se listan.
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(`No se pudieron listar las cuentas: ${error.message}`);
  return data.users.find((u) => u.email === EMAIL)?.id ?? null;
}

/** Borra la cuenta de prueba y comprueba que no quede. Devuelve qué pasó. */
async function borrarCuenta(): Promise<string> {
  const { data: fila } = await admin.from("usuarios").select("id").eq("email", EMAIL).maybeSingle();
  const id = (fila?.id as string | undefined) ?? (await idEnAuth());
  if (!id) return "No había cuenta de prueba que borrar.";

  const { error: e1 } = await admin.from("usuario_modulos").delete().eq("usuario_id", id);
  if (e1) throw new Error(`No se pudieron borrar sus permisos: ${e1.message}`);
  const { error: e2 } = await admin.from("usuarios").delete().eq("id", id);
  if (e2) throw new Error(`No se pudo borrar la fila de usuarios: ${e2.message}`);
  const { error: e3 } = await admin.auth.admin.deleteUser(id);
  if (e3 && !/not found/i.test(e3.message)) throw new Error(`No se pudo borrar la cuenta de auth: ${e3.message}`);

  // Que no haya dado error no es que no esté: se pregunta de nuevo.
  const { count } = await admin.from("usuarios").select("id", { count: "exact", head: true }).eq("email", EMAIL);
  const queda = await idEnAuth();
  if ((count ?? 0) > 0 || queda) throw new Error("La cuenta sigue estando después de borrarla.");
  return `Cuenta de prueba borrada (${EMAIL}): 0 filas en usuarios, 0 en auth.`;
}

/** Crea la cuenta —o toma la que dejó una corrida cortada— y devuelve su clave. */
async function crearCuenta(rol: RolDelRecorrido): Promise<string> {
  const clave = randomBytes(24).toString("base64url");
  let id = await idEnAuth();
  if (id) {
    console.log("  Había una cuenta de prueba de una corrida anterior: se reusa y se borra al final.");
    const { error } = await admin.auth.admin.updateUserById(id, { password: clave });
    if (error) throw new Error(`No se pudo poner la clave: ${error.message}`);
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: clave, email_confirm: true });
    if (error || !data.user) throw new Error(`No se pudo crear la cuenta: ${error?.message}`);
    id = data.user.id;
  }
  const { error: e2 } = await admin.from("usuarios").upsert(
    {
      id,
      email: EMAIL,
      nombre: "PRUEBA",
      apellido: "(cuenta temporal del recorrido de pantallas)",
      rol: rol === "admin" ? "admin_sistema" : "operario",
      activo: true,
    },
    { onConflict: "id" }
  );
  if (e2) throw new Error(`No se pudo escribir la fila de usuarios: ${e2.message}`);

  const { error: e3 } = await admin.from("usuario_modulos").delete().eq("usuario_id", id);
  if (e3) throw new Error(`No se pudieron limpiar sus permisos: ${e3.message}`);
  if (rol === "lectura") {
    // La lista sale de `MODULOS_ORDEN` y no de una copia: un módulo nuevo entra solo.
    const { error: e4 } = await admin
      .from("usuario_modulos")
      .insert(MODULOS_ORDEN.map((modulo) => ({ usuario_id: id, modulo, nivel: "lectura" })));
    if (e4) throw new Error(`No se pudo dar la lectura: ${e4.message}`);
  }
  return clave;
}

if (BORRAR) {
  try {
    console.log(await borrarCuenta());
    process.exit(0);
  } catch (e) {
    salirSinRecorrer(`ERROR: ${(e as Error).message}`);
  }
}

// ───────────────────────────── las rutas ─────────────────────────────

interface Pantalla {
  patron: string;
  /** `null` si no se pudo armar: `porque` dice qué faltó. */
  ruta: string | null;
  porque?: string;
  /** Si el motivo es que nadie declaró de dónde sale el parámetro. */
  sinDeclarar?: boolean;
}

const RAIZ = fileURLToPath(new URL("..", import.meta.url));

function paginas(dir: string, acc: string[] = []): string[] {
  for (const nombre of readdirSync(dir)) {
    const p = join(dir, nombre);
    if (statSync(p).isDirectory()) paginas(p, acc);
    else if (nombre === "page.tsx") acc.push(relative(RAIZ, p));
  }
  return acc;
}

const valoresPorOrigen = new Map<string, Record<string, string> | string>();

/** Los valores de un origen, o el motivo por el que no los hay. Se lee una vez. */
async function valoresDe(clave: string): Promise<Record<string, string> | string> {
  const ya = valoresPorOrigen.get(clave);
  if (ya !== undefined) return ya;
  const origen = DE_DONDE_SALE[clave];
  let resultado: Record<string, string> | string;
  if ("calculado" in origen) {
    resultado = { [parametrosDe(clave)[0]]: mesAnterior(hoyEnArgentina()) };
  } else {
    const columnas = [...new Set(Object.values(origen.columnas))];
    const { data, error } = await admin
      .from(origen.tabla)
      .select(columnas.join(", "))
      .order(origen.orden, { ascending: false })
      .limit(1);
    // El `select()` se arma con las columnas declaradas, así que Supabase no
    // puede inferir la fila: se la lee como un registro suelto.
    const fila = ((data ?? []) as unknown as Record<string, unknown>[])[0];
    if (error) resultado = `no se pudo leer ${origen.tabla}: ${error.message}`;
    else if (!fila) resultado = `${origen.tabla} no tiene filas`;
    else {
      resultado = Object.fromEntries(
        Object.entries(origen.columnas).map(([parametro, columna]) => [parametro, String(fila[columna])])
      );
    }
  }
  valoresPorOrigen.set(clave, resultado);
  return resultado;
}

async function armarPantallas(): Promise<Pantalla[]> {
  const pantallas: Pantalla[] = [];
  const patrones = paginas(join(RAIZ, "app")).map(rutaDeLaPagina).sort((a, b) => a.localeCompare(b));
  for (const patron of patrones) {
    if (SOLO && !patron.startsWith(SOLO)) continue;
    if (SIN_CUENTA && !SIN_SESION.includes(patron)) continue;
    if (parametrosDe(patron).length === 0) {
      pantallas.push({ patron, ruta: patron });
      continue;
    }
    const declarado = origenDe(patron);
    if (!declarado) {
      pantallas.push({
        patron,
        ruta: null,
        sinDeclarar: true,
        porque: "nadie declaró de dónde sale su parámetro (DE_DONDE_SALE en lib/core/recorridoDePantallas.ts)",
      });
      continue;
    }
    const valores = await valoresDe(declarado.clave);
    if (typeof valores === "string") {
      pantallas.push({ patron, ruta: null, porque: valores });
      continue;
    }
    const ruta = armarRuta(patron, valores);
    pantallas.push(ruta ? { patron, ruta } : { patron, ruta: null, sinDeclarar: true, porque: "el origen declarado no cubre todos sus parámetros" });
  }
  return pantallas;
}

// ───────────────────────────── el navegador ─────────────────────────────

function buscarNavegador(): string {
  const candidatos = [
    valorDe("navegador"),
    process.env.NAVEGADOR,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((c): c is string => !!c);
  const encontrado = candidatos.find((c) => existsSync(c));
  if (!encontrado) salirSinRecorrer("No encontré Chrome ni Edge. Decime dónde está con --navegador=<ruta>.");
  return encontrado;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- los mensajes del
   protocolo de DevTools no tienen tipos acá; se leen los campos que se usan. */
type Mensaje = Record<string, any>;

/**
 * El protocolo de DevTools, a mano y sin dependencia: el repo no trae
 * Playwright ni Puppeteer, y sumar uno —con su descarga de 150 MB de
 * navegador— para apretar «navegar» y «evaluar» es más de lo que hace falta.
 * Node trae `WebSocket` desde la 22.
 */
class Cdp {
  private ultimo = 0;
  private pendientes = new Map<number, { ok: (v: Mensaje) => void; mal: (e: Error) => void }>();
  private oyentes = new Map<string, (metodo: string, params: Mensaje) => void>();

  private constructor(private ws: WebSocket) {
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data)) as Mensaje;
      if (typeof m.id === "number") {
        const p = this.pendientes.get(m.id);
        if (!p) return;
        this.pendientes.delete(m.id);
        if (m.error) p.mal(new Error(m.error.message));
        else p.ok(m.result ?? {});
      } else if (m.method && m.sessionId) {
        this.oyentes.get(m.sessionId)?.(m.method, m.params ?? {});
      }
    });
    ws.addEventListener("close", () => {
      for (const p of this.pendientes.values()) p.mal(new Error("el navegador se cerró"));
      this.pendientes.clear();
    });
  }

  static abrir(url: string): Promise<Cdp> {
    return new Promise((ok, mal) => {
      const ws = new WebSocket(url);
      ws.addEventListener("open", () => ok(new Cdp(ws)));
      ws.addEventListener("error", () => mal(new Error("no se pudo conectar con el navegador")));
    });
  }

  enviar(metodo: string, params: Mensaje = {}, sessionId?: string): Promise<Mensaje> {
    const id = ++this.ultimo;
    return new Promise((ok, mal) => {
      this.pendientes.set(id, { ok, mal });
      this.ws.send(JSON.stringify({ id, method: metodo, params, sessionId }));
    });
  }

  escuchar(sessionId: string, oyente: (metodo: string, params: Mensaje) => void): void {
    this.oyentes.set(sessionId, oyente);
  }

  cerrar(): void {
    this.ws.close();
  }
}

async function lanzarNavegador(ejecutable: string): Promise<{ cdp: Cdp; proceso: ChildProcess; perfil: string }> {
  const perfil = mkdtempSync(join(tmpdir(), "recorrido-"));
  const proceso = spawn(
    ejecutable,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${perfil}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--mute-audio",
      // Sin ventana todas las pestañas están «en segundo plano», y ahí el
      // navegador estira los timers: una pantalla tardaría en pedir sus datos.
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );
  const url = await new Promise<string>((ok, mal) => {
    let dicho = "";
    const tope = setTimeout(() => mal(new Error("el navegador no abrió su puerto en 20 s")), 20_000);
    proceso.stderr!.on("data", (trozo: Buffer) => {
      dicho += trozo.toString();
      const m = dicho.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(tope);
        ok(m[1]);
      }
    });
    proceso.on("exit", (codigo) => {
      clearTimeout(tope);
      mal(new Error(`el navegador se cerró al arrancar (código ${codigo})`));
    });
  });
  return { cdp: await Cdp.abrir(url), proceso, perfil };
}

/**
 * Lo que corre adentro de la pantalla, como texto y no como función. `tsx`
 * le agrega a cada función un ayudante suyo (`__name`) que en la página no
 * existe: una función pasada con `toString()` revienta al evaluarse.
 */
const NEUTRALIZAR = String.raw`
  window.print = () => {};
  window.alert = () => {};
  window.confirm = () => false;
  window.prompt = () => null;
`;

const MEDIR = String.raw`
(() => {
  const TOLERANCIA = ${TOLERANCIA_PX};
  const W = window.innerWidth;
  const main = document.querySelector("main") || document.body;
  const todo = (document.body.innerText || "").replace(/\s+/g, " ").trim();
  const texto = (main.innerText || "").replace(/\s+/g, " ").trim();
  const rota = /Application error|client-side exception|This page could not be found/i.test(todo) ? todo.slice(0, 200) : null;
  const sobra = Math.max(0, main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - W);
  // Lo que vive adentro de un contenedor con scroll propio —una tabla ancha—
  // no es desborde de la pantalla: se arrastra adentro de su caja.
  const conScrollPropio = (el) => {
    for (let p = el.parentElement; p && p !== main; p = p.parentElement) {
      if (/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowX)) return true;
    }
    return false;
  };
  const afuera = [];
  if (sobra > TOLERANCIA) {
    for (const el of main.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right <= W + TOLERANCIA) continue;
      const s = getComputedStyle(el);
      if (s.position === "fixed" || s.visibility === "hidden" || conScrollPropio(el)) continue;
      const clases = typeof el.className === "string" && el.className ? "." + el.className.split(/\s+/).slice(0, 4).join(".") : "";
      afuera.push({ que: el.tagName.toLowerCase() + clases, hasta: Math.round(r.right), texto: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 50) });
      if (afuera.length >= 3) break;
    }
  }
  return { quedoEn: location.pathname, sobra, afuera, texto: texto.slice(0, 200000), rota, largo: todo.length };
})()
`;

/** Lo que se va juntando de una pantalla mientras carga. */
interface EnCurso {
  cargo: boolean;
  estado: number | null;
  problemas: Problema[];
  escrituras: string[];
  /** requestId → «GET /ruta», de los pedidos que arrancó esta pantalla. */
  pedidos: Map<string, string>;
  enVuelo: Set<string>;
  frenados: Set<string>;
  ultimoMovimiento: number;
}

const corta = (url: string): string => {
  try {
    const u = new URL(url);
    return (u.origin === servidor.origin ? "" : u.host) + u.pathname + u.search.slice(0, 80);
  } catch {
    return url.slice(0, 160);
  }
};

class Pestaña {
  private actual: EnCurso | null = null;
  private marco = "";

  private constructor(
    private cdp: Cdp,
    private sesion: string
  ) {}

  static async abrir(cdp: Cdp, contexto?: string): Promise<Pestaña> {
    const { targetId } = await cdp.enviar("Target.createTarget", { url: "about:blank", browserContextId: contexto });
    const { sessionId } = await cdp.enviar("Target.attachToTarget", { targetId, flatten: true });
    const p = new Pestaña(cdp, sessionId);
    cdp.escuchar(sessionId, (metodo, params) => p.alEvento(metodo, params));
    const enviar = (metodo: string, params: Mensaje = {}) => cdp.enviar(metodo, params, sessionId);
    await Promise.all([enviar("Page.enable"), enviar("Runtime.enable"), enviar("Network.enable"), enviar("Log.enable")]);
    p.marco = (await enviar("Page.getFrameTree")).frameTree.frame.id;
    // El service worker contesta por la red cuando hay red, pero sus pedidos
    // no pasan por el freno de escrituras de la pestaña: se lo saltea.
    await enviar("Network.setBypassServiceWorker", { bypass: true });
    await enviar("Emulation.setDeviceMetricsOverride", {
      width: ANCHO_DEL_TELEFONO,
      height: ALTO_DEL_TELEFONO,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await enviar("Emulation.setUserAgentOverride", {
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    });
    await enviar("Page.addScriptToEvaluateOnNewDocument", { source: NEUTRALIZAR });
    await enviar("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    return p;
  }

  private enviar(metodo: string, params: Mensaje = {}): Promise<Mensaje> {
    return this.cdp.enviar(metodo, params, this.sesion);
  }

  private alEvento(metodo: string, p: Mensaje): void {
    // El freno va primero y no depende de que haya una pantalla en curso: un
    // pedido en pausa que nadie contesta cuelga la pestaña.
    if (metodo === "Fetch.requestPaused") {
      const { method, url } = p.request as { method: string; url: string };
      if (esEscritura(method, url)) {
        this.actual?.escrituras.push(`${method} ${corta(url)}`);
        if (p.networkId) this.actual?.frenados.add(p.networkId);
        this.enviar("Fetch.fulfillRequest", {
          requestId: p.requestId,
          responseCode: 503,
          responseHeaders: [{ name: "content-type", value: "application/json" }],
          body: Buffer.from(JSON.stringify({ error: "Frenado por el recorrido de pantallas: no se escribe." })).toString("base64"),
        }).catch(() => {});
      } else {
        this.enviar("Fetch.continueRequest", { requestId: p.requestId }).catch(() => {});
      }
      return;
    }
    if (metodo === "Page.javascriptDialogOpening") {
      this.enviar("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
      return;
    }
    const a = this.actual;
    if (!a) return;
    switch (metodo) {
      case "Page.loadEventFired":
        a.cargo = true;
        a.ultimoMovimiento = Date.now();
        break;
      case "Network.requestWillBeSent":
        a.pedidos.set(p.requestId, `${p.request.method} ${corta(p.request.url)}`);
        a.enVuelo.add(p.requestId);
        a.ultimoMovimiento = Date.now();
        break;
      case "Network.responseReceived": {
        const pedido = a.pedidos.get(p.requestId);
        if (!pedido || a.frenados.has(p.requestId)) break;
        const estado = p.response.status as number;
        if (p.type === "Document" && p.frameId === this.marco) a.estado = estado;
        else if (estado >= 400) a.problemas.push({ tipo: `http ${estado}`, texto: pedido });
        break;
      }
      case "Network.loadingFinished":
        a.enVuelo.delete(p.requestId);
        a.ultimoMovimiento = Date.now();
        break;
      case "Network.loadingFailed": {
        const pedido = a.pedidos.get(p.requestId);
        a.enVuelo.delete(p.requestId);
        a.ultimoMovimiento = Date.now();
        // Cancelado es la pantalla cambiando de idea —un prefetch que ya no
        // hace falta—, no un pedido que falló.
        if (pedido && !p.canceled && p.errorText !== "net::ERR_ABORTED") {
          a.problemas.push({ tipo: "red", texto: `${pedido} — ${p.errorText}` });
        }
        break;
      }
      case "Runtime.exceptionThrown": {
        const d = p.exceptionDetails;
        // De la pila alcanza el primer renglón: qué fue y dónde.
        const texto = String(d.exception?.description ?? d.text).split("\n").slice(0, 2).join(" ").replace(/\s+/g, " ");
        a.problemas.push({ tipo: "excepción", texto: texto.slice(0, 400) });
        break;
      }
      case "Runtime.consoleAPICalled":
        if (p.type === "error") {
          const texto = (p.args as Mensaje[]).map((x) => String(x.value ?? x.description ?? x.type)).join(" ");
          a.problemas.push({ tipo: "console.error", texto: texto.slice(0, 400) });
        }
        break;
      case "Log.entryAdded":
        // Los de `network` son el «Failed to load resource» de un pedido que
        // ya se anotó arriba con su estado.
        if (p.entry.level === "error" && p.entry.source !== "network") {
          a.problemas.push({ tipo: "consola", texto: String(p.entry.text).slice(0, 400) });
        }
        break;
    }
  }

  async medir(patron: string, ruta: string): Promise<Medicion> {
    const a: EnCurso = {
      cargo: false,
      estado: null,
      problemas: [],
      escrituras: [],
      pedidos: new Map(),
      enVuelo: new Set(),
      frenados: new Set(),
      ultimoMovimiento: Date.now(),
    };
    this.actual = a;
    const t0 = Date.now();
    const medicion: Medicion = {
      patron,
      ruta,
      estado: null,
      quedoEn: ruta,
      sobra: 0,
      afuera: [],
      problemas: a.problemas,
      escrituras: a.escrituras,
      enPantalla: [],
      ms: 0,
    };
    try {
      const { errorText } = await this.enviar("Page.navigate", { url: BASE + ruta });
      if (errorText) throw new Error(errorText);
      /*
       * Quieta es: cargó, y hace un segundo que no arranca ni termina ningún
       * pedido. Si quedó alguno colgado —una conexión que la pantalla deja
       * abierta— se espera hasta tres segundos de silencio y se sigue.
       */
      const TOPE_MS = 30_000;
      for (;;) {
        await new Promise((r) => setTimeout(r, 150));
        const silencio = Date.now() - a.ultimoMovimiento;
        if (a.cargo && Date.now() - t0 > 1400 && ((a.enVuelo.size === 0 && silencio > 1000) || silencio > 3000)) break;
        if (Date.now() - t0 > TOPE_MS) {
          if (!a.cargo) throw new Error(`no terminó de cargar en ${TOPE_MS / 1000} s`);
          break;
        }
      }
      const { result, exceptionDetails } = await this.enviar("Runtime.evaluate", { expression: MEDIR, returnByValue: true });
      if (exceptionDetails) throw new Error(`no se pudo medir: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      const v = result.value as { quedoEn: string; sobra: number; afuera: Medicion["afuera"]; texto: string; rota: string | null; largo: number };
      medicion.quedoEn = v.quedoEn;
      medicion.sobra = v.sobra;
      medicion.afuera = v.afuera;
      medicion.enPantalla = cartelesDeError(v.texto);
      if (v.rota) a.problemas.push({ tipo: "pantalla rota", texto: v.rota });
      else if (v.largo === 0) a.problemas.push({ tipo: "pantalla vacía", texto: "no dibujó ningún texto" });
    } catch (e) {
      medicion.noLlego = (e as Error).message;
    }
    medicion.estado = a.estado;
    medicion.ms = Date.now() - t0;
    this.actual = null;
    return medicion;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ───────────────────────────── la corrida ─────────────────────────────

console.log(`Recorrido de pantallas — ${SIN_CUENTA ? "sin cuenta" : "rol " + ROL}, ${ANCHO_DEL_TELEFONO} px, ${BASE}\n`);

// Todo lo que puede fallar sin haber creado nada va antes de crear la cuenta.
try {
  const r = await fetch(`${BASE}/login`, { redirect: "manual" });
  if (r.status !== 200) throw new Error(`/login contestó ${r.status}`);
} catch (e) {
  salirSinRecorrer(
    `El servidor no contesta en ${BASE} (${(e as Error).message}).\n` +
      "Levantalo antes: `npm run build` y después `npx next start -p 3111`."
  );
}
const ejecutable = buscarNavegador();
const pantallas = await armarPantallas();
const aRecorrer = pantallas.filter((p): p is Pantalla & { ruta: string } => p.ruta !== null);
if (aRecorrer.length === 0) salirSinRecorrer(SOLO ? `Ninguna pantalla empieza con ${SOLO}.` : "No hay ninguna pantalla que recorrer.");
const huerfanas = SOLO || SIN_CUENTA ? [] : declaracionesHuerfanas(pantallas.map((p) => p.patron));

const navegador = await lanzarNavegador(ejecutable).catch((e: Error) => salirSinRecorrer(`No arrancó el navegador: ${e.message}`));

let cuentaCreada = false;
let limpiando: Promise<void> | null = null;
/** Borra la cuenta y cierra el navegador. Se puede llamar más de una vez. */
function limpiar(): Promise<void> {
  limpiando ??= (async () => {
    if (cuentaCreada) {
      try {
        console.log("\n" + (await borrarCuenta()));
      } catch (e) {
        console.error(
          `\nATENCIÓN: la cuenta de prueba NO se pudo borrar (${(e as Error).message}).\n` +
            "Sigue existiendo en la base. Sacala con: npx tsx scripts/recorrer-pantallas.mts --borrar-cuenta"
        );
        process.exitCode = 2;
      }
    }
    await navegador.cdp.enviar("Browser.close").catch(() => {});
    navegador.cdp.cerrar();
    navegador.proceso.kill();
    try {
      rmSync(navegador.perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      // El perfil temporal queda en la carpeta temporal del sistema: no molesta.
    }
  })();
  return limpiando;
}
process.on("SIGINT", () => {
  console.error("\nCortado: borro la cuenta antes de salir.");
  void limpiar().then(() => process.exit(130));
});

/** Crea la cuenta, entra con ella y le deja la sesión al navegador. */
async function entrar(): Promise<void> {
  // Desde acá hay una cuenta en la base: `limpiar` la tiene que borrar.
  cuentaCreada = true;
  const clave = await crearCuenta(ROL);
  console.log(`  Cuenta de prueba creada (${EMAIL}, ${ROL === "admin" ? "admin_sistema" : "lectura en los " + MODULOS_ORDEN.length + " módulos"}).`);

  const tarro = new Map<string, string>();
  const conSesion = createServerClient(
    normalizarUrlSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL),
    (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
    {
      cookies: {
        getAll: () => [...tarro].map(([name, value]) => ({ name, value })),
        setAll: (lista) => {
          for (const c of lista) {
            if (c.value) tarro.set(c.name, c.value);
            else tarro.delete(c.name);
          }
        },
      },
    }
  );
  const { error: eEntrar } = await conSesion.auth.signInWithPassword({ email: EMAIL, password: clave });
  if (eEntrar) throw new Error(`La cuenta no pudo entrar: ${eEntrar.message}`);

  /*
   * Si el servidor apunta a otra base que este `.env.local`, la sesión no le
   * sirve y las 160 pantallas «redirigen al login»: mejor decirlo una vez.
   */
  const prueba = await fetch(`${BASE}/`, {
    redirect: "manual",
    headers: { cookie: [...tarro].map(([n, v]) => `${n}=${v}`).join("; ") },
  });
  if (prueba.status !== 200) {
    throw new Error(
      `El servidor no reconoce la sesión (/ contestó ${prueba.status}${prueba.headers.get("location") ? " → " + prueba.headers.get("location") : ""}). ¿Usa la misma base que este .env.local?`
    );
  }

  await navegador.cdp.enviar("Storage.setCookies", {
    cookies: [...tarro].map(([name, value]) => ({ name, value, domain: servidor.hostname, path: "/", sameSite: "Lax" })),
  });
}

const mediciones: Medicion[] = [];
try {
  if (!SIN_CUENTA) await entrar();
  // Las que se miran sin sesión van en un contexto aparte, sin las cookies.
  const { browserContextId: anonimo } = await navegador.cdp.enviar("Target.createBrowserContext");

  const conLaSesion = aRecorrer.filter((p) => !SIN_SESION.includes(p.patron));
  const sinLaSesion = aRecorrer.filter((p) => SIN_SESION.includes(p.patron));
  let hechas = 0;
  const trabajar = async (cola: typeof aRecorrer, contexto?: string) => {
    if (cola.length === 0) return;
    const pestaña = await Pestaña.abrir(navegador.cdp, contexto);
    for (let p = cola.shift(); p; p = cola.shift()) {
      mediciones.push(await pestaña.medir(p.patron, p.ruta));
      hechas++;
      if (process.stdout.isTTY) process.stdout.write(`\r  ${hechas} de ${aRecorrer.length} pantallas…`);
    }
  };
  await Promise.all([
    ...Array.from({ length: Math.min(DE_A, conLaSesion.length) }, () => trabajar(conLaSesion)),
    trabajar(sinLaSesion, anonimo),
  ]);
  if (process.stdout.isTTY) process.stdout.write("\r" + " ".repeat(40) + "\r");
} catch (e) {
  console.error(`\nERROR: ${(e as Error).message}`);
  process.exitCode = 2;
} finally {
  await limpiar();
}
if (process.exitCode === 2) process.exit(2);

// ───────────────────────────── el informe ─────────────────────────────

mediciones.sort((a, b) => a.ruta.localeCompare(b.ruta));
const filas = mediciones.map((m) => ({ m, v: evaluar(m, ROL) }));
const de = (nivel: Veredicto["nivel"]) => filas.filter((f) => f.v.nivel === nivel);
const rotas = de("rompe");
const paraMirar = de("mirar");
const redirigen = filas.filter((f) => f.v.redirige !== undefined && f.v.nivel === "bien");
const sinRecorrer = pantallas.filter((p) => p.ruta === null);
const sinDeclarar = sinRecorrer.filter((p) => p.sinDeclarar);

const imprimir = (titulo: string, lista: { ruta: string; lineas: string[] }[]) => {
  if (lista.length === 0) return;
  console.log(`\n— ${titulo} —`);
  for (const { ruta, lineas } of lista) {
    console.log(`  ${ruta}`);
    for (const l of lineas) console.log(`      ${l}`);
  }
};

console.log(
  `  ${pantallas.length} pantallas · ${filas.length - rotas.length - paraMirar.length - redirigen.length} bien · ` +
    `${rotas.length} rotas · ${paraMirar.length} para mirar · ${redirigen.length} redirigen · ${sinRecorrer.length} sin recorrer`
);
imprimir("ROMPE", rotas.map((f) => ({ ruta: f.m.ruta, lineas: f.v.motivos })));
imprimir("MIRAR", [
  ...paraMirar.map((f) => ({ ruta: f.m.ruta, lineas: f.v.motivos })),
  ...sinDeclarar.map((p) => ({ ruta: p.patron, lineas: [`no se recorrió: ${p.porque}`] })),
  ...huerfanas.map((h) => ({ ruta: "lib/core/recorridoDePantallas.ts", lineas: [h] })),
]);
imprimir(
  ROL === "lectura" ? "Redirigen (con lectura, el permiso andando)" : "Redirigen, y está declarado por qué",
  redirigen.map((f) => ({
    ruta: `${f.m.ruta} → ${f.v.redirige}`,
    lineas: REDIRECCIONES_ESPERADAS[f.m.patron] ? [REDIRECCIONES_ESPERADAS[f.m.patron].porque] : [],
  }))
);
imprimir(
  "No se recorrieron, porque no hay con qué",
  sinRecorrer.filter((p) => !p.sinDeclarar).map((p) => ({ ruta: p.patron, lineas: [p.porque ?? ""] }))
);
const hojas = filas.filter((f) => HOJAS_DE_IMPRESION.includes(f.m.patron) && f.m.sobra > TOLERANCIA_PX);
imprimir("Hojas de impresión, que se salen a propósito", hojas.map((f) => ({ ruta: f.m.ruta, lineas: [`${f.m.sobra} px`] })));
console.log("\n— Las cinco más lentas —");
for (const m of [...mediciones].sort((a, b) => b.ms - a.ms).slice(0, 5)) console.log(`  ${String(m.ms).padStart(6)} ms  ${m.ruta}`);

if (SALIDA) {
  writeFileSync(SALIDA, JSON.stringify({ rol: ROL, base: BASE, ancho: ANCHO_DEL_TELEFONO, filas, sinRecorrer, huerfanas }, null, 2));
  console.log(`\nTodo lo medido quedó en ${SALIDA}`);
}

const mirar = paraMirar.length + sinDeclarar.length + huerfanas.length;
console.log(`\nROMPE ${rotas.length} · MIRAR ${mirar}`);
process.exit(rotas.length > 0 ? 1 : 0);
