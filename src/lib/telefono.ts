// Números de WhatsApp: siempre se guardan con código de país (formato internacional, "+5491123456789"),
// así los mensajes llegan bien. Puro: corre en el navegador y en el servidor.
//
// Argentina es lo más común y la gente lo escribe de mil formas ("011 15 2345-6789", "11 2345 6789",
// "+54 9 11 2345 6789"): todas terminan en +54 9 + código de área + número, sin 0 ni 15.

export const PAISES = [
  { codigo: "54", nombre: "Argentina", bandera: "🇦🇷" },
  { codigo: "598", nombre: "Uruguay", bandera: "🇺🇾" },
  { codigo: "56", nombre: "Chile", bandera: "🇨🇱" },
  { codigo: "595", nombre: "Paraguay", bandera: "🇵🇾" },
  { codigo: "591", nombre: "Bolivia", bandera: "🇧🇴" },
  { codigo: "55", nombre: "Brasil", bandera: "🇧🇷" },
  { codigo: "51", nombre: "Perú", bandera: "🇵🇪" },
  { codigo: "57", nombre: "Colombia", bandera: "🇨🇴" },
  { codigo: "593", nombre: "Ecuador", bandera: "🇪🇨" },
  { codigo: "58", nombre: "Venezuela", bandera: "🇻🇪" },
  { codigo: "52", nombre: "México", bandera: "🇲🇽" },
  { codigo: "1", nombre: "Estados Unidos / Canadá", bandera: "🇺🇸" },
  { codigo: "34", nombre: "España", bandera: "🇪🇸" },
  { codigo: "39", nombre: "Italia", bandera: "🇮🇹" },
  { codigo: "44", nombre: "Reino Unido", bandera: "🇬🇧" },
  { codigo: "49", nombre: "Alemania", bandera: "🇩🇪" },
  { codigo: "33", nombre: "Francia", bandera: "🇫🇷" },
  { codigo: "972", nombre: "Israel", bandera: "🇮🇱" },
  // Un país que no está en la lista: el número se escribe completo, con + y su código.
  { codigo: "otro", nombre: "Otro país", bandera: "🌐" },
] as const;

export const PAIS_POR_DEFECTO = "54";

/** Número argentino sin el país: le saca 0, 15 y el 9 del celular. Devuelve los 10 dígitos (área + número) o null. */
function nacionalArgentino(d: string): string | null {
  if (d.length === 11 && d.startsWith("9")) d = d.slice(1); // 9 11 2345 6789
  if (d.startsWith("0")) d = d.slice(1); // 011…
  if (d.length === 12) {
    // Tiene el 15 después del código de área (2, 3 o 4 dígitos): 11 15 2345 6789, 351 15 234 5678, 2966 15 23 4567
    const areas = d.startsWith("11") ? [2] : [3, 4, 2];
    const a = areas.find((n) => d.slice(n, n + 2) === "15");
    if (a == null) return null;
    d = d.slice(0, a) + d.slice(a + 2);
  }
  // 10 dígitos; el único código de área que empieza con 1 es el 11 (así "15 2345 6789", sin área, no pasa)
  return /^[1-9]\d{9}$/.test(d) && (!d.startsWith("1") || d.startsWith("11")) ? d : null;
}

/**
 * Lleva cualquier forma de escribir un WhatsApp al formato internacional ("+5491123456789").
 * Sin "+" ni país elegido, se asume Argentina. Devuelve null si no parece un número válido.
 */
export function normalizarWhatsApp(texto: string | null | undefined, pais: string = PAIS_POR_DEFECTO): string | null {
  const t = String(texto ?? "").trim();
  let d = t.replace(/\D/g, "");
  if (!d) return null;
  let internacional = t.startsWith("+") || d.startsWith("00");
  if (d.startsWith("00")) d = d.slice(2);
  if (pais === "otro" && !internacional) return null; // otro país: tiene que venir con + y su código
  // Sin "+" pero ya con el 54 adelante (ej. "5491123456789", copiado de WhatsApp)
  if (!internacional && pais === "54" && /^549?\d{10}$/.test(d) && d.length >= 12) internacional = true;
  if (!internacional) d = pais === "54" ? `54${d}` : `${pais}${d.replace(/^0+/, "")}`;
  if (d.startsWith("54")) {
    const n = nacionalArgentino(d.slice(2));
    return n ? `+549${n}` : null;
  }
  return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
}

/** "+5491123456789" → "+54 9 11 2345-6789". Para mostrar. */
export function formatoWhatsApp(e164: string | null | undefined): string {
  const v = String(e164 ?? "");
  const m = v.match(/^\+549(\d{10})$/);
  if (m) {
    const n = m[1];
    const area = n.startsWith("11") ? 2 : 3;
    const resto = n.slice(area);
    return `+54 9 ${n.slice(0, area)} ${resto.slice(0, -4)}-${resto.slice(-4)}`;
  }
  const pais = PAISES.map((p) => p.codigo)
    .sort((a, b) => b.length - a.length)
    .find((c) => v.startsWith(`+${c}`));
  return pais ? `+${pais} ${v.slice(pais.length + 1)}` : v;
}

/** Aviso para cuando el número no se entiende. */
export const ERROR_WHATSAPP = "Revisá el WhatsApp: elegí el país y escribí el código de área y el número";
