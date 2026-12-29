# Permisos por sección: Cantera

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Cantera se pueda limitar a algunas pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Despacho](2026-12-26-permisos-por-seccion-despacho.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas. Para él lee el servidor, con `lecturaDeCantera()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección. No se reabren tablas porque las pestañas las comparten: `cantera_voladuras` la leen Registros, Cubicación e Informe, y `cantera_pesadas`, Acarreo, Cubicación, Destape e Informe.

## Relevamiento

| Pestaña | Páginas | Se ofrece |
|---|---|---|
| Tablero | `/cantera` | no: raíz, resume todo |
| Registros | `/cantera/registros`, fichas `/cantera/voladuras/<codigo>` y `/cantera/bochones/<codigo>` | sí |
| Acarreo | `/cantera/acarreo` | sí |
| Destape | `/cantera/destape` | sí |
| Cubicación | `/cantera/cubicacion` | sí |
| Informe mensual | `/cantera/informes` | sí |
| Cargas | `/cantera/voladuras/nueva`, `/cantera/bochones/nuevo`, `/cantera/acarreo/cargar`, `/cantera/destape/cargar` | no: piden edición |
| Canteras, Insumos, Fleteros, Tarifas de acarreo | sus páginas | no: sólo admin |

- **Las pestañas muestran plata y se dan como son**: Registros, los importes en dólares y los de las facturas; Acarreo, lo que se le paga a cada fletero; Destape, el costo; Informe, el costo por tonelada. Cubicación es la única sin importes. Darlas es decisión de quien da el permiso; se le avisa al usuario.
- **El valor hora de un operario es de RRHH, no de Cantera.** `traerOperariosDeCantera()` lee `rrhh_empleados_datos`, que hoy le contesta vacío a quien no tiene RRHH. Con el cliente admin, Destape le mandaría sueldos al navegador. Va siempre con la sesión.
- Las cargas de combustible (`traerCargas`, de Taller Vial) y `costoHoraDeMaquinasDelMes()` también van con la sesión, como hoy.
- Ninguna de las cinco pestañas necesita una API para mirar. Las que alcanzan con Lectura: los `GET` de acarreos, bochones, voladuras, cubicación, destape, fleteros, insumos, tarifas, yacimientos e `informes/export` (sin llamador en estas pantallas); `POST acarreo/sync` (reescribe las pesadas desde la planilla) y `POST informes/docs` (crea o pisa un documento en Drive). Escriben: a un limitado no se le ofrecen.
- **Finanzas es aparte del nivel**: `puedeFacturarCantera()` sale de `cantera_finanzas`. Un limitado que esté en esa lista no concilia, como un limitado de Mantenimiento no aprueba OS. En la base sigue pudiendo por esa lista (`puede_facturar_cantera()`), hoy ya sin tener el módulo; no se cambia.
- `puede_editar_cantera()` y `es_admin_cantera()` no cambian: `secciones` sólo existe con Lectura.
- Inicio y campana ya cuentan sólo módulos enteros.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato, ni un botón.
- Un limitado no escribe, ni en la base ni en Drive.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura, cierra.
- `db` se usa sólo para leer tablas y funciones `cantera_*`; lo demás queda con el cliente que usa hoy.
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. El limitado de Destape no recibe ningún valor hora, ni en la pantalla ni en la respuesta de la página.
2. «Registros» abre las fichas y no `voladuras/nueva` ni `bochones/nuevo`; «Acarreo» no abre `acarreo/cargar`, ni «Destape» `destape/cargar`.
3. Un limitado que está en `cantera_finanzas` no ve «conciliar» ni alcanza esas rutas.
4. Una consulta o `rpc` de `cantera_*` que quedó con la sesión: pantalla vacía o en cero, sin error, para el limitado.
5. Falla la lectura del permiso: no entra nadie con el cliente admin.

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/cantera/auth.ts` (+`auth.test.ts` nuevo), las cinco páginas y las dos fichas, `acarreo/AcarreoClient.tsx`, `informes/InformeClient.tsx`, `app/(app)/InicioClient.tsx`, `supabase/migrations/<marca>_cantera_permisos_por_seccion.sql`, `CLAUDE.md`, `docs/API-MAPA.generado.md`.

- [ ] **1. Catálogo, test primero.** `SECCIONES.cantera`, en este orden, todas con `apis: []`:

| clave | label | paginas | salvo |
|---|---|---|---|
| registros | Registros | `/cantera/registros`, `/cantera/voladuras`, `/cantera/bochones` | `/cantera/voladuras/nueva`, `/cantera/bochones/nuevo` |
| acarreo | Acarreo | `/cantera/acarreo` | `/cantera/acarreo/cargar` |
| destape | Destape | `/cantera/destape` | `/cantera/destape/cargar` |
| cubicacion | Cubicación | `/cantera/cubicacion` | |
| informes | Informe mensual | `/cantera/informes` | |

  Tests: claves y etiquetas en orden; cada sección abre sólo lo suyo; ninguna abre `/cantera`, las páginas de carga, los cuatro catálogos ni ninguna `/api/cantera/…`. Sumar estas raíces al test del `salvo` que lee el disco, si su forma lo permite.
- [ ] **2. Menú.** `seccion` en las cinco; `sinSeccion: true` en Tablero y los catálogos, como Despacho.
- [ ] **3. Permisos, test primero.** En `lib/cantera/auth.ts`, la forma de `lib/despacho/auth.ts`: `nivelCanteraDe` pasa la ruta y da `null` si falla la lectura; `lecturaDeCantera(supabase, userId)` devuelve `(PermisosCantera & { db, limitado }) | null`, con `puedeFacturar: false` si es limitado. Tests: los casos de Despacho, más un limitado en `cantera_finanzas`.
- [ ] **4. Pantallas.** Las cinco páginas y las dos fichas usan `lecturaDeCantera()`: sin acceso, `redirect("/")`; toda lectura de `cantera_*`, también `rpc` y por ayudantes, va con `db`. En Destape quedan con `supabase` `traerOperariosDeCantera`, `traerEquiposTallerVial` y `costoHoraDeMaquinasDelMes`, con un comentario que diga por qué. En la ficha de voladura, a un limitado le viajan sólo los insumos que esa voladura usó.
- [ ] **5. Botones.** A un limitado no se le muestra «Actualizar» en Acarreo (la fecha de la última lectura sí, como en Envases de Calidad) ni la creación del documento en Informe mensual. El informe en pantalla se ve igual.
- [ ] **6. Inicio.** `sinNumeros={resumen !== null && resumen.cantera === null}` en su tarjeta.
- [ ] **7. Migración.** `npm run migracion "cantera permisos por seccion"`. `create or replace` de `tiene_acceso_cantera()` con el cuerpo de `20260910103229` (ojo: usa `es_admin_sistema()`) más `and secciones is null`. Encabezado como el de `20261226124808`: por qué no se reabren tablas, orden, que se puede correr dos veces, y la consulta de comprobación (una fila en `true`).
- [ ] **8. Test de Destape y del cliente.** Un test que lea el texto de las siete páginas y falle si una función que lee `cantera_*` recibe `supabase`, o si `traerOperariosDeCantera` recibe `db`. Comprobar que falla cambiando una.
- [ ] **9. CLAUDE.md.** En la fila de permisos por sección, sumar Cantera al final y corregir la cuenta: la migración, `lecturaDeCantera()`, el valor hora con la sesión, finanzas y los dos botones.
- [ ] **10. Verificar y commitear.** Regenerar el mapa de APIs. A la vez: `npx vitest run lib/core lib/cantera lib/supabase` y `npm run tipos`. Commit `feat(cantera): las pestañas de Cantera se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
