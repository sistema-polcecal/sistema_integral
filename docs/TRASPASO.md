# Traspaso: llevar el SdG a otro GitHub y a otro Claude

Escrito el **24/12/2026**. Es una foto: dice qué había ese día, qué de eso viaja
solo con `git` y qué no, y en qué orden retomarlo. Todo número de acá se midió
ese día contra el repositorio, el disco y la base; donde algo viene de otro
documento y no de una medición, lo dice.

Si estás leyendo esto en el repositorio nuevo, **empezá por «Para volver a
arrancar»**. El resto es para quien hace la copia.

## Lo que hay que entender antes de copiar

**El proyecto no es sólo el repositorio.** Son seis cosas, y `git` lleva una:

| Qué | Dónde vive | ¿Cambia con la mudanza? |
|---|---|---|
| El código y los documentos | GitHub, `sistema-polcecal/sistema_integral` | **Sí**: es lo que se copia |
| La app desplegada | Vercel, proyecto `sistema-integral` de la cuenta `sistemapolcecalpolysan` | No se copia: **se reconecta** al repo nuevo |
| La base, los archivos y el login | Supabase | No |
| Planillas, Drive, Calendar, correo | Google (una cuenta de servicio y dos Apps Script) | No |
| Contabilidad y reloj | Odoo y Lenox | No |
| Lo que Claude sabe del proyecto | `CLAUDE.md` y `docs/` (viajan), y la **memoria** en el disco de esta PC (no viaja) | **Sí** |

Cambiar de GitHub no toca la base ni las planillas. Lo que sí puede romper
producción es **cómo quede conectado Vercel**, y eso está más abajo.

## Qué copiar

### 1. Lo que `git` lleva — pero no alcanza con clonar `main`

`origin/main` es la verdad de producción: **2.817 commits, el último `4d97e092`
del 24/12/2026**. Pero el `main` de esta carpeta está **225 commits atrás**, así
que copiar «el `main` local» lleva un proyecto de hace semanas. Lo que va al repo
nuevo es `origin/main`.

Además hay **13 ramas que existen sólo en esta PC** (GitHub no las tiene). Se
simuló la fusión de cada una contra `origin/main`, sin tocar nada:

| Rama | Último commit | Qué es | Contra `main` |
|---|---|---|---|
| `worktree-ot-atrasadas-avisos` | 24/12 | Las guardias de 20 a 00 (Mantenimiento + Agenda), 14 commits | Entra limpia, aporta 18 archivos |
| `gestion-reunion-y-plan` | 24/12 | **Gestión**, el módulo quince: reunión semanal y plan, 7 commits | Entra limpia, aporta 20 archivos |
| `permisos-por-seccion` | 24/12 | Las pestañas de Calidad se dan por separado, 3 commits | Entra limpia, aporta 31 archivos |
| `sincronizaciones-despliegue-canonico` | 18/12 | Compras: el predictor que enlaza la comparativa (14 commits sin publicar) | Choca en 8 archivos |
| `turnos-de-la-semana` | 30/11 | RRHH: los turnos de la semana, 14 commits | Choca en 5 — su migración **sí** está en `main`, así que una parte llegó por otro camino |
| `worktree-simbolo-de-informacion` | 30/11 | Administración: cambiar el correo de una persona, 2 commits | Choca en 4 |
| `pr14` | 18/11 | Mantenimiento: la pestaña «Mes», 2 commits | Choca en 11 |
| `imprimir-el-mes-de-ordenes` | 23/11 | — | **Nada nuevo**: ya está en `main` |
| `molinos-respaldo`, `respaldo-main-antes-de-alinear-20260922`, `respaldo-alimentacion-pre-rebase`, `respaldo-antes-del-rebase`, `respaldo-rebasado` | sep. a dic. | Respaldos sacados antes de un rebase | Chocan; son red de seguridad, no trabajo en curso |

«Choca» no quiere decir que haya trabajo perdido: en un repo donde se rebasa
seguido, lo mismo suele haber llegado a `main` con otro commit. Quiere decir que
**nadie lo comprobó**, y por eso se copian igual.

Y un `git stash` (`stash@{0}`, sobre un `main` viejo, 23 archivos). El stash **no
viaja con ningún `push`**; el paso 3 de abajo lo convierte en rama.

### 2. Lo que está sin commitear — no lo lleva ningún `push`

| Dónde | Qué |
|---|---|
| Carpeta principal | 57 archivos modificados (27 ya son idénticos a `origin/main`; **30 difieren**) y 111 sin seguimiento (de los 155 archivos que suman, **91 no están en `main`**) |
| Worktree `hungry-lovelace-e5f462` | 3 archivos de Mantenimiento modificados (`OrdenesClient.tsx`, `filtrosOt.ts` y su test) |
| Worktree `practical-gates-51a32f` | Un spec y un plan sin seguimiento (`2026-11-18-mantenimiento-fecha-movida-a-mano`) |
| Otros 7 worktrees | Sólo `.claude/settings.local.json` (permisos de la sesión; no es trabajo) |

De los 30 que difieren en la carpeta principal **no se sabe cuáles son trabajo a
medias y cuáles son simplemente la versión vieja**, porque esa carpeta está en
una rama 216 commits atrás de `main`. No se intentó separarlos: decidirlo es
leer cada uno. Por eso el paso 1 es copiar la carpeta entera.

Entre lo que no está en `main` hay siete diseños y planes
(`docs/superpowers/`): `el-simbolo-de-informacion` (plan),
`un-solo-formulario-de-ot` (plan), `compras-el-presupuesto-entra-como-viene`
(plan), `gestion-reunion-y-plan` (spec y plan), `avisar-las-novedades-al-instante`
(spec) y `compras-informe-mensual` (spec).

### 3. Lo que `.gitignore` deja afuera — y sin esto no arranca

| Archivo | Para qué | Si falta |
|---|---|---|
| `.env.local` | 31 variables: Supabase, la cuenta de servicio de Google, los ids de las planillas, Odoo, Lenox, el correo, AI Gateway | No arranca ni `npm run dev` ni ningún script |
| `scripts/pcrobot/.env` y `scripts/pcrobot/config/` | La subida de los zips del PC Robot (incluye `cuenta-de-servicio.json`, una clave privada) | No se puede reinstalar el subidor |
| `.vercel/` | El enlace de la carpeta con el proyecto de Vercel | Se rehace con `vercel link` |
| `graphify-out/`, `.superpowers/`, `.gstack/`, `public/pdfjs/`, `node_modules/`, `.next/` | Se regeneran | Nada |

Los **nombres** de las variables y qué hace cada una están en
[VARIABLES-VERCEL.md](VARIABLES-VERCEL.md); los **valores** viven en Vercel y en
`.env.local`. `vercel env pull` **no sirve para recuperarlos**: 57 de las 69 son
sensibles y vuelven vacías. `.env.local` se copia a mano, por un medio privado,
y **nunca se commitea**.

### 4. Lo que es tuyo y no es del proyecto

En la raíz hay archivos personales sin seguimiento que no tienen que ir al
repositorio: los `Trabajo Integrador.*`, los cinco `Polysan - *.xlsx`,
`Bibliografia.md`, las dos notas de análisis financiero y conclusión, y las
carpetas `imagenes/` y `entregas/`. Van con la copia de la carpeta (paso 1), no
con `git`.

### 5. Lo de GitHub que no es `git`

No viaja con ningún `push` y hay que recrearlo en el repo nuevo
(*Settings → Secrets and variables → Actions*):

| Tipo | Nombre | Quién lo usa |
|---|---|---|
| Secret | `CRON_SECRET` | Los workflows que disparan una sincronización a mano |
| Secret | `GOOGLE_SERVICE_ACCOUNT_JSON` | Los dos respaldos |
| Secret | `SUPABASE_DB_URL` | `backup.yml` |
| Secret | `BACKUP_PASSPHRASE` | `backup.yml` — cifra el dump con GPG. **Tiene que ser la misma frase**: con otra, los respaldos viejos y los nuevos se abren con claves distintas; y sin ninguna el dump sube **sin cifrar**, y son datos de sueldos |
| Variable | `APP_URL` | Todos |
| Variable | `GOOGLE_DRIVE_BACKUPS_FOLDER_ID` | Los dos respaldos |

GitHub no deja leer un secret ya guardado: los valores salen de donde se
generaron (Vercel para `CRON_SECRET`, Supabase para la URL de la base, el JSON de
Google, y la frase del respaldo de donde la tengas anotada — ver
[RESPALDO.md](RESPALDO.md)). Tampoco viajan los pull requests ni el historial de
corridas de Actions.

**En Actions hay sólo dos relojes**: `backup.yml` (todos los días 06:00 UTC) y
`respaldo-sheets.yml` (lunes 03:00 UTC). Los otros once workflows se disparan a
mano. Los crons de verdad —19— están en `vercel.json` y no dependen de GitHub.

### 6. Lo de Claude

`CLAUDE.md`, `docs/` y `.claude/launch.json` viajan con el repo. Lo que **no**
viaja está en `C:\Users\Usuario\.claude\`:

| Qué | Dónde | ¿Se copia? |
|---|---|---|
| **La memoria del proyecto** (45 archivos) | `projects\C--Users-Usuario-Desktop-SdG-PP\memory\` | **Sí, es lo más valioso**: las trampas que ya costaron (worktrees que borran `node_modules`, el push que arrastra commits ajenos, `tsc` sin memoria, Odoo local que es staging) |
| Instrucciones globales | `CLAUDE.md` (tres renglones, sobre `/graphify`) | Sí |
| Skills | `skills\` (gstack y graphify) | Sí, o reinstalar |
| Plugins | `settings.json` → `enabledPlugins` | Se reinstalan: superpowers, context7, frontend-design, playwright, ralph-loop, firebase, mcp-apps, vercel, skill-creator, github |
| Las conversaciones | `projects\C--Users-Usuario-Desktop-SdG-PP*\` (115 sesiones y 21 carpetas de worktree, 2,7 GB) | Opcional: es historial, no hace falta para trabajar |
| El login | `.credentials.json`, `.claude.json`, `policy-limits*`, `remote-settings*` | **No**: son de la cuenta actual |

La carpeta de la memoria **se llama como la ruta del proyecto**, con los
separadores cambiados por guiones. Si el proyecto queda en otra ruta, la memoria
va a la carpeta que corresponda a esa ruta: abrí el proyecto una vez con el
Claude nuevo para que la cree y copiá los 45 archivos adentro de su `memory\`.

Si «otro Claude» es **otra cuenta en esta misma PC y este mismo usuario de
Windows**, no hay nada que copiar: esa carpeta es del usuario de Windows y no de
la cuenta. Sólo hay que volver a autorizar los conectores, que sí son de la
cuenta (Vercel, Supabase, GitHub).

## Los pasos, en orden

### Paso 1 — Copia entera de la carpeta, antes de tocar nada

Es la red: se lleva lo commiteado, lo que no, las 54 ramas, los 30 worktrees, el
stash, `.env.local` y los archivos personales. `/XJ` importa: los worktrees
tienen `node_modules` como enlace y sin eso la copia entra por ellos.

```powershell
robocopy "C:\Users\Usuario\Desktop\SdG PP" "D:\respaldo-sdg-2026-12-24" /E /XJ /XD node_modules .next /R:1 /W:1
```

Y la memoria de Claude, aparte:

```powershell
robocopy "C:\Users\Usuario\.claude\projects\C--Users-Usuario-Desktop-SdG-PP\memory" "D:\respaldo-sdg-2026-12-24\_memoria-de-claude" /E
```

### Paso 2 — Crear el repositorio nuevo, **vacío y privado**

Sin README, sin `.gitignore`, sin licencia: si nace con un commit, el `push` del
paso 3 choca.

### Paso 3 — Subir el historial

Primero lo que GitHub ya tiene (las 23 ramas remotas), con un clon espejo:

```powershell
git clone --mirror https://github.com/sistema-polcecal/sistema_integral.git sdg-espejo
```

```powershell
git -C sdg-espejo push --mirror https://github.com/CUENTA-NUEVA/REPO-NUEVO.git
```

Van a salir errores sobre `refs/pull/…`: son los pull requests, GitHub no deja
escribirlos y no importan. Las ramas entran igual.

Después, desde la carpeta del proyecto, lo que sólo existe en esta PC. El stash
se vuelve rama para poder viajar:

```powershell
git branch respaldo-del-stash "stash@{0}"
```

```powershell
git remote add nuevo https://github.com/CUENTA-NUEVA/REPO-NUEVO.git
```

```powershell
git push nuevo worktree-ot-atrasadas-avisos gestion-reunion-y-plan permisos-por-seccion sincronizaciones-despliegue-canonico turnos-de-la-semana worktree-simbolo-de-informacion:simbolo-de-informacion-local pr14 imprimir-el-mes-de-ordenes molinos-respaldo respaldo-main-antes-de-alinear-20260922 respaldo-alimentacion-pre-rebase respaldo-antes-del-rebase respaldo-rebasado respaldo-del-stash
```

Dos de esas ya existen en GitHub con el mismo nombre, y no se portan igual:
`sincronizaciones-despliegue-canonico` es un avance directo y entra sola;
`worktree-simbolo-de-informacion` **diverge** de la de GitHub (812 commits allá
que acá no están, 2 acá que allá no), así que con su nombre el `push` se
rechazaría. Por eso el comando la sube como `simbolo-de-informacion-local`.

**No usar `git push nuevo --all` desde esta carpeta**: empujaría el `main` local,
que está 225 commits atrás.

Comprobación: en el repo nuevo, `main` tiene que terminar en el commit que
agregó este documento —el siguiente a `4d97e092`— o en algo posterior, y tiene
que haber **36 ramas**: las 23 del espejo más 13 nuevas.

### Paso 4 — Los secretos de Actions

Los seis de la tabla de arriba. Hasta que estén, los dos respaldos fallan en el
repo nuevo; mientras tanto siguen corriendo en el viejo.

### Paso 5 — Vercel: reconectar, **no crear**

En el proyecto `sistema-integral`: *Settings → Git → Disconnect* y conectar el
repositorio nuevo (la cuenta de Vercel necesita la app de GitHub instalada en la
cuenta nueva). Las variables de entorno, el dominio y los crons quedan como
están, porque son del proyecto de Vercel y no del repo.

**No importar el repo nuevo como un proyecto nuevo de Vercel.** Eso ya pasó: un
segundo proyecto con las credenciales de la base estuvo escribiendo en
producción del 24/10 al 19/11/2026, y no hay ningún candado contra dos corridas
simultáneas. La sección «Hay un segundo despliegue escribiendo en esta base» de
`CLAUDE.md` cuenta cómo se detecta: filas nuevas en `sincronizaciones` con
`canonico = false`.

### Paso 6 — Apagar el repo viejo

Cuando el nuevo despliega bien: en el viejo, *Settings → Actions → Disable*
(si no, corren dos respaldos por día al mismo Drive) y archivarlo. No borrarlo
hasta haber comprobado el paso 3.

### Paso 7 — El Claude nuevo

Clonar el repo nuevo, copiar `.env.local`, abrir la carpeta con Claude, copiar
la memoria a la carpeta que corresponda a esa ruta, reinstalar los plugins y
volver a autorizar los conectores. Lo primero que hay que pedirle es que lea
`CLAUDE.md` y este documento.

## Para volver a arrancar

```powershell
git clone https://github.com/CUENTA-NUEVA/REPO-NUEVO.git "SdG PP"
```

```powershell
npm ci
```

Copiar `.env.local` a la raíz y después:

```powershell
npm run dev
```

El CI usa **Node 22** (`.github/workflows/verificar.yml`); no hay `.nvmrc`. En
esta PC corre Node 25.9 y anda. Antes de dar por buena una tarea, lo de «Cómo se
verifica» de `CLAUDE.md`: `npm test`, `npm run tipos` (y no `npx tsc`, que muere
sin memoria), el build con `NODE_OPTIONS=--max-old-space-size=8192`, y
`node scripts/revisar-arbol-commiteado.mjs`.

Tres cosas que muerden el primer día:

- **`next build` con `npm run dev` levantado deja la app en 500.** Parar el dev
  server antes.
- **Esta versión de Next no es la que conocés.** Leer
  `node_modules/next/dist/docs/` antes de escribir código.
- **El Odoo de `.env.local` es el de pruebas**, no producción, y se parece tanto
  que la confusión no se nota.

## Qué está hecho

Medido sobre `origin/main` el 24/12/2026:

- **Catorce módulos en producción** en https://www.polcecalpolysan.app — RRHH,
  Remises, Mantenimiento, Compras, Inventario, Producción, Despacho, Facturación,
  Cantera, Calidad, Taller Vial, Trituración, Seguridad e Higiene y Ventas—, más
  lo transversal: Agenda, Disponibilidad, Mensajería interna, Tareas entre áreas,
  Asistente y los avisos por push. La lista de verdad es `MODULOS_ORDEN` en
  `lib/core/access.ts`.
- **354 rutas de API y 598 archivos de test.**
- **Las 242 migraciones de `main` están aplicadas**, hasta donde se puede
  comprobar desde afuera: se comparó cada `create table` y cada `add column`
  contra lo que la base expone (180 tablas y vistas) y **no falta ninguno**. Eso
  cubre 150 de las 242; las otras 92 sólo tocan policies, funciones, índices o
  datos, y eso **no se comprobó**.
- **`CLAUDE.md` dice que la migración `20261224094556` (no conformidades de
  Calidad) no está aplicada, y sí lo está**: la tabla contesta 200 con 0 filas.
  Lo que sigue siendo cierto de ese renglón es que ninguna pantalla se abrió en
  un navegador.
- **19 crons en `vercel.json`** y los dos respaldos en Actions.
- El segundo despliegue que escribía en la base **se borró el 19/11/2026**.

## Qué falta

**Trabajo empezado que no está en `main`** (las ramas de la primera tabla). Por
orden de lo que conviene mirar primero:

1. `gestion-reunion-y-plan` — el módulo quince, empezado el 24/12. Tiene spec y
   plan; el plan dice en qué tarea quedó.
2. `worktree-ot-atrasadas-avisos` — las guardias de 20 a 00. Plan en ocho tareas.
3. `permisos-por-seccion` — falta lo que la revisión de Calidad dejó abierto.
4. `sincronizaciones-despliegue-canonico`, `turnos-de-la-semana`,
   `worktree-simbolo-de-informacion` y `pr14` — antes de seguir, **comprobar qué
   de cada una ya está en `main`**: chocan, y parte llegó por otro camino.

**Hecho y sin usar o sin probar**, según `CLAUDE.md` de `main` (no remedido):

- Ventas — CRM: migraciones aplicadas, cinco tablas con 0 filas, ninguna pantalla
  abierta en un navegador. [VENTAS-CRM.md](VENTAS-CRM.md), «Lo que falta antes de
  usarlo».
- Calidad — alimentación: tablas creadas, `scripts/importar-alimentacion.mts`
  nunca se corrió.
- Calidad — no conformidades y Tareas entre áreas: sus tablas tienen 0 filas
  (esto sí se midió el 24/12/2026).
- Agenda: probada sólo con eventos de ejemplo. [AGENDA.md](AGENDA.md), «Lo que
  sólo se puede comprobar en la primera corrida real».

**Acordado y sin empezar:**

- **Las planillas las llena el sistema** (19/10/2026): dar vuelta los cinco
  espejos donde hoy manda la planilla.
  [Spec](superpowers/specs/2026-10-19-las-planillas-las-llena-el-sistema-design.md).
- **App instalable, fases 3 y 4**: leer sin señal y cargar sin señal.
  [Spec](superpowers/specs/2026-10-16-app-instalable-design.md).
- La mudanza de la base a San Pablo: hay diseño, plan y herramientas
  (`scripts/mudanza/`), del 22/09/2026, sin ejecutar.

**Deuda conocida**, toda explicada en `CLAUDE.md`:

- `npm run lint` y `revisar-responsive` no están en el CI.
- Tres pantallas con `<select>` nativo sin migrar (`cantera/destape/cargar`,
  `cantera/voladuras/[codigo]`, `trituracion/partes`).
- `laPlanillaEncogio` existe y ningún llamador la enciende.
- No hay candado contra dos corridas simultáneas de una sincronización.
- `PresupuestoForm.tsx` conserva un `num()` que lee `"12.500"` como 12,5.

**Decisiones de datos que son tuyas:** las 37 condiciones de Seguridad e Higiene
sin sector y sus cinco fechas dudosas (en `CLAUDE.md`, con la evidencia de cada
una), y lo que queda en [FACTURACION.md](FACTURACION.md), «Lo que queda
pendiente».

## Lo que este documento no sabe

- **Cuáles de los 30 archivos modificados de la carpeta principal son trabajo a
  medias.** No se leyeron uno por uno.
- **Si las 92 migraciones sin tablas ni columnas están aplicadas.** No hay tabla
  de control y desde PostgREST no se ven policies ni funciones.
- **Qué hay dentro de cada rama que «choca».** Se midió que chocan, no qué de
  ellas falta en `main`.
- **Si el Claude nuevo va en esta PC o en otra**, que es lo que decide si la
  memoria se copia o ya está.
