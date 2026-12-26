# Permisos por sección: Despacho

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Despacho se pueda limitar a algunas pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Calidad](2026-12-24-permisos-por-seccion-calidad.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas. Para él lee el servidor, con `lecturaDeDespacho()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección. No se reabren tablas porque «Movimientos diarios» y «Órdenes de carga» leen la misma, `despacho_ordenes_carga`.

## Relevamiento

| Pestaña | Páginas | Se ofrece |
|---|---|---|
| Tablero | `/despacho` | no: raíz, resume todo |
| Movimientos diarios | `/despacho/movimientos` | sí |
| Órdenes de carga | `/despacho/ordenes` | sí |
| Recepción de material | `/despacho/recepciones` | sí |
| Proveedores de recepción | `/despacho/recepciones/proveedores` | no: sólo admin |
| Productos | `/despacho/productos` | no: sólo admin |

- Las tres leen con la sesión después de `nivelDespachoDe()`. `productos`, `empresas` y `proveedores` son del núcleo, con lectura abierta.
- APIs que alcanzan con Lectura: `GET remitos` (lista los remitos de Odoo; sólo la pide el alta, que exige edición), `GET productos` y `GET recepciones` (sin llamador en las tres pantallas), y las dos de papeles: `recepciones/[id]/pdf` (la orden de compra) y `recepciones/[id]/remito` (el recibo de entrega).
- La orden de compra **trae precios**, y ninguna pantalla de Despacho los muestra. Para un limitado se cierra, igual que se le recortan los costos en Mantenimiento. El recibo de entrega no lleva precios y se le deja.
- Movimientos diarios deja elegir el día, así que da las órdenes de cualquier fecha: es lo que hace esa pestaña.
- `puede_editar_despacho()` y `es_admin_despacho()` no cambian: `secciones` sólo existe con Lectura.
- Inicio y campana ya cuentan sólo módulos enteros.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato, ni un botón.
- Un limitado no escribe y no recibe la orden de compra.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura, cierra.
- `db` se usa sólo para leer tablas `despacho_*`; lo demás queda con el cliente que usa hoy.
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. El limitado de «Recepción de material» baja el recibo; la orden le contesta 403 y no ve sus dos botones («Ver orden», «Descargar»).
2. El limitado de otra sección no baja ninguno de los dos, ni con el id a mano.
3. «Movimientos diarios» solo no abre «Órdenes de carga», y viceversa, ni las APIs de remitos y recepciones.
4. Una consulta a `despacho_*` que quedó con la sesión: pantalla vacía y sin error para el limitado.
5. Falla la lectura del permiso: no entra nadie con el cliente admin.

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/despacho/auth.ts` (+`auth.test.ts` nuevo), las tres páginas, `recepciones/RecepcionesClient.tsx`, `app/api/despacho/recepciones/route.ts` y `[id]/pdf/route.ts`, `app/(app)/InicioClient.tsx`, `supabase/migrations/<marca>_despacho_permisos_por_seccion.sql`, `CLAUDE.md`, `docs/API-MAPA.generado.md`.

- [ ] **1. Catálogo, test primero.** `SECCIONES.despacho`, en este orden:

| clave | label | paginas | salvo | apis |
|---|---|---|---|---|
| movimientos | Movimientos diarios | `/despacho/movimientos` | | |
| ordenes | Órdenes de carga | `/despacho/ordenes` | | |
| recepciones | Recepción de material | `/despacho/recepciones` | `/despacho/recepciones/proveedores`, `/api/despacho/recepciones/proveedores` | `/api/despacho/recepciones` |

  Tests: claves y etiquetas en orden; cada sección abre sólo lo suyo; sólo `recepciones` abre `/api/despacho/recepciones/<uuid>/remito`; ninguna abre `/despacho`, `/despacho/productos`, `/despacho/recepciones/proveedores`, ni las APIs `remitos`, `productos`, `ordenes`, `importar`, `recepciones/proveedores`.
- [ ] **2. Menú.** `seccion` en las tres; `sinSeccion: true` en Tablero y Productos si el test del menú lo pide para la raíz (seguir lo que hizo Calidad).
- [ ] **3. Permisos, test primero.** En `lib/despacho/auth.ts`, la forma de `lib/calidad/auth.ts`: `nivelDespachoDe` pasa la ruta y da `null` si falla la lectura; `lecturaDeDespacho(supabase, userId)` devuelve `{ db, nivel, limitado } | null`. Tests: los mismos casos que Calidad.
- [ ] **4. Pantallas.** Las tres usan `lecturaDeDespacho()`: sin acceso, `redirect("/")`; toda lectura de `despacho_*`, también por ayudantes, va con `db`. `RecepcionesClient` recibe `puedeVerLaOrden` (`!limitado`): en `false` no están «Ver orden» ni «Descargar», y «Descargar recibo» sí.
- [ ] **5. APIs.** `recepciones/[id]/pdf` y el `GET` de `recepciones` contestan 403 a un limitado, el primero antes de tocar el cliente admin u Odoo. `recepciones/[id]/remito` no cambia: `tieneAccesoDespacho` ya mira la ruta.
- [ ] **6. Inicio.** `sinNumeros={resumen !== null && resumen.despacho === null}` en su tarjeta.
- [ ] **7. Migración.** `npm run migracion "despacho permisos por seccion"`. `create or replace` de `tiene_acceso_despacho()` con el cuerpo de `20260908104729` más `and secciones is null`. Encabezado como el de `20261224110204`: por qué no se reabren tablas, orden, que se puede correr dos veces, y la consulta de comprobación (una fila en `true`).
- [ ] **8. CLAUDE.md.** En la fila de permisos por sección, sumar Despacho al final y corregir la cuenta de módulos: la migración, `lecturaDeDespacho()` y por qué la orden de compra se le cierra al limitado.
- [ ] **9. Verificar y commitear.** Regenerar el mapa de APIs. A la vez: `npx vitest run lib/core lib/despacho lib/supabase` y `npm run tipos`. Commit `feat(despacho): las pestañas de Despacho se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
