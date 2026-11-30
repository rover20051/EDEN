import { requireAdmin } from "@/lib/auth";
import { contactos } from "@/lib/contactos";

const NOVEDADES = { si: "Sí", baja: "Se dio de baja", no: "No" } as const;

/** Comillas y, si empieza como una fórmula, un apóstrofo: así Excel no ejecuta lo que alguien haya escrito en un formulario. */
const celda = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

/** Descarga los contactos en CSV. Con ?novedades=1, solo quienes aceptaron recibirlas. */
export async function GET(req: Request) {
  const { supabase } = await requireAdmin();
  const soloNovedades = new URL(req.url).searchParams.get("novedades") === "1";
  const lista = (await contactos(supabase)).filter((c) => !soloNovedades || c.novedades === "si");
  const filas = [
    ["Mail", "Nombre", "Teléfono", "Origen", "Acepta novedades", "Desde"],
    ...lista.map((c) => [c.email ?? "", c.nombre ?? "", c.telefono ?? "", c.origenes.join(", "), NOVEDADES[c.novedades], c.desde.slice(0, 10)]),
  ];
  // Punto y coma y marca de UTF-8: así lo abre bien el Excel en español.
  const csv = "\ufeff" + filas.map((f) => f.map(celda).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="eden-${soloNovedades ? "novedades" : "contactos"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
