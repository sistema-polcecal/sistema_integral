# Permisos por sección: Ventas

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Ventas se pueda limitar a una o más de sus pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Taller Vial](2026-12-30-permisos-por-seccion-taller-vial.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas, porque las pestañas las comparten: las tres leen `ventas_clientes`. Para él lee el servidor con `lecturaDeVentas()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección.

## Relevamiento

| Pestaña | Páginas | Se ofrece |
|---|---|---|
| Tablero | `/ventas` | no: raíz, resume todo |
| Seguimiento | `/ventas/crm/seguimiento` | sí |
| Clientes | `/ventas/crm/clientes` | sí |
| Oportunidades | `/ventas/crm/oportunidades` | sí: es la que muestra importes |

- **La ficha de un cliente** (`GET /api/ventas/clientes/[id]`) trae contactos, oportunidades con su monto y todo lo que se habló. Entera, quien tiene sólo Clientes vería los importes de Oportunidades. Decisión: los contactos van siempre; las oportunidades, sólo con la sección Oportunidades; «Lo que se habló», sólo con Seguimiento. Lo que no corresponde **no se consulta ni se dibuja**: una sección vacía diría «no hay», que es falso.
- **Seguimiento y Oportunidades enlazan a Clientes**: a quien no tiene esa sección, el nombre le va sin enlace.
- **El semáforo de Clientes** sale de la fecha de la última actividad. Se queda, pero al limitado le viaja una sola fecha por cliente y no todas.
- `lib/ventas/auth.ts` distingue «no tenés permiso» de «no se pudo averiguar» (503, o un error en la página). Ese contrato se conserva.
- `GET clientes`, `actividades`, `oportunidades` y `clientes/importar/plantilla` no tienen quién las llame con Lectura: quedan cerradas al limitado. El prefijo `/api/ventas/clientes` alcanza al listado, así que ése lo cierra la ruta.
- La página de Clientes ya lee los nombres de `usuarios` con el cliente admin. Se queda para el módulo entero.
- `puede_editar_ventas()` y `es_admin_ventas()` no cambian: `secciones` sólo existe con Lectura. Ventas no tiene tarjeta en Inicio.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato, ni un botón.
- Un limitado no escribe ni importa.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura no sale.
- `db` se usa sólo para leer tablas `ventas_*`; `productos` y `usuarios` quedan con el cliente que usan hoy.
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. El limitado de Clientes que pide la ficha: sin oportunidades, sin montos, sin historial, y la pantalla no dice «no hay».
2. El limitado de Seguimiento u Oportunidades que pide la ficha a mano: 403.
3. El limitado de Clientes que pide `GET /api/ventas/clientes` o la plantilla: 403.
4. Una consulta de `ventas_*` que quedó con la sesión: pantalla vacía, sin error.
5. Falla la lectura del permiso: 503 o error, nunca el cliente admin ni «no tenés acceso».

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/ventas/auth.ts` (+`auth.test.ts` nuevo), `lib/ventas/recortes.ts` (+test), las tres páginas de `app/(app)/ventas/crm` con sus clientes, `FichaDeCliente.tsx`, `app/api/ventas/clientes/[id]/route.ts` (+test en `lib/ventas/rutaDeLaFicha.test.ts`), `lib/ventas/clienteDeLasPaginas.test.ts`, `supabase/migrations/<marca>_ventas_permisos_por_seccion.sql`, `CLAUDE.md`, `docs/VENTAS-CRM.md`, `docs/API-MAPA.generado.md`.

- [ ] **1. Catálogo, test primero.** `SECCIONES.ventas`, en este orden:

| clave | label | paginas | apis | salvo |
|---|---|---|---|---|
| seguimiento | Seguimiento | `/ventas/crm/seguimiento` | | |
| clientes | Clientes | `/ventas/crm/clientes` | `/api/ventas/clientes` | `/api/ventas/clientes/importar` |
| oportunidades | Oportunidades | `/ventas/crm/oportunidades` | | |

  Tests: claves y etiquetas en orden; cada sección abre sólo lo suyo; ninguna abre `/ventas` ni las APIs `actividades`, `oportunidades`, `contactos`, `clientes/importar/plantilla`.
- [ ] **2. Menú.** `seccion` en las tres; `sinSeccion: true` en Tablero.
- [ ] **3. Permisos, test primero.** `lecturaDeVentas(supabase, userId, ruta?)` devuelve `{ ok: true; lectura: LecturaDeVentas | null } | { ok: false; error: string }`, con `LecturaDeVentas = { db, limitado, nivel, puedeEditar, esAdmin, veClientes, veOportunidades, veSeguimiento }`. Los tres `ve*` son verdaderos con el módulo entero y, para un limitado, según `nivelEnModulo` contra la página de cada sección. `nivelVentasDe` y las tres que la usan siguen contestando por el módulo entero: es lo que cierra al limitado el resto de las rutas.
- [ ] **4. Pantallas.** Las tres páginas usan `lecturaDeVentas()`: error, el mismo `throw` de hoy; sin acceso, `redirect("/")`; toda lectura de `ventas_*` va con `db`. Al limitado los datos le van armados campo por campo con `recortes.ts`, sólo con lo que la pantalla dibuja o usa para filtrar: sin `notas` ni `producto_id` en Oportunidades; sin `sitio_web` ni `origen` en Clientes; una fecha por cliente; de `usuarios`, en Clientes, sólo quienes atienden a un cliente y, si ve el historial, quienes lo escribieron; en Seguimiento y Oportunidades, sólo los clientes que aparecen en las filas. `productos` no se le consulta. El enlace a Clientes se dibuja con `veClientes`.
- [ ] **5. Ficha, test primero.** `GET /api/ventas/clientes/[id]` usa `lecturaDeVentas()`; error, `noSePudoAveriguar()`; sin acceso, 403. Con el módulo entero la respuesta es idéntica a la de hoy. A un limitado: `cliente` y `contactos` recortados (sin `notas` del contacto, que no se dibuja), y `oportunidades` y `actividades` en `null` y sin consultarse si no tiene la sección. `FichaDeCliente` recibe `veOportunidades` y `veHistorial` y no dibuja la sección que no corresponde.
- [ ] **6. Migración.** `npm run migracion "ventas permisos por seccion"`. `create or replace` de `tiene_acceso_ventas()` con el cuerpo de `20261112105023` (usa `es_admin()`) más `and secciones is null`. Encabezado y consulta de comprobación como los de Taller Vial.
- [ ] **7. Test del cliente.** Como `lib/tallerVial/clienteDeLasPaginas.test.ts`, para las tres páginas y la ruta de la ficha. Comprobar que falla cambiando uno.
- [ ] **8. Documentos.** En CLAUDE.md, sumar Ventas al final de la fila de permisos por sección y corregir la cuenta. En VENTAS-CRM.md, qué ve cada sección y qué se recorta de la ficha.
- [ ] **9. Verificar y commitear.** Regenerar el mapa de APIs. A la vez: `npx vitest run lib/core lib/ventas lib/supabase lib/tallerVial` y `npm run tipos`. Commit `feat(ventas): las pestañas de Ventas se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
