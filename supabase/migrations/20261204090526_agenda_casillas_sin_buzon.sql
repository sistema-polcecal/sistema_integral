-- Los usuarios activos cuya casilla no es un buzón del Workspace.
--
-- EL PROBLEMA QUE RESUELVE
--
-- Del 24/11 al 03/12 de 2026, 1.381 corridas seguidas (9,6 días) del cron de
-- la Agenda salieron en rojo porque UN usuario activo tenía un email que el
-- directorio de Google no conoce. El recurso decía «falló» y el porqué vivía
-- en una frase que la pantalla de salud ni siquiera dibuja cuando la corrida
-- salió bien: nada conectaba la causa —una fila del padrón— con el efecto.
--
-- Esta tabla es ese enlace. De acá salen el aviso que nombra a la persona y la
-- marca en `/administracion/usuarios`, que es donde se arregla.
--
-- POR QUÉ LA CLAVE ES EL USUARIO Y NO LA CASILLA
--
-- Lo que se corrige es una fila de `usuarios`, así que la pantalla la marca
-- sin adivinar y la cascada la limpia sola si alguien borra al usuario. Dos
-- personas activas pueden compartir una casilla, y entonces son dos filas y
-- dos marcas: con la casilla de clave, una de las dos quedaría sin señalar.
--
-- POR QUÉ SON DOS FECHAS
--
-- `detectado_el` NO se mueve al reconfirmar; `visto_el` sí. Desde cuándo está
-- mal y cuándo se lo confirmó por última vez son dos preguntas distintas, y la
-- primera es la que dice si alguien lo viene ignorando. Con una sola columna,
-- un problema de diez días se vería siempre recién nacido.
--
-- `detalle` guarda **la firma de Google tal cual**, sin traducir — que es la
-- regla de la casa para todo fallo de un servicio ajeno: un diagnóstico que no
-- se distingue de otro no es un diagnóstico. Y hay que leerlo con precisión:
-- es la firma reconocida y no el texto capturado de esa corrida. Una fila
-- llega acá **porque** `esCasillaQueNoExiste` reconoció esa firma exacta, así
-- que las dos cosas coinciden; lo que la columna no guarda es de qué fase
-- vino, que no agrega nada sobre el buzón.
--
-- QUÉ SE ROMPE SI EL CÓDIGO SE MERGEA SIN ESTO
--
-- El cuarto paso del cron de la Agenda falla con `42P01` en cada corrida, así
-- que el recurso `agenda/revision-de-casillas` queda en rojo permanente, y
-- `/administracion/usuarios` deja de mostrar las marcas (no se rompe: dice que
-- no pudo comprobarlo). O sea: la migración va ANTES del deploy.

create table if not exists public.agenda_casillas_sin_buzon (
  usuario_id   uuid primary key references public.usuarios(id) on delete cascade,
  casilla      text        not null,
  detectado_el timestamptz not null default now(),
  visto_el     timestamptz not null default now(),
  detalle      text        not null
);

comment on table public.agenda_casillas_sin_buzon is
  'Usuarios activos cuyo email no es un buzón del Workspace: Google contesta '
  '«invalid_grant / Invalid email or User ID» al impersonarlos. La escribe el '
  'cuarto paso del cron de la Agenda y se limpia sola cuando el usuario se '
  'desactiva o la casilla vuelve a andar.';

comment on column public.agenda_casillas_sin_buzon.detectado_el is
  'La primera vez que se detectó. NO se mueve al reconfirmar: es lo que dice '
  'hace cuánto que alguien lo viene ignorando.';

alter table public.agenda_casillas_sin_buzon enable row level security;

-- Sólo la lee `admin_sistema`: nombra a una persona del padrón y el detalle
-- trae texto crudo de Google.
--
-- La función va ENVUELTA en un subselect —`using ((select es_admin()))`— y no
-- pelada: Postgres evalúa el USING una vez por fila aunque la función sea
-- STABLE, y el subselect lo convierte en un InitPlan que corre una sola vez.
-- Escribirla pelada no rompe nada y no avisa; simplemente esta tabla empieza a
-- costar proporcional a sus filas. Son las 249 policies de las migraciones
-- 20261014090512 y 20261014104956.
drop policy if exists agenda_casillas_sin_buzon_select on public.agenda_casillas_sin_buzon;
create policy agenda_casillas_sin_buzon_select on public.agenda_casillas_sin_buzon
  for select to authenticated
  using ((select public.es_admin()));

-- SIN POLICIES DE ESCRITURA, a propósito. La escribe el cron con el cliente
-- admin, que saltea RLS; nadie más tiene por qué, y una policy de insert sería
-- una puerta para que alguien se marque o se desmarque a mano.
