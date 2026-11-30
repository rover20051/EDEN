import "server-only";
import type { requireAdmin } from "@/lib/auth";

type Supa = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

export type Contacto = {
  email: string | null;
  nombre: string | null;
  telefono: string | null;
  /** De dónde se lo conoce: Compra, Consulta, Cartas, Lista de espera. */
  origenes: string[];
  /** "si": pidió las cartas. "baja": se dio de baja. "no": nunca las pidió (no se le mandan novedades). */
  novedades: "si" | "baja" | "no";
  desde: string;
};

const PAGINA = 1000;

type Fila = { email?: string | null; nombre?: string | null; telefono?: string | null; whatsapp?: string | null; baja_at?: string | null; created_at: string };

/** Trae la tabla entera: la base entrega como mucho mil filas por consulta. */
async function todas(supabase: Supa, tabla: "clientes" | "suscriptores" | "consultas" | "lista_espera", columnas: string) {
  const filas: Fila[] = [];
  for (let desde = 0; desde < 50 * PAGINA; desde += PAGINA) {
    const { data } = await supabase.from(tabla).select(columnas).order("created_at").order("email").range(desde, desde + PAGINA - 1);
    filas.push(...((data ?? []) as unknown as Fila[]));
    if ((data?.length ?? 0) < PAGINA) break;
  }
  return filas;
}

/** Todas las personas que dejaron sus datos en Edén, una sola vez cada una (por mail; sin mail, por teléfono). */
export async function contactos(supabase: Supa): Promise<Contacto[]> {
  const [clientes, suscriptores, consultas, espera] = await Promise.all([
    todas(supabase, "clientes", "nombre, email, whatsapp, created_at"),
    todas(supabase, "suscriptores", "email, baja_at, created_at"),
    todas(supabase, "consultas", "nombre, email, telefono, created_at"),
    todas(supabase, "lista_espera", "nombre, email, created_at"),
  ]);
  const todos = new Map<string, Contacto>();
  const sumar = (origen: string, f: { email?: string | null; nombre?: string | null; telefono?: string | null; created_at: string }) => {
    const email = f.email?.trim().toLowerCase() || null;
    const clave = email ?? f.telefono?.trim();
    if (!clave) return null;
    const c = todos.get(clave) ?? { email, nombre: null, telefono: null, origenes: [], novedades: "no" as const, desde: f.created_at };
    c.nombre ||= f.nombre?.trim() || null;
    c.telefono ||= f.telefono?.trim() || null;
    if (!c.origenes.includes(origen)) c.origenes.push(origen);
    if (f.created_at < c.desde) c.desde = f.created_at;
    todos.set(clave, c);
    return c;
  };
  for (const f of clientes) sumar("Compra", { ...f, telefono: f.whatsapp });
  for (const f of consultas) sumar("Consulta", f);
  for (const f of espera) sumar("Lista de espera", f);
  for (const f of suscriptores) {
    const c = sumar("Cartas", f);
    if (c) c.novedades = f.baja_at ? "baja" : "si";
  }
  return [...todos.values()].sort((a, b) => b.desde.localeCompare(a.desde));
}
