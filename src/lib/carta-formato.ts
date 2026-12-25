// Formato de las Cartas del jardín: se escriben una vez en el back office y salen igual por mail y en la web.
// Puro: no toca la base, sirve en el servidor y para las pruebas.
//
// Cómo se escribe una carta:
//   - Una línea en blanco entre párrafos.
//   - Versículo: el párrafo empieza con ">" y la cita va al final después de una raya: > Jesús es el camino… — Juan 14:6
//   - Frase resaltada: el párrafo entero entre asteriscos: *El jardín no desapareció; pero el acceso sí.*
//   - Nueva parte de la carta: una línea con ---
//   - En el título, lo que va entre asteriscos sale en cursiva: De vuelta al jardín, *al lugar de origen*

export type Bloque = { tipo: "parrafo"; texto: string } | { tipo: "resalte"; texto: string } | { tipo: "verso"; texto: string; cita: string };
export type Parte = Bloque[];

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/** "2026-12-01" → "Diciembre 2026". */
export function nombreMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return a && m ? `${MESES[m - 1]} ${a}` : "";
}

/** Número romano (Carta I, II, III…). */
export function romano(n: number): string {
  const t: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let r = "";
  for (const [v, l] of t)
    while (n >= v) {
      r += l;
      n -= v;
    }
  return r;
}

/** Fecha de hoy en Buenos Aires, "2026-12-05". */
export const hoyArgentina = (ahora = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(ahora);
/** Primer día del mes de hoy en Buenos Aires, "2026-12-01". */
export const mesArgentina = (ahora = new Date()) => `${hoyArgentina(ahora).slice(0, 8)}01`;
/** Un día y una hora de Buenos Aires ("2026-12-26", "10:30") como instante. Argentina no cambia la hora: siempre es UTC-3. */
export function instanteArgentina(dia: string, hora: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const d = new Date(`${dia}T${hora}:00-03:00`);
  // Un día que no existe (31/2) se rechaza en lugar de correrse al siguiente.
  return !Number.isNaN(d.getTime()) && hoyArgentina(d) === dia ? d : null;
}
/** La hora de Buenos Aires de un instante, "10:30". */
export const horaDe = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
/** Desde qué día las cartas de un mes aparecen en la web: el 5 (si salen por mail más tarde, cuando salen). */
export const diaWeb = (mes: string) => `${mes.slice(0, 8)}05`;
/** ¿Ya se ve en la web? Las que se mandan con «Mandar ahora» (web_al_salir) no esperan al 5. */
export const publicadaEnWeb = (mes: string, webAlSalir = false, ahora = new Date()) => webAlSalir || hoyArgentina(ahora) >= diaWeb(mes);

/** Separa el texto de la carta en partes y bloques. */
export function leerCarta(cuerpo: string): Parte[] {
  const partes: Parte[] = [[]];
  for (const crudo of cuerpo.replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/)) {
    const b = crudo.trim();
    if (!b) continue;
    if (/^-{3,}$/.test(b)) {
      if (partes[partes.length - 1].length) partes.push([]);
      continue;
    }
    if (b.startsWith(">")) {
      const t = b.replace(/^>\s*/, "").replace(/\n\s*>?\s*/g, " ");
      const m = t.match(/^(.*?)\s+[—–-]\s+([^—–]+)$/);
      partes[partes.length - 1].push({ tipo: "verso", texto: (m ? m[1] : t).trim(), cita: m ? m[2].trim() : "" });
    } else if (/^\*[^*]+\*$/.test(b)) {
      partes[partes.length - 1].push({ tipo: "resalte", texto: b.slice(1, -1).trim() });
    } else {
      partes[partes.length - 1].push({ tipo: "parrafo", texto: b });
    }
  }
  return partes.filter((p) => p.length);
}

/** Primer párrafo, para el texto de la bandeja de entrada. */
export const primeraLinea = (cuerpo: string) =>
  leerCarta(cuerpo)
    .flat()
    .find((b) => b.tipo === "parrafo")
    ?.texto.replace(/\s+/g, " ")
    .slice(0, 140) ?? "";

export function escaparHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Título con lo que va entre asteriscos en cursiva (ya escapado). */
export const tituloHtml = (titulo: string) => escaparHtml(titulo).replace(/\*([^*]+)\*/g, "<em>$1</em>");
/** Título sin asteriscos (asunto, mail). */
export const tituloPlano = (titulo: string) => titulo.replace(/\*/g, "");

/** Texto de un párrafo: escapado, con los links clickeables y los saltos de línea. */
export const textoHtml = (t: string, estiloLink = "") =>
  escaparHtml(t)
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}"${estiloLink ? ` style="${estiloLink}"` : ""} target="_blank" rel="noopener">${u}</a>`)
    .replace(/\n/g, "<br>");

/** Foto de la Carta I y su epígrafe: la que lleva toda carta que no tiene una propia. */
export const FOTO_CARTA = "/img/d6e92693bc58.jpg";
export const EPIGRAFE_CARTA = "Jardín, Edén\nColección I · De regreso al jardín";

/** ¿El error de la base es porque todavía no se corrió la migración 0026 (faltan foto_path o epigrafe)? */
export const faltaColumnaFoto = (e: { code?: string; message?: string } | null | undefined) =>
  Boolean(e && (e.code === "42703" || e.code === "PGRST204") && /foto_path|epigrafe/.test(e.message ?? ""));

/** ¿El error de la base es porque todavía no se corrió la migración 0029 (faltan sale_at o web_al_salir)? */
export const faltaColumnaHora = (e: { code?: string; message?: string } | null | undefined) =>
  Boolean(e && (e.code === "42703" || e.code === "PGRST204") && /sale_at|web_al_salir/.test(e.message ?? ""));

/**
 * Foto de una carta (subida desde Back office → Cartas, en el bucket "productos") y su epígrafe.
 * Sin foto propia va la de la Carta I; sin epígrafe propio, la de la Carta I lleva el suyo y una foto propia ninguno.
 * `src` es una ruta del sitio: las subidas pasan por /img/bo (achicadas y en la memoria de Vercel).
 */
export function fotoDeCarta(c: { foto_path?: string | null; epigrafe?: string | null }): { src: string; epigrafe: string } {
  const propio = (c.epigrafe ?? "").replace(/\r\n?/g, "\n").trim();
  if (c.foto_path) return { src: `/img/bo/${c.foto_path}`, epigrafe: propio };
  return { src: FOTO_CARTA, epigrafe: propio || EPIGRAFE_CARTA };
}

/**
 * La hoja de la carta para la web, con las mismas clases que la Carta I escrita a mano en public/index.html
 * (encabezado, foto con epígrafe, partes con su versículo al costado y la firma).
 */
export function hojaWeb(c: { numero: number; mes: string; titulo: string; cuerpo: string; foto_path?: string | null; epigrafe?: string | null }): string {
  const f = fotoDeCarta(c);
  let izquierda = false;
  const partes = leerCarta(c.cuerpo)
    .map((parte) => {
      const prosa = parte
        .filter((b) => b.tipo !== "verso")
        .map((b) => (b.tipo === "resalte" ? `<p class="resalte">${textoHtml(b.texto)}</p>` : `<p>${textoHtml(b.texto)}</p>`))
        .join("");
      const notas = parte
        .filter((b): b is Extract<Bloque, { tipo: "verso" }> => b.tipo === "verso")
        .map((v) => {
          const clase = `nota lectura-nota${izquierda ? " lectura-nota-izq" : ""} rv-nota`;
          izquierda = !izquierda;
          return `<aside class="${clase}" aria-label="Versículo"><p>${textoHtml(v.texto)}</p>${v.cita ? `<p style="margin-top:.8rem">${escaparHtml(v.cita)}</p>` : ""}</aside>`;
        })
        .join("");
      return `<section class="lectura-parte">${prosa ? `<div class="lectura-prosa">${prosa}</div>` : ""}${notas}</section>`;
    })
    .join("");
  return `<div class="lectura-hoja">
  <header class="lectura-cab"><div class="lectura-meta"><span>Carta ${romano(c.numero)}</span><span>${escaparHtml(nombreMes(c.mes))}</span></div><h2 tabindex="-1">${tituloHtml(c.titulo)}</h2></header>
  <figure class="lectura-foto" aria-hidden="true"><img data-foto-fija src="${escaparHtml(f.src)}" alt="" loading="lazy">${f.epigrafe ? `<figcaption>${escaparHtml(f.epigrafe).replace(/\n/g, "<br>")}</figcaption>` : ""}</figure>
  ${partes}
  <footer class="lectura-firma"><span class="mono" aria-hidden="true"></span><p>De regreso al jardín.<br>Al lugar de origen.</p></footer>
</div>`;
}
