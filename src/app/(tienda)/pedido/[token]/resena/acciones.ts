"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { MAX_FOTO_BYTES, MIME_FOTO, tipoRealFoto } from "@/lib/fotos";
import { TOKEN_EJEMPLO } from "@/lib/mails/plantillas";
import { supabaseServidor } from "@/lib/supabase/servidor";

const esquema = z.object({
  token: z.uuid(),
  nombre: z.string().trim().min(1).max(60),
  estrellas: z.coerce.number().int().min(1).max(5),
  texto: z.string().trim().min(1).max(1000),
  permiso: z.literal("si").optional(),
});

/** Guarda la reseña de un pedido entregado. Una sola por pedido: si ya hay una, no la pisa. */
export async function guardarResena(form: FormData) {
  const datos = esquema.safeParse({
    token: form.get("token"),
    nombre: form.get("nombre"),
    estrellas: form.get("estrellas"),
    texto: form.get("texto"),
    permiso: form.get("permiso") ?? undefined,
  });
  const token = String(form.get("token") ?? "");
  const volver = (q: string) => redirect(`/pedido/${encodeURIComponent(token)}/resena?${q}`);
  if (!datos.success) volver("error=datos");
  const d = datos.data!;
  // Mail de prueba: se ve igual que la real pero no se guarda nada
  if (d.token === TOKEN_EJEMPLO) volver("prueba=1");

  const sb = supabaseServidor();
  const { data: pedido } = await sb.from("pedidos").select("id, estado, tipo").eq("token_publico", d.token).maybeSingle();
  if (!pedido || pedido.tipo === "salida") redirect("/");
  if (pedido.estado !== "entregado") volver("error=no-llego");
  const { data: ya } = await sb.from("resenas").select("id").eq("pedido_id", pedido.id).maybeSingle();
  if (ya) volver("listo=1");

  // Foto opcional: el navegador ya la achicó; acá se mira el contenido real, no el nombre.
  let fotoPath: string | null = null;
  const archivo = form.get("foto");
  if (archivo instanceof File && archivo.size > 0) {
    if (archivo.size > MAX_FOTO_BYTES) volver("error=foto");
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const ext = tipoRealFoto(bytes);
    if (!ext) volver("error=foto");
    fotoPath = `${pedido.id}/${randomUUID()}.${ext}`;
    const subida = await sb.storage.from("resenas").upload(fotoPath, bytes, { contentType: MIME_FOTO[ext!], upsert: false });
    if (subida.error) {
      console.error("[resena] foto", subida.error.message);
      fotoPath = null;
    }
  }

  const { error } = await sb.from("resenas").insert({
    pedido_id: pedido.id,
    nombre: d.nombre,
    estrellas: d.estrellas,
    texto: d.texto,
    foto_path: fotoPath,
    permiso_publicar: d.permiso === "si",
  });
  if (error) {
    if (fotoPath) await sb.storage.from("resenas").remove([fotoPath]);
    // Dos envíos a la vez: el segundo choca con la reseña que ya entró.
    if (error.code === "23505") volver("listo=1");
    console.error("[resena] guardar", error.message);
    volver("error=guardar");
  }
  await sb.from("eventos").insert({ pedido_id: pedido.id, tipo: "resena", actor: "cliente" });
  volver("listo=1");
}
