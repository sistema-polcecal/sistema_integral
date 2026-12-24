# Permisos por sección: Calidad

> **Para agentes:** se ejecuta con superpowers:subagent-driven-development, en una sola tarea.

**Objetivo:** que la Lectura de Calidad se pueda limitar a algunas pestañas.

**Spec:** [2026-12-17-permisos-por-seccion-design.md](../specs/2026-12-17-permisos-por-seccion-design.md). Mismo mecanismo que [Producción](2026-12-24-permisos-por-seccion-produccion.md).

**Arquitectura:** la base cierra el módulo entero al limitado y no reabre tablas. Para él lee el servidor, con `lecturaDeCalidad()`: la sesión con el módulo entero, el cliente admin para un limitado dentro de su sección. No se reabren tablas porque las pestañas las comparten: el stock y los movimientos de carbonilla leen `calidad_movimientos`; muestras, indicadores, curva, reporte e histórico leen `calidad_ensayos_*`.

## Relevamiento

| Pestaña | Páginas | Se ofrece |
|---|---|---|
| Tablero | `/calidad` | no: raíz, resume todo |
| Carbonilla: stock, movimientos, conciliación | `/calidad/carbonilla`, `/calidad/movimientos`, `/calidad/conciliacion` | sí |
| Carbonilleros, Productos | `/calidad/carbonilleros`, `/calidad/productos` | no: sólo admin |
| Envases: stock, movimientos, período, proveedores | `/calidad/envases` y las que cuelgan | sí |
| Ensayos: muestras, alimentación, indicadores, curva, reporte | `/calidad/ensayos`, `/calidad/ensayos/[id]` y las que cuelgan | sí |
| Cargar muestra | `/calidad/ensayos/nueva` | no: pide edición |
| Productos, Límites | `/calidad/ensayos/{productos,limites}` | no: sólo admin |
| Histórico | `/calidad/historico` | sí |

- Todas las páginas leen con la sesión después de `nivelCalidadDe()`. `ensayos/[id]` ya usa el admin para dos nombres; `ensayos/reporte` lee el nombre propio de `usuarios` con la sesión.
- `conciliacion` lee Odoo y tres tablas de Calidad; no escribe.
- APIs: las que escriben piden edición o admin. Dos excepciones: `POST envases/sync` se conforma con `tieneAccesoCalidad` (lo aprieta cualquier Lectura, en el stock de envases) y `POST ensayos/curva/export` arma el Excel de la curva y sólo lee.
- «Histórico» busca también en las muestras de Ensayos: es lo que hace esa pestaña y se da con ella.
- `informeDelMes` de Compras lee dos tablas de Calidad con la sesión: para un limitado de Calidad pasa a valer lo mismo que para quien no tiene Calidad.
- Inicio y campana ya cuentan sólo módulos enteros.

## Restricciones

- Con el módulo entero no cambia nada: ni una consulta, ni un dato, ni un botón.
- Un limitado no escribe, ni dispara la sincronización de envases.
- El cliente admin sale sólo después de comprobar permiso y sección; ante un error de lectura, cierra.
- `db` se usa sólo para leer tablas `calidad_*`; lo demás queda con el cliente que usa hoy.
- Todo en castellano. La migración la corre el usuario.

## Foco de revisión

1. «Envases: stock» solo no abre movimientos, período ni proveedores; «Ensayos: muestras» solo no abre ninguna de las siete rutas que cuelgan, pero sí la ficha `/calidad/ensayos/<uuid>`.
2. El limitado de «Envases: stock» no ve el botón de traer de la planilla, y la API le contesta 403. Quien tiene Lectura entera lo sigue viendo.
3. El limitado de «Curva granulométrica» baja el Excel; el de otra sección no.
4. Una consulta a `calidad_*` que quedó con la sesión: le da al limitado una pantalla vacía y sin error.
5. Falla la lectura del permiso: no entra nadie con el cliente admin.

## Tarea única

**Archivos:** `lib/core/access.ts` (+test), `lib/core/nav.ts`, `lib/calidad/auth.ts` (+`auth.test.ts` nuevo), las trece páginas ofrecidas y `ensayos/[id]`, `envases/StockClient.tsx`, `app/api/calidad/ensayos/curva/export/route.ts`, `components/Sidebar.tsx`, `app/(app)/InicioClient.tsx`, `supabase/migrations/<marca>_calidad_permisos_por_seccion.sql`, `CLAUDE.md`.

- [ ] **1. Catálogo, test primero.** `SECCIONES.calidad`, en este orden:

| clave | label | paginas | salvo | apis |
|---|---|---|---|---|
| carbonilla | Carbonilla: stock | `/calidad/carbonilla` | | |
| carbonilla-movimientos | Carbonilla: movimientos | `/calidad/movimientos` | | |
| conciliacion | Carbonilla: conciliación | `/calidad/conciliacion` | | |
| envases | Envases: stock | `/calidad/envases` | `/calidad/envases/{movimientos,periodo,proveedores}` | |
| envases-movimientos | Envases: movimientos | `/calidad/envases/movimientos` | | |
| envases-periodo | Envases: por período | `/calidad/envases/periodo` | | |
| envases-proveedores | Envases: proveedores | `/calidad/envases/proveedores` | | |
| ensayos | Ensayos: muestras | `/calidad/ensayos` | `/calidad/ensayos/{nueva,alimentacion,indicadores,curva,reporte,productos,limites}` | |
| alimentacion | Ensayos: alimentación F1 y F2 | `/calidad/ensayos/alimentacion` | | |
| indicadores | Ensayos: indicadores | `/calidad/ensayos/indicadores` | | |
| curva | Ensayos: curva granulométrica | `/calidad/ensayos/curva` | | `/api/calidad/ensayos/curva/export` |
| reporte | Ensayos: reporte del día | `/calidad/ensayos/reporte` | | |
| historico | Histórico | `/calidad/historico` | | |

  Tests: claves y etiquetas en orden; los puntos 1 y 3 del foco; ninguna abre `/calidad`, `/calidad/carbonilleros`, `/calidad/productos`, ni las tres de Ensayos que no se ofrecen; ninguna abre `/api/calidad/envases/sync`.
  Y uno que protege a futuro: cada carpeta con `page.tsx` bajo `app/(app)/calidad/ensayos` y `app/(app)/calidad/envases` (sin contar la raíz ni las dinámicas) está en el `salvo` de su raíz. Se lee del disco: sin eso, una pestaña nueva le queda abierta a quien sólo tiene la raíz.
- [ ] **2. Menú.** `seccion` en las trece hojas; `sinSeccion: true` en las demás hojas de Calidad (los tres grupos no llevan ninguna de las dos). En `Sidebar.tsx`, el menú colapsado toma `hijosVisibles[0].children[0]` sin filtrar: tiene que ser el primer nieto **visible**, si no a un limitado lo manda a una página que no tiene.
- [ ] **3. Permisos, test primero.** En `lib/calidad/auth.ts`, la forma de `lib/produccion/auth.ts` (`rolYGrants` con centinela `"error"`, `rutaDelPedido()`): `nivelCalidadDe` pasa la ruta y da `null` si falla la lectura; `lecturaDeCalidad(supabase, userId): Promise<{ db: SupabaseClient; nivel: UsuarioModulo["nivel"]; limitado: boolean } | null>`. Tests: entero → la misma sesión y `limitado: false`; limitado en su sección → admin, `lectura`, `limitado: true`; limitado fuera, sin ruta, sin permiso o con error → `null` y `createAdminClient` no se llama; `puedeEditarCalidad` y `tieneAccesoCalidad` en `/api/calidad/envases/sync` → `false` para el limitado.
- [ ] **4. Pantallas.** Las trece y `ensayos/[id]` usan `lecturaDeCalidad()`: sin acceso, `redirect("/")`; toda lectura de `calidad_*`, también la que pasa por un ayudante de `lib/calidad`, va con `db`. `ensayos/curva/export` igual, y contesta 403. `envases/StockClient` recibe `puedeSincronizar` (`!limitado`): en `false` no hay botón, pero la fecha de la última sincronización se sigue viendo.
- [ ] **5. Inicio.** La tarjeta de Calidad lleva `sinNumeros={resumen !== null && resumen.calidad === null}`, como las otras cuatro.
- [ ] **6. Migración.** `npm run migracion "calidad permisos por seccion"`. `create or replace` de `tiene_acceso_calidad()` con el cuerpo de `20260916090409` (usa `es_admin()`, se deja) más `and secciones is null`. Encabezado como el de `20261224103559`: por qué no se reabren tablas, orden (antes de desplegar), que se puede correr dos veces, y la consulta de comprobación (una fila en `true`).
- [ ] **7. CLAUDE.md.** En la fila de permisos por sección, sumar Calidad al final y corregir la cuenta de módulos: la migración, `lecturaDeCalidad()` y que el botón de envases se le esconde al limitado.
- [ ] **8. Verificar y commitear.** A la vez: `npx vitest run lib/core lib/calidad lib/supabase` y `npm run tipos`. Commit `feat(calidad): las pestañas de Calidad se pueden dar por separado`.

Después: revisión independiente, suite, build, el usuario corre la migración, push.
