# La casilla que no es un buzón del Workspace

**03/12/2026.** Un usuario activo del SdG cuyo email no existe como casilla de
Google deja `agenda/canales` en rojo para siempre, y nada conecta la causa con
el efecto. Esto decide qué hace el sistema con él.

## Lo que pasó, medido

`casillasActivas()` ([lib/agenda/canales.ts](../../../lib/agenda/canales.ts))
devuelve el email de **todo usuario activo**, y por cada uno se abre un canal de
Google impersonando esa casilla. Si no es un buzón del Workspace, Google
contesta en el canje del token:

```
Google OAuth: {"error":"invalid_grant","error_description":"Invalid email or User ID"}
```

`ponerAlDiaLosCanales` no tira por eso —cada casilla va por su cuenta y el fallo
vuelve en `fallos`, nombrada—, pero
[app/api/cron/agenda/route.ts](../../../app/api/cron/agenda/route.ts) marca la
fase entera con `ok: c.fallos.length === 0`. **Una casilla mala pone el recurso
en fallo en cada corrida, para siempre.**

La cronología, leída de `sincronizaciones` el 03/12/2026:

| | |
|---|---|
| Última corrida buena de `agenda/canales` | 24/11/2026 00:00:27 |
| Se creó el usuario `prueba.compras@polcecal.com` | 24/11/2026 00:04:35 |
| Primera corrida fallida | 24/11/2026 00:10:27 — la siguiente |
| Se desactivó esa cuenta a mano | 03/12/2026, entre 14:09 y 14:10 |
| Primera corrida verde | 03/12/2026 14:20:27 (`ok`, 0 filas, sin error) |

**La racha fue de 1.381 corridas fallidas seguidas**, 9,6 días. El 1.391 que
circuló antes son *todas* las fallidas de ese recurso en la historia de la
tabla, no la racha; el número del tablero es 1.381.

Dos cosas que explican el tamaño y que no se deducen del código:

- **El cron de la Agenda corre cada 10 minutos** (`0,10,20,30,40,50 * * * *` en
  `vercel.json`), no «a las 5 UTC» como afirma hoy el docstring de su route. Son
  **144 canjes de token por día** contra un buzón que ya se sabe que no existe.
  Ese comentario es falso y se corrige acá.
- **Los otros 17 canales se abrían y renovaban perfecto todo ese tiempo.** Lo
  único roto era el tablero: el rojo decía «la sincronización de canales está
  caída», que es mentira.

Esto ya estaba previsto y sin decidir:
[docs/AGENDA.md](../../AGENDA.md) dice textual que un usuario con alias
«fallaría todos los días en `agenda / canales`, nombrado, y **habría que decidir
qué hace el sistema con él**». Ésta es esa decisión.

## El porqué

Decisión del usuario, textual: **«Siempre es un error, todos tienen casilla del
Workspace.»** Un usuario activo del SdG sin buzón nunca es legítimo. Entonces el
sistema no tiene que tolerarlo como un hecho conocido: tiene que **impedirlo al
crear el usuario** y, mientras exista, **nombrarlo fuerte y dejar a quien mira
en la pantalla donde se arregla**.

Y el rojo tiene que dejar de mentir: `agenda/canales` está sano —diecisiete de
dieciocho canales vivos— y lo que hay es una fila mal cargada.

## Las tres fases fallan igual, y eso casi se pasa por alto

El cron tiene tres fases y **las tres impersonan cada casilla**: `canales` para
abrir el canal, `barrido` para releer los eventos futuros de esa casilla
(`revisarLaCasilla` → `leerEvento`) y `pendientes` para reescribir lo que quedó
sin escribir. El mismo `invalid_grant` cae en el `fallos` de cada una y las
tres se ponen en rojo para siempre por el mismo motivo.

El 24/11 sólo se puso en rojo `canales` **de casualidad**: esa cuenta de prueba
no tenía ni un evento, así que `barrido` nunca llegó a pedirle un token a
Google por ella.

Y el caso que de verdad importa invierte el orden. A quien se va de la empresa
y le borran el buzón **le queda el canal vivo**, así que `canalesARenovar` no lo
devuelve hasta 48 h antes de que venza: `canales` no lo detecta en días,
mientras `barrido` falla cada diez minutos. **La fase que detecta rápido es
justo la que este diseño dejaba afuera en su primera versión.** Medido el
03/12/2026: hay 10 eventos futuros en 2 casillas, así que hoy el agujero es
angosto — lo que dice que todavía no mordió, no que esté cerrado.

Por eso el arreglo es de las tres fases y la clasificación vive en
`lib/core/google.ts`, al lado de `obtenerToken`, que es por donde pasan las
tres.

## Objetivos

1. `agenda/canales`, `agenda/barrido` y `agenda/pendientes` dejan de ponerse en
   rojo porque una casilla no es un buzón.
2. El buzón inexistente queda **nombrado**, y el aviso deja a quien lo abre en
   `/administracion/usuarios`, que es donde se arregla.
3. Crear un usuario con un email que no es casilla del Workspace **se niega**,
   con el motivo escrito.

## No-objetivos

- **Una tabla de excepciones: gente de la que no se espera buzón.** La regla
  «todos tienen casilla del Workspace» vale también para la cuenta de un chofer
  de Remises, así que no hay a quién exceptuar y la tabla no necesita saberlo.
- **Permitir editar el email de un usuario.** Hoy el `PUT` de
  `/api/administracion/usuarios/[id]` no toca `email` —sólo nombre, apellido,
  rol, `activo` y el permiso del asistente—, y no se agrega. La consecuencia hay
  que decirla donde se ve el problema: la salida es **desactivar y volver a
  crear** con la casilla correcta, y el cartel de la pantalla lo dice, porque si
  no manda a alguien a buscar un campo que no existe.
- **Cerrar el canal huérfano.** Sobra uno, `procedimientos@polcecal.com`, de un
  usuario que ya no está activo: venció el 02/12 y Google lo suelta solo. Es el
  comportamiento documentado («los canales de un usuario que ya no está activo
  no se cierran: se dejan vencer») y no se toca, para que el próximo que lo vea
  sepa que no es una fuga.
- **Una cuarta familia de excepción en `REGISTRO`.** Sería apagar la vigilancia
  de un recurso que sí se vigila: `agenda/canales` tiene que seguir en rojo
  cuando se rompe de verdad.

## Anti-objetivos

El que manda sobre todo el diseño:

> **Las tres fases en verde con la Agenda ciega** — `agenda/canales` sin un
> canal abierto, o `barrido` sin haber comparado un solo evento.

El día que se rompa la delegación de dominio o caduque la credencial fallarían
**todas** las casillas. Si cada una se saltea en silencio, el recurso queda
verde mientras la Agenda está ciega — que es peor que el problema de hoy. Lo que
separa los dos casos y cómo se defiende está en «La clasificación», abajo.

El segundo: **un rojo que no es un defecto**. Es la regla de la casa —un fallo
esperado que se ve igual que uno real entrena a no mirar ninguno— y es
exactamente lo que pasó estos nueve días.

## Restricciones

- **La migración la corre una persona a mano** en el editor SQL de Supabase. El
  código que nombre la tabla nueva no se mergea antes de que esté aplicada, y el
  PR lleva el SQL listo para copiar.
- La policy nueva llama a su función **envuelta**: `using ((select es_admin()))`.
- Se verifica con tests sobre funciones puras y el Supabase de mentira
  (`lib/core/supabaseDeMentira.ts`). Contra producción ya no hay nada que
  reproducir: el buzón malo se desactivó.

## Aproximaciones

Las tres se conversaron con la decisión «siempre es un error» ya tomada.

**A — Sólo prevención al alta.** Validar el email contra Google en el `POST` y
nada más. *Descartada:* resuelve el caso de ayer y ninguno más. No destraba el
rojo si el usuario ya está, y no ve a la persona que se va y a la que le borran
el buzón del Workspace con el usuario del SdG todavía activo, que por la misma
regla es el mismo error. Queda como **una parte** de la solución, no como la
solución.

**B — La clasificación más una tercera fila de `sincronizaciones`.** Reconocer
el error angosto, sacarlo de `fallos`, y declarar en `REGISTRO` un recurso
`agenda/casillas-sin-buzon` que esté en rojo mientras haya alguno. *Trade-off:*
no necesita migración y reusa entero el mecanismo de salud, pero el aviso lleva
a `/administracion/salud` y no a donde se arregla.

**C — B más una tabla propia y un aviso que abra la pantalla de usuarios.**
*Elegida por el usuario*, con el trade-off presentado: cuesta una migración a
mano y la ventana entre el push y el SQL, a cambio de que el aviso deje a quien
lo abre en `/administracion/usuarios` con la fila marcada.

### Una desviación de lo elegido, y es mía

**C no lleva el recurso de B.** Con la tabla y su aviso propio,
agregar además un recurso de `sincronizaciones` cuyo rojo significa lo mismo
produce **dos avisos para el mismo hecho** (`salud-agenda/casillas-sin-buzon` y
`agenda-casillas-sin-buzon`), que es el anti-patrón que este repo ya documentó
al retirar `agenda-pasos-caidos` y `agenda-salud-sin-comprobar`: «dos avisos de
salud con umbrales distintos diciendo cosas parecidas es lo que la campana
evita al salir de una sola función».

Así que de B se toma lo que importa —la clasificación angosta y las tres fases
volviendo a decir la verdad— y **no se crea un recurso cuyo rojo signifique «hay
una casilla sin buzón»**: eso lo dice el aviso propio, una sola vez.

Lo que sí hay, y es otra cosa, es un recurso para **el paso de reconciliación**
(`agenda/revision-de-casillas`, abajo), que está en rojo cuando esa escritura
falla. Los dos rojos no dicen lo mismo: uno es «hay una fila mal cargada» y el
otro es «el que vigila eso se rompió». El nombre los separa a propósito, porque
`agenda/casillas-sin-buzon` se habría leído como el primero.

Si preferís además la superficie de B —el hecho mismo como recurso de salud—,
es una línea en `REGISTRO` y se agrega; lo digo acá para que sea una elección y
no un olvido.

## El diseño

### 1. La clasificación, angosta y fallando cerrado

Una función pura en `lib/core/google.ts`, **al lado de `obtenerToken`**, porque
las tres fases pasan por ahí y ponerla en `lib/agenda/canales.ts` haría que
`barrido` y `pendientes` la importaran de un archivo que no es el suyo:

```ts
/** ¿Lo que dijo Google significa «esa casilla no es un buzón del Workspace»? */
export function esCasillaQueNoExiste(mensaje: string): boolean
```

Reconoce **una sola firma**: que el texto traiga `invalid_grant` **y**
`Invalid email or User ID`. Todo lo demás es `false`.

Esto es lo que hace seguro al arreglo, y conviene saber contra qué:

| Qué se rompió | Qué contesta Google | Dónde cae |
|---|---|---|
| Esa casilla no existe en el directorio | `invalid_grant` · `Invalid email or User ID` | **sin buzón** |
| Delegación de dominio revocada | `unauthorized_client` | fallo → rojo |
| Clave de la cuenta de servicio rota | `invalid_grant` · `Invalid JWT Signature` | fallo → rojo |
| Cuenta de servicio borrada | `invalid_grant` · `Invalid grant: account not found` | fallo → rojo |
| Cualquier otra cosa, o un texto que Google cambie algún día | no coincide | fallo → rojo |

O sea que **la dirección del error es siempre hacia el rojo**: lo que no se
reconoce se sigue tratando como falla. `invalid_grant` solo no alcanza — las dos
mitades son necesarias, y por eso se piden las dos.

**Y un segundo portón, porque la firma sola deja un hueco imaginable.** Si en
una corrida **todas** las casillas activas vinieran con esa firma, eso ya no es
una fila mal cargada sino algo del directorio entero: ahí vuelven a ser `fallos`
y el recurso se pone en rojo. Cuesta tres líneas y cierra el único caso en el
que el balde podría mentir. Con 1 de 18 no se activa nunca; con 18 de 18, sí.

**El denominador es el padrón entero y no lo que la fase consultó.** Esto
parece un detalle y es la diferencia entre arreglar el bug y reproducirlo: en
una corrida normal `canales` consulta a Google **una sola casilla** —las otras
diecisiete tienen canal vivo y no se renuevan—, así que «todas las que
consulté fallaron» sería 1 de 1 y el portón se dispararía exactamente en el
caso que esto viene a arreglar. El portón compara contra
`casillasActivas().length`: hoy, 1 de 18 no lo dispara y 18 de 18 sí.

**Y el numerador cuenta casillas y no intentos, que es lo que importa en
`barrido`.** Esa fase mira varios eventos de la misma casilla —hoy 7 y 3—, así
que una casilla sin buzón se cuenta **una vez**: en cuanto un evento suyo
contesta con la firma, se la anota y se deja de preguntar por los demás, que
van a contestar lo mismo. En `pendientes` vale igual, por evento.

### 2. Las tres fases vuelven a decir la verdad

Los tres resultados ganan **dos** campos, con la misma forma:

```ts
  /** Casillas que Google dice que no existen: es un error de dato, no una falla. */
  sinBuzon: string[];
  /** Casillas con las que esta fase llegó a Google sin ese error. */
  conBuzon: string[];
```

`abrirUno` —y sus equivalentes en las otras dos— devuelve de qué clase fue el
resultado, y cada fase reparte. Ninguna de las tres líneas del route cambia:
`ok: …fallos.length === 0` sigue igual y pasa a ser cierta, porque `fallos` ya
no las lleva.

**`conBuzon` no es simetría decorativa: es lo que permite borrar una fila.** Sin
él, la tabla sabe cuándo un buzón falta y nunca cuándo volvió.

**Lo que no se hace, y por qué:** no se escriben las casillas sin buzón en el
`error` de esa fila con `ok: true`. `barrido` hace eso con su resumen, pero
`LineaDeRecurso` de `/administracion/salud` sólo muestra el error cuando la
corrida **falló**, así que sería un diagnóstico que ninguna pantalla dibuja. El
registro durable de este hecho es la tabla.

### 3. La tabla

```sql
create table if not exists public.agenda_casillas_sin_buzon (
  usuario_id   uuid primary key references public.usuarios(id) on delete cascade,
  casilla      text        not null,
  detectado_el timestamptz not null default now(),
  visto_el     timestamptz not null default now(),
  detalle      text        not null
);
```

- **La clave es el usuario y no la casilla**, porque lo que se arregla es la
  fila de `usuarios`: así la pantalla la marca sin adivinar y la cascada la
  limpia sola si alguien borra al usuario. `casillasActivas()` pasa a devolver
  `{ id, email }` en vez de sólo el email.
- `detectado_el` **no se mueve** al reconfirmar; `visto_el` sí. Desde cuándo
  está mal y cuándo se lo confirmó por última vez son dos preguntas distintas, y
  la primera es la que dice si alguien lo viene ignorando.
- `detalle` guarda **lo que dijo Google, sin traducir**, que es la regla de la
  casa para todo fallo de un servicio ajeno.
- Policy de select envuelta y sólo para `admin_sistema`:
  `using ((select es_admin()))`. **Sin policies de escritura**: la escribe el
  cron con el cliente admin, que saltea RLS, y nadie más tiene por qué.

### 4. Quién la escribe, y cómo se limpia sola

**La reconciliación no vive adentro de ninguna fase: es un cuarto paso del
route**, en `lib/agenda/casillasSinBuzon.ts`, que corre después de las tres con
la unión de lo que cada una encontró. La decisión sale de una función pura
(`laTablaQueQueda`, con tests) y la escritura es su consecuencia:

- **upsert** de cada casilla en la unión de los tres `sinBuzon`, conservando
  `detectado_el`;
- **borrado** de toda fila cuyo usuario ya no esté activo, o cuya casilla esté
  en la unión de los tres `conBuzon`.

Las fases hablan de casillas y la tabla de usuarios, así que el paso lee
`casillasActivas()` —que pasa a devolver `{ id, email }`— y traduce. Esa misma
lectura es la que le permite borrar por «ya no está activo» sin depender de
ninguna fase. Una casilla que ninguna fase nombró y que **tampoco** está entre
las activas se borra; una que no está en el padrón y que alguna fase nombró no
se inserta, porque la tabla sólo habla de usuarios que existen.

Tres motivos para que esté afuera, y el primero es el que la obliga:

- **El camino de arreglo que indica el cartel no pasa por ninguna fase.** Apenas
  se desactiva al usuario malo, su casilla sale de `casillasActivas()`, los
  otros diecisiete tienen canal vivo y `ponerAlDiaLosCanales` se va por su
  `if (hoy.length === 0) return r;` sin tocar nada. Adentro de la fase, **la
  fila no se borraría nunca** y el aviso seguiría nombrando a alguien ya
  arreglado hasta que a algún canal ajeno le tocara renovarse, días después.
  Afuera, el borrado por «ya no está activo» sólo necesita `casillasActivas`, y
  no depende de que ninguna fase haya intentado nada.
- **Son tres fases y una sola tabla.** Con la reconciliación adentro de cada
  una, `canales` borraría lo que `barrido` acaba de escribir.
- Y así el `return` temprano no se toca: sigue siendo la optimización correcta
  de esa función.

**Lo que ninguna fase alcanzó no se borra.** Si las tres se cortan por
presupuesto de tiempo antes de llegar a esa casilla, no está ni en `sinBuzon` ni
en `conBuzon`, así que su fila queda con el `visto_el` viejo en vez de
desaparecer: olvidar un problema conocido porque no alcanzó el tiempo es la
falla cara. Es la misma razón por la que el borrado mira `conBuzon` y no «no
apareció en `sinBuzon`».

**El paso escribe su propia fila en `sincronizaciones`**, con el recurso
`agenda/revision-de-casillas` —el nombre dice «la revisión corrió», no «hay
casillas malas»— y con el texto de Postgres sin traducir cuando falla. Siendo
un cuarto paso del route ya no puede colgarse del `error` de `canales`, y un
paso que corre sin dejar rastro es exactamente lo que
`recursosSinDeclarar` existe para impedir — y el agujero que ya mordió con
`periodicas` y `ciclos`, que generaban órdenes sin anotar una sola corrida.

Va declarado en `REGISTRO` con **50 h**, el mismo número que sus dos vecinas
`canales` y `barrido`, y por el mismo motivo que ellas: **lo corre el mismo
bucle del mismo cron**, así que el silencio de una es el de la otra. Escribe
en cada corrida, haya o no casillas malas, de modo que su edad sirve de latido.

Un rojo ahí es también lo que va a pasar en la ventana entre el push y la
migración, y es la razón de que el PR diga que la migración va primero.

### 5. La prevención al alta, en las tres puertas

Hay **tres** caminos por los que una casilla sin buzón llega a estar activa, y
el que más fácil se olvida es el tercero:

| Dónde | Qué hace hoy |
|---|---|
| `POST /api/administracion/usuarios` | Crea el usuario con `activo: true` |
| `POST /api/remises/empleados/[id]/cuenta` | Crea la cuenta de un chofer; **no toca `activo`**, y el default de la columna es `true` |
| `PUT /api/administracion/usuarios/[id]` | Puede pasar `activo` de `false` a `true` |

Medido el 03/12/2026: los **18 usuarios son @polcecal.com** y **ninguno** entró
por la puerta de Remises. O sea que hoy no hay contraejemplo de la regla; lo
que se cubre es la regla, no el dato.

**El `PUT` es el que se escapa, y por un motivo concreto:** es el único donde el
email **no se escribe** sino que ya estaba. Una validación colgada del cuerpo
del request no lo ve, porque el cuerpo no trae `email` — así que lo que la
dispara es **el estado resultante** (el usuario queda activo), y no lo que vino
en el request. Un test lo fija, porque es la clase de agujero que no da error ni
se nota.

En los tres casos, **antes** de crear o reactivar nada, se le pide a Google un
token impersonando ese email. Tres finales, y los tres distintos a propósito:

| Lo que contesta Google | Qué hace el alta |
|---|---|
| La firma de «no existe» (`esCasillaQueNoExiste`) | **Se niega**, 400, nombrando la casilla y diciendo que no es un buzón del Workspace |
| Token OK | Sigue |
| No contesta, otro error, o falta `GOOGLE_SERVICE_ACCOUNT_JSON` | **No frena nada**, y la respuesta lleva un `aviso` de que no se pudo comprobar |

La tercera fila es la decisión que hay que entender, y es **el mismo criterio
angosto de la lectura, por la otra punta**: la validación sólo puede negar
cuando la firma dice «esa casilla no existe». Si el token no se pudo pedir
porque Google está caído, porque la credencial es la que está rota o porque la
variable no está, eso **no** es «la casilla no existe» y no puede negar un alta
legítima. Un alta que no se puede hacer porque el OAuth de Google está lento es
peor que el problema que esto arregla — y si de todos modos la casilla era
mala, el cron la encuentra dentro de los diez minutos y el aviso la nombra. Es
la misma forma de «fallar en la dirección segura» que el repo ya usa en el
freno de borrado de usuarios, y el motivo de que la función reconozca una sola
firma en vez de preguntar «¿salió bien?».

Cuesta un canje de token por alta. Se crearon 18 usuarios en cuatro meses.

### 6. El aviso

Una entrada nueva en `AVISOS` de [lib/home/avisos.ts](../../../lib/home/avisos.ts):

```ts
{ clave: "casillasSinBuzon",
  id: "agenda-casillas-sin-buzon",
  titulo: "Usuarios activos sin casilla en el Workspace",
  modulo: null,
  href: "/administracion/usuarios" }
```

Y en `DE_UNA_LISTA` de `lib/home/avisosDeUsuario.ts`:
`"agenda-casillas-sin-buzon": "administraElSistema"`.

Cuatro cosas que no se deducen de esas dos líneas:

- **`modulo: null` no es un olvido, y rompe a propósito un contrato que hay que
  ensanchar.** No es de ningún módulo —lo arregla quien administra el sistema,
  no quien usa la Agenda— y lo que no tiene módulo pasa siempre; quien lo frena
  es `sinLoQueNoPuedeAtender`. **Pero no es la forma de `syh-fotos-sin-respaldar`
  ni la de `salud-`, y decir que sí era falso:** el primero *sí* declara módulo
  (`seguridad_higiene`) y sólo se acota por `DE_UNA_LISTA`; la segunda es un
  prefijo dinámico de `POR_PREFIJO` que nunca entra en `MODULO_POR_AVISO`. Esta
  es una **tercera forma**: entrada de tabla, sin módulo, acotada por
  `DE_UNA_LISTA`. Y el test `«toda entrada declara su modulo, salvo las que son
  de una persona»` de `moduloDelAviso.test.ts` hoy la prohíbe —exige que toda
  entrada con `modulo === null` esté en `ES_POR_PERSONA`—.
  **Lo que se hace: ensanchar ese contrato a `null` ⇒ está en `ES_POR_PERSONA`
  **o** está en `DE_UNA_LISTA`**, y no las otras dos salidas, porque las dos
  rompen algo: meterlo en `ES_POR_PERSONA` lo dejaría fuera del movimiento y del
  resumen diario —`movimiento.ts` y `novedadAlInstante.ts` saltean ese conjunto—
  y sólo llegaría los lunes; y darle un módulo es imposible sin mentir, porque
  no hay un módulo `administracion` en `MODULOS_ORDEN`. El contrato se ensancha
  **nombrando la nueva categoría**, no aflojándolo: una entrada sin módulo que
  tampoco esté en ninguna de las dos listas tiene que seguir poniéndose en rojo,
  que es la fuga que ese test cerró.
- **No va en `ES_POR_PERSONA`.** Su número es el mismo para todos, así que entra
  normalmente en la foto diaria y en el movimiento.
- **Su número es un stock y por eso sí se puede descartar**, al revés de los
  `salud-*`, cuya racha tiene que crecer para que un descarte no los calle para
  siempre. Acá descartarlo lo calla hasta que aparezca **otra** casilla mala, y
  eso es lo correcto: es una fila que alguien tiene que arreglar, no un recurso
  que se va degradando. Mientras tanto la línea de `/administracion/usuarios`
  sigue marcada.
- **Su número sí se imprime** (no entra en `suNumeroSeMuestra` como excepción),
  porque cuenta cosas de verdad: cuántos usuarios están así.

### 7. La pantalla de usuarios

El `GET` de `/api/administracion/usuarios` trae además las filas de la tabla
nueva, y `/administracion/usuarios` marca al usuario afectado con lo que hay que
hacer: que esa casilla no existe en el Workspace, y que como el email no se
edita, la salida es desactivarlo y crearlo de nuevo bien.

**Va en una consulta aparte y no en un embed, y el error se muestra.** Dos
motivos que apuntan al mismo lado: `usuarios` ya tiene más de un camino a varias
tablas y un embed ambiguo contesta 300 sin que lo vea ningún test local; y en la
ventana entre el push y la migración la tabla no existe todavía, de modo que una
consulta aparte deja la pantalla andando sin las marcas en vez de romperla
entera. Pero **no se calla**: si esa lectura falla, la pantalla dice que no pudo
comprobarlo, que es el mismo «no sé no es todo bien» de `sinComprobar`.

### 8. Lo que se corrige de paso

- El docstring de `app/api/cron/agenda/route.ts` dice «**Corre a las 5 UTC,
  antes que todos los demás**» y hace rato que corre cada 10 minutos. Un
  comentario que afirma algo falso es un defecto.
- `docs/AGENDA.md` deja de decir «habría que decidir qué hace el sistema con
  él» y pasa a decir qué hace, con la cronología de arriba.

## Qué se testea

Todo sobre funciones puras y el Supabase de mentira; no hay nada que probar
contra producción.

- `esCasillaQueNoExiste`: el texto real que llegó el 24/11 da `true`;
  `unauthorized_client`, `Invalid JWT Signature`, `Invalid grant: account not
  found`, un 403 de Calendar, `invalid_grant` solo y la cadena vacía dan
  `false`.
- El portón de «todas fallaron»: **1 de 18 queda en `sinBuzon` aunque sea la
  única casilla que la fase consultó** —el caso de todos los días, y el que el
  denominador equivocado rompería—; 18 de 18 vuelven a `fallos`. Y que cuente
  casillas y no intentos: una casilla con siete eventos fallados cuenta una.
- `laTablaQueQueda`: qué se inserta, qué conserva su `detectado_el`, qué se
  borra —usuario desactivado, casilla que volvió a andar— y qué **no** se borra
  cuando ninguna fase la alcanzó.
- Que la unión sea de las tres: una casilla que sólo `barrido` vio —la que
  conserva su canal vivo— entra igual en la tabla.
- Las tres fases de punta a punta con el Supabase de mentira y un Google de
  mentira: una casilla mala entre diecisiete buenas deja los tres `fallos`
  vacíos, los diecisiete canales en pie y **una** fila en la tabla.
- La reconciliación corre **aunque `ponerAlDiaLosCanales` se haya ido por su
  `return` temprano**: con el usuario malo desactivado y nada que renovar, la
  fila se borra igual. Es el camino de arreglo que indica el cartel.
- Las tres puertas del alta, **y la del `PUT` keyeada en el estado resultante**:
  un `PUT` que sólo manda `activo: true`, sin `email` en el cuerpo, igual
  valida. Un alta con un buzón bueno pasa; una con la firma de «no existe» se
  niega y no crea nada; y con Google caído **las tres siguen adelante** con el
  aviso.

## Qué queda a criterio de quien lo construya

- El nombre exacto de la función pura de reconciliación y la forma de su valor
  de retorno.
- Si el conteo del aviso se cobra siempre o sólo detrás de
  `opciones.saludDelSistema` en `avisosDeLosModulos` —es un `count` sobre una
  tabla de cero filas, así que la diferencia es de prolijidad y no de costo—.
- El texto exacto del cartel en `/administracion/usuarios`, mientras diga las
  dos cosas: que la casilla no existe y que la salida es desactivar y recrear.
- Cómo se dibuja la marca (insignia al lado del email, fila en otro color).
