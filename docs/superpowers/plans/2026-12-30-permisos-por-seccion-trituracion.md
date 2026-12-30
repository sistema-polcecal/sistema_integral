# Permisos por sección: Trituración

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Trituración se pueda limitar a una de sus pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Cantera](2026-12-29-permisos-por-seccion-cantera.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas. Para él lee el servidor, con `lecturaDeTrituracion()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección. No se reabren tablas porque las dos pestañas leen la misma, `trituracion_partes`: dar el informe daría cada parte con su operario.

## Relevamiento

| Pestaña | Páginas | Se ofrece |
|---|---|---|
| Tablero | `/trituracion` | no: raíz, resume todo |
| Partes | `/trituracion/partes` | sí |
| Informe mensual | `/trituracion/informes` | sí |
| Plantas | `/trituracion/plantas` | no: sólo admin |

- Ninguna muestra importes. «Partes» muestra el operario de cada turno; el informe, sólo totales por planta.
- **«Partes» cruza con Cantera**: lo que llegó a la planta sale de `cantera_pesadas`, `cantera_acarreos` y `cantera_fleteros`, que hoy le contestan vacío a quien no tiene Cantera. Con el cliente admin, un limitado vería el acarreo y los fleteros de otro módulo. Va siempre con la sesión.
- Los operarios (`sectores`, `empleados`) son del núcleo y van con la sesión.
- APIs que alcanzan con Lectura: `GET informes/export` (el Excel del informe: lo usa la pantalla, se lista) y `GET partes` (sin llamador: se cierra).
- `puede_editar_trituracion()` y `es_admin_trituracion()` no cambian: `secciones` sólo existe con Lectura.
- Inicio y campana ya cuentan sólo módulos enteros.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato, ni un botón.
- Un limitado no escribe.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura, cierra.
- `db` se usa sólo para leer tablas `trituracion_*`; lo demás queda con el cliente que usa hoy.
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. El limitado de «Partes» sin Cantera no recibe nada de `cantera_*`, ni en la respuesta de la página.
2. El limitado de «Informe mensual» baja el Excel con datos y no llega a los partes ni a sus operarios; el de «Partes» no baja el Excel.
3. Una consulta de `trituracion_*` que quedó con la sesión: pantalla o Excel vacíos, sin error, para el limitado. Ojo: «Partes» sin plantas redirige al tablero, que el portón le niega.
4. Falla la lectura del permiso: no entra nadie con el cliente admin.

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/trituracion/auth.ts` (+`auth.test.ts` nuevo), las dos páginas, `app/api/trituracion/informes/export/route.ts`, `app/(app)/InicioClient.tsx`, `supabase/migrations/<marca>_trituracion_permisos_por_seccion.sql`, `CLAUDE.md`, `docs/API-MAPA.generado.md`.

- [ ] **1. Catálogo, test primero.** `SECCIONES.trituracion`, en este orden:

| clave | label | paginas | apis |
|---|---|---|---|
| partes | Partes | `/trituracion/partes` | |
| informes | Informe mensual | `/trituracion/informes` | `/api/trituracion/informes/export` |

  Tests: claves y etiquetas en orden; cada sección abre sólo lo suyo; ninguna abre `/trituracion`, `/trituracion/plantas`, ni las APIs `partes` y `plantas`; el Excel sólo lo abre `informes`.
- [ ] **2. Menú.** `seccion` en las dos; `sinSeccion: true` en Tablero y Plantas.
- [ ] **3. Permisos, test primero.** En `lib/trituracion/auth.ts`, la forma de `lib/cantera/auth.ts`: `nivelTrituracionDe` pasa la ruta y da `null` si falla la lectura; `lecturaDeTrituracion(supabase, userId)` devuelve `(PermisosTrituracion & { db, limitado }) | null`. Tests: los casos de Cantera, sin finanzas.
- [ ] **4. Pantallas y Excel.** Las dos páginas y la ruta del Excel usan `lecturaDeTrituracion()`: sin acceso, `redirect("/")` o 403; toda lectura de `trituracion_*` va con `db`. En «Partes» quedan con `supabase` los operarios y las tres lecturas de Cantera, con un comentario que diga por qué. A un limitado de «Partes» no le viajan lo que la pantalla no dibuja para quien no edita: las observaciones del parte y los operarios que no aparecen en los partes del mes (comprobarlo en `PartesClient`).
- [ ] **5. Inicio.** `sinNumeros={resumen !== null && resumen.trituracion === null}` en su tarjeta.
- [ ] **6. Migración.** `npm run migracion "trituracion permisos por seccion"`. `create or replace` de `tiene_acceso_trituracion()` con el cuerpo de `20260918105944` (usa `es_admin_sistema()`) más `and secciones is null`. Encabezado como el de `20261229164828`, con la consulta de comprobación (una fila en `true`).
- [ ] **7. Test del cliente.** Como `lib/cantera/clienteDeLasPaginas.test.ts`, para las dos páginas y la ruta: falla si algo de `trituracion_*` va con `supabase`, si algo de `cantera_*` o del núcleo va con `db`, si aparece un ayudante que no conoce o si falta un recorte. Comprobar que falla cambiando uno.
- [ ] **8. CLAUDE.md.** En la fila de permisos por sección, sumar Trituración al final y corregir la cuenta: la migración, `lecturaDeTrituracion()` y el cruce con Cantera por la sesión.
- [ ] **9. Verificar y commitear.** Regenerar el mapa de APIs. A la vez: `npx vitest run lib/core lib/trituracion lib/supabase` y `npm run tipos`. Commit `feat(trituracion): las pestañas de Trituración se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
