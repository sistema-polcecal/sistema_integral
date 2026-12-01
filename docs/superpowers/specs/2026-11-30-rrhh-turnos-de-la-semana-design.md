# RR.HH. — Los turnos de la semana

**Fecha:** 30/11/2026
**Dónde vive:** `app/(app)/turnos-semanales`, `lib/rrhh/turnosDeLaSemana`,
`app/api/rrhh/turnos-semanales`. Los datos son de RR.HH., pero la pantalla es
transversal como Disponibilidad — el porqué está en «La pantalla».
**Estado:** diseño acordado, sin implementar

---

## Para qué

Hoy **el sistema no sabe en qué turno trabaja nadie**. El catálogo de jornadas
existe (`/rrhh/turnos`: seis jornadas, de 04-12 a 20-04), pero ninguna persona
tiene una asignada: el motor de liquidación **adivina** el turno de cada día
eligiendo la jornada más parecida a la fichada real (`detectarTurno()`), y ni
siquiera guarda cuál eligió.

Quien sí lo sabe es la gente de Producción, que lo lleva en una planilla de
Google aparte. Lo que se pide es traer eso adentro: **una pantalla donde se
carga, semana por semana, en qué turno y en qué puesto va cada empleado**, que
se pueda filtrar, que cubra a todo el personal y no sólo a Producción, y que
muestre también lo que ya se carga en la programación del taller de
Mantenimiento.

El pedido textual del usuario, que es la vara:

> «Necesito agregar una sección para cargar los turnos de los empleados en la
> semana. Más que nada los de producción. Pero que se pueda cargar todo y
> filtrar. […] Se me ocurre armar una herramienta parecida a la Asignación
> RR.HH. que tiene el módulo mantenimiento, pero en RR.HH. A lo sumo que lo
> cargado en mantenimiento también aparezca en RR.HH.»

---

## Objetivos

- Cargar y ver, por semana, **qué turno y qué puesto le toca a cada empleado**.
- Que entren **todos** los empleados activos, no sólo los de Producción.
- Filtrar por semana, puesto, turno y persona.
- Que **la gente del taller aparezca acá de sólo lectura**, calculada de la
  programación de Mantenimiento, sin cargarse dos veces.
- Que al cargar se vea **quién no viene** esa semana (licencia, vacaciones),
  porque eso el sistema ya lo sabe y es la mitad de por qué un parte semanal se
  rehace.

## No objetivos

- **No toca la liquidación.** Decisión explícita del usuario el 30/11/2026: el
  turno cargado es para ver y planificar. `detectarTurno()` queda exactamente
  como está, y `calculos_diarios` no cambia. Lo que esto habilita —que la
  liquidación use el turno escrito en vez de adivinarlo— es un paso aparte, y
  recién tiene sentido cuando haya semanas cargadas con las que comparar.
- **No se escribe ninguna planilla de Google.** Ver «La planilla no es la
  fuente» más abajo.
- **No se importa la planilla.** No hay nada que importar: está vacía.
- **No hay avisos ni push.** Nada queda esperando la decisión de una persona,
  así que no pasa el filtro de `lib/core/avisoAlInstante.ts`.

## Anti objetivos

Cosas que harían fracasar esto aunque funcione:

- **Que quede vacío.** Es exactamente lo que le pasó a la planilla: una
  plantilla con 42 semanas etiquetadas y **una sola cargada**. Si cargar una
  semana cuesta más que llenar la planilla, nadie la va a cargar. De ahí sale
  «copiar la semana anterior» y que la pantalla diga cuántos faltan.
- **Que enlace al que se le parece.** Los nombres de la planilla son texto
  libre y 7 de 52 están mal escritos. Acá se elige de `empleados` y nunca se
  tipea un nombre.
- **Que se contradiga con Mantenimiento.** Si el taller se pudiera cargar por
  las dos puntas, en dos semanas dirían cosas distintas y nada avisaría.

---

## Lo que se midió antes de diseñar

Todo esto es medición, no supuesto, y es lo que sostiene las decisiones de
abajo.

### La planilla está abandonada

`1PzAp9rPq7-_dLQ0g2JqaAeswJorSTzPnGtis6gEsz70`, leída el 30/11/2026 con la
cuenta de servicio. Dos pestañas:

- **`PARTE SEMANAL`**: 979 filas, **902 vacías**. Los lunes están etiquetados
  del **23/2 al 14/12**, uno cada ~23 renglones. Hay **una sola semana cargada**
  (37 renglones, la del 6/4). Las columnas son
  `SEMANA · SECTOR · TURNO · OPERARIO · AUSENCIA · ENFERMEDAD/ VACACIONES ·
  DOMINGO · FERIADO · DIA`; las últimas tres están vacías también en la semana
  cargada, así que **no se sabe qué significan** y no se replican.
- **`OPERARIOS`**: 52 nombres sueltos, sin legajo ni nada más.

Los turnos que usa son tres —`4 A 12`, `12 A 20`, `20 A 4`— y los sectores de
esa única semana son **FILLER 1, FILLER 2, CALERA, CANTERA, HORNOS, PTA TRIT 1,
PTA TRIT 3, TALLER ELECTRICO, TALLER VIAL**.

**Consecuencia:** no hay histórico que importar y la planilla no es la fuente de
nada. Lo que se toma de ahí es **la forma**, no los datos.

### El SECTOR de la planilla no es el sector del empleado

VELAZQUEZ figura en la ficha como «Producción - Despacho» y en la planilla está
en **CALERA**; MARIO AGUSTIN CEJAS es de «Fábrica de Cal» y está en **FILLER
1**. O sea que esa columna es **el puesto de esa semana**, no la ficha del
empleado. Sin guardarlo, la pantalla no puede contestar «quién está en Filler 1
el martes a las 6», que es para lo que existe un parte semanal.

### Los nombres de la planilla no cruzan solos

De los 52 de `OPERARIOS`, **45 cruzan exacto** contra `empleados` (comparando
palabras sin acentos y sin orden) y **7 no**:

| En la planilla | Lo más parecido en el sistema |
|---|---|
| `ENZO MARTIN RODIRGUEZ` | PC_168 RODRIGUEZ, ENZO MARTIN |
| `GUSTAVO ALFREDO PADRE  LUNA` | PS_004 LUNA, GUSTAVO ALFREDO |
| `MAIBACH ALEJANDRO ROMAN` | PC_158 ROMAN MAIBACH, ALEJANDRO EMILIO |
| `MARTIN SANDOVAL` | PC_069 SANDOVAL, MARTIN ADRIAN |
| `LEONARDO PETACCHI` | PC_231 PETTACHI, LEONARDO |
| `MARCELO DANIEL MENGUILLO` | PC_203 MENGUILLO, MARCEL DANIE |
| `CARLOS OSCAR USAR` | **nadie** |

Seis de siete son erratas de alguien que existe y el séptimo no está en
`empleados`. Es el caso de manual de «enlazar al que se le parece es peor que
dejar en null».

### La rotación de Producción existe, pero no es una regla limpia

Medido sobre las fichadas reales del 01/09 al 30/11/2026: **40 personas de
Producción y Cantera, 2.737 fichadas, 14 semanas**. Clasificando cada fichada
por la banda horaria más cercana (04-12, 08-16, 12-20, 20-04):

- **7 personas** están siempre en la misma banda (SANDOVAL PC_035, FERNANDEZ
  PC_066, BECKER PC_140, SANDOVAL PC_198, MENGUILLO PC_203, ANDRADA PC_208,
  MILIA PC_077).
- **7 rotan limpio**: LOPEZ PC_157, ROJAS PS_025, VELAZQUEZ PC_042 y
  GALLASTEGUI PC_080 alternan 04-12 / 12-20 **cada semana** (período 2); CEJAS
  PC_125, MARTEL PC_129, NAHUELQUIR PC_147 y FERNANDEZ PS_015 van
  04-12 → 20-04 → 12-20 (período 3). Es **la misma estructura que el taller de
  Mantenimiento**, que combina un ciclo de período 2 con uno de período 3.
- Las otras 26 no cierran con ningún ciclo.

Y sobre la unidad de carga: de **498 semanas-persona**, **409 (82%) tienen una
sola banda** y **461 (93%) tienen una banda dominante con el 80% o más de las
fichadas**. O sea que **la semana es la unidad correcta**, pero no es absoluta:
37 semanas se mezclan de verdad.

---

## Las formas que se consideraron

### A — Calculado, como el taller

Un padrón (persona, puesto, grupo) más una semana de referencia, y todas las
demás derivadas por los ciclos. Es lo que ya existe y funciona en
`/mantenimiento/programacion`.

**Por qué no:** sólo sirve si la rotación de Producción *es* una regla, y
medido, sólo 14 de 40 personas cierran con un ciclo. La regla escrita no
existe en ninguna parte: se dedujo de las fichadas. Si no es exacta, la
pantalla miente y hay que pisarla todas las semanas, que es lo peor de los dos
mundos. Además, cambiar la referencia **reescribe el pasado**: una semana ya
mirada cambiaría sola.

### B — Grilla a mano, semana por semana — **la elegida**

Se elige persona → turno + puesto, igual que la planilla, con un botón para
partir de la semana anterior.

**Lo que cuesta, dicho:** copiar la semana anterior acierta para los 7 fijos y
**está siempre mal para los 7 que rotan**, que son justamente los que cambian;
hay que corregirlos a mano cada semana. Y si una semana no se carga, queda
vacía.

**Elegida por el usuario el 30/11/2026.**

### C — Patrón por persona, semana materializada

Cada persona con un patrón opcional (*fijo en X*, *alterna entre dos*, *rota
por tres*, con su fase); la pantalla propone la semana desde el patrón y quien
carga corrige; lo guardado es siempre la semana concreta.

**Por qué no:** era la recomendación —no obliga a tipear a los 14 que tienen
ciclo y no le miente a los otros 26—, pero el usuario eligió B. Queda como el
paso siguiente natural: **el patrón se puede agregar encima de B sin migrar
nada**, porque lo que B guarda ya es la semana concreta.

---

## El diseño

### Los datos

Una tabla nueva. Una fila es **una persona en una semana**.

```sql
create table rrhh_turnos_semana (
  id              uuid primary key default gen_random_uuid(),
  lunes           date not null,
  empleado_id     uuid not null references empleados(id) on delete cascade,
  jornada_id      uuid not null references jornadas(id) on delete restrict,
  sector_id       uuid references sectores(id),
  observaciones   text,
  cargado_por_id  uuid not null references usuarios(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint rrhh_turnos_semana_es_lunes check (extract(isodow from lunes) = 1),
  unique (lunes, empleado_id)
);

create index rrhh_turnos_semana_lunes_idx on rrhh_turnos_semana (lunes);
```

Cinco decisiones que no se deducen del DDL:

1. **`jornada_id` y no un texto.** El catálogo de `jornadas` ya existe, ya se
   mantiene en `/rrhh/turnos` y ya es lo que el motor de liquidación compara.
   Un `text` con «4 A 12» sería un tercer vocabulario para la misma cosa, y el
   día que esto alimente la liquidación no habría cómo atarlo.
2. **`sector_id` es el puesto de esa semana y puede ser null.** Es lo medido
   arriba: no es la ficha del empleado. Null significa «no se dijo», que es
   distinto de «el suyo»: la mitad de la gente de oficina no tiene puesto que
   declarar y obligarlo haría que se cargue cualquier cosa.
3. **`unique (lunes, empleado_id)`: una persona tiene un turno por semana.** Lo
   banca el 82% medido. Las 37 semanas que se mezclan **se pierden**: eso es un
   costo asumido y está en «Lo que queda abierto».
4. **El `check` de que `lunes` sea lunes.** Sin eso, dos personas cargando la
   misma semana desde pantallas que redondean distinto crean dos semanas que no
   se ven entre sí, y el único síntoma es una grilla a medio llenar.
5. **Unique de verdad y no un índice parcial**, porque es el destino del
   `on conflict` de «copiar la semana anterior» — ver la trampa del README de
   migraciones.
6. **`on delete restrict` en `jornada_id`, y hay que tocar una ruta ajena.**
   `/rrhh/turnos` expone hoy un `DELETE` y un `PUT` sobre una jornada. Con la
   clave puesta, borrar una jornada que alguna semana usó devuelve un `23503`
   crudo de Postgres como un 500 en una pantalla que este diseño no toca: el
   `restrict` hace que eso sea determinista, y **`app/api/rrhh/jornadas/[id]`
   tiene que contestar 409 en castellano** diciendo en cuántas semanas se usa.
   Son unas líneas y entra en el alcance de esto, porque el 500 lo crea esta
   migración.
   Lo que **no** se hace es guardar una copia de las horas en la fila. Un `PUT`
   que cambie `hora_inicio` reescribe lo que querían decir las semanas pasadas
   —y además mueve el mapeo del taller, que se hace por hora—, pero esto es un
   plan y no el registro de un hecho: el catálogo es el vocabulario, y si el
   vocabulario cambia, cambia para todos. Desnormalizar las horas traería el
   problema de siempre, dos fuentes de verdad para el mismo dato.

**RLS**, con las funciones envueltas en `(select …)` como manda la regla de las
249 policies:

- Una sola policy `for all`, con
  `using ((select tiene_acceso_rrhh()) or (select tiene_acceso_produccion()))`
  y el mismo `with check`. **El permiso fino de escritura lo pone la ruta**,
  que es lo que hacen las otras 108 rutas con cliente admin.

**No hay `auditar()`.** Es reversible: una fila mal cargada se corrige
volviéndola a cargar, y lo que guarda es un plan, no el registro de un hecho.
Si algún día se borra una semana entera de un saque, eso sí entra — hoy no
existe esa acción, a propósito.

### La pantalla

**`/turnos-semanales`**, con la etiqueta **«Turnos de la semana»**, y entrada
en **los dos tableros**: el de RR.HH. y el de Producción.

**No va bajo `/rrhh`, y no es una preferencia.** `app/(app)/rrhh/layout.tsx`
hace `redirect("/")` a cualquiera que no tenga un grant de `rrhh`, antes de que
corra la llave de la ruta. O sea que colgándola ahí, las cinco personas de
Producción que el permiso acaba de habilitar **ni llegan a la pantalla**: el
layout las echa primero y el agujero vuelve por otra puerta, esta vez sin
error visible.

Así que vive en `app/(app)/turnos-semanales`, `lib/rrhh/turnosDeLaSemana` y
`app/api/rrhh/turnos-semanales`. Es el mismo arreglo que ya tienen
**Disponibilidad** (`app/(app)/disponibilidad`, con su lógica en
`lib/rrhh/ausentismo`) y la **Agenda**: una pantalla transversal que vive
afuera y se enlaza desde los tableros que la necesitan, aunque sus datos sean
de RR.HH. La API sí queda bajo `app/api/rrhh/`, como la de Disponibilidad, que
es donde se la va a buscar.

Lo que eso arrastra, para que no sorprenda: la pantalla **no hereda
`NivelRrhhProvider` ni `ConfirmProvider`** del layout de RR.HH. El segundo hay
que montarlo acá; el primero no hace falta, porque el nivel que manda no es el
de RR.HH.

Y una cosa más, que es mi decisión y conviene revisar: **al `/rrhh/turnos` de
hoy se le cambia la etiqueta a «Catálogo de jornadas»**. La ruta no se toca.
Dos entradas que digan «Turnos» y «Turnos de la semana» es la clase de
ambigüedad que termina con alguien cargando la semana en el catálogo.

Arriba:

- Selector de semana: `<input type="date">` que **se redondea al lunes** solo,
  con flechas ← →, y el rótulo «Semana del 1/12 al 7/12».
- **«Copiar la semana anterior»**: inserta sólo donde no hay nada. **Nunca
  pisa** lo ya cargado, y lo dice en el resultado («se copiaron 31, 7 ya
  estaban»).
- Filtros: puesto, turno, persona (buscador) y un **«sólo los que faltan»**.
- Contador: «**38 de 41 cargados**», **sobre lo que el filtro deja a la
  vista**, no sobre los 69. Esto es una decisión y no un detalle — está
  explicada abajo en «El contador cuenta lo filtrado».

La grilla: **un renglón por empleado activo**, no por asignación. Lo que se
carga es el turno de cada uno, y una lista de los que faltan no se puede armar
desde las filas que existen.

| Empleado | Sector (ficha) | Turno | Puesto | Esa semana | Notas |
|---|---|---|---|---|---|
| CEJAS, MARIO AGUSTIN · PC_002 | Producción - Fábrica de Cal | `Turno Mañana ▾` | `Planta filler 1 ▾` | — | |
| SANDOVAL, MIGUEL ANGEL · PC_035 | Producción - Calcinación | `Turno Mañana ▾` | `Calcinación ▾` | **Vacaciones 1/12–14/12** | |
| AGOSTA, HORACIO | Taller | **4-12** 🔒 | Taller | — | viene de Mantenimiento |

- **«Esa semana»** pinta quién no viene: se leen **`ausencias`, `vacaciones` y
  `francos`**, las tres solapando la semana. Por qué las tres, y no las dos
  obvias, en «El empalme con Mantenimiento».
- **Los del taller van de sólo lectura**, con el turno calculado y un candado.
  Se siguen cargando en `/mantenimiento/programacion`.
- Cada cambio **se guarda solo**, renglón por renglón. No hay botón «Guardar
  todo»: un PUT de la semana entera pisaría en silencio lo que otro cargó
  mientras tanto.

#### El contador cuenta lo filtrado

Decisión mía, y vale explicarla porque la alternativa obvia es peor. De los 69
empleados activos, **9 son del taller y nunca pueden tener una fila** —son de
sólo lectura por diseño— y **unos 16 son de oficina** (Tesorería 4, Ventas y
Despacho 4, Compras y Pañol 3, Finanzas 2, Calidad 2, RR.HH. 1), que no tienen
turno rotativo que planificar. Un contador «38 de 69» **nunca llega a
completarse** y «sólo los que faltan» quedaría listando para siempre a gente
que nadie va a cargar: eso es el anti objetivo de «que quede vacío» entrando
por otra puerta, porque un indicador que nunca se pone en verde se deja de
mirar.

Entonces: **el denominador es lo que el filtro deja a la vista, menos los
bloqueados del taller.** Quien carga Producción filtra por Producción y ve «38
de 41». No se agrega un estado «no lleva turno semanal» en la tabla: sería una
tercera posibilidad —fila con jornada / sin fila / marcado como que no
corresponde— para resolver algo que el filtro ya resuelve, y habría que
mantenerla cuando alguien cambia de puesto. Si con el uso resulta que el filtro
no alcanza, ahí sí vale la columna.

**Lo que no es negociable del lado visual**, porque son reglas del repo que no
rompen nada cuando se incumplen:

- Los desplegables son **`<Select>`** de `components/Select.tsx`, nunca
  `<select>`. Con 6 jornadas da el nativo; con ~40 sectores y 69 empleados da
  el panel con buscador, que es exactamente el caso que justificó el
  componente.
- Nada de `grid-cols-3` pelado: va `grid-cols-1 sm:grid-cols-3`. El ancho útil
  del teléfono es 343 px.
- La tabla va adentro de un contenedor con scroll.
- Ningún `w-*` suelto al lado de `.input`: el ancho va en un `div` que envuelve
  al campo.
- Se comprueba con `node scripts/revisar-responsive.mjs`.

### Las rutas

Todas bajo `app/api/rrhh/turnos-semanales`.

| Ruta | Qué hace | Permiso |
|---|---|---|
| `GET ?lunes=AAAA-MM-DD` | La semana entera armada: empleados, lo cargado, lo del taller, quién no viene, y los catálogos de jornadas y sectores | `puedeVerLosTurnos` |
| `POST` | Alta o corrección de **una** fila: `{lunes, empleado_id, jornada_id, sector_id?, observaciones?}`, upsert sobre `(lunes, empleado_id)` | `puedeCargarLosTurnos` |
| `DELETE ?lunes=&empleado_id=` | Saca a esa persona de esa semana | `puedeCargarLosTurnos` |
| `POST /copiar` | `{hacia}`: copia la semana anterior, **sólo donde no hay nada** (`on conflict do nothing`) | `puedeCargarLosTurnos` |

#### El permiso tiene llave propia, y por qué

**Esta pantalla no se gatea con `tiene_acceso_check` de RR.HH.** Medido contra
la base el 30/11/2026: de 17 usuarios activos, **6 tienen algún permiso de
RR.HH.** —cuatro `admin` y dos `lectura`— y **ninguno tiene `rrhh = edicion`**.
Del lado de Producción hay 11 permisos, y **5 de esas personas no tienen
ninguno de RR.HH.**: con la llave de RR.HH. les da 403 y el módulo ni les
aparece en el menú. O sea que la pantalla que pidieron «más que nada los de
Producción» la cargaría únicamente la oficina de RR.HH.

Y la salida obvia es peor que el problema: **`tiene_acceso_rrhh()` es una sola
llave para todo** —`fichadas`, `calculos_diarios`, `ausencias`, `vacaciones`,
`francos` y `rrhh_empleados_datos`, que es donde vive el **valor hora**—. Darle
`rrhh = lectura` a los cinco de Producción para que vean una grilla de turnos
les abre los sueldos de las 70 personas.

Entonces, dos ayudantes nuevos en `lib/rrhh/turnosDeLaSemana` (puros, sobre el
rol y los grants, con `nivelEnModulo()` de `lib/core/access.ts`):

- **`puedeVerLosTurnos`**: cualquier nivel en `rrhh` **o** cualquier nivel en
  `produccion`.
- **`puedeCargarLosTurnos`**: `edicion` o `admin` en `rrhh` **o** `edicion` o
  `admin` en `produccion`.

**Y el motivo de una ausencia no cruza esa puerta.** A quien entra por
Producción, la columna «Esa semana» le dice **«no viene»** y nada más:
enfermedad, ART y suspensión son dato médico y disciplinario. No es una
excepción inventada para esto — es la misma decisión que ya está tomada,
medida y escrita para Disponibilidad, donde el motivo nunca sale del lado
abierto. Como allá, **el recorte se hace armando la proyección campo por campo
en el servidor** y no escondiendo una columna en la pantalla, y **el test
pregunta sobre el JSON serializado**, que es lo único que llega del otro lado.

Tres cosas más que hay que saber antes de tocar esto:

- **La policy de RLS expresa la llave de ver, no la de cargar** (corregido al
  implementar, el 30/11/2026: este documento decía antes que no podía expresar
  ninguna de las dos). `tiene_acceso_produccion()` existe desde la
  `20260907154336` y es «cualquier nivel en `produccion`», igual que
  `tiene_acceso_rrhh()` lo es en el suyo, así que la policy va
  `using ((select tiene_acceso_rrhh()) or (select tiene_acceso_produccion()))`
  y queda **exactamente** en la llave de ver. Con sólo la de RR.HH. la tabla
  habría quedado más cerrada que la pantalla. La llave de **cargar**
  —`edicion`/`admin` en alguno de los dos— esas funciones no la distinguen, así
  que la pone la ruta con `puedeCargarLosTurnos`, como las otras 108 que usan
  el cliente admin.
- **La pantalla tiene que aparecer en los dos lados**: en el tablero de RR.HH.
  y en el de Producción. Si está sólo en RR.HH., los cinco que ahora tienen
  permiso no la encuentran, que es el mismo agujero por otra puerta.
- **`nivelEnModulo()` le da `admin` a todo `admin_sistema`.** Acá está bien
  —es la llave más amplia a propósito—, pero es justo lo contrario de lo que
  hace el reclamo de Compras, que sale del grant explícito. Conviene no copiar
  uno para el otro.

Lo demás:

- **El cuerpo se valida con `validar()`** de `lib/core/validar.ts`: son rutas
  nuevas sin validación propia, que es justo para lo que existe.
- **Nada de `.in()` con 69 ids sueltos** donde se pueda filtrar por condición;
  y toda lectura que pueda crecer —`rrhh_turnos_semana` crece 69 filas por
  semana— va con `traerTodo()` de `lib/core/paginado.ts`. A 69 por semana son
  3.600 al año: pasa las 1.000 de PostgREST en el primer año y medio.
- El `select()` va **literal**, no armado en una variable.

### El empalme con Mantenimiento

El taller **se lee, no se escribe**. El turno de cada persona del taller sale
de donde ya sale: `mant_personal_taller` + `mant_programacion_referencia`, con
`laQueRige()`, `comoReferencia()` y `turnoDeLaPersona()` de
`lib/mantenimiento/referenciaDelTaller.ts`, que ya son funciones puras y ya las
usan dos pantallas.

Dos cosas que no se deducen del código y que hay que resolver al construir:

1. **La ruta de Mantenimiento no sirve para esto.**
   `/api/mantenimiento/programacion` exige **admin de Mantenimiento**, y quien
   carga los turnos en RR.HH. no lo es. Así que esta ruta lee las dos tablas
   por su cuenta, con su propio permiso. No es duplicar lógica: la lógica son
   esas tres funciones puras, y se importan.
2. **El taller tiene tres turnos y son strings, no jornadas.** `"4-12"`,
   `"8-16"` y `"12-20"`, y no existe el de noche. Para mostrarlos al lado de
   los de Producción hay que mapearlos a `jornadas` **por hora de inicio y
   fin** (04-12 → Turno Mañana, 08-16 → Oficina, 12-20 → Turno Tarde), no por
   nombre. Si alguna no existe en el catálogo, se muestra el string crudo: es
   mejor que no mostrar nada.
3. **Hoy no hay pisadas y hay una sola referencia** (del 09/11/2026, 9 personas
   en el padrón). Las pisadas por día de Mantenimiento **no se traen**: acá la
   unidad es la semana y una pisada es de un día. La grilla muestra el turno
   del ciclo y dice que el detalle por día está en Mantenimiento.
4. **Por eso «Esa semana» lee también `francos`.** Las dos pantallas calculan
   «quién no viene» distinto: `/api/mantenimiento/programacion` usa
   `noViene(ausencias, francos, …)` y **nunca lee `vacaciones`**; la cuenta
   natural de acá sería `ausencias` + `vacaciones`. Sobre las **mismas nueve
   personas del taller**, eso las haría discrepar **en las dos direcciones**: un
   franco sería un hueco allá e invisible acá, y una de las 20 vacaciones
   huérfanas sería visible acá e invisible allá. Contradecir a Mantenimiento es
   un anti objetivo declarado, así que acá se leen **las tres tablas**: con eso
   todo lo que Mantenimiento marca, esta pantalla también lo marca.
   **Lo que queda divergiendo, dicho:** las vacaciones sin ausencia se siguen
   viendo acá y no allá. Arreglarlo es tocar la ruta de Mantenimiento —otro
   módulo, otro permiso, otro alcance— y no entra en esto. La dirección que
   queda es la inocua: esta pantalla sabe *de más*, no de menos.

### La planilla no es la fuente

**Esto no escribe ninguna planilla de Google, y no es un olvido.** Tres
motivos, en orden de peso:

1. La planilla está vacía desde abril. Escribirle sería alimentar algo que
   nadie mira.
2. El acuerdo del 19/10/2026 va en la dirección contraria: los cinco espejos
   que hoy manda la planilla pasan a que los llene el sistema. Nacer con un
   sexto espejo es remar al revés.
3. Un camino de escritura nuevo es el doceavo, y cada uno arrastra
   `textoParaLaCelda()`, `estaCalculando()`, la cola de pendientes y una
   entrada en `revisar-exportaciones`. No hay nada del otro lado que lo
   justifique.

**Consecuencia:** `node scripts/revisar-exportaciones.mjs` no cambia con esto.
Si la corrida sigue dando **ROMPE 1 en `lib/mantenimiento/altaDeOS.ts`**, es el
de siempre y es de otra sesión.

### Qué se prueba

Una función pura con todo lo que decide, y los tests sobre ella:

```ts
// lib/rrhh/turnosDeLaSemana.ts
export function armarLaSemana(entrada: {
  lunes: string;
  empleados: EmpleadoCrudo[];
  cargadas: FilaDeTurno[];
  taller: { empleadoId: string; turno: string | null }[];
  ausencias: AusenciaCruda[];
  vacaciones: VacacionCruda[];
  francos: FrancoCrudo[];
  jornadas: JornadaCruda[];
}): RenglonDeLaSemana[];
```

Lo que tiene que quedar fijado con un test, porque es donde están las
decisiones:

- Un empleado sin fila cargada sale igual, con turno vacío, y **cuenta como
  «falta»**.
- Un empleado del taller sale con su turno calculado y **bloqueado**, aunque
  tenga una fila cargada a mano (que no debería existir, pero si existe gana el
  taller y se dice).
- Una vacación **sin ausencia** se ve igual — es el caso de los períodos
  huérfanos: 23 de 44 al 30/11/2026, tres de ellos en curso ese día.
- Un **franco tomado** adentro de la semana se ve, porque es lo que hace que
  esta pantalla no contradiga a Mantenimiento. Y el cruce va por
  **`fecha_descanso` y nunca por `fecha_tomado`**, que es la trampa que ya
  mordió una vez: `fecha_tomado` es el día en que alguien apretó el botón —los
  56 francos anteriores al 26/10/2026 caen en tres fechas y pintarían 35
  huecos un lunes—, y `fecha_descanso` es el día que la persona no viene. Se
  reutiliza `estaDeFranco()` de `lib/mantenimiento/disponibilidad.ts`, que es
  donde esa decisión ya está escrita, en vez de rehacer la comparación.
- Un **franco sin `fecha_descanso`** —los 56 viejos, y cualquiera pendiente—
  no marca nada: el sistema no sabe cuándo se descansó y decirlo es mejor que
  inventarlo.
- Una `TARDANZA` **no** marca a nadie como ausente: la persona viene.
- Un renglón bloqueado del taller **no cuenta en el denominador** del contador.
- **Quien entra por Producción no recibe el motivo.** La prueba se hace sobre
  el JSON que devuelve la ruta y los motivos salen de la base, no de una lista
  escrita a mano, así que un valor nuevo del enum queda cubierto solo. Es lo
  mismo que ya comprueba `scripts/probar-rutas-de-disponibilidad.mts`.
- Un empleado inactivo no aparece, pero **su fila cargada de una semana pasada
  se sigue viendo** al mirar esa semana.
- `lunes` que no es lunes: la función no lo acepta.

Como siempre en este repo: la lógica vive en `lib/`, no en la ruta, para poder
probarla. Las rutas y las pantallas no tienen tests.

---

## Lo que queda abierto, del lado de una persona

- **Una semana es un solo turno por persona.** Medido, el 82% de las
  semanas-persona lo cumple y el 93% tiene un turno dominante — pero **37 de
  498 se mezclan de verdad** (CEJAS PC_118 y PETTACHI PC_231 son los casos más
  seguidos). Esas semanas se van a cargar con el turno que más pesa y la
  excepción del día se pierde. Si molesta, lo que corresponde es una pisada por
  día como la de Mantenimiento, y **no** partir la semana en siete filas.
- **El patrón por persona (la forma C) queda para después.** Encaja encima de
  esto sin migrar nada, porque lo guardado ya es la semana concreta. El momento
  de volver a mirarlo es cuando haya unas semanas cargadas: ahí se puede medir
  el patrón de verdad en vez de deducirlo de las fichadas.
- **Que la liquidación use el turno cargado** es el paso que esto habilita y que
  el usuario dejó para más adelante. Cuando se haga, cambia tardanzas, retiros
  anticipados y extras **hacia atrás** en cualquier mes que se recalcule.
- **Los 9 sectores de la planilla no son los `sectores` del sistema.** FILLER 1
  y FILLER 2 son «Planta filler 1» y «Planta filler 2», PTA TRIT 1 y 3 son
  «Planta de trituración 1» y «Planta de trituración 3», CANTERA es «Cantera».
  **CALERA, HORNOS, TALLER ELECTRICO y TALLER VIAL no tienen un sector obvio**
  («Producción - Fábrica de Cal»? «Calcinación» o «Producción - Calcinación»,
  que existen las dos? «Taller»?). No se adivina: el desplegable ofrece los
  sectores activos y quien cargue elige. Si hace falta un sector nuevo, se crea
  en el catálogo del núcleo, que lo comparten los seis módulos.
- **La tabla `sectores` tiene duplicados** —tres «Administración», tres
  «Mantenimiento», dos «Calidad», dos «Producción»—, algunos inactivos. El
  desplegable muestra sólo los activos, pero dos activos con el mismo nombre se
  verían iguales. Es anterior a esto y no se arregla acá.
- **La planilla se puede dejar de usar, o no.** Esto no la toca ni la lee.
  Mientras las dos existan van a divergir, y la que vale es la que la gente
  mire.

---

## Lo que queda al constructor

- Los nombres exactos de archivos, componentes y tipos.
- Cómo se dibuja la grilla en el teléfono (probablemente una tarjeta por
  persona en vez de una tabla), respetando los 343 px.
- Si «copiar la semana anterior» copia también el puesto o sólo el turno
  (copiar los dos parece lo correcto: el puesto cambia menos que el turno).
- El orden por defecto de la grilla: por sector y después por apellido parece
  lo útil, porque es como se arma un parte.
- Si la semana que se abre por defecto es la actual o la siguiente. La
  siguiente es lo que se planifica; la actual es lo que se consulta. Arrancar en
  la actual y que la flecha haga el resto.

---

## Cómo se verifica

```bash
npm test
npx tsc --noEmit
npm run build
node scripts/revisar-arbol-commiteado.mjs
node scripts/revisar-responsive.mjs
```

La migración **la aplica una persona** en el editor SQL de Supabase. Hasta que
corra, nombrar la tabla nueva en un `select()` rompe lo que ya andaba, así que
el orden es: migración escrita → avisar → esperar → recién ahí el código que la
lee.
