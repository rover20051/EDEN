"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { PROVINCIAS } from "@/lib/provincias";
import { EMPRESAS, nombreEmpresa, type IdEmpresa } from "@/lib/envios/empresas";

const pesos = z.number().int().nonnegative().max(10_000_000, "El precio parece demasiado alto");

const enviosSchema = z.object({
  /** Provincia → precio. Sin precio (null) = "a coordinar" (no se guarda la clave). 0 = sin cargo. */
  tarifas: z.partialRecord(z.enum(PROVINCIAS), pesos.nullable()),
  gratis_desde: pesos.positive("El envío gratis tiene que ser desde un monto mayor a 0").nullable(),
});
export type DatosEnvios = z.input<typeof enviosSchema>;

/** Guarda la tabla de envíos por provincia y el "envío gratis desde". */
export async function guardarEnvios(datos: DatosEnvios): Promise<Resultado> {
  const parsed = enviosSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  // Se guardan solo las provincias con precio, en el orden de la lista.
  const tarifas: Record<string, number> = {};
  for (const p of PROVINCIAS) {
    const v = parsed.data.tarifas[p];
    if (v != null) tarifas[p] = v;
  }

  const { supabase } = await requireAdmin();
  const { error } = await supabase
    .from("ajustes")
    .update({ envio_tarifas: tarifas, envio_gratis_desde: parsed.data.gratis_desde, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout");
  const n = Object.keys(tarifas).length;
  return { ok: true, mensaje: `Envíos guardados (${n} de ${PROVINCIAS.length} provincias con precio)` };
}

const medidasSchema = z.object({
  peso_g: z.number().int().positive("Falta el peso").max(30_000, "El peso parece demasiado alto"),
  largo: z.number().positive("Faltan las medidas").max(150),
  ancho: z.number().positive("Faltan las medidas").max(150),
  alto: z.number().positive("Faltan las medidas").max(150),
});
const origenSchema = z.object({
  cp_origen: z.string().trim().regex(/^\d{4}$/, "El código postal de origen son 4 números").nullable(),
  paquetes: z.object({
    biblia: medidasSchema,
    journal: medidasSchema,
    otro: medidasSchema,
    embalaje_g: z.number().int().nonnegative().max(5000, "El embalaje parece demasiado pesado"),
  }),
});
export type DatosOrigen = z.input<typeof origenSchema>;

/** Código postal de origen y peso y medidas de cada tipo de pieza (para cotizar en vivo). */
export async function guardarOrigenEnvios(datos: DatosOrigen): Promise<Resultado> {
  const parsed = origenSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { supabase } = await requireAdmin();
  const { error } = await supabase
    .from("ajustes")
    .update({ envio_cp_origen: parsed.data.cp_origen, envio_paquetes: parsed.data.paquetes, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout");
  return { ok: true, mensaje: "Origen y medidas guardados" };
}

const empresaSchema = z.object({
  empresa: z.enum(EMPRESAS.map((e) => e.id) as [IdEmpresa, ...IdEmpresa[]]),
  activa: z.boolean(),
  tarifas: z.partialRecord(z.enum(PROVINCIAS), pesos.nullable()),
});
export type DatosEmpresa = z.input<typeof empresaSchema>;

/** Si una empresa se ofrece en el checkout y su tabla por provincia (la que se usa sin cotización en vivo). */
export async function guardarEmpresaEnvio(datos: DatosEmpresa): Promise<Resultado> {
  const parsed = empresaSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const tarifas: Record<string, number> = {};
  for (const p of PROVINCIAS) {
    const v = parsed.data.tarifas[p];
    if (v != null) tarifas[p] = v;
  }
  const { supabase } = await requireAdmin();
  const { data, error: errorLeer } = await supabase.from("ajustes").select("envio_empresas").eq("id", 1).single();
  if (errorLeer) return { ok: false, error: errorLeer.message };
  const empresas = { ...((data?.envio_empresas as Record<string, unknown> | null) ?? {}), [parsed.data.empresa]: { activa: parsed.data.activa, tarifas } };
  const { error } = await supabase.from("ajustes").update({ envio_empresas: empresas, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin", "layout");
  const nombre = nombreEmpresa(parsed.data.empresa);
  return { ok: true, mensaje: parsed.data.activa ? `${nombre}: se ofrece en el checkout` : `${nombre}: guardada, sin ofrecer en el checkout` };
}
