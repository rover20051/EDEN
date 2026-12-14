"use client";

import { medir } from "./medir";

/**
 * Botón «Consultar por WhatsApp» de las páginas de la colección. El link lo arma el servidor con el número de
 * Ajustes → «WhatsApp de Edén» y un mensaje que nombra el producto; acá solo se avisa del clic a la medición.
 */
export function ConsultarWhatsApp({ href, producto, className }: { href: string; producto: { id: string; nombre: string; precio: number }; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={className} onClick={() => medir("whatsapp", { valor: producto.precio, items: [{ ...producto, cantidad: 1 }] })}>
      Consultar por WhatsApp
    </a>
  );
}
