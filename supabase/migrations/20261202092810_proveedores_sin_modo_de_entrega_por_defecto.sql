-- ============================================================
-- SdG — Proveedores: no entregar partes es el estado normal
--
-- `modo_de_carga` nació en la `20261101224012` con default `parte_diario`,
-- porque entonces era cierto: los dos contratistas que había entregaban papel y
-- uno de los dos entregaba partes diarios.
--
-- POR QUÉ ESE DEFAULT SE VOLVIÓ UNA TRAMPA
--
-- Un proveedor nuevo nace pareciendo que entrega partes diarios, y la pantalla
-- de `/mantenimiento/partes-contratista` lo lista por eso. Medido el
-- 02/12/2026: **56 proveedores con `es_contratista`, y 2 que entregan un
-- papel**. Para elegir a Candia había que encontrarlo entre 56 nombres que no
-- tienen pantalla.
--
-- Y lo que lo volvió un error de verdad y no sólo ruido: al renombrar los
-- contratistas, «OMAR PIPARO» se llevó el default, así que el sistema le abría
-- **la pantalla de Candia** —partes diarios con número y total— a quien entrega
-- un cuaderno manuscrito. No falla nada, no avisa nada: simplemente no se puede
-- cargar.
--
-- Entregar un papel es la excepción, así que el default pasa a decir eso.
-- `ninguno` no es un valor nuevo que haya que declarar en ningún lado: la
-- columna es `text` sin check, a propósito, para que agregar un modo no pida su
-- propio archivo de migración.
--
-- LAS FILAS YA ESTÁN. El 02/12/2026 se aplicó el DML equivalente por PostgREST
-- —330 filas a `ninguno`, OMAR PIPARO a `cuaderno`, Candia a `parte_diario`—,
-- así que esto cambia **sólo el default** y no toca ninguna fila. Correrlo dos
-- veces no hace nada.
--
-- PARA DESHACERLO: `alter table public.proveedores alter column modo_de_carga
-- set default 'parte_diario';` — y tener presente que eso vuelve a meter en esa
-- pantalla a todo proveedor nuevo.
-- ============================================================

alter table public.proveedores
  alter column modo_de_carga set default 'ninguno';

comment on column public.proveedores.modo_de_carga is
  'Cómo entrega el trabajo un contratista, y si entrega. ninguno (el default): no entrega ningún papel, no aparece en /mantenimiento/partes-contratista — es el caso de 330 de los 332 proveedores. parte_diario: hojas sueltas con número y total (Candia), abre la pantalla de partes. cuaderno: cuaderno manuscrito que entra por fotos o por un .xlsx (OMAR PIPARO), abre la del cuaderno. Texto y no enum a propósito: un valor de enum nuevo viaja solo en su propio archivo. Se pone a mano: no hay pantalla que lo edite.';
