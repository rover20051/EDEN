"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

/** Marca una reseña para mostrarla (o no) cuando la web tenga dónde. Solo si la clienta dio permiso. */
export async function publicarResena(id: string, publicada: boolean): Promise<Resultado> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Reseña inválida" };
  const { supabase } = await requireAdmin();
  const { data: r } = await supabase.from("resenas").select("permiso_publicar").eq("id", id).maybeSingle();
  if (!r) return { ok: false, error: "No encontramos esa reseña" };
  if (publicada && !r.permiso_publicar) return { ok: false, error: "La clienta no dio permiso para mostrarla" };
  const { error } = await supabase.from("resenas").update({ publicada }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/resenas");
  return { ok: true, mensaje: publicada ? "Lista para mostrar" : "Ya no se muestra" };
}
