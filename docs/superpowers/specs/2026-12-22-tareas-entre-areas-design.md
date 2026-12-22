# Tareas entre áreas — diseño

**Fecha:** 22/12/2026
**Estado:** acordado, sin empezar
**Alcance de este documento:** la **pieza 1** de tres. Las otras dos están
nombradas abajo, en «Lo que NO entra», con lo que cada una necesita.

---

## Qué es y por qué

Hoy el trabajo que cruza áreas no tiene dónde anotarse. Cada módulo sabe lo
suyo —Mantenimiento tiene sus OT, Compras sus requerimientos, Seguridad e
Higiene sus condiciones— pero **lo que Producción le pidió a Mantenimiento vive
en un mail, en un WhatsApp o en la cabeza de alguien**, y a los diez días nadie
sabe si se hizo.

Esto es un tablero de tarjetas, estilo Microsoft Planner, para ese trabajo y
sólo para ése: alguien escribe qué hay que hacer, quién lo tiene que hacer y
para cuándo, y queda a la vista de los catorce.

**El valor no es la tarjeta: es que quede escrito quién la tiene y para
cuándo, cuando esa persona no es de tu área y no te la cruzás todos los días.**

### Lo que se midió antes de diseñarlo

Los números que decidieron el alcance, medidos contra producción el 21/12/2026:

| | |
|---|---:|
| OT abiertas (Mantenimiento) | 64 |
| Requerimientos en curso (Compras) | 585 |
| Condiciones sin ejecutar (Seguridad e Higiene) | 41 |
| Oportunidades abiertas (Ventas) | 0 |
| Eventos de agenda | 180 |
| Usuarios activos | **17** — 14 `encargado` y 3 `admin_sistema` |

Dos cosas salen de ahí y gobiernan todo el diseño:

- **Ya hay ~690 cosas con dueño y fecha repartidas en tres pantallas que no se
  hablan.** Un tablero donde se vuelvan a tipear sería el **sexto** lugar que
  contesta «quién tiene que hacer qué», y el que nadie actualiza es siempre el
  que no es donde se trabaja de verdad. Por eso este tablero es **sólo para lo
  que no es ninguna de esas 690**, y leerlas es otra pieza (la 2).
- **No hay «gerencia» en los datos.** Los 17 activos son 14 encargados de área
  y 3 administradores del sistema; cada módulo tiene entre uno y cuatro admins.
  Cualquier regla de quién le puede pedir algo a quién **habría que
  inventarla**, y lo único que lograría es que la conversación vuelva a
  WhatsApp. Ver «Quién puede qué».

---

## Objetivos

1. Que una persona escriba una tarjeta en menos de un minuto y quede claro
   **quién la hace y para cuándo**.
2. Que un lunes a la mañana se vea de un vistazo **qué está vencido**.
3. Que se pueda empujar a alguien sin salir del sistema, y que ese empujón
   **llegue de verdad**.
4. Que una planificación de treinta pasos entre como **una tarjeta con treinta
   pasos** y no como treinta tarjetas.

## No objetivos (de esta pieza)

- Reemplazar las OT, los requerimientos ni las condiciones inseguras.
- Varios tableros o «proyectos». **Uno solo**, decidido con el usuario: con 17
  personas los números no justifican todavía la complejidad, y el tablero único
  se convierte después en «el proyecto general» sin tirar nada.
- Adjuntar archivos, etiquetas de color, dependencias entre tarjetas,
  estimaciones de horas.

## Anti-objetivos

Lo que haría fracasar esto aunque funcione técnicamente:

- **Que sea el sexto lugar que nadie actualiza.** Se evita acotándolo a lo que
  hoy no tiene casa, y no duplicando las 690.
- **Que una tarea aparezca como una reunión en el calendario de cinco
  personas.** Ver «Por qué no cuelga de `agenda_eventos`».
- **Que con 200 tarjetas la pantalla deje de servir para mirar.** Por eso el
  orden por defecto pone lo vencido arriba sin que nadie filtre nada.
- **Que mande notificaciones de más.** La Agenda ya aprendió por las malas:
  30 eventos de OT mandaron **120 invitaciones en ocho días**. Acá el empujón
  es el correo de las menciones, que ya existe y ya está calibrado.

---

## Restricciones

- **Castellano** en todo: tablas, columnas, código, pantalla y commits.
- **La migración la corre una persona a mano** en el editor SQL de Supabase. El
  código que nombre una columna nueva **no se puede desplegar antes** de que la
  migración esté aplicada: el deploy es automático y el SQL no.
- Las policies nuevas llaman a su función **envuelta en subselect**
  (`using ((select …))`), por lo medido el 14/10/2026.
- `PostgREST` corta en 1.000 filas sin avisar: toda lectura que pueda crecer va
  con `traerTodo()`.
- La pantalla tiene que entrar en **343 px** de ancho útil (teléfono de 375
  menos el padding del layout). Hoy la mitad del equipo abre el SdG desde el
  celular.
- Un desplegable es `<Select>`, un modal es `<Modal>`, y un ancho al lado de
  `.input` no se aplica — las tres reglas de `CLAUDE.md`.

---

## Approaches

Se consideraron tres. **La elegida es la primera**, y la segunda es la que
suena bien y es una trampa.

### A — Tablas propias, pantalla propia, pegada a la Agenda por el menú *(elegida)*

Dos tablas nuevas (`tareas` y `tareas_pasos`), una pestaña al lado del
calendario, y todo lo demás reusado: la mensajería interna para la
conversación, `<Modal>`, `<Select>`, la campana.

**El tablero comparte con la Agenda el lugar donde se entra y las personas; no
comparte una sola fila.**

Se eligió porque es la única que no toca nada de lo que hoy funciona, y porque
el costo de las otras dos es un riesgo sobre maquinaria que ya anda.

### B — Colgar las tarjetas de `agenda_eventos` *(descartada)*

Es lo que suena bien cuando se pide «junto con la agenda», y es por donde se
rompe. Medido el 22/12/2026:

- `agenda_eventos` se consulta en **31 lugares de 15 archivos**.
- Su `fin` es `timestamptz not null` con un `check (fin > inicio)`.

Una tarea **no tiene hora ni fin**, así que entrar ahí pide aflojar el `check`
que protege a los 180 eventos reales, y que las 31 consultas se acuerden de
excluir tarjetas. **El día que una se olvide, una tarea aparece como reunión en
el calendario de cinco personas, y eso no da error ni aviso** — es exactamente
la clase de fallo que este repo documenta una y otra vez.

### C — Generalizar `ordenes_trabajo` *(descartada)*

Ya es el tablero de Mantenimiento y funciona bien, pero arrastra equipo,
especialidad, GUT, estados propios y **un espejo con una planilla de Google**.
Una tarjeta de «mudar el pañol» no tiene nada de eso y heredaría todo, espejo
incluido.

---

## El modelo

### `tareas`

| columna | tipo | nota |
|---|---|---|
| `id` | uuid pk | |
| `numero` | int identity | el número visible; lo necesita la mensajería para decir «la tarea N° 12» |
| `titulo` | text not null | |
| `descripcion` | text | |
| `estado` | text not null check | `PARA_HACER` · `EN_CURSO` · `ESPERANDO` · `HECHA` · `CANCELADA` |
| `area` | text not null check | una de `MODULOS_ORDEN`: **a qué área se le pide** |
| `responsable_id` | uuid → `usuarios` **on delete set null** | quién la hace |
| `creado_por` | uuid → `usuarios` on delete set null | quién la pidió |
| `vence` | **date**, nullable | un día, sin hora |
| `cerrada_el` | timestamptz | se escribe al pasar a `HECHA` o a `CANCELADA` |
| `motivo_cancelacion` | text | obligatorio al cancelar; lo exige la ruta, no la base |
| `created_at` | timestamptz default now() | |

**`estado` es `text` con un `check`, no un enum**, a propósito: un valor de enum
nuevo tiene que viajar solo en su propio archivo de migración (`55P04`, la
trampa que ya mordió dos veces en este repo), y un estado más acá va a querer
entrar con el resto del cambio. Es además lo que ya hace `agenda_eventos` con
`divergencia` y `turno`.

**`vence` es `date` y no `timestamptz`.** Una tarea no tiene hora: guardarla con
hora obliga a elegir una, y esa hora se convierte después en «vence a las
00:00» en algún huso. Vencida es `vence < hoy` en fecha de Argentina.

**`vence` es nullable, y una tarjeta sin fecha va al fondo de su columna.**
Obligarla haría que la gente ponga fechas inventadas, que es peor que no tener
ninguna: una fecha falsa ensucia el único orden que importa.

**`responsable_id` es `on delete set null` y la pantalla la pide obligatoria.**
Son dos cosas distintas a propósito: el formulario no deja crear una tarjeta sin
responsable —un área no contesta un correo, una persona sí— pero si alguna vez
se borra un usuario, **la tarjeta sobrevive diciendo «sin responsable»** en
lugar de desaparecer con él. `on delete cascade` se descartó porque es
exactamente el problema que `docs/AGENDA.md` ya tiene anotado y sin arreglar
(«borrar a un usuario deja sus eventos vivos en Google»), y `on delete restrict`
se descartó porque haría fallar con un error de FK a
`app/api/administracion/usuarios/[id]`, que hoy no lo contempla: sería romper
otro módulo para proteger a éste.

**`area` es una columna, y eso se decidió midiendo.** La primera versión de este
documento decía que el área salía sola de quién la hace, por `usuario_modulos`.
**Es falso.** Medido contra producción el 22/12/2026, contando sólo los módulos
donde alguien trabaja de verdad (nivel `edicion` o `admin`):

| módulos de trabajo | personas |
|---:|---:|
| 1 | **8** |
| 2 | 5 |
| 3 | 2 |
| 6 | 1 |
| 14 | 1 |

O sea que **9 de 17 no tienen un área deducible**, y una regla que eligiera una
—la primera, la de más nivel— acertaría en la mitad de los casos y se
equivocaría en la otra mitad sin avisar. Eso es «enlazar al que se le parece»,
que este repo tiene escrito como peor que dejar en null.

Y hay una razón mejor para que sea una columna: **`area` no es una propiedad de
la persona, es a quién se le pide.** Que Mayra esté en Compras y en Calidad no
decide si esta tarjeta es un pedido a Compras. Por eso se elige al crearla, por
eso no puede contradecir al responsable —son dos datos distintos— y por eso el
tablero se puede filtrar por área, que es literalmente para lo que existe.

**`CANCELADA` es un estado y no un borrado.** Sin él, a quien le piden algo que
ya no corresponde sólo le quedan dos salidas: marcarla «Hecha», que **registra
algo falso**, o dejarla vencida arriba de su columna para siempre y contando en
su aviso. Lleva **motivo obligatorio**, igual que la cancelación de una OT, y
por la misma razón: un cierre sin explicación no se distingue de un descuido.

**Una cancelada no gana una columna**: serían cinco en 343 px. Sale del tablero
y se llega con un «ver canceladas». No va a «Hecho», porque esa columna dice que
el trabajo se hizo.

### `tareas_pasos`

| columna | tipo |
|---|---|
| `id` | uuid pk |
| `tarea_id` | uuid → `tareas` **on delete cascade** |
| `texto` | text not null |
| `hecho` | boolean not null default false |
| `orden` | int not null |
| `created_at` | timestamptz default now() |

Es lo que separa «tarea» de «planificación», que es la palabra que usó el
usuario: **una parada de planta son treinta pasos, no treinta tarjetas.** Sin
esto, cada paso es una tarjeta suelta y el tablero se llena de ruido.

Tabla aparte y no un `jsonb`: los pasos se tildan de a uno, y un `jsonb` que se
reescribe entero pierde el tilde de otro que entró en el medio.

**Un paso es texto y un tilde, y nada más: no tiene responsable ni fecha.**
Decidido con el usuario el 22/12/2026, con el límite a la vista. La revisión del
documento lo marcó bien: una parada de planta cruza áreas, así que el paso 3
puede ser de Mantenimiento y el 7 de Compras, y con pasos pelados eso no se
puede expresar. **La salida acordada es que esa planificación sean varias
tarjetas, una por área, cada una con sus pasos** — y no que el paso crezca hasta
ser una tarjeta, que duplicaría el modelo entero y dejaría de haber un solo
«quién» por tarjeta, que es de lo que vive el tablero.

Si alguna vez se extraña, el síntoma va a ser concreto y hay que esperarlo:
tarjetas cuyo responsable no hace la mitad de sus pasos.

---

## La pantalla

Vive en **`/agenda/tareas`**, como una pestaña al lado del calendario. El menú
no gana una entrada nueva: se entra por Agenda.

### El tablero

Cuatro columnas fijas, elegidas con el usuario:

```
┌─ Para hacer ──┬─ En curso ────┬─ Esperando a otro ─┬─ Hecho ───────┐
│ ▸ vencidas    │ ▸ vencidas    │ ▸ vencidas         │               │
│ ▸ con fecha   │ ▸ con fecha   │ ▸ con fecha        │ las últimas   │
│ ▸ sin fecha   │ ▸ sin fecha   │ ▸ sin fecha        │               │
└───────────────┴───────────────┴────────────────────┴───────────────┘
```

**Dentro de cada columna lo vencido va arriba**, pedido así explícitamente.
Después lo que tiene fecha, de la más próxima a la más lejana; al fondo lo que
no tiene. Es el orden por defecto y **no depende de que nadie filtre nada**: con
200 tarjetas, una pantalla que necesita un filtro para mostrar lo urgente ya
dejó de servir.

**«Esperando a otro» es una columna y no un adorno.** Es el estado que hoy no
tiene nombre: lo que yo pedí, está en marcha, y no depende de mí. Es el que
convierte «no se hizo» en «hace diez días que espera a Compras».

Una tarjeta en el tablero muestra: título, quién la hace, cuándo vence (en rojo
si venció), **el área a la que se le pide**, y cuántos pasos lleva (`3/7`) si
tiene.

**En el teléfono las cuatro columnas no entran** en 343 px. Van con scroll
horizontal y ancho fijo por columna, con `overflow-x-auto` en el contenedor —
no `grid-cols-4`, que `revisar-responsive.mjs` marca y que además dejaría cada
columna en 85 px.

### La ficha

Se abre en un `<Modal>`, con `useBorrador` + `claveDelBorrador` + `tocado`: el
fondo, la X y Escape salen **conservando**, y sólo «Cancelar» tira. Es la regla
de la casa y existe porque alguien perdió diecisiete campos de una OT por un
toque de más.

Lleva: título, descripción, quién la pide (sale solo), quién la hace
(`<Select>` sobre los activos), cuándo vence, estado, los pasos con sus tildes,
y abajo la conversación.

### La conversación: no se construye

Es la **mensajería interna que ya existe** y que hoy cuelga de una OT, de un
requerimiento y de una condición insegura. Sumar un cuarto tipo es:

1. una entrada en `ENTIDADES` de `lib/mensajes/entidades.ts`, con
   `puedeVerlo: async () => true` —igual que `requerimiento`, y por el mismo
   motivo: el registro lo ven los catorce—;
2. `"tarea"` en el tipo `TipoDeEntidad` de `lib/core/mensajes.ts`;
3. **ensanchar el `check` de `entidad_tipo`**, que vive en la línea 42 de
   `supabase/migrations/20261111110717_mensajes_pegados_a_su_registro.sql` y
   hoy dice `in ('orden_trabajo', 'requerimiento', 'condicion_insegura')`. Una
   migración. **Sin esto, todo mensaje sobre una tarjeta falla** — y es el paso
   que más fácil se olvida, porque los otros tres son de código y éste es de la
   base. Lo encontró la revisión de este documento, no yo;
4. mirar el `case entidad_tipo` de las dos policies de `mensajes`. Acá **no hay
   nada que agregar**: su `else true` ya alcanza a `tarea`, y es correcto por el
   mismo argumento que el requerimiento —el registro lo ven los catorce—. Pero
   hay que saber *por qué* funciona: el comentario de esa migración dice que lo
   que impide que llegue un tipo inesperado es justamente el `check` del punto
   anterior. Las dos cosas se sostienen juntas.

Y trae gratis lo que hace que esto funcione: **una mención manda correo, y el
correo lo tienen cargado 14 de 14 personas. El push lo tiene 1 de 14.** Ese es
el empujón para «orden entre áreas», y ya está construido y probado.

**La trampa que hay que respetar al escribirlo:** las dos cadenas de `select()`
que traen el autor llevan el FK explícito
(`autor:usuarios!mensajes_creado_por_fkey(...)`), porque `mensajes_menciones`
crea un segundo camino de `mensajes` a `usuarios` y sin eso PostgREST contesta
**300 PGRST201**. Ningún test de este repo lo puede atrapar: lo resuelve el
servidor del otro lado del cable, y ya pasó entero una vez.

---

## Quién puede qué

**Cualquiera de los 17 crea una tarjeta y se la asigna a cualquiera, y las ven
todos.** No es dejadez: es la única regla que los datos sostienen. Son 14
encargados y 3 administradores del sistema, sin ninguna fila que diga
«gerencia», así que un permiso de quién le puede pedir a quién habría que
inventarlo — y lo único que conseguiría es que el pedido salga por WhatsApp,
que es el problema que esto viene a resolver.

**Lo que ordena no es el permiso: es que la tarjeta la ven los catorce.** Una
tarjeta que alguien asignó sin hablarlo queda a la vista, y eso se corrige en la
conversación, que está adentro.

Concretamente:

- **SELECT:** cualquiera con sesión. Es transversal como la Agenda, no entra en
  `MODULOS_ORDEN` y no se filtra por módulo — un tablero para ordenar *entre*
  áreas que se mira por módulo no ordena nada.
- **INSERT / UPDATE:** cualquiera con sesión.
- **DELETE:** sólo quien la creó, y **es la salida de excepción, no la normal**.
  Lo normal es `CANCELADA` con su motivo, que deja la tarjeta y la conversación
  donde estaban; borrar es para la que se cargó por error el minuto anterior.
  Borrarla deja su hilo huérfano, y eso **está bien y es por diseño**: la
  mensajería ya contempla el caso y abre el hilo diciendo «el registro ya no
  está», porque lo que se habló sobre algo no deja de haber pasado cuando ese
  algo se borra.

**No se audita.** `auditoria` está para lo irreversible del negocio —postear un
asiento, cerrar una recepción que mueve stock, mover permisos—. Borrar una
tarjeta no llega a esa vara, por el mismo criterio con el que la Agenda decidió
no auditar el borrado de un evento.

---

## El correo al asignar

**Cuando te asignan una tarjeta, te llega un correo.** Decidido con el usuario
el 22/12/2026, después de que la revisión del documento encontrara el agujero:
sin esto, el único empujón inmediato era la mención, **que alguien tiene que
acordarse de escribir**. O sea que a alguien de otra área le podían asignar algo
y enterarse recién cuando ya estaba vencido — y una tarjeta **sin fecha no
avisaba nunca**, ni ahí ni después. Eso dejaba colgado el tercer objetivo.

Las reglas, que son las que impiden que esto se vuelva ruido:

- **Una por asignación, no una por edición.** Sale al crear la tarjeta y al
  cambiarle el responsable, y nada más. Corregirle el título a una tarjeta no
  manda nada.
- **Nunca a uno mismo.** Asignarse algo propio no manda correo. Es la misma
  condición que ya tiene `aQuienAvisarDeLaRespuesta` en Compras.
- **Si no se pudo mandar, se dice en la pantalla**, con lo que contestó el
  servidor y sin traducir. No es un `console.warn`: es la regla de la casa, y
  costó una tarde entera aprenderla.
- **Correo y no push**, medido y por el mismo motivo que la mensajería interna:
  el correo lo tienen cargado **14 de 14** personas y el push **1 de 14**.

Lo que esto **no** es: no es un aviso al instante de los que pasan por
`avisarAQuienDecide()`, y no tiene por qué serlo — no cumple la segunda de las
tres condiciones, porque nada del sistema se frena hasta que la persona decida.
Es un correo, como el de la mensajería, y se anota acá para que quien venga
después no lo confunda con el portón.

## El aviso

Uno solo: **`tareas-mias-vencidas`**, en `lib/home/avisos.ts`. Cuenta las
tarjetas donde yo soy el responsable, con `vence < hoy` y estado **ni `HECHA` ni
`CANCELADA`**.

Tres cosas que hay que saber antes de escribirlo:

- **Va en `ES_POR_PERSONA`**, porque el número depende de quién mira y la foto
  diaria (`avisos_fotos`) es una sola para todo el sistema. Eso tiene una
  consecuencia que no se deduce del código: **sale en la campana enseguida y en
  el push de los lunes —que lleva totales— pero no en el diario**, que cuenta
  movimiento contra la foto.
- **No es un aviso al instante** y no pasa por `avisarAQuienDecide()`: no cumple
  la segunda de las tres condiciones (nada se frena hasta que alguien decida).
  Lo del momento son los dos correos —el de la asignación y el de una mención—,
  y el aviso cuenta el stock.
- **No hay un aviso para el que pidió.** Ni «te deben algo» ni «la tuya venció
  del otro lado». Sería un segundo canal para lo mismo, y el anti-objetivo de
  las notificaciones de más está escrito arriba. Quien pidió ve el estado en el
  tablero, que es donde va a mirar igual.

---

## Lo que NO entra en esta pieza

Las otras dos, acordadas y en este orden:

### Pieza 2 — El enganche con los módulos

Dos mitades de la misma idea: que una tarjeta **apunte** a una OT, a un
requerimiento o a una condición y muestre sola en qué anda, y una vista que
**lee** las ~690 cosas que ya tienen dueño y fecha en los tres módulos, de sólo
lectura y con enlace a su pantalla. Ninguna de las dos le escribe a los módulos.

Lo que va a costar, anotado desde ahora: el embebido de esas lecturas cruza
tablas cerradas por RLS —`ordenes_trabajo` tiene `mant_puede_ver()`— y a 6 de
los 14 usuarios les devolvería null en silencio. Va a necesitar el cliente admin
y un comentario que nombre el permiso que la página ya exige, como ya se hizo en
`/mis-avisos`.

### Pieza 3 — El calendario

Eventos **sin hora** y **vista de mes**, que la Agenda hoy no tiene y que están
documentadas como pendientes desde el 02/11/2026. Es la única de las tres que
toca maquinaria que ya anda.

**Decidido con el usuario el 22/12/2026: la fecha de una tarjeta vive sólo en el
SdG.** No va al Google Calendar de nadie. El empujón ya lo da el correo de las
menciones (14 de 14), y mandarla a Google sería un segundo canal para lo mismo
con el costo más alto del proyecto: cinco escrituras a cinco calendarios cada
vez que alguien corrige una tarjeta.

**Queda pendiente, explícitamente, a pedido del usuario.** Si alguna vez se
hace, lo primero a mirar es que los eventos de OT van con `sendUpdates=none`
desde el 13/11/2026 justamente porque 30 eventos habían mandado 120
invitaciones en ocho días.

---

## Lo que queda a quien lo construya

- El reparto de archivos: `app/(app)/agenda/tareas`, `lib/tareas`,
  `app/api/tareas`.
- La forma exacta de las rutas y de sus cuerpos. Lo que entra se valida con
  `validar()` / `errorDeValidacion()` de `lib/core/validar.ts`, que informa
  todos los problemas juntos y en castellano.
- Cómo se mueve una tarjeta de columna: arrastrar o un desplegable. **Arrastrar
  en un teléfono de 343 px con scroll horizontal es un problema conocido**, así
  que tiene que haber un camino que no sea arrastrar.
- Cómo se pide el motivo al cancelar. Mantenimiento ya tiene su
  `CancelarOTModal` y su `justificacionQueExplica()`; mirar los dos antes de
  escribir uno nuevo.
- De dónde sale el correo de la asignación. El sistema ya manda correos por la
  mensajería: lo que corresponde es mirar ese camino antes de armar otro.
- Dónde van los `(i)`, y su fila en `docs/INFOTIPS.md`. La vara de ese
  documento: una frase se escribe sólo si una línea de código o de documento la
  respalda; si no, se anota el hueco y no se inventa.
- Los tests, sobre funciones puras: el orden de una columna (vencidas arriba,
  después por fecha, después sin fecha), qué cuenta como vencida en fecha de
  Argentina, y el conteo del aviso.

---

## Una nota sobre el nombre

Se llama **«Tareas»** y sus tablas son `tareas` y `tareas_pasos`.

**No se llama «tablero» a propósito.** En este repo esa palabra ya quiere decir
otra cosa —«la raíz `/calidad` es un **tablero** con las tres mitades como
tarjetas», «el **tablero** de Compras arrastra 1.900 filas»— y es siempre una
pantalla de resumen con indicadores, no un kanban. Dos palabras para dos cosas
distintas es como se pudre un vocabulario, y este repo ya tuvo que borrar
`SUSPENDIDA` por eso mismo.

`mant_tareas_preventivas` no choca: lleva su prefijo de módulo, y éste es
transversal.
