"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

export async function marcarArrepentimiento(id: string, resuelto: boolean): Promise<Resultado> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Arrepentimiento inválido" };
  const { supabase, admin } = await requireAdmin();
  const { error } = await supabase
    .from("arrepentimientos")
    .update(resuelto ? { estado: "resuelto", resuelto_por: admin.email, resuelto_at: new Date().toISOString() } : { estado: "pendiente", resuelto_por: null, resuelto_at: null })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout"); // también está en el inicio y en el pedido
  return { ok: true, mensaje: resuelto ? "Marcado como resuelto" : "Vuelve a pendientes" };
}

export async function marcarConsulta(id: string, respondida: boolean): Promise<Resultado> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Consulta inválida" };
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("consultas").update({ respondida }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/contactos");
  return { ok: true, mensaje: respondida ? "Marcada como respondida" : "Vuelve a pendientes" };
}
