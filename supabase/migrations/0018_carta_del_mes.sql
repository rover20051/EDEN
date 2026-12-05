-- Cartas del jardín, una por mes (pedido de Mich):
--   · el día 1 a las 9 sale por mail, completa, a todos los suscriptores;
--   · quien se suscribe durante el mes la recibe en ese momento (y el mes siguiente, el día 1 como todos);
--   · el día 5 aparece sola en la web.
-- Se escriben en Back office → Cartas. Solo salen las que están «programadas».

alter table cartas
  add column if not exists mes date check (mes is null or extract(day from mes) = 1),
  add column if not exists numero int check (numero is null or numero > 0),
  add column if not exists programada boolean not null default false;
create unique index if not exists cartas_mes_key on cartas (mes);
create unique index if not exists cartas_numero_key on cartas (numero);

-- Quién recibió cada carta (por el envío del día 1 o al suscribirse). La clave hace que nadie la reciba dos veces,
-- aunque se dé de baja y se vuelva a suscribir.
create table if not exists carta_envios (
  carta_id   uuid not null references cartas (id) on delete cascade,
  email      text not null,
  via        text not null default 'suscripcion' check (via in ('mes', 'suscripcion')),
  estado     text not null default 'enviando' check (estado in ('enviando', 'enviado', 'error')),
  intentos   int not null default 1,
  resend_id  text,
  error      text,
  enviado_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (carta_id, email)
);

alter table carta_envios enable row level security;
drop policy if exists carta_envios_admins on carta_envios;
create policy carta_envios_admins on carta_envios for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on carta_envios to authenticated, service_role;

-- La Carta I es la de diciembre 2026 (la misma que está en la web). Queda programada: al publicar, sale por mail
-- a quienes ya están suscriptos en la próxima hora entre las 9 y las 21.
insert into cartas (asunto, titulo, cuerpo, mes, numero, programada)
select 'Carta I · De vuelta al jardín', 'De vuelta al jardín, *al lugar de origen*',
'Nuestra colección Edén nace del anhelo de volver al deleite y el placer de la comunión con Dios. Cuando comprendemos que el jardín fue Su diseño original, entendemos cuál fue y es la intención de Dios con Su creación.

En el principio, el hombre no corría; caminaba con Dios. Adán y Eva disfrutaban de una relación con Dios sin ningún tipo de limitación. Génesis describe cómo la voz de Dios se paseaba por el huerto.

Todo les había sido entregado: autoridad sobre la creación, intimidad, comunión. Vivían contemplando y conociendo el esplendor de Dios. El Jardín era más que un lugar; era la belleza de Su corazón expresada en la creación y el aliento de Su boca hecho tangible.

> “Con el sudor de tu rostro comerás el pan…” — Génesis 3:19

---

Hasta que el pecado susurró, y lo que era comunión se volvió distancia. El disfrute se volvió esfuerzo. La tierra, antes generosa, ahora exigía sudor. El alma, antes libre, comenzó a esconderse. Y el eco de la vergüenza reemplazó la voz de Dios. Ya no bastaba simplemente existir; ahora había que cubrirse, justificarse, huir.

*El jardín no desapareció; pero el acceso sí.*

Pero lo que el pecado cerró fue abierto nuevamente por amor. Jesús vino a rasgar el velo, a romper la distancia, a restaurar el camino y a devolvernos el acceso. El Jardín dejó de ser memoria y volvió a ser invitación. Ya no desde la “perfección” humana, sino desde la gracia de Dios.

Hay un llamado a regresar al Jardín, al lugar de origen. Edén significa deleite, placer, disfrute, y esa nunca dejó de ser la intención de Dios. Fuimos creados no solo para existir, sino para disfrutar de Su presencia.

En medio de un mundo que corre, exige y distrae, este llamado se vuelve urgente: volver al Jardín. No para escapar de la realidad, sino para reencontrar lo esencial. Un lugar donde no gobiernan demandas ni distracciones, sino la presencia. Donde el alma descansa y vuelve a recordar quién es.

> Jesús es el camino, la verdad y la vida. — Juan 14:6',
'2026-12-01', 1, true
where not exists (select 1 from cartas where mes = '2026-12-01' or numero = 1);
