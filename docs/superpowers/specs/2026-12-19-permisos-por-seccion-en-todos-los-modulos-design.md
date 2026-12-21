# Permisos por sección en todos los módulos — diseño

**Fecha:** 19/12/2026 · **Estado:** base común hecha (19/12/2026); falta el recorrido por cada módulo y la punta a punta con un usuario limitado.

> Agregado tras la revisión: el portón decide sobre la ruta decodificada y, si no la puede decodificar, cierra. Una ruta codificada como `/%69nventario` se saltaba el portón.

Sigue a [2026-12-17-permisos-por-seccion-design.md](2026-12-17-permisos-por-seccion-design.md),
que lo hizo para Inventario → Stock y está en producción.

## Por qué

El usuario quiere poder dar **Lectura a algunas pestañas de cualquier módulo**,
no sólo Stock de Inventario. El motivo es el del primer diseño: hay áreas que
tienen que consultar una parte de la información de otra y **no deben ver el
resto**. Por eso el corte va en la base y no sólo en el menú. No tiene un
módulo prioritario: lo quiere en los catorce.

## Lo que ya existe (17/12/2026)

- `usuario_modulos.secciones text[]` con su `check` (sólo con `lectura`, nunca
  vacía). La pantalla de usuarios, la ruta que la guarda, su validación y la
  auditoría (`ganoAlgo`, `permisosComoTexto`) son genéricas. Funcionan para
  cualquier módulo que tenga catálogo en `SECCIONES`.
- `nivelEnModulo()` devuelve null para un permiso limitado, así que hoy todas
  las páginas y rutas de un módulo se cierran solas para él.
- El menú filtra por `NavItem.seccion`. Los avisos, el resumen del inicio y el
  asistente usan `modulosConAccesoCompleto`.
- Inventario → Stock está resuelto **a mano**: `puedeVerStockInventario` en la
  página y en `/api/inventario/articulos`, y la policy de
  `inventario_articulos` con `tiene_seccion('inventario','stock')`.

## Objetivos

- **Cada pestaña del menú de cada módulo es una sección que se puede tildar.**
- Para un usuario limitado:
  - ve sólo sus pestañas en el menú;
  - entra sólo a sus páginas;
  - llama sólo a las rutas de sus pestañas;
  - lee en la base sólo las tablas que sus pestañas necesitan;
  - no hace ninguna escritura (es Lectura).
- **Un módulo ofrece sus casillas en Administración → Usuarios recién cuando
  está terminado**, o sea cuando su migración está aplicada. Así nunca se
  asigna una pestaña que después se ve vacía.
- **Cerrado por defecto**: una página, una ruta o una tabla nueva no le abre
  nada a un limitado hasta que alguien la asigne a una sección.

## No objetivos

- Secciones para Edición o Admin.
- Ocultar columnas dentro de una tabla.
- **Garantizar que un limitado nunca vea una fila que otra pestaña también
  muestra.** Varias pestañas comparten tablas. Lo que se garantiza es que no
  entra a la otra pantalla ni a sus rutas, y que la base sólo le abre las
  tablas de sus pestañas.
- Cerrar las acciones que hoy están abiertas a todo usuario activo y no
  pertenecen a un módulo, como pedir desde `/mis-pedidos` (decidido el
  18/12/2026).
- Las pantallas transversales (Agenda, Disponibilidad, Mensajería, Mis
  avisos): no son de un módulo.

## Enfoques considerados

1. **Base común y después módulo por módulo, con las casillas visibles por
   módulo terminado.** *Elegido por el usuario.*
2. Cerrar los catorce en la base de una vez y mostrar todas las casillas ya.
   Una pestaña asignada se vería vacía hasta que su módulo se reabriera.
3. Sólo pantallas en todos los módulos, base después. Descartado: la razón de
   todo esto es la información.

Dentro del 1, dónde se decide la pantalla (**decisión del diseñador**):

- **Por la ruta, en un lugar por módulo** *(elegido)*. El proxy anota la ruta
  del pedido y la función de permisos del módulo la consulta. No se toca
  ninguna de las ~140 páginas.
- Pantalla por pantalla, como se hizo con Stock. Son unas 140 guardas a mano y
  otras tantas oportunidades de olvidar una.

## Diseño

### 1. El catálogo

`SECCIONES` (en `lib/core/access.ts`, o en un archivo propio si crece) pasa a
tener, por sección:

```ts
{ clave: string; label: string; paginas: string[]; apis: string[] }
```

- `paginas` y `apis` son **prefijos de ruta**. Por ejemplo, `stock` →
  páginas `["/inventario/stock"]`, apis `["/api/inventario/articulos"]`.
- Un prefijo cubre la ruta y todo lo que cuelga de ella, con la misma regla de
  la barra final que `estaDentroDe` de `nav.ts`.
- La raíz de un módulo (`/inventario`) **no es una sección**. Para un limitado
  redirige a su primera sección habilitada; ya lo hace Inventario, y se
  generaliza.
- Una sección agrupa las pestañas que comparten página: las dos pestañas de
  `/rrhh/ausencias?tab=…` son una sola sección, porque el query no cuenta.
- `NavItem.seccion` sigue siendo cómo el menú sabe a qué sección pertenece
  cada hoja. Un test exige que **toda hoja de un módulo con catálogo** tenga
  `seccion`, y que toda `seccion` exista en el catálogo.
- Un módulo **sin catálogo** no ofrece casillas. Ése es el interruptor de
  «módulo terminado».

### 2. La ruta llega a la función de permisos

- El proxy (`lib/supabase/middleware.ts`) escribe en el pedido un encabezado
  `x-sdg-ruta` con `request.nextUrl.pathname`. **Lo pisa siempre**, así que un
  cliente no puede mandar el suyo.
- `nivelEnModulo(rol, grants, modulo, ruta?)`. Con un permiso limitado:
  - devuelve `"lectura"` si `ruta` cae dentro de un prefijo (`paginas` o
    `apis`) de alguna de sus secciones;
  - devuelve null en cualquier otro caso, incluido `ruta` ausente.

  Sin secciones se comporta igual que hoy. **Sigue siendo una función pura.**
- Cada `lib/<modulo>/auth.ts` (la función `nivelXDe` y sus derivadas) lee la
  ruta con `headers()` de `next/headers` y se la pasa. Es el único cambio por
  módulo en el código de permisos.
  - Un llamador **sin pedido** (un cron, un script) no tiene encabezado, así
    que un limitado no pasa: es lo correcto.
- Con eso, **las páginas y rutas existentes no se tocan**:
  - en una página o ruta de su sección, el limitado tiene `"lectura"`;
  - en cualquier otra, null, y la guarda que ya existe lo cierra.
- Las escrituras ya piden `edicion` o `admin`, así que siguen cerradas.
- Las acciones de un módulo abiertas a cualquier usuario activo (como el
  «Pedir» de Stock) se relevan módulo por módulo y se cierran para el
  limitado. Cuáles son es parte del relevamiento de cada módulo.
- `puedeVerStockInventario` y el `puedePedir` de Stock se reescriben sobre
  este mecanismo, y deja de haber un caso especial.

### 2 bis. El portón de las páginas está en el proxy (**decisión del diseñador**, después de la revisión)

Pasar la ruta a `nivelXDe` no alcanza para las páginas, por dos motivos que
encontró la revisión:

- Los layouts de RRHH, Remises y Mantenimiento llaman a `nivelEnModulo` sin
  ruta. En la navegación del lado del cliente, Next **no vuelve a correr el
  layout** entre páginas hermanas.
- Ocho páginas de RRHH y tres de Mantenimiento no tienen guarda propia y
  confían en ese layout.

Un limitado que entra por su sección y sigue un enlace interno llegaría a otra
sección. Por eso:

- **El proxy es el portón.** Corre en cada pedido, también en los pedidos RSC
  de una navegación del cliente.
- Para un pedido cuya ruta cae dentro de un módulo (página o `/api/<modulo>`),
  el proxy lee los grants del usuario. Si tiene un permiso **limitado** en ese
  módulo y la ruta no cae en una de sus secciones:
  - una página se redirige a su primera sección;
  - una API recibe un 403.
- Cuesta una consulta corta a `usuario_modulos` por pedido dentro de un
  módulo, y se acepta.
- La ruta en `nivelXDe` (punto 2) **se mantiene como segunda capa**, y los
  layouts pasan a llamar con ruta. La regla vive en una función pura,
  `rutaPermitida(grants, modulo, ruta)`, que usan el proxy y `nivelEnModulo`.
- **Todo lo que llama a `nivelEnModulo` entra en el alcance**, no sólo
  `lib/<modulo>/auth.ts`: `lib/compras/sesion.ts`,
  `lib/remises/route-utils.ts`, los layouts y los que aparezcan. El
  constructor los lista.

**Una sección sólo cubre rutas de su propio módulo** (decisión del
diseñador). Si una pantalla de una sección llama a una API de otro módulo, el
limitado no la tiene. Lo que dependa de esa llamada se esconde para él, y el
relevamiento del módulo lo deja escrito. Admitir prefijos ajenos obligaría a
que un módulo decida con los permisos de otro.

**El hilo de mensajes no se le muestra al limitado** (decisión del
diseñador). `/api/mensajes` es transversal y su `puedeVerlo` espeja la tabla
destino, y el correo de una mención lleva el texto adentro. Abrirlo por
sección es una decisión aparte. Mientras tanto, `HiloDeMensajes` no se monta
para un limitado, así que no muestra errores.

**No hay usuarios con secciones en producción** (medido el 19/12/2026: 0
filas). Igual, el cambio común va en commits compatibles hacia atrás, y
Inventario no pierde Stock en ningún orden de despliegue.

### 3. La base, módulo por módulo

Por cada módulo hay una migración que hace dos cosas:

1. **Cierra.** Su función de acceso (`tiene_acceso_<modulo>()`,
   `mant_puede_ver()`, etc.) excluye los permisos con secciones, como se hizo
   con `tiene_acceso_inventario()`. Toda policy que ya la usa queda cerrada
   para el limitado.
2. **Reabre.** Cada tabla que lee alguna sección agrega a su policy de SELECT
   `or (select tiene_seccion('<modulo>', '<clave>'))`, una por sección que la
   necesite. Va envuelta en `(select …)`, salvo que la policy llame a una
   función que recibe una columna de la fila (regla de CLAUDE.md).

**Qué tablas lee cada sección** se mide, no se deduce:

- Se recorren las páginas y rutas de la sección.
- Se siguen sus consultas, incluidos los embeds y las vistas.
- La lista queda escrita en el encabezado de la migración: sección → tablas, y
  por qué está cada una.
- Una tabla que lee una ruta con el **cliente admin** no necesita policy (RLS
  no corre ahí). Basta con que esa ruta pase por `nivelXDe`.

Después de aplicada la migración se agrega el catálogo del módulo al código, y
**ese commit es el que hace aparecer las casillas**. El orden es: migración,
el usuario la corre, después el catálogo. Así nunca hay casillas para un
módulo cuya base no está lista.

### 4. Orden de los módulos (**decisión del diseñador**; el usuario lo puede cambiar)

Primero la base común, con Inventario pasado al mecanismo nuevo como prueba.
Después, del más sensible al menos:

1. RRHH, con Remises (sueldos, datos personales).
2. Compras.
3. Facturación.
4. Mantenimiento.
5. Producción.
6. Calidad.
7. Despacho.
8. Cantera.
9. Trituración.
10. Taller Vial.
11. Seguridad e Higiene.
12. Ventas.

Remises es su propio módulo en `MODULOS_ORDEN`, así que lleva su propio
catálogo.

### 5. Verificación

- Tests puros:
  - `nivelEnModulo` con ruta;
  - el test del catálogo contra el menú;
  - el test de cobertura de `secciones` que ya existe.
- Por cada módulo, **ejercitar contra la base real** con un usuario de prueba
  limitado. Un usuario de prueba **creado para esto y sólo con el OK del
  usuario**, nunca tocando los permisos de una persona real. Con su sesión se
  comprueba que lee las tablas de su sección y cero filas de las demás.

## Restricciones

- Las migraciones las corre el usuario a mano. El catálogo de un módulo **no
  se publica antes** de que su migración esté aplicada.
- Castellano en todo.
- Regla de policies: envolver en `(select …)`.
- Leer la definición vigente de cada función de acceso en la última migración
  que la tocó.
- Puede haber otra sesión en el árbol: commits con archivos nombrados.

## Lo que queda al constructor

- Cómo se llama la función de acceso de cada módulo y en qué migración está su
  versión vigente.
- Si `headers()` está disponible en todos los lugares que llaman a `nivelXDe`.
  Si algún llamador no es un pedido, el limitado queda cerrado, que es lo
  correcto. Hay que listarlos.
- La regla de prefijos exacta. Lo que importa es que `/rrhh/empleados` no
  cubra `/rrhh/empleados-viejos`.
- Los riesgos ya anotados en el primer spec, en «Antes de la segunda sección»:
  `lib/mantenimiento/auth.ts:93` cuenta grants limitados, y en `nav.ts` un
  grupo limitado saltea sus `soloAdmin*`. Se resuelven en la base común.
