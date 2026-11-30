"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copia un dato con un toque (alias, monto, número de seguimiento). Avisa "Copiado" para lectores de pantalla.
 * Si el navegador no deja usar el portapapeles, prueba el método viejo y, si tampoco, pide copiarlo a mano.
 */
export function Copiar({ valor, que }: { valor: string; que: string }) {
  const [estado, setEstado] = useState<"listo" | "copiado" | "fallo">("listo");
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (espera.current) clearTimeout(espera.current);
  }, []);

  async function copiar() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(valor);
      ok = true;
    } catch {
      try {
        const t = document.createElement("textarea");
        t.value = valor;
        t.setAttribute("readonly", "");
        t.style.position = "fixed";
        t.style.opacity = "0";
        document.body.appendChild(t);
        t.select();
        ok = document.execCommand("copy");
        t.remove();
      } catch {}
    }
    setEstado(ok ? "copiado" : "fallo");
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => setEstado("listo"), 2500);
  }

  return (
    <>
      <button
        type="button"
        onClick={copiar}
        aria-label={`Copiar ${que}`}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-tinta/40 px-4 font-maquina text-[0.72rem] uppercase not-italic tracking-[0.12em] text-tinta transition-colors hover:border-tinta hover:bg-tinta hover:text-papel"
      >
        {estado === "copiado" ? (
          <>
            <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
            Copiado
          </>
        ) : estado === "fallo" ? (
          "Copialo a mano"
        ) : (
          "Copiar"
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {estado === "copiado" ? `${que} copiado` : estado === "fallo" ? `No se pudo copiar. Mantené apretado el ${que} para copiarlo.` : ""}
      </span>
    </>
  );
}
