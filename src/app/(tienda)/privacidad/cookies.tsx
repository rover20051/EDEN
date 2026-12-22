"use client";

import { useSyncExternalStore } from "react";

const CLAVE = "eden-cookies"; // la misma que lee /medicion.js
// Si se cambia en otra pestaña, o se vuelve acá con «atrás», el botón se pone al día solo.
const suscribir = (alCambiar: () => void) => {
  addEventListener("storage", alCambiar);
  addEventListener("pageshow", alCambiar);
  return () => {
    removeEventListener("storage", alCambiar);
    removeEventListener("pageshow", alCambiar);
  };
};
function dijoNo() {
  try {
    return localStorage.getItem(CLAVE) === "no";
  } catch {
    return false;
  }
}

/** Apaga o prende la medición de Google y Meta en este navegador. Recarga para que /medicion.js lo aplique y borre sus cookies. */
export function ElegirCookies() {
  const apagadas = useSyncExternalStore(suscribir, dijoNo, () => false);
  function cambiar() {
    try {
      if (apagadas) localStorage.removeItem(CLAVE);
      else localStorage.setItem(CLAVE, "no");
    } catch {}
    location.reload();
  }
  return (
    <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
      <button type="button" onClick={cambiar} className="min-h-12 rounded-full bg-musgo px-7 py-3 text-papel hover:opacity-90">
        {apagadas ? "Volver a permitirlas" : "No usar estas cookies"}
      </button>
      <span className="italic text-tenue">{apagadas ? "En este navegador están apagadas." : "En este navegador están permitidas."}</span>
    </p>
  );
}
