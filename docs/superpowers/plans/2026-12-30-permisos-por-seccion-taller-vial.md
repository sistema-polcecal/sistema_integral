# Permisos por sección: Taller Vial

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Taller Vial se pueda limitar a una o más de sus pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Cantera](2026-12-29-permisos-por-seccion-cantera.md) y [Trituración](2026-12-30-permisos-por-seccion-trituracion.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas, porque las pestañas las comparten: `taller_vial_cargas` la leen Cargas, Services y el informe. Para él lee el servidor con `lecturaDeTallerVial()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección.

## Relevamiento

| Pestaña | Páginas | Se ofrece |
|---|---|---|
| Tablero | `/taller-vial` | no: raíz, resume todo |
| Cargas | `/taller-vial/cargas` | sí |
| Estados | `/taller-vial/estados` | sí |
| Services | `/taller-vial/services` | sí |
| Reparaciones | `/taller-vial/reparaciones` | sí |
| Partes diarios | `/taller-vial/partes` | sí |
| Informe mensual | `/taller-vial/informes` | sí |

- Ninguna muestra importes: litros, horas y horómetros. «Partes diarios» nombra al operario de cada turno.
- `equipos` y la última sincronización son del núcleo: van con la sesión.
- **Los repuestos de un trabajo** (`GET repuestos`) los piden Services y Reparaciones, con el id del trabajo. Hoy la ruta no comprueba permiso: descansa en RLS. La ruta es la misma para las dos, así que el portón no distingue y la comprobación tiene que mirar qué id llegó.
- **Esos repuestos embeben `inventario_articulos`**, que la base le contesta sólo a quien ve Inventario. Con el cliente admin, un limitado vería artículos de otro módulo: el artículo se lee aparte y con la sesión.
- **«Actualizar» en Cargas** (`POST sync`) relee la planilla y le alcanza con Lectura: se cierra al limitado y no se dibuja.
- Las `GET` de `cargas`, `estados`, `services`, `reparaciones` no tienen quién las llame con Lectura, y `inventario` sólo la usa quien edita: todas quedan cerradas.
- `puede_editar_taller_vial()` y `es_admin_taller_vial()` no cambian: `secciones` sólo existe con Lectura.
- `tv_repuestos_select` se abre también con Inventario, y eso no cambia.
- Destape de Cantera lee `taller_vial_cargas` con la sesión para el costo de máquina: a quien quede limitado en Taller Vial le pasa lo mismo que a quien no lo tiene.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato, ni un botón. Lo mismo para quien llega a los repuestos por Inventario.
- Un limitado no escribe ni sincroniza.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura, cierra.
- `db` se usa sólo para leer tablas `taller_vial_*`; lo demás queda con el cliente que usa hoy.
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. El limitado de Services que pide los repuestos de una reparación, y al revés: 403.
2. El limitado de Services sin Inventario: ve el renglón del repuesto y la cantidad, y no el artículo.
3. El limitado de Informe baja el Excel con datos; el de Cargas no lo baja.
4. Una consulta de `taller_vial_*` que quedó con la sesión: pantalla vacía, sin error.
5. Falla la lectura del permiso: no entra nadie con el cliente admin.

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/tallerVial/auth.ts` (+`auth.test.ts` nuevo), `lib/tallerVial/consultas.ts`, `lib/tallerVial/recortes.ts` (+test), las seis páginas, `cargas/CargasClient.tsx`, `app/api/taller-vial/{informes/export,repuestos,sync}/route.ts`, `app/(app)/InicioClient.tsx`, `supabase/migrations/<marca>_taller_vial_permisos_por_seccion.sql`, `CLAUDE.md`, `docs/API-MAPA.generado.md`.

- [ ] **1. Catálogo, test primero.** `SECCIONES.taller_vial`, en este orden:

| clave | label | paginas | apis |
|---|---|---|---|
| cargas | Cargas | `/taller-vial/cargas` | |
| estados | Estados | `/taller-vial/estados` | |
| services | Services | `/taller-vial/services` | `/api/taller-vial/repuestos` |
| reparaciones | Reparaciones | `/taller-vial/reparaciones` | `/api/taller-vial/repuestos` |
| partes | Partes diarios | `/taller-vial/partes` | |
| informes | Informe mensual | `/taller-vial/informes` | `/api/taller-vial/informes/export` |

  Tests: claves y etiquetas en orden; cada sección abre sólo lo suyo; ninguna abre `/taller-vial` ni las APIs `cargas`, `estados`, `services`, `reparaciones`, `inventario`, `sync`.
- [ ] **2. Menú.** `seccion` en las seis; `sinSeccion: true` en Tablero.
- [ ] **3. Permisos, test primero.** En `lib/tallerVial/auth.ts`, la forma de `lib/cantera/auth.ts`: `lecturaDeTallerVial(supabase, userId, ruta?)` devuelve `(PermisosTallerVial & { db, limitado, puedeSincronizar }) | null`. `ruta` pisa a la del pedido, para los repuestos. `puedeSincronizar` es falso para un limitado.
- [ ] **4. Pantallas y Excel.** Las seis páginas y la ruta del Excel usan `lecturaDeTallerVial()`: sin acceso, `redirect("/")` o 403; toda lectura de `taller_vial_*` va con `db` y `traerEquiposTallerVial` con `supabase`. En Cargas, `puedeSincronizar` decide si se dibuja `ActualizarCargas`, y el botón a Estados no se dibuja a un limitado que no tenga esa sección. `POST sync` exige `puedeSincronizar`. A un limitado no le viajan las columnas que la pantalla no dibuja (`cargado_por` y parecidas).
- [ ] **5. Repuestos, test primero.** En `GET repuestos`: quien tiene el módulo entero, o llega sólo por Inventario, sigue igual que hoy. Para un limitado se comprueba la página del id pedido (`service_id` → `/taller-vial/services`, `reparacion_id` → `/taller-vial/reparaciones`; con los dos ids hacen falta las dos), si no 403. Lee la reserva con `db` y el artículo aparte, con la sesión; el que no puede leer sale con el texto que hoy ve quien no tiene Inventario.
- [ ] **6. Inicio.** `sinNumeros={resumen !== null && resumen.tallerVial === null}` en su tarjeta.
- [ ] **7. Migración.** `npm run migracion "taller vial permisos por seccion"`. `create or replace` de `tiene_acceso_taller_vial()` con el cuerpo de `20260917094056` (usa `es_admin_sistema()`) más `and secciones is null`. Encabezado y consulta de comprobación como los de Trituración.
- [ ] **8. Test del cliente.** Como `lib/cantera/clienteDeLasPaginas.test.ts`, para las seis páginas y las rutas: falla si algo de `taller_vial_*` va con `supabase`, si algo del núcleo o de Inventario va con `db`, si aparece un ayudante que no conoce o si falta un recorte. Comprobar que falla cambiando uno.
- [ ] **9. CLAUDE.md.** En la fila de permisos por sección, sumar Taller Vial al final y corregir la cuenta: la migración, `lecturaDeTallerVial()`, y que los repuestos se comprueban por el id.
- [ ] **10. Verificar y commitear.** Regenerar el mapa de APIs. A la vez: `npx vitest run lib/core lib/tallerVial lib/supabase lib/cantera` y `npm run tipos`. Commit `feat(taller-vial): las pestañas de Taller Vial se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
