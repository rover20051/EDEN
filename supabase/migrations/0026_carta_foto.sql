-- Foto y epígrafe propios de cada Carta del jardín (pedido de Mich): salen arriba en el mail y en la web, como la
-- foto de la Carta I. Solo suma dos columnas opcionales; si quedan vacías, la carta lleva la foto de la Carta I.
-- La foto se sube desde Back office → Cartas al bucket "productos" (carpeta cartas/).

alter table cartas
  add column if not exists foto_path text check (foto_path is null or foto_path ~ '^cartas/[a-z0-9-]+\.(jpg|png|webp)$'),
  add column if not exists epigrafe text check (epigrafe is null or char_length(epigrafe) <= 200);
