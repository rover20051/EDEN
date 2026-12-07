// Piezas para armar mails que se vean bien en Gmail, Outlook y el celular: tablas, estilos en línea, 560 px de ancho.
// PROPUESTA (Mich, dic 2026): estética de la Carta I del jardín.
//   Foto del jardín de fondo, hoja crema, rótulos dorados en máquina de escribir, título a mano en verde,
//   foto con epígrafe, textos en máquina de escribir, notas con borde punteado, botón verde.
//   Gmail no carga letras de Google: ahí Caveat/Courier Prime caen en letras parecidas (cursiva y Courier New).
// Mismas funciones y parámetros que antes, así plantillas.ts casi no cambia.

export const COLOR = {
  papel: "#F8F4EA", // la hoja (como .lectura-hoja de la carta)
  nota: "#FEFDF4", // notitas punteadas y textos claros sobre botones
  tinta: "#3B2F28",
  raiz: "#3B2F28",
  suave: "#76665E",
  oro: "#9C7B31",
  musgo: "#4A5D22", // verde Edén (títulos, botón)
  hierba: "#8A9A5E",
  linea: "#D8C9A8",
  vino: "#7A1F2B", // descuentos
  fondo: "#56603A", // si el programa de correo no muestra la foto de fondo
} as const;

/** Foto del jardín detrás de la hoja y foto de la carta (en public/img). */
export const FOTOS = {
  fondo: "/img/b4d97a2a2c70.jpg",
  carta: "/img/d6e92693bc58.jpg",
} as const;
const sitioMail = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://casaeden.com.ar").replace(/\/+$/, "");
const foto = (ruta: string) => `${sitioMail()}${ruta}`;

export const SERIF = "'Cormorant Garamond', 'Cormorant', Georgia, 'Times New Roman', serif";
/** Letra de máquina de escribir de la carta (antes era una sans). */
export const SANS = "'Courier Prime', 'Courier New', Courier, monospace";
export const MONO = SANS;
/** Letra a mano de los títulos. */
export const MANO = "'Caveat', 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";

/** Escapa texto para meterlo en HTML. Todo dato que venga del cliente o de la base pasa por acá. */
export function escapar(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Solo deja pasar links http(s) y mailto (nada de javascript:). */
export function urlSegura(url: string): string {
  return /^(https?:|mailto:)/i.test(url) ? escapar(url) : "#";
}

/** Rótulo chico en mayúsculas, dorado, en máquina de escribir (como «CARTA I»). */
export const rotulo = (texto: string, color: string = COLOR.oro) =>
  `<div style="font-family:${SANS};font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:${color};">${escapar(texto)}</div>`;

/** Título chico a mano, en verde (para «Tu pedido», «Es un regalo»…). */
export const tituloMano = (texto: string, tam = 30) =>
  `<div style="font-family:${MANO};font-size:${tam}px;line-height:1;color:${COLOR.musgo};">${escapar(texto)}</div>`;

/** Botón verde "a prueba de clientes de mail" (tabla + link). */
export function boton(href: string, texto: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
  <tr><td align="center" bgcolor="${COLOR.musgo}" style="border-radius:999px;">
    <a href="${urlSegura(href)}" target="_blank" style="display:inline-block;padding:15px 34px;font-family:${SERIF};font-size:19px;color:${COLOR.nota};text-decoration:none;border-radius:999px;">${escapar(texto)} &rarr;</a>
  </td></tr>
</table>`;
}

/** Notita de papel con borde punteado dorado (datos importantes). Con otro fondo, queda lisa. */
export function caja(contenido: string, fondo: string = COLOR.nota) {
  const punteada = fondo === COLOR.nota;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${fondo}" style="background:${fondo};border-radius:6px;${punteada ? "border:1px dashed #C9AE6E;" : ""}">
  <tr><td class="caja" style="padding:22px 24px;">${contenido}</td></tr>
</table>`;
}

/** Par rótulo/valor apilado. */
export const dato = (label: string, valorHtml: string) =>
  `<div style="margin:0 0 14px;">${rotulo(label, COLOR.suave)}<div style="margin-top:4px;font-family:${SANS};font-size:14px;line-height:1.6;color:${COLOR.raiz};">${valorHtml}</div></div>`;

export const espacio = (alto = 24) => `<div style="height:${alto}px;line-height:${alto}px;font-size:1px;">&nbsp;</div>`;

export const parrafo = (html: string, estilo = "") =>
  `<p style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.75;color:${COLOR.tinta};${estilo}">${html}</p>`;

type Marco = {
  asunto: string;
  /** Texto que se ve en la bandeja de entrada al lado del asunto. */
  preheader: string;
  ceja: string;
  /** Rótulo de la derecha en la cabecera (ej. el número de pedido). Si no hay, dice «Edén». */
  cejaDerecha?: string;
  titulo: string;
  bajada?: string;
  cuerpo: string;
  contacto: { email: string; whatsappHref: string | null; whatsapp: string };
  /** Mail informativo: el pie aclara que no hace falta responderlo y deriva las consultas al contacto. */
  automatico?: boolean;
  /** Link para darse de baja (cartas). */
  baja?: string;
  /** Link al botón de arrepentimiento. PROPUESTA: Mich pidió no mostrarlo en el mail.
   *  Antes de sacarlo de producción, revisar la Resolución 424/2020 (botón de arrepentimiento obligatorio en la web). */
  arrepentimiento?: string;
  /** Por qué le llega este mail (pie). */
  motivo: string;
  /** Foto debajo del título con su epígrafe. Por defecto, la de la Carta I. `false`: sin foto. */
  foto?: false | { src: string; epigrafe?: string; ancho?: number };
  /** «carta»: cierra como la carta de la web (marquita + «De regreso al jardín. Al lugar de origen.»). */
  firma?: "carta";
};

/** Esqueleto común de todos los mails de Edén, con el estilo de la Carta I. */
export function marco(m: Marco) {
  const contacto = [
    m.contacto.whatsappHref
      ? `<a href="${urlSegura(m.contacto.whatsappHref)}" target="_blank" style="color:${COLOR.tinta};text-decoration:underline;">WhatsApp ${escapar(m.contacto.whatsapp)}</a>`
      : "",
    m.contacto.email
      ? `<a href="mailto:${escapar(m.contacto.email)}" style="color:${COLOR.tinta};text-decoration:underline;">${escapar(m.contacto.email)}</a>`
      : "",
  ]
    .filter(Boolean)
    .join(`&nbsp;&nbsp;·&nbsp;&nbsp;`);

  const bajada = (m.bajada ?? "").trim();
  const capital = bajada
    ? `<span style="font-family:${SERIF};font-size:44px;line-height:.8;color:#B28F3C;">${escapar(bajada.charAt(0))}</span>${escapar(bajada.slice(1))}`
    : "";
  const fondo = foto(FOTOS.fondo);

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escapar(m.asunto)}</title>
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@500&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Courier+Prime&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:0; -webkit-text-size-adjust:100%; }
  a { color:${COLOR.tinta}; }
  @media (max-width:600px) {
    .exterior { padding:22px 10px !important; }
    .carta .exterior { padding:14px 6px !important; }
    .px { padding-left:22px !important; padding-right:22px !important; }
    .titulo { font-size:44px !important; }
    .caja { padding:18px 16px !important; }
  }
</style>
</head>
<body${m.firma === "carta" ? ' class="carta"' : ""} style="margin:0;padding:0;background:${COLOR.fondo};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapar(m.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.fondo}" background="${escapar(fondo)}"
  style="background:${COLOR.fondo} url('${escapar(fondo)}') center/cover no-repeat;">
<tr><td align="center" class="exterior" style="padding:48px 14px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.papel}" style="width:100%;max-width:560px;background:${COLOR.papel};border-radius:16px;">
    <tr><td class="px" style="padding:30px 36px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="font-family:${SANS};font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${COLOR.oro};">${escapar(m.ceja)}</td>
        <td align="right" style="font-family:${SANS};font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${COLOR.oro};white-space:nowrap;">${escapar(m.cejaDerecha || "Edén")}</td>
      </tr></table>
    </td></tr>
    <tr><td align="center" class="px" style="padding:22px 36px 0;text-align:center;">
      <h1 class="titulo" style="margin:0;font-family:${MANO};font-weight:500;font-size:52px;line-height:1;color:${COLOR.musgo};">${escapar(m.titulo)}</h1>
    </td></tr>
    ${(() => {
      if (m.foto === false) return "";
      const f = m.foto ?? { src: FOTOS.carta, epigrafe: "Jardín, Edén\nColección I · De regreso al jardín", ancho: 220 };
      const src = /^https?:\/\//i.test(f.src) ? f.src : foto(f.src);
      const ancho = f.ancho ?? 488;
      return `<tr><td align="center" class="px" style="padding:24px 36px 0;">
      <img src="${escapar(src)}" width="${ancho}" alt="" style="display:block;width:${ancho}px;max-width:100%;height:auto;border:0;">
      ${f.epigrafe ? `<div style="margin-top:12px;font-family:${SANS};font-size:12px;line-height:1.6;color:${COLOR.musgo};text-align:center;">${escapar(f.epigrafe).replace(/\n/g, "<br>")}</div>` : ""}
    </td></tr>`;
    })()}
    ${
      capital
        ? `<tr><td class="px" style="padding:26px 40px 0;text-align:center;">
      <p style="margin:0;font-family:${SANS};font-size:15px;line-height:1.75;color:${COLOR.tinta};">${capital}</p>
    </td></tr>`
        : ""
    }
    <tr><td class="px" style="padding:28px 36px 8px;">
      ${m.cuerpo}
    </td></tr>
    <tr><td align="center" class="px" style="padding:26px 36px 32px;text-align:center;">
      ${
        m.firma === "carta"
          ? `<img src="${escapar(foto("/marca/mono.png"))}" width="30" alt="" style="display:block;width:30px;height:auto;margin:10px auto 16px;opacity:.85;border:0;">
      <div style="font-family:${MANO};font-size:28px;line-height:1.15;color:${COLOR.musgo};">De regreso al jardín.<br>Al lugar de origen.</div>`
          : `<div style="font-family:${MANO};font-size:30px;line-height:1;color:${COLOR.musgo};">De regreso al Jardín.</div>
      <div style="margin-top:6px;font-family:${SERIF};font-size:22px;letter-spacing:8px;color:${COLOR.raiz};">EDÉN</div>`
      }
      <div style="width:44px;height:1px;background:#C9AE6E;margin:18px auto;line-height:1px;font-size:1px;">&nbsp;</div>
      ${m.automatico ? `<div style="margin-bottom:10px;font-family:${SANS};font-size:12px;line-height:1.7;color:${COLOR.tinta};">Este es un mail automático, no hace falta responderlo.${contacto ? " Si necesitás algo, escribinos a:" : ""}</div>` : ""}
      ${contacto ? `<div style="font-family:${SANS};font-size:12px;line-height:1.7;color:${COLOR.tinta};">${contacto}</div>` : ""}
      <div style="margin-top:10px;font-family:${SANS};font-size:11px;line-height:1.6;color:${COLOR.suave};">${escapar(m.motivo)}</div>
      ${m.baja ? `<div style="margin-top:8px;font-family:${SANS};font-size:11px;line-height:1.6;color:${COLOR.suave};"><a href="${m.baja}" style="color:${COLOR.suave};text-decoration:underline;">Darme de baja</a></div>` : ""}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
