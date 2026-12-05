-- Serie automática de las Cartas del jardín (pedido de Mich): un mail de bienvenida el día que alguien se suscribe,
-- la Carta I a los 5 días y después las que siguen, de a una. Cada persona recorre la serie a su ritmo.
--
-- Arranca APAGADA: los pasos se cargan sin activar. Mich o Fede revisan los textos en Back office → Cartas → Serie
-- automática y prenden cada paso. Ningún mail sale hasta entonces.

-- Los pasos, en orden. `dias` cuenta desde el paso anterior (en el primero, desde la suscripción).
create table if not exists serie_cartas (
  paso       int primary key check (paso >= 0),
  asunto     text not null check (length(trim(asunto)) > 0),
  titulo     text not null check (length(trim(titulo)) > 0),
  cuerpo     text not null check (length(trim(cuerpo)) > 0),
  carta_web  int check (carta_web > 0),   -- número de la carta en la web: el mail lleva «Abrir tu carta» a casaeden.com.ar/#carta-N
  dias       int not null default 7 check (dias between 0 and 365),
  activa     boolean not null default false,
  updated_by text not null default actor(),
  updated_at timestamptz not null default now()
);

-- Qué paso le llegó a quién. La clave (email, paso) hace que nadie reciba dos veces el mismo mail,
-- aunque se dé de baja y se vuelva a suscribir.
create table if not exists serie_envios (
  email      text not null,
  paso       int not null,
  estado     text not null default 'enviando' check (estado in ('enviando', 'enviado', 'error')),
  intentos   int not null default 1,
  resend_id  text,
  error      text,
  enviado_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (email, paso)
);
create index if not exists serie_envios_paso_idx on serie_envios (paso, estado);

-- Desde cuándo cuenta la serie para cada persona (null = no está en la serie).
alter table suscriptores add column if not exists serie_desde timestamptz;

-- Quienes ya estaban suscriptos entran a la serie desde hoy: cuando se prendan los pasos, reciben la bienvenida
-- y la Carta I cinco días después, igual que alguien nuevo.
update suscriptores set serie_desde = now() where baja_at is null and serie_desde is null;

do $$
declare t text;
begin
  foreach t in array array['serie_cartas', 'serie_envios'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_admins', t);
    execute format('create policy %I on %I for all to authenticated using (is_admin()) with check (is_admin())', t || '_admins', t);
    execute format('grant select, insert, update, delete on %I to authenticated, service_role', t);
  end loop;
end $$;

-- Los dos primeros pasos, apagados. Los textos se cambian desde el back office.
insert into serie_cartas (paso, asunto, titulo, cuerpo, carta_web, dias, activa) values
(0, 'Bienvenida al jardín', 'Bienvenida al jardín',
'Gracias por sumarte a las Cartas del jardín.

Cada tanto vas a recibir una carta nuestra: palabras para frenar un momento, volver a lo esencial y caminar con Dios sin apuro, como en el principio.

En unos días te llega la primera, «De vuelta al jardín, al lugar de origen».

Mientras tanto, te esperamos en casaeden.com.ar.

Con cariño,
Mich y Nari', null, 0, false),
(1, 'Carta I · De vuelta al jardín', 'De vuelta al jardín, al lugar de origen',
'En el principio, el hombre no corría; caminaba con Dios.

El jardín dejó de ser memoria y volvió a ser invitación. Te escribimos la primera carta para volver a ese lugar de origen.

Abrila cuando tengas un rato tranquilo.', 1, 5, false)
on conflict (paso) do nothing;
