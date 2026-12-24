# Tareas entre áreas — el tablero

El trabajo que un área le pide a otra y que no es una OT, un requerimiento ni una
condición insegura: qué hay que hacer, **quién y para cuándo**, a la vista de
todos. Diseño:
[spec](superpowers/specs/2026-12-22-tareas-entre-areas-design.md) ·
[plan](superpowers/plans/2026-12-22-tareas-entre-areas.md). Acá quedan las
decisiones y las trampas que no se deducen del código.

**No es un módulo.** No está en `MODULOS_ORDEN`, la ve y la carga cualquiera con
sesión, y se entra por la pestaña «Tareas» de la Agenda (`/agenda/tareas`): el
menú no ganó ninguna entrada. Vive en `app/(app)/agenda/tareas`, `lib/tareas` y
`app/api/tareas`. **No se llama «tablero»** en el código a propósito: acá esa
palabra ya quiere decir pantalla de resumen con indicadores.

## Lo primero, para quien despliegue

**La migración `20261222195107_tareas_entre_areas.sql` va antes del código y se
aplicó el 24/12/2026.** Si alguien lee esto en otra base, que se lo pregunte a
la base y no a este renglón: sin ella el tablero dice que no pudo leer las
tareas, la campana **calla sin error** (el conteo cae en 0) y la Agenda no
cambia.

**Lo que se comprobó contra Postgres ese día**, que hasta entonces estaba
deducido y es lo que no podía ver ningún test —los tests usan el Supabase de
mentira o leen el SQL como texto—:

- Las dos tablas contestan con todas las columnas que el código nombra.
- **Los dos embebidos resuelven, y los nombres de clave foránea eran los
  correctos**: `tareas_responsable_id_fkey` y `tareas_creado_por_fkey` estaban
  **deducidos** de la convención de Postgres, y un nombre errado habría dado un
  400, o un `300 PGRST201` si el embebido no los nombrara.
- El `order` sobre el alias embebido (`pasos.order=orden`) anda. Si no, el
  tablero contestaba 400 entero.
- **El `check` de `mensajes.entidad_tipo` acepta `tarea` y sigue rechazando un
  tipo inventado**, con un `23514` que nombra `mensajes_entidad_tipo_check`: o
  sea que quedó **una sola** restricción y es la nueva. Las dos mitades hacen
  falta — si el bloque hubiera borrado la vieja sin reponerla, el tipo
  inventado también habría entrado. Se probó creando una fila sin autor ni
  menciones (así no sale ningún correo) y borrándola; `mensajes` volvió a cero,
  que es donde estaba: **esa tabla no tenía ni una fila**, así que ese `check`
  no lo había ejercido nunca nadie.
- Con la clave pública y sin sesión, las dos tablas devuelven vacío: las
  policies son `to authenticated`.

**Lo que sigue sin probarse**, y conviene no confundirlo con lo de arriba:
**nada se abrió en un navegador** —el modal y su borrador, las columnas en 343
px, el enlace `?tarea=` y que abrir el hilo marque la mención como leída—;
**el trigger de `creado_por` no se ejerció**; y las policies se miraron por las
dos puntas extremas (servicio y anónimo), **no con una sesión real**, que es el
único camino por el que entra la gente. Nada se creó todavía desde la propia
aplicación.

## Qué no es, y por qué no duplica lo que ya hay

Sólo lo que hoy no tiene dónde anotarse. Medido el 21/12/2026 había 64 OT
abiertas, 585 requerimientos en curso y 41 condiciones sin ejecutar: ~690 cosas
que ya tienen dueño y fecha. Volver a tipearlas haría de esto el sexto lugar que
contesta «quién tiene que hacer qué», y ése no lo actualiza nadie. Leerlas desde
acá, y que una tarjeta apunte a una OT, es la pieza 2 del spec; el calendario de
mes y los eventos sin hora, la 3. Ninguna está empezada. **La fecha de una
tarjeta no va al Google Calendar de nadie.**

## Por qué no cuelga de `agenda_eventos`

Es lo primero que se intenta cuando el pedido es «un tablero junto con la
agenda». Medido el 22/12/2026, `agenda_eventos` se consulta en **31 lugares de 15
archivos**, y su `fin` es `not null` con `check (fin > inicio)`. Una tarea no
tiene hora ni fin, así que meterla ahí pide aflojar ese `check` y confiar en que
las 31 consultas se acuerden de excluirla. **El día que una se olvide, una tarea
aparece como reunión en el calendario de cinco personas, sin error ni aviso.**

## Por qué `area` es una columna

La primera idea fue sacarla de quién la hace, por `usuario_modulos`. Medido
contra producción el 22/12/2026, contando sólo los módulos donde alguien trabaja
(`edicion` o `admin`): **8 de 17 personas tienen exactamente uno; las otras nueve
tienen dos o más, y una tiene catorce.** Una regla que eligiera uno acertaría
más o menos la mitad de las veces y se equivocaría la otra mitad sin decirlo.

Y la razón mejor: **`area` es a quién se le pide, no una propiedad del
responsable.** Que alguien esté en Compras y en Calidad no decide si *esta*
tarjeta es un pedido a Compras.

**La lista de áreas está escrita dos veces**: `MODULOS_ORDEN` y el `check` de
`tareas.area`. Un módulo nuevo se puede elegir en el desplegable y la base lo
rechaza hasta que otra migración ensanche el `check`.
`lib/core/migracionDeTareas.test.ts` compara las dos listas y se pone rojo.

## Un paso es texto y un tilde

Sin responsable ni fecha, para que haya **un solo «quién» por tarjeta**. Una
planificación que cruza áreas son varias tarjetas, una por área, cada una con sus
pasos. Si eso llega a molestar, el síntoma es concreto: **tarjetas cuyo
responsable no hace la mitad de sus propios pasos.**

## Quién puede qué

Cualquiera crea, corrige, mueve y cancela cualquier tarjeta. No hay en los datos
nada que diga quién le puede pedir algo a quién, y un permiso inventado devuelve
el pedido a WhatsApp.

Lo único atado es **quién la borra: sólo quien la creó** (ni siquiera un
`admin_sistema` desde la app). Lo normal no es borrar sino `CANCELADA`, con
motivo. No se audita.

De ahí que **`creado_por` no se pueda reasignar**: el `update` está abierto, así
que sin eso cualquiera se ponía de autor y después borraba. Lo impide un trigger
`before update` (`tareas_el_autor_no_cambia`) y no una policy, porque **una
policy no puede comparar la fila vieja con la nueva**. El `insert` sí es policy:
sólo a nombre propio.

**`null` tiene que seguir pasando**, o se rompe el `on delete set null` al borrar
un usuario. La consecuencia, aceptada: **una tarjeta cuyo autor fue borrado ya no
la puede borrar nadie desde la app.** Y por lo mismo, por PostgREST cualquiera
con sesión podría dejar el autor en `null`; eso no da borrado a nadie, se lo saca
al autor.

El motivo al cancelar y la fecha de cierre los pone **la ruta**, no la base
(`elCierre`, en `lib/tareas/pedido.ts`).

## El correo al asignar

Sale al crear la tarjeta y al cambiarle el responsable; nunca a uno mismo, y
editar cualquier otra cosa no manda nada. Es correo y no push porque el correo lo
tienen cargado 14 de 14 personas y el push 1 de 14 (medido para la mensajería).

**No pasa por `avisarAQuienDecide()`** porque no cumple la segunda de las tres
condiciones de ese portón: nada del sistema se frena hasta que la persona decida.
No es un precedente para sumarlo.

**La ruta lo espera (`await`) y no lo manda en un `after()`.** Un envío fallido
se tiene que ver en la pantalla con lo que contestó el servidor, sin traducir, y
con `after()` la respuesta ya salió. La mensajería lo resuelve anotando el
resultado en una columna de `mensajes_menciones`; `tareas` no tiene esa columna.
Se paga en el guardado que asigna: lo que tarde el Apps Script, con tope de 5 s.
Y por no haber columna, **el fallo no queda anotado ni se reintenta**: se ve una
vez.

Falle como falle, la tarjeta ya quedó guardada.

## La campana

Un solo aviso, `tareas-mias-vencidas`: responsable yo, `vence` anterior a hoy en
fecha de Argentina, y ni hecha ni cancelada. Está en `ES_POR_PERSONA`, así que
**sale en la campana y en el push de los lunes, pero no en el push de
movimiento**: ése compara contra una foto que es una sola para todos. No hay
aviso para quien pidió, a propósito.

El conteo es un filtro de PostgREST y **no llama a `estaVencida()`**: lo que
mantiene iguales a las dos puntas es que la lista de estados sale de la misma
constante, `CERRADAS`. En `avisosDeUsuario.ts` entra como `TAREAS_CERRADAS`
porque el `CERRADAS` de Mantenimiento se llama igual y no incluye `HECHA`.

**Una tarjeta sin fecha no avisa nunca.** `vence` es opcional a propósito
—obligarla trae fechas inventadas—, y el correo de la asignación es su único
empujón, junto con una mención.

## La conversación

Es la mensajería interna, con un cuarto tipo (`tarea`). Lo que no se ve:

- **El `check` de `mensajes.entidad_tipo` se ensancha en la migración**; sin eso
  todo mensaje sobre una tarjeta falla. El próximo tipo que se sume tiene que
  volver a declarar la lista entera.
- Las policies de `mensajes` no se tocaron: su `else true` alcanza, y se sostiene
  justamente en ese `check`.
- Quien llega por `?tarea=<id>` abre el hilo desplegado (`abiertoAlMontar`), que
  es lo que marca las menciones como leídas. **Es un contrato que nada
  comprueba.**
- Un `?tarea=` de una tarjeta borrada abre igual la conversación, diciendo que la
  tarea ya no está.

## La pantalla

- **No se arrastra.** En 343 px el gesto pelea con el scroll de las columnas; se
  mueve con el desplegable de la tarjeta.
- **Cancelar y reabrir sólo en la ficha**: reabrir borra el motivo, y ahí se lo
  ve antes.
- «Hecho» dibuja las últimas 20 por fecha de cierre; las abiertas no se recortan
  nunca.
- La lista y el padrón de responsables se leen **con el cliente admin**: con la
  sesión, `usuarios` sólo devuelve la fila propia y los nombres vendrían en
  `null` sin error. Los tests no distinguen los dos clientes, así que cambiarlo
  quedaría en verde.
- `tareas` llega a `usuarios` por dos foreign keys: todo embebido lo nombra o
  PostgREST contesta 300 (ver `lib/core/embedsAmbiguos.ts`).

## Lo que queda abierto

Salió en las revisiones y no se arregló:

- **La ficha no comprueba la forma de lo que recibe.** Sus cuatro `fetch`
  miran sólo `res.ok`, así que con la sesión vencida les vuelve la página de
  login como un 200. El tablero y el mover ya no caen en eso —se arregló
  mirando que venga `data`—, y la ficha quedó afuera de esa ola a propósito:
  ahí el cuerpo llega sin `data` sobre un camino que lo consume, o sea que se
  rompe a la vista en lugar de mentir, que es lo que hacía el tablero. Lo que
  puede pasar igual es que un guardado parezca haber andado.
- **Una edición que no toca el estado reescribe igual las columnas del cierre**
  desde una lectura previa: si alguien cancela la tarjeta justo en el medio,
  queda cancelada sin motivo ni fecha.
- Una tarjeta creada mientras la lista se está releyendo puede perderse de la
  pantalla hasta recargar.
- Dos pasos agregados a la vez pueden quedar con el mismo `orden`.
- El menú lateral no resalta «Agenda» estando en `/agenda/tareas`.
