// Plantillas de los mails al cliente. Funciones puras: reciben los datos y devuelven { asunto, html }.
// Las usa src/lib/mensajes.ts para mandar y la página Ajustes → Mails y avisos para la vista previa.

import { ars, fechaHora, linkDeSeguimiento, linkWhatsApp, numeroPedido } from "@/lib/format";
import { formatoWhatsApp, normalizarWhatsApp } from "@/lib/telefono";
import { type Bloque, fotoDeCarta, leerCarta, nombreMes, primeraLinea, romano, textoHtml, tituloPlano } from "@/lib/carta-formato";
import { BAJA_RESEND, COLOR, MANO, MONO, SANS, SERIF, boton, caja, dato, escapar, espacio, marco, parrafo, rotulo, tituloMano } from "./html";

/** `foto`: foto principal del producto (la del back office). Si viene, se ve chiquita al lado del nombre. */
export type ItemMail = { nombre: string; cantidad: number; precio: number; pack: string | null; foto?: string | null };

export type PedidoMail = {
  numero: number;
  nombre: string;
  token: string;
  medio_pago: string;
  items: ItemMail[];
  subtotal: number;
  descuento_set: number;
  descuento: number;
  cupon: string | null;
  envio_cobrado: number;
  /** Envío en 0 porque superó el "gratis desde" (si no, 0 = a coordinar). */
  envio_gratis: boolean;
  total: number;
  es_regalo: boolean;
  regalo_para: string | null;
  vence_at: string | null;
  direccion_envio: string | null;
  envio: { empresa: string; seguimiento: string | null } | null;
};

export type ContactoMail = { alias: string; email: string; whatsapp: string; horas: number };

export type Mail = { asunto: string; html: string; titulo: string; bajada: string };

/** Lo que se puede cambiar desde el back office. Los datos del pedido (montos, alias, seguimiento) no se tocan. */
export type TextosMail = { asunto?: string | null; titulo?: string | null; bajada?: string | null; nota?: string | null };

/** Qué se puede escribir entre llaves en cada mail. */
export const VARIABLES: Record<Plantilla, string[]> = {
  pedido_recibido: ["nombre", "pedido"],
  cupon_efectivo: ["nombre", "pedido"],
  pago_confirmado: ["nombre", "pedido"],
  pedido_listo: ["nombre", "pedido"],
  en_camino: ["nombre", "pedido"],
  entregado: ["nombre", "pedido"],
  lista_espera: ["nombre", "producto"],
  reserva_vencida: ["nombre", "pedido"],
  recordatorio_pago: ["nombre", "pedido"],
  arrepentimiento: ["nombre", "codigo"],
};

const rellenar = (texto: string, vars: Record<string, string>) => texto.replace(/\{(\w+)\}/g, (todo, k: string) => vars[k] ?? todo);

/** Arma el mail aplicando sobre sus textos originales lo que se haya cambiado en el back office. */
function armar(t: TextosMail | undefined, vars: Record<string, string>, m: Parameters<typeof marco>[0]): Mail {
  const asunto = rellenar(t?.asunto?.trim() || m.asunto, vars);
  const titulo = rellenar(t?.titulo?.trim() || m.titulo, vars);
  const bajada = rellenar(t?.bajada?.trim() || m.bajada || "", vars);
  const nota = t?.nota?.trim() ? parrafo(escapar(rellenar(t.nota.trim(), vars)).replace(/\n/g, "<br>")) + espacio(8) : "";
  return { asunto, titulo, bajada, html: marco({ ...m, asunto, titulo, bajada, cuerpo: nota + m.cuerpo }) };
}

export const PLANTILLAS = {
  pedido_recibido: "Recibimos tu pedido (transferencia)",
  cupon_efectivo: "Tu cupón para pagar en efectivo",
  pago_confirmado: "Confirmamos tu pago",
  pedido_listo: "Tu pedido está listo para salir",
  en_camino: "Tu pedido está en camino",
  entregado: "Tu pedido llegó",
  lista_espera: "Volvió un producto",
  reserva_vencida: "Venció la reserva (transferencia)",
  recordatorio_pago: "Recordatorio: tu pedido sigue reservado",
  arrepentimiento: "Recibimos tu arrepentimiento",
} as const;
export type Plantilla = keyof typeof PLANTILLAS;

/** Dirección pública del sitio, sin barra final. */
export const sitio = () => (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
export const linkSeguimiento = (token: string) => `${sitio()}/pedido/${encodeURIComponent(token)}`;

const primerNombre = (n: string) => n.trim().split(/\s+/)[0] || n;

const contactoDe = (c: ContactoMail, texto: string) => ({
  email: c.email,
  whatsapp: formatoWhatsApp(normalizarWhatsApp(c.whatsapp)) || c.whatsapp,
  whatsappHref: linkWhatsApp(c.whatsapp, texto),
});

/** Foto con dirección completa (las del back office pueden venir como /img/…). */
const fotoAbs = (f: string) => (/^https?:\/\//i.test(f) ? f : `${sitio()}${f.startsWith("/") ? "" : "/"}${f}`);

/** Tabla con lo que compró y los totales (estilo carta: título a mano, filas punteadas, fotito de cada pieza). */
function resumen(p: PedidoMail, conPrecios = true) {
  const piezas = p.items.reduce((n, i) => n + i.cantidad, 0);
  const borde = `border-bottom:1px dashed ${COLOR.linea};`;
  const filas = p.items
    .map(
      (i) => `<tr>
  <td style="padding:10px 0;${borde}">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      ${i.foto ? `<td width="40" valign="middle" style="padding-right:12px;"><img src="${escapar(fotoAbs(i.foto))}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:4px;object-fit:cover;border:0;"></td>` : ""}
      <td valign="middle" style="font-family:${SANS};font-size:14px;line-height:1.4;color:${COLOR.raiz};">
        ${i.cantidad}&times; ${escapar(i.nombre)}
        ${i.pack ? `<div style="font-size:12px;color:${COLOR.suave};margin-top:2px;">Parte de ${escapar(i.pack)}</div>` : ""}
      </td>
    </tr></table>
  </td>
  ${conPrecios ? `<td align="right" valign="middle" style="padding:10px 0;${borde}font-family:${MONO};font-size:14px;color:${COLOR.raiz};white-space:nowrap;">${escapar(ars(i.cantidad * i.precio))}</td>` : ""}
</tr>`,
    )
    .join("");

  const linea = (label: string, valor: string, color: string = COLOR.tinta) =>
    `<tr><td style="padding:5px 0;font-family:${SANS};font-size:13px;color:${color};">${label}</td><td align="right" style="padding:5px 0;font-family:${MONO};font-size:13px;color:${color};white-space:nowrap;">${valor}</td></tr>`;

  const totales = conPrecios
    ? [
        linea("Subtotal", escapar(ars(p.subtotal))),
        p.descuento_set > 0 ? linea("Set Biblia + Journal (Promo)", `&minus;${escapar(ars(p.descuento_set))}`, COLOR.vino) : "",
        p.descuento > 0 ? linea(p.cupon ? `Cupón ${escapar(p.cupon)}` : "Descuento", `&minus;${escapar(ars(p.descuento))}`, COLOR.vino) : "",
        linea("Envío por moto", p.envio_cobrado ? escapar(ars(p.envio_cobrado)) : p.envio_gratis ? "Sin cargo" : "A coordinar"),
        `<tr><td style="padding:14px 0 0;font-family:${SERIF};font-size:24px;color:${COLOR.raiz};border-top:1px solid ${COLOR.linea};">Total</td><td align="right" style="padding:14px 0 0;font-family:${SERIF};font-size:24px;font-weight:600;color:${COLOR.raiz};border-top:1px solid ${COLOR.linea};white-space:nowrap;">${escapar(ars(p.total))}</td></tr>`,
      ].join("")
    : "";

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td style="padding-bottom:8px;">${tituloMano("Tu pedido", 32)}</td>
    <td align="right" style="padding-bottom:8px;font-family:${SANS};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${COLOR.suave};white-space:nowrap;">${piezas} ${piezas === 1 ? "pieza" : "piezas"}</td>
  </tr>
  <tr><td colspan="2" style="border-top:1px dashed ${COLOR.linea};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${filas}</table>
    ${totales ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">${totales}</table>` : ""}
  </td></tr>
</table>`;
}

const regalo = (p: PedidoMail) =>
  p.es_regalo
    ? caja(
        `<div style="text-align:center;">${tituloMano("Es un regalo", 28)}<div style="margin-top:8px;font-family:${SANS};font-size:14px;line-height:1.6;color:${COLOR.raiz};">${
          p.regalo_para ? `Para ${escapar(p.regalo_para)}. ` : ""
        }Lo vamos a preparar con un cuidado especial para que llegue listo para regalar.</div></div>`,
        "#F1E7DA",
      ) + espacio(20)
    : "";

// ───────────── Pedido recibido: transferencia ─────────────

export function mailPedidoRecibido(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Recibimos tu pedido ${num} · Edén`;
  const vence = p.vence_at ? ` Te guardamos las piezas hasta el ${fechaHora(p.vence_at)}.` : "";
  const waComprobante = linkWhatsApp(c.whatsapp, `Hola! Les mando el comprobante del pedido ${num}.`);

  const transferencia = caja(
    `${rotulo("Para confirmarlo, transferí")}
     <div style="margin:8px 0 16px;font-family:${SERIF};font-size:38px;line-height:1;color:${COLOR.raiz};">${escapar(ars(p.total))}</div>
     ${
       c.alias
         ? dato("Alias", `<span style="font-family:${MONO};font-size:17px;letter-spacing:1px;color:${COLOR.raiz};">${escapar(c.alias)}</span>`)
         : dato("Alias", "Escribinos y te pasamos los datos para transferir.")
     }
     ${dato("Plazo", `Tenés ${c.horas}&nbsp;h para transferir.${escapar(vence)} Después el pedido se libera.`)}
     ${dato(
       "Después, mandanos el comprobante",
       [
         c.email ? `por mail a <a href="mailto:${escapar(c.email)}?subject=${encodeURIComponent(`Comprobante ${num}`)}" style="color:${COLOR.raiz};">${escapar(c.email)}</a>` : "",
         waComprobante ? `por <a href="${escapar(waComprobante)}" target="_blank" style="color:${COLOR.raiz};">WhatsApp</a>` : "",
       ]
         .filter(Boolean)
         .join(" o ") || "respondiendo este mail",
     )}`,
  );

  const cuerpo = [
    transferencia,
    espacio(24),
    boton(linkSeguimiento(p.token), "Ver mi pedido"),
    espacio(28),
    regalo(p),
    resumen(p),
    espacio(8),
  ].join("");

  return armar(t, { nombre, pedido: num }, {
      asunto,
      preheader: `Transferí ${ars(p.total)} al alias ${c.alias || "de Edén"} y mandanos el comprobante.`,
      ceja: "Pedido recibido",
      cejaDerecha: num,
      titulo: `¡Gracias, ${nombre}!`,
      bajada: "Tu pedido quedó reservado. Lo confirmamos apenas veamos la transferencia.",
      cuerpo,
      contacto: contactoDe(c, `Hola! Tengo una consulta por el pedido ${num}.`),
      motivo: "Recibiste este mail porque hiciste un pedido en Edén.",
    });
}

// ───────────── Cupón para pagar en efectivo ─────────────

/** Cupón de Mercado Pago para pagar en Rapipago o Pago Fácil. */
export type CuponMail = { medio: string; vence: string };

export function mailCuponEfectivo(p: PedidoMail, cupon: CuponMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Tu cupón para pagar el pedido ${num} · Edén`;
  const vence = cupon.vence ? fechaHora(cupon.vence) : null;

  const efectivo = caja(
    `${rotulo(`Pagá en efectivo en ${escapar(cupon.medio)}`)}
     <div style="margin:8px 0 16px;font-family:${SERIF};font-size:38px;line-height:1;color:${COLOR.raiz};">${escapar(ars(p.total))}</div>
     ${dato("Cómo", `Mostrá el cupón en cualquier local de ${escapar(cupon.medio)}, en el celular o impreso, y pagá en efectivo.`)}
     ${vence ? dato("Vence", `El ${escapar(vence)}. Después el cupón deja de servir y liberamos las piezas.`) : ""}
     ${dato("Después", "Mercado Pago nos avisa solo y te llega un mail con la confirmación. No hace falta mandarnos el comprobante.")}`,
  );

  const cuerpo = [efectivo, espacio(24), boton(linkSeguimiento(p.token), "Ver el cupón"), espacio(28), regalo(p), resumen(p), espacio(8)].join("");

  return armar(t, { nombre, pedido: num }, {
    asunto,
    preheader: `Pagá ${ars(p.total)} en ${cupon.medio}${vence ? ` antes del ${vence}` : ""}.`,
    ceja: "Pedido recibido",
    cejaDerecha: num,
    titulo: `¡Gracias, ${nombre}!`,
    bajada: "Tu pedido quedó reservado. Lo confirmamos apenas pagues el cupón.",
    cuerpo,
    contacto: contactoDe(c, `Hola! Tengo una consulta por el pedido ${num}.`),
    motivo: "Recibiste este mail porque hiciste un pedido en Edén.",
  });
}

// ───────────── Pago confirmado ─────────────

export function mailPagoConfirmado(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Confirmamos tu pago · Pedido ${num}`;
  const cuerpo = [
    caja(
      `${rotulo("Qué sigue")}
       <div style="margin-top:8px;font-family:${SANS};font-size:15px;line-height:1.6;color:${COLOR.tinta};">
         <b style="color:${COLOR.raiz};">1.</b> Preparamos tu pedido a mano, pieza por pieza.<br>
         <b style="color:${COLOR.raiz};">2.</b> Te lo llevamos por moto: te escribimos por WhatsApp para coordinar el día y el horario.<br>
         <b style="color:${COLOR.raiz};">3.</b> Mientras tanto, podés ver en qué etapa está desde tu link.
       </div>`,
    ),
    espacio(24),
    boton(linkSeguimiento(p.token), "Seguir mi pedido"),
    espacio(28),
    regalo(p),
    resumen(p),
    espacio(8),
  ].join("");

  return armar(t, { nombre, pedido: num }, {
      asunto,
      preheader: "Recibimos tu pago. Ya empezamos a preparar tu pedido.",
      ceja: "Pago confirmado",
      cejaDerecha: num,
      titulo: `Gracias, ${nombre}.`,
      bajada: p.es_regalo
        ? "Recibimos tu pago y ya empezamos a preparar tu regalo."
        : "Recibimos tu pago y ya empezamos a preparar tu pedido.",
      cuerpo,
      automatico: true,
      contacto: contactoDe(c, `Hola! Tengo una consulta por el pedido ${num}.`),
      motivo: "Recibiste este mail porque hiciste una compra en Edén.",
    });
}

// ───────────── Listo para salir ─────────────

const cuidados = () =>
  caja(
    `${rotulo("Cuidados del cuero", COLOR.musgo)}<div style="margin-top:6px;font-family:${SERIF};font-style:italic;font-size:18px;line-height:1.45;color:${COLOR.tinta};">Guardala lejos del sol directo y la humedad. Con el uso, el cuero va tomando su propio carácter.</div>`,
    "#F1E7DA",
  );

/** Se marcó en el panel que el pedido quedó preparado y empaquetado, antes de despacharlo. */
export function mailPedidoListo(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Tu pedido ${num} está listo para salir · Edén`;
  const sigue = caja(
    `${rotulo("Qué sigue")}
     <div style="margin-top:8px;font-family:${SANS};font-size:15px;line-height:1.6;color:${COLOR.tinta};">
       <b style="color:${COLOR.raiz};">1.</b> Te escribimos por WhatsApp para coordinar el día y el horario de entrega.<br>
       <b style="color:${COLOR.raiz};">2.</b> Te lo llevamos por moto a tu dirección.<br>
       <b style="color:${COLOR.raiz};">3.</b> Cuando llegue, te avisamos también por acá.
     </div>
     ${p.direccion_envio ? `<div style="margin-top:14px;">${dato("Lo mandamos a", escapar(p.direccion_envio))}<div style="font-family:${SANS};font-size:13px;line-height:1.5;color:${COLOR.suave};">Si algo cambió, escribinos antes de que salga.</div></div>` : ""}`,
  );
  const cuerpo = [sigue, espacio(24), boton(linkSeguimiento(p.token), "Seguir mi pedido"), espacio(28), regalo(p), resumen(p, false), espacio(8)].join("");

  return armar(t, { nombre, pedido: num }, {
    asunto,
    preheader: "Lo terminamos de preparar a mano y ya está empaquetado para salir.",
    ceja: "Pedido listo",
    cejaDerecha: num,
    titulo: `Tu pedido está listo, ${nombre}.`,
    bajada: p.es_regalo
      ? "Terminamos de preparar tu regalo a mano y ya está empaquetado para salir."
      : "Lo terminamos de preparar a mano y ya está empaquetado para salir.",
    cuerpo,
    automatico: true,
    contacto: contactoDe(c, `Hola! Tengo una consulta por el envío del pedido ${num}.`),
    motivo: "Recibiste este mail porque hiciste una compra en Edén.",
  });
}

// ───────────── En camino ─────────────

export function mailEnCamino(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Tu pedido ${num} está en camino · Edén`;
  const linkViaje = linkDeSeguimiento(p.envio?.seguimiento);
  const envio = caja(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="padding-bottom:14px;">${rotulo(`Pedido ${num}`, COLOR.suave)}</td>
        <td align="right" style="padding-bottom:14px;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${COLOR.hierba};color:${COLOR.nota};font-family:${SANS};font-size:10px;letter-spacing:2px;text-transform:uppercase;">En tránsito</span></td>
      </tr>
    </table>
    ${dato("Envío", p.envio?.empresa === "En mano" ? "En mano" : "Por moto")}
    ${dato(
      "Seguimiento",
      linkViaje
        ? `<a href="${escapar(linkViaje)}" target="_blank" style="color:${COLOR.raiz};">Seguí el viaje en vivo</a>`
        : p.envio?.seguimiento
          ? `<span style="font-family:${MONO};font-size:18px;letter-spacing:2px;color:${COLOR.raiz};">${escapar(p.envio.seguimiento)}</span>`
          : "Coordinamos la entrega con vos por WhatsApp.",
    )}
    ${p.direccion_envio ? dato("Dirección de entrega", escapar(p.direccion_envio)) : ""}`,
  );
  const cuerpo = [envio, espacio(24), boton(linkSeguimiento(p.token), "Seguir mi pedido"), espacio(28), resumen(p, false), espacio(24), cuidados(), espacio(8)].join("");

  return armar(t, { nombre, pedido: num }, {
      asunto,
      preheader: linkViaje
        ? "Salió por moto. Podés seguir el viaje en vivo."
        : p.envio?.seguimiento
          ? `Salió por moto. Seguimiento: ${p.envio.seguimiento}`
          : "Tu pedido ya salió por moto hacia vos.",
      ceja: "Pedido despachado",
      cejaDerecha: num,
      titulo: `Tu pedido está en camino, ${nombre}.`,
      bajada: "Lo preparamos a mano y ya salió por moto hacia vos. La entrega la coordinamos por WhatsApp.",
      cuerpo,
      automatico: true,
      contacto: contactoDe(c, `Hola! Tengo una consulta por el envío del pedido ${num}.`),
      motivo: "Recibiste este mail porque hiciste una compra en Edén.",
    });
}

// ───────────── Entregado ─────────────

/** El pedido se marcó entregado (en el panel o, más adelante, con el aviso de Uber, Andreani o Correo Argentino). */
export function mailEntregado(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Tu pedido ${num} llegó · Edén`;
  const wa = linkWhatsApp(c.whatsapp, `Hola! Tengo un problema con la entrega del pedido ${num}.`);
  // Pedido de reseña (va al final, después de los cuidados): lleva a la página privada del pedido.
  const pideResena = `${espacio(24)}${caja(
    `${rotulo("Tu opinión", COLOR.musgo)}<div style="margin-top:6px;font-family:${SERIF};font-style:italic;font-size:18px;line-height:1.45;color:${COLOR.tinta};">¿Nos contás qué te pareció? Son dos líneas y, si querés, una foto. Nos ayuda mucho a que más personas conozcan Edén.</div>
    <div style="margin-top:14px;font-family:${SANS};font-size:15px;"><a href="${escapar(`${linkSeguimiento(p.token)}/resena`)}" target="_blank" style="color:${COLOR.musgo};font-weight:bold;">Dejar mi reseña &rarr;</a></div>`,
  )}`;
  const llego = caja(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="padding-bottom:14px;">${rotulo(`Pedido ${num}`, COLOR.suave)}</td>
        <td align="right" style="padding-bottom:14px;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${COLOR.hierba};color:${COLOR.nota};font-family:${SANS};font-size:10px;letter-spacing:2px;text-transform:uppercase;">Entregado</span></td>
      </tr>
    </table>
    ${dato("Envío", p.envio?.empresa === "En mano" ? "En mano" : "Por moto")}
    ${p.direccion_envio ? dato("Dirección de entrega", escapar(p.direccion_envio)) : ""}
    <div style="font-family:${SANS};font-size:14px;line-height:1.6;color:${COLOR.tinta};"><b style="color:${COLOR.raiz};">¿No te llegó o algo no está bien?</b> ${
      wa ? `<a href="${escapar(wa)}" target="_blank" style="color:${COLOR.raiz};">Escribinos por WhatsApp</a>` : "Escribinos"
    } y lo resolvemos.</div>`,
  );
  const cuerpo = [llego, espacio(24), boton(linkSeguimiento(p.token), "Ver mi pedido"), espacio(28), resumen(p, false), espacio(24), cuidados(), espacio(8)].join("");

  return armar(t, { nombre, pedido: num }, {
    asunto,
    preheader: "Tu pedido ya fue entregado. Gracias por elegir Edén.",
    ceja: "Pedido entregado",
    cejaDerecha: num,
    titulo: `¡Llegó tu pedido, ${nombre}!`,
    bajada: p.es_regalo ? "Tu regalo ya llegó a destino. Gracias por elegir Edén." : "Ya está en tus manos. Gracias por elegir Edén, esperamos que lo disfrutes.",
    cuerpo: cuerpo + pideResena,
    automatico: true,
    contacto: contactoDe(c, `Hola! Tengo una consulta por el pedido ${num}.`),
    motivo: "Recibiste este mail porque hiciste una compra en Edén.",
  });
}

// ───────────── Lista de espera ─────────────

export type ListaEsperaMail = { nombre: string | null; producto: string; tipo: string; precio: number };

export function mailListaEspera(d: ListaEsperaMail, c: ContactoMail, t?: TextosMail): Mail {
  const asunto = `Volvió ${d.producto} · Edén`;
  const ancla = d.tipo === "journal" ? "#journals" : d.tipo === "biblia" ? "#biblias" : "#tienda";
  const cuerpo = [
    caja(
      `<div style="text-align:center;">
        ${rotulo("De nuevo en la tienda")}
        <div style="margin:10px 0 6px;font-family:${SERIF};font-size:30px;line-height:1.15;color:${COLOR.raiz};">${escapar(d.producto)}</div>
        ${d.precio > 0 ? `<div style="font-family:${MONO};font-size:16px;color:${COLOR.tinta};">${escapar(ars(d.precio))}</div>` : ""}
      </div>`,
    ),
    espacio(20),
    parrafo("Son pocas unidades y cada una está hecha a mano, así que si la estabas esperando, este es el momento.", "text-align:center;"),
    espacio(8),
    boton(`${sitio()}/${ancla}`, "Ir a la tienda"),
    espacio(16),
  ].join("");

  return armar(t, { nombre: d.nombre ? primerNombre(d.nombre) : "", producto: d.producto }, {
      asunto,
      preheader: `${d.producto} ya está disponible otra vez.`,
      ceja: "Te avisamos",
      titulo: d.nombre ? `Volvió, ${primerNombre(d.nombre)}.` : `Volvió ${d.producto}.`,
      bajada: "Nos pediste que te avisáramos cuando hubiera de nuevo. Ya hay.",
      cuerpo,
      automatico: true,
      contacto: contactoDe(c, `Hola! Quería consultar por ${d.producto}.`),
      motivo: "Recibiste este mail porque te anotaste para que te avisemos cuando volviera. Es un aviso por única vez.",
    });
}

// ───────────── Datos de ejemplo para la vista previa ─────────────

/** Código del pedido de ejemplo: el link de reseña de los mails de prueba abre una vista de prueba que no guarda nada. */
export const TOKEN_EJEMPLO = "00000000-0000-0000-0000-000000000000";

export const PEDIDO_EJEMPLO: PedidoMail = {
  numero: 12,
  nombre: "Lucía Gómez",
  token: TOKEN_EJEMPLO,
  medio_pago: "transferencia",
  items: [
    { nombre: "Biblia Origen", cantidad: 1, precio: 75000, pack: null, foto: "/img/09d80b665785.jpg" },
    { nombre: "Journal Anaj", cantidad: 1, precio: 65000, pack: null, foto: "/img/18f26174eee5.jpg" },
  ],
  subtotal: 140000,
  descuento_set: 20000,
  descuento: 0,
  cupon: null,
  envio_cobrado: 9500,
  envio_gratis: false,
  total: 129500,
  es_regalo: true,
  regalo_para: "Sofi",
  vence_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
  direccion_envio: "Av. Coronel Díaz 2145, 4° B, CABA",
  envio: { empresa: "Moto", seguimiento: null },
};

/** Arma una plantilla con datos de ejemplo (para ver cómo queda sin necesitar pedidos reales). */
// ───────────── Venció la reserva ─────────────

export function mailReservaVencida(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const asunto = `Venció la reserva de tu pedido ${num} · Edén`;
  const cuerpo = [
    parrafo(`Pasaron ${c.horas} horas sin que nos llegue el comprobante, así que cancelamos el pedido y volvimos a poner las piezas a disposición.`),
    parrafo("<b>Si ya hiciste la transferencia,</b> respondé este mail con el comprobante y lo resolvemos enseguida."),
    espacio(8),
    boton(`${sitio()}/#tienda`, "Volver a la tienda"),
    espacio(16),
  ].join("");
  return armar(t, { nombre, pedido: num }, {
    asunto,
    preheader: "Cancelamos el pedido porque no nos llegó el comprobante. Si ya transferiste, respondé este mail.",
    ceja: "Reserva vencida",
    cejaDerecha: num,
    titulo: `Venció tu reserva, ${nombre}.`,
    bajada: "Si todavía la querés, podés volver a pedirla cuando quieras.",
    cuerpo,
    contacto: contactoDe(c, `Hola! Tengo una consulta por el pedido ${num}.`),
    motivo: "Recibiste este mail porque hiciste un pedido en Edén.",
  });
}

// ───────────── Recordatorio: pedido reservado sin pagar ─────────────

/**
 * Pedido web reservado que todavía no se pagó (transferencia a mitad de plazo, o tarjeta que quedó sin completar).
 * Recuerda cuánto falta, el alias si es transferencia y el link para terminar el pago en la página del pedido.
 */
export function mailRecordatorioPago(p: PedidoMail, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(p.nombre);
  const num = numeroPedido(p.numero);
  const transferencia = p.medio_pago === "transferencia";
  const asunto = `Tu pedido ${num} sigue reservado · Edén`;
  const vence = p.vence_at ? ` hasta el ${fechaHora(p.vence_at)}` : "";
  const waAyuda = linkWhatsApp(c.whatsapp, `Hola! Quiero terminar el pago del pedido ${num}.`);

  const caja1 = transferencia
    ? caja(
        `${rotulo("Para confirmarlo, transferí")}
     <div style="margin:8px 0 16px;font-family:${SERIF};font-size:38px;line-height:1;color:${COLOR.raiz};">${escapar(ars(p.total))}</div>
     ${
       c.alias
         ? dato("Alias", `<span style="font-family:${MONO};font-size:17px;letter-spacing:1px;color:${COLOR.raiz};">${escapar(c.alias)}</span>`)
         : dato("Alias", "Escribinos y te pasamos los datos para transferir.")
     }
     ${dato("Después", "Mandanos el comprobante respondiendo este mail o por WhatsApp.")}`,
      )
    : parrafo(
        `Si la tarjeta no pasó o se cortó el pago, podés intentarlo de nuevo desde tu pedido. ${
          waAyuda ? `Si preferís pagar de otra forma, <a href="${escapar(waAyuda)}" target="_blank" style="color:${COLOR.raiz};">escribinos por WhatsApp</a>.` : "Si preferís pagar de otra forma, respondé este mail."
        }`,
      );

  const cuerpo = [caja1, espacio(24), boton(linkSeguimiento(p.token), transferencia ? "Ver mi pedido" : "Terminar el pago"), espacio(28), resumen(p), espacio(8)].join("");

  return armar(t, { nombre, pedido: num }, {
    asunto,
    preheader: `Te guardamos las piezas${vence}. Terminá el pago para que empecemos a prepararlo.`,
    ceja: "Pedido reservado",
    cejaDerecha: num,
    titulo: `${nombre}, tu pedido te espera.`,
    bajada: `Te guardamos las piezas${vence}. Después se liberan para otra persona.`,
    cuerpo,
    contacto: contactoDe(c, `Hola! Tengo una consulta por el pedido ${num}.`),
    motivo: "Recibiste este mail porque hiciste un pedido en Edén.",
  });
}

/** Botón de arrepentimiento: el código por escrito, para quien compró con ese mail. */
export function mailArrepentimiento(d: { nombre: string; codigo: string; pedido: string | null }, c: ContactoMail, t?: TextosMail): Mail {
  const nombre = primerNombre(d.nombre);
  const cuerpo = [
    caja(dato("Tu código", `<span style="font-family:${MONO};font-size:20px;">${escapar(d.codigo)}</span>`) + (d.pedido ? dato("Pedido", escapar(d.pedido)) : "")),
    espacio(16),
    // Con las condiciones escritas: este mail sale siempre igual, sin mirar si la pieza ya salió ni cuándo llegó.
    parrafo(
      "Te vamos a escribir para coordinar. Si la pieza todavía no salió, cancelamos el envío y te devolvemos lo que pagaste. Si ya la tenés, son 10 días corridos desde que la recibiste: vuelve sin usar, el envío lo pagamos nosotras y, cuando llega, te devolvemos todo por el mismo medio.",
    ),
    espacio(8),
  ].join("");
  return armar(t, { nombre, codigo: d.codigo }, {
    asunto: `Recibimos tu arrepentimiento · ${d.codigo}`,
    preheader: `Tu código es ${d.codigo}. Te escribimos para coordinar.`,
    ceja: "Botón de arrepentimiento",
    titulo: `Lo recibimos, ${nombre}.`,
    bajada: "Guardá este código por cualquier consulta.",
    cuerpo,
    contacto: contactoDe(c, `Hola! Les escribo por mi arrepentimiento ${d.codigo}.`),
    motivo: "Recibiste este mail porque se usó el botón de arrepentimiento de casaeden.com.ar con tu dirección.",
  });
}

// ───────────── Cartas del jardín ─────────────

/** Datos de una carta para el mail. `foto_path` y `epigrafe` salen de Back office → Cartas (si no hay, la foto de la Carta I). */
export type DatosCarta = {
  asunto: string;
  titulo: string;
  cuerpo: string;
  numero?: number | null;
  mes?: string | null;
  foto_path?: string | null;
  epigrafe?: string | null;
};

/**
 * El texto de la carta como en la web (propuesta de Mich): máquina de escribir centrada, la primera letra grande en
 * dorado, las frases resaltadas a mano en verde y los versículos en una notita de papel, apenas girada.
 * Se escribe igual que siempre en el back office (ver src/lib/carta-formato.ts).
 */
function textoCarta(cuerpo: string) {
  const link = `color:${COLOR.tinta};`;
  let primero = true;
  let notas = 0;
  const bloque = (b: Bloque) => {
    if (b.tipo === "resalte")
      return `<p style="margin:26px 0;font-family:${MANO};font-size:28px;line-height:1.2;color:${COLOR.musgo};text-align:center;">${textoHtml(b.texto, link)}</p>`;
    if (b.tipo === "verso") {
      const giro = notas++ % 2 ? "-1.5deg" : "1.5deg";
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:28px auto;width:260px;max-width:80%;transform:rotate(${giro});"><tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;padding:20px 22px 22px;text-align:left;box-shadow:0 1px 0 rgba(44,34,28,.06),0 18px 28px -18px rgba(44,34,28,.45);">
  <div style="font-family:${SANS};font-size:13px;line-height:1.7;color:#3b322c;">${textoHtml(b.texto, link)}</div>
  ${b.cita ? `<div style="margin-top:12px;font-family:${SANS};font-size:13px;line-height:1.7;color:#3b322c;">${escapar(b.cita)}</div>` : ""}
</td></tr></table>`;
    }
    let html = textoHtml(b.texto, link);
    if (primero) {
      primero = false;
      // Letra capital dorada de dos renglones (como ::first-letter de la carta de la web). Si empieza con un link, va sin capital.
      if (!html.startsWith("<") && !html.startsWith("&")) html = `<span style="float:left;font-family:${SERIF};font-size:64px;line-height:52px;font-weight:300;color:#B28F3C;padding:4px 8px 0 0;">${html.charAt(0)}</span>${html.slice(1)}`;
    }
    return `<p style="margin:0 0 18px;font-family:${SANS};font-size:14px;line-height:1.75;color:#3b2f28;text-align:center;">${html}</p>`;
  };
  // Entre una parte y otra, una rayita dorada (como el adorno de la web).
  const separador = `<div style="width:64px;height:1px;background:#C9AE6E;margin:30px auto;line-height:1px;font-size:1px;">&nbsp;</div>`;
  return leerCarta(cuerpo)
    .map((parte) => parte.map(bloque).join(""))
    .join(separador);
}

/**
 * Carta del jardín completa por mail, igual a la carta abierta en la web (propuesta de Mich): «Carta I» y el mes arriba,
 * el título a mano, la foto con su epígrafe, el texto y la firma «De regreso al jardín. Al lugar de origen.».
 * `baja`: en los envíos a todos lo completa Resend; a quien se suscribe durante el mes, nuestro link firmado.
 */
export function mailCarta(d: DatosCarta, baja: string = BAJA_RESEND): Mail {
  const titulo = tituloPlano(d.titulo);
  const f = fotoDeCarta(d);
  const html = marco({
    asunto: d.asunto,
    preheader: primeraLinea(d.cuerpo),
    ceja: d.numero ? `Carta ${romano(d.numero)}` : "Cartas del jardín",
    cejaDerecha: d.mes ? nombreMes(d.mes) : undefined,
    titulo,
    foto: { src: f.src, epigrafe: f.epigrafe, ancho: 260 },
    cuerpo: textoCarta(d.cuerpo),
    contacto: { email: "", whatsapp: "", whatsappHref: null },
    baja,
    firma: "carta",
    motivo: "Recibís esta carta porque te suscribiste en casaeden.com.ar.",
  });
  return { asunto: d.asunto, html, titulo, bajada: "" };
}

export function vistaPrevia(plantilla: Plantilla, c: ContactoMail, t?: TextosMail): Mail {
  const p = PEDIDO_EJEMPLO;
  switch (plantilla) {
    case "pedido_recibido":
      return mailPedidoRecibido({ ...p, es_regalo: false }, c, t);
    case "cupon_efectivo":
      return mailCuponEfectivo({ ...p, es_regalo: false, medio_pago: "mercadopago" }, { medio: "Rapipago", vence: p.vence_at ?? "" }, c, t);
    case "pago_confirmado":
      return mailPagoConfirmado(p, c, t);
    case "pedido_listo":
      return mailPedidoListo({ ...p, es_regalo: false }, c, t);
    case "en_camino":
      return mailEnCamino({ ...p, es_regalo: false }, c, t);
    case "entregado":
      return mailEntregado({ ...p, es_regalo: false }, c, t);
    case "lista_espera":
      return mailListaEspera({ nombre: "Lucía", producto: "Biblia Origen", tipo: "biblia", precio: 75000 }, c, t);
    case "reserva_vencida":
      return mailReservaVencida(p, c, t);
    case "recordatorio_pago":
      return mailRecordatorioPago({ ...p, es_regalo: false, medio_pago: "transferencia" }, c, t);
    case "arrepentimiento":
      return mailArrepentimiento({ nombre: p.nombre, codigo: "ARR-7K2M9Q", pedido: numeroPedido(p.numero) }, c, t);
  }
}
