# Permisos por sección — diseño

**Fecha:** 17/12/2026 · **Estado:** propuesto, falta la aprobación del usuario.
El enfoque (secciones dentro del permiso) ya lo eligió el usuario.

## Por qué

Hay áreas que necesitan **consultar** una parte de un módulo cuya información
no gestionan. El caso que lo dispara: Mantenimiento tiene que poder ver cuánto
stock hay de cada artículo en el pañol, y **sólo eso** — no pedir, no cargar un
movimiento, y **no ver** las demás secciones de Inventario (movimientos, para
reponer, la lista del pañol, artículos, reservas de Taller Vial, tablero).

El usuario lo dijo explícitamente: **es por la información que no deben ver**,
no por orden ni por evitar errores. Eso decide la forma: el corte tiene que
estar en la base (RLS), no sólo en el menú. Un permiso que sólo esconde
pantallas deja los datos a un `fetch` de distancia.

## Cómo es hoy

- El permiso es **un nivel por módulo** en `usuario_modulos` (`lectura`,
  `edicion`, `admin`) y vale para el módulo entero. `nivelEnModulo()` y
  `modulosVisibles()` de `lib/core/access.ts` lo leen; en la base, cada módulo
  tiene sus funciones (`tiene_acceso_inventario()`, etc.).
- Lectura es lo más usado: 11 de los 14 usuarios activos con Inventario lo
  tienen en `lectura` (medido el 17/12/2026).
- **Lectura no es solo-lectura en Stock**: el botón «Pedir» lo ve cualquier
  usuario activo, a propósito desde la 018.
- Las tablas de Inventario —`inventario_articulos`, `inventario_movimientos`,
  `inventario_destinos`, `inventario_solicitantes`, `inventario_equipos`— leen
  todas con `tiene_acceso_inventario()`. La pantalla Stock lee sólo
  `inventario_articulos` (por `/api/inventario/articulos`) y, con `pedidos=1`,
  `compras_requerimientos` para la marca de «ya pedido».

## Objetivos

- Que un permiso de **Lectura** en un módulo pueda limitarse a **algunas
  secciones** de ese módulo.
- Que el límite valga en tres lugares: el menú, la página (aunque se escriba la
  dirección a mano) y **la base**.
- Aplicarlo primero a **Inventario**, con una sola sección habilitable: **Stock**.
- Dentro de una sección limitada, el usuario **no ve ni puede usar ninguna
  acción**: ni «Pedir», ni «Cargar movimiento».

## No objetivos

- No se adaptan ahora los otros trece módulos. El mecanismo es general, pero
  cada módulo tiene sus tablas y su migración, y se suma cuando haga falta.
- No cambia nada para los permisos actuales: un permiso sin secciones sigue
  siendo el módulo entero, con el comportamiento de hoy (incluido «Pedir»
  abierto para Lectura sin secciones).
- No hay secciones para Edición ni Admin: limitar secciones es sólo para
  Lectura.
- No se ocultan columnas dentro de una tabla (RLS no tapa columnas sueltas).

## Anti-objetivos

- **Que un permiso limitado abra de más por defecto.** Si alguien agrega una
  pantalla o una tabla nueva al módulo, un usuario limitado no tiene que verla
  hasta que alguien la asigne a una sección. Cerrado por defecto.
- **Que el menú lo esconda y la base lo entregue.** Sería exactamente lo que el
  usuario dijo que no le sirve.

## Enfoques considerados

1. **Secciones dentro del permiso** — *elegido por el usuario.* Al elegir
   Lectura en un módulo, Administración → Usuarios muestra sus secciones para
   tildar; sin nada tildado es el módulo entero. Flexible por persona; el costo
   es que cada módulo hay que adaptarlo en su RLS.
2. **Un nivel nuevo «Consulta»** con un significado fijo por módulo. Más simple
   de cargar, pero rígido: no sirve si dos áreas necesitan ver secciones
   distintas del mismo módulo.
3. **Pantallas aparte de «vistas para otras áreas»** fuera del módulo. Lo más
   aislado, pero duplica pantallas que hay que mantener en paralelo.

## Diseño

### Dato

`usuario_modulos` gana una columna `secciones text[]`, **null por defecto**.

- `null` → el módulo entero (todos los permisos de hoy).
- Un arreglo no vacío → sólo esas secciones.
- Un `check`: `secciones is null or (nivel = 'lectura' and cardinality(secciones) > 0)`.

Las secciones de cada módulo son un catálogo **en el código**
(`SECCIONES` en `lib/core/access.ts`, p. ej.
`inventario: [{ clave: "stock", label: "Stock" }]`). Un módulo sin entradas ahí
no ofrece secciones en la pantalla de usuarios.

### En la base: cerrado por defecto

La idea central: **la función de acceso de un módulo pasa a significar «acceso
al módulo entero»**, y excluye los permisos limitados. Así toda tabla y toda
policy que ya la usa se cierra sola para un usuario limitado, sin tocarlas una
por una. Después, sólo las tablas de una sección se vuelven a abrir para quien
tenga esa sección.

Para Inventario:

- `tiene_acceso_inventario()` agrega `and secciones is null` a su `exists`.
- Una función nueva, `tiene_seccion(p_modulo text, p_seccion text)`, `stable
  security definer`: verdadero si es admin del núcleo, o si hay un permiso del
  módulo con `secciones is null` o con `p_seccion = any(secciones)`.
- La policy de SELECT de `inventario_articulos` pasa a
  `using ((select tiene_seccion('inventario', 'stock')))`, envuelta en
  subselect como pide la regla de las policies del 14/10/2026 (los argumentos
  son constantes, no columnas de la fila, así que el envoltorio corresponde).
- Las demás tablas de Inventario no se tocan: siguen en
  `tiene_acceso_inventario()` y por eso quedan cerradas para el limitado.
- `puede_editar_inventario()` y `es_admin_inventario()` no cambian: el `check`
  impide que un permiso limitado tenga otro nivel que Lectura.

### En el código

- `UsuarioModulo` gana `secciones: string[] | null`, y cada `select` de
  `usuario_modulos` que arma grants la trae.
- `nivelEnModulo()` devuelve **null** para un permiso limitado. Es el espejo de
  la base: toda página y ruta que hoy hace `if (!nivel) redirect("/")` se
  cierra sola para el limitado.
- Una función nueva, `puedeVerSeccion(rol, grants, modulo, seccion)`, para las
  páginas y rutas que pertenecen a una sección.
- `modulosVisibles()` incluye el módulo si hay un permiso, limitado o no, para
  que aparezca en el menú.
- En `lib/core/nav.ts` cada hijo puede declarar `seccion`. Un usuario limitado
  ve sólo los hijos cuya `seccion` tiene; el resto, nada.
- `/inventario/stock` y `GET /api/inventario/articulos` usan
  `puedeVerSeccion(..., "inventario", "stock")`. Para el limitado:
  - `puedeOperar` en falso (ya existe), y un `puedePedir` nuevo en falso que
    oculta «Pedir»;
  - la ruta ignora `pedidos=1` (no lee `compras_requerimientos`).
- Clickear «Inventario» en el menú hoy lleva al tablero (`/inventario`), que
  el limitado no puede ver: para él el enlace del módulo va a su primera
  sección habilitada.

### Pantalla de usuarios

En `administracion/usuarios`, junto al desplegable de nivel de cada módulo:
si el nivel es Lectura y el módulo tiene secciones en el catálogo, aparece
«Todo el módulo» (marcado por defecto) y, al desmarcarlo, las casillas de las
secciones. La lista de permisos del usuario dice «Inventario: Lectura (Stock)».

**Auditoría** (decisión del diseñador). `administracion/usuarios/[id]/modulos`
ya guarda el antes y el después como texto (`inventario:lectura, …`). Cambia
dos cosas:

- El texto lleva las secciones: `inventario:lectura[stock]`.
- El verbo se decide hoy contando permisos (`>=` es `conceder_acceso`). Si
  sólo se achican las secciones, la cuenta queda igual y el registro diría
  «conceder» cuando en realidad se quitó algo. Por eso pasa a preguntarse si
  el usuario **ganó algo** (un módulo, un nivel o una sección que antes no
  tenía, o pasar de limitado a entero). Si ganó algo es `conceder_acceso`;
  si no, `quitar_acceso`. No hace falta un verbo nuevo ni una migración de
  auditoría.

**Quién pasa a ser limitado** (decisión del diseñador). Nadie
automáticamente. No hay DML que convierta permisos existentes. El
administrador elige, desde la pantalla de usuarios, a quién de Mantenimiento
dejar sólo en Stock. Esa persona pierde en ese momento «Para reponer»,
«Movimientos», la lista del pañol y «Pedir» desde Stock. Es lo que se pidió.
Avisarle es una tarea del administrador, no del sistema.

## Restricciones

- **La migración la corre el usuario a mano** en Supabase. Hasta que corra, el
  código no puede nombrar `secciones` en un `select` (la ventana entre el push
  y la migración): o se pushea después de aplicada, o el código tolera la
  columna ausente.
- Reglas de policies: envolver en `(select …)`.
- Castellano en todo.

## Lo que queda al constructor

- Revisar quién más usa `tiene_acceso_inventario()` fuera de Inventario
  (aparece en la migración de Taller Vial `20260917105422`) y si cerrarla para
  el limitado cambia algo ahí.
- Revisar los 30 archivos que llaman a `nivelEnModulo`/`modulosVisibles`, en
  particular los que lo usan para decidir destinatarios o avisos, y confirmar
  que devolver null para un limitado es lo correcto en cada uno.
- Que los avisos de Inventario (campana y push) no le lleguen a un limitado.
- Leer la definición vigente de cada función y policy en la última migración
  que la tocó, no en la 046.

## Antes de la segunda sección

Dos lugares que hoy no pueden fallar porque sólo Inventario tiene `SECCIONES`,
y que sí fallarían con la segunda:

- `lib/mantenimiento/auth.ts:93` (`usuariosConAccesoMantenimiento`) contaría un
  permiso limitado como acceso al módulo entero.
- En `lib/core/nav.ts`, un grupo limitado se salta sus propias banderas
  `soloAdmin*`/`soloAprobador*`.
