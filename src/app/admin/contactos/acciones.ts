"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

export async function marcarConsulta(id: string, respondida: boolean): Promise<Resultado> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Consulta inválida" };
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("consultas").update({ respondida }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/contactos");
  return { ok: true, mensaje: respondida ? "Marcada como respondida" : "Vuelve a pendientes" };
}
