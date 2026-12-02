/**
 * Dice si un nombre de base de Odoo es el de la instancia que se le pregunta.
 *
 *   npx tsx scripts/probar-base-de-odoo.mts polcecal-production-12345678
 *   npx tsx scripts/probar-base-de-odoo.mts mi-base https://otra.odoo.com
 *
 * No necesita la API key y no lee `.env.local`: autentica a propósito con un
 * usuario inventado. Los dos estados que importan los contesta PostgreSQL
 * **antes** de mirar credenciales, así que una clave de mentira alcanza — y es
 * preferible, porque así esto se puede correr sin tener nada configurado y sin
 * dejar intentos fallidos sobre el usuario de integración de verdad.
 *
 * ── PARA QUÉ ────────────────────────────────────────────────────
 *
 * `ODOO_DB` no se puede adivinar: en Odoo.sh lleva el id del build, que es un
 * número de ocho cifras (se probaron diez variantes razonables del nombre de la
 * empresa antes de encontrarlo la primera vez, y seis más el 01/12/2026). Sale
 * de la sesión del navegador, con el `fetch` a `get_session_info` que está en
 * docs/ODOO-INTEGRACION.md. Lo que hace este script es lo otro: **verificar el
 * candidato antes de guardarlo en Vercel**, donde la variable es `sensitive` y
 * no se puede volver a leer para comprobar qué quedó.
 *
 * Y hace falta cada vez, no una sola: el id del build cambia con cada redeploy
 * de la instancia, así que esto se rompe sin que nadie toque el código.
 *
 * ── LOS CUATRO ESTADOS ──────────────────────────────────────────
 *
 * El tercero y el cuarto son éxito; los dos primeros, no, y se parecen:
 *
 * - `does not exist` — el nombre no es de ninguna base. Probá otro.
 * - `permission denied` / `CONNECT privilege` — **la base existe pero es de
 *   otra instancia**. Es el error de cruzar la URL de una con la base de otra,
 *   que es lo que pasó el 01/12/2026 al conectar producción: se cambió la URL
 *   y la base quedó apuntando al build de staging. En la app se ve como un
 *   `psycopg2.OperationalError` que habla de una IP privada y de privilegios
 *   de Postgres, o sea que parece cualquier cosa menos un nombre mal pegado.
 * - `result: false` — es ésta. Las credenciales están mal porque son
 *   inventadas, que es lo que queríamos.
 * - `result: <uid>` — es ésta, y encima las credenciales andan.
 */

const base = process.argv[2];
const url = (process.argv[3] ?? "https://polcecal.odoo.com").replace(/\/+$/, "");

if (!base) {
  console.error("Falta el nombre de la base.");
  console.error("  npx tsx scripts/probar-base-de-odoo.mts <base> [url]");
  process.exit(2);
}

const respuesta = await fetch(`${url}/jsonrpc`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    method: "call",
    id: 1,
    params: {
      service: "common",
      method: "authenticate",
      // Inventados a propósito: ver el encabezado.
      args: [base, "no@existe.invalido", "clave-invalida", {}],
    },
  }),
});

if (!respuesta.ok) {
  console.error(`${url} contestó HTTP ${respuesta.status}. Revisá la URL.`);
  process.exit(1);
}

const cuerpo = (await respuesta.json()) as {
  result?: number | false;
  error?: { data?: { message?: string } };
};

console.log(`Instancia: ${url}`);
console.log(`Base:      ${base}\n`);

if (cuerpo.error) {
  const mensaje = (cuerpo.error.data?.message ?? "").trim();
  if (/permission denied|CONNECT privilege/i.test(mensaje)) {
    console.log("ES DE OTRA INSTANCIA.");
    console.log("La base existe en el cluster, pero este servidor no tiene permiso");
    console.log("de conectarse a ella: es de otro build. Casi siempre quiere decir");
    console.log("que ODOO_URL y ODOO_DB quedaron cruzadas.\n");
    console.log(mensaje);
    process.exit(1);
  }
  if (/does not exist/i.test(mensaje)) {
    console.log("NO EXISTE. El nombre no es de ninguna base de este servidor.\n");
    console.log(mensaje);
    process.exit(1);
  }
  console.log("Respuesta que este script no sabe clasificar:\n");
  console.log(mensaje || JSON.stringify(cuerpo.error));
  process.exit(1);
}

if (cuerpo.result === false) {
  console.log("ES ÉSTA. La base existe y es de esta instancia.");
  console.log("(Las credenciales dieron mal porque se mandaron inventadas, que es lo correcto.)");
  process.exit(0);
}

console.log(`ES ÉSTA, y además autenticó: uid ${cuerpo.result}.`);
console.log("Ojo: eso quiere decir que el usuario inventado entró, que no debería pasar.");
process.exit(0);
