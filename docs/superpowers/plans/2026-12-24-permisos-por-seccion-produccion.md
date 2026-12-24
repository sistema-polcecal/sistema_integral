# Permisos por sección: Producción

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Producción se pueda limitar a algunas pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Mantenimiento](2026-12-24-permisos-por-seccion-mantenimiento.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas. Para él lee el servidor, con `lecturaDeProduccion()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección. No se reabren tablas porque «El día» y «Resúmenes» leen las mismas (`produccion_partes`, `_deposito`, `_despachos`): dar una daría la otra por PostgREST, con clientes y observaciones.

## Relevamiento

| Pestaña | Páginas | Cómo lee hoy |
|---|---|---|
| Tablero | `/produccion` | sesión. Raíz: no se ofrece |
| El día | `/produccion/dia`, `/produccion/parte/[fecha]/[turno]` | sesión |
| Resúmenes | `/produccion/resumenes` | sesión |
| Molinos | `/produccion/molinos` | admin, con `tieneAccesoProduccion` |
| Molinos del mes | `/produccion/molinos/mes` | ídem |
| Paradas sin explicar | `/produccion/molinos/sin-explicar` | ídem; las OT, sólo con Mantenimiento |
| Renglones del parte | `/produccion/productos` | sólo admin: no se ofrece |

- APIs: todas escriben y piden edición o admin, salvo `GET /api/produccion/productos`, que no la llama ninguna de las cinco. Ninguna se lista. No hay lecturas desde el navegador.
- Tablas con `tiene_acceso_produccion()`: `produccion_partes`, `_deposito`, `_despachos`, `_renglones_papel`, `_renglon_productos`, `_molinos`, `_molino_turnos`, `_molino_paradas`. También `rrhh_turnos_semana`, junto con `tiene_acceso_rrhh()`. `productos` y `empleados` son del núcleo y abiertas.
- `puede_editar_produccion()` y `es_admin_produccion()` no cambian: `secciones` sólo existe con Lectura.
- Turnos de la semana: `puedeVerLosTurnos` ya da `false` a un limitado (pregunta sin ruta). Con la base cerrada, las dos mitades dicen lo mismo.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato.
- Un limitado no escribe.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura, cierra.
- Claves, etiquetas y orden: `dia` «El día», `resumenes` «Resúmenes», `molinos` «Molinos», `molinos-mes` «Molinos del mes», `sin-explicar` «Paradas sin explicar».
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. «Molinos» solo no abre `/produccion/molinos/mes` ni `/sin-explicar`, y viceversa: los prefijos se anidan.
2. «El día» solo abre el parte de un turno, sin botón de guardar.
3. Un limitado de Producción en `/turnos-semanales`: rebota, no ve una grilla vacía.
4. Un limitado en «Paradas sin explicar» no recibe la lista de OT.
5. Falla la lectura del permiso: no entra nadie con el cliente admin.

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/produccion/auth.ts` (+`auth.test.ts` nuevo), `app/(app)/produccion/{dia,resumenes,parte/[fecha]/[turno]}/page.tsx`, `supabase/migrations/<marca>_produccion_permisos_por_seccion.sql`, `CLAUDE.md`.

- [ ] **1. Catálogo, test primero.** `Seccion` suma `salvo?: string[]`: prefijos que cuelgan de los suyos y son de otra sección. `rutaPermitida` da `false` para esa sección si la ruta cae en `salvo`; otra sección que la declare la abre igual. `SECCIONES.produccion`:

| clave | paginas | salvo |
|---|---|---|
| dia | `/produccion/dia`, `/produccion/parte` | |
| resumenes | `/produccion/resumenes` | |
| molinos | `/produccion/molinos` | `/produccion/molinos/mes`, `/produccion/molinos/sin-explicar` |
| molinos-mes | `/produccion/molinos/mes` | |
| sin-explicar | `/produccion/molinos/sin-explicar` | |

  Todas con `apis: []`. Tests: claves y etiquetas en orden; `["molinos"]` abre `/produccion/molinos` y no las otras dos; `["molinos-mes"]` no abre `/produccion/molinos`; `["molinos","molinos-mes"]` abre las dos y no `sin-explicar`; `["dia"]` abre `/produccion/parte/2026-12-24/manana`; ninguna abre `/produccion` ni `/produccion/productos`.
- [ ] **2. Menú.** `seccion` en las cinco; `sinSeccion: true` en «Renglones del parte».
- [ ] **3. Permisos, test primero.** En `lib/produccion/auth.ts`, copiar la forma de `lib/mantenimiento/auth.ts` (`rolYGrants` con centinela `"error"`, `rutaDelPedido()`): `nivelProduccionDe` pasa la ruta y da `null` si falla la lectura; `lecturaDeProduccion(supabase, userId): Promise<{ db: SupabaseClient; nivel: UsuarioModulo["nivel"] } | null>`. Tests: entero → la misma sesión; limitado en su sección → admin y nivel `lectura`; limitado fuera, sin ruta, sin permiso o con error → `null` y `createAdminClient` no se llama; `puedeEditarProduccion` `false` para el limitado.
- [ ] **4. Pantallas.** Las tres páginas que leen con la sesión usan `lecturaDeProduccion()`: sin acceso, `redirect("/")`; las tablas `produccion_*` van con `db`; `empleados` queda con la sesión. Las de molinos no cambian: ya comprueban con `tieneAccesoProduccion`, que ahora mira la ruta.
- [ ] **5. Migración.** `npm run migracion "produccion permisos por seccion"`. `create or replace` de `tiene_acceso_produccion()` con el cuerpo de `20260908083338` más `and secciones is null`. Encabezado: por qué no se reabren tablas, orden (antes de desplegar), que alcanza a `rrhh_turnos_semana`, que se puede correr dos veces, y la consulta de comprobación (una fila en `true`).
- [ ] **6. CLAUDE.md.** En la fila de permisos por sección, sumar Producción al final: la migración, `lecturaDeProduccion()` y para qué existe `salvo`.
- [ ] **7. Verificar y commitear.** A la vez: `npx vitest run lib/core lib/produccion lib/rrhh lib/supabase` y `npm run tipos`. Commit `feat(produccion): las pestañas de Producción se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
