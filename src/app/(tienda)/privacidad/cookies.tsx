"use client";

import { useSyncExternalStore } from "react";

const CLAVE = "eden-cookies"; // la misma que lee /medicion.js
// El aviso de cookies avisa con este evento cuando la persona elige ahí.
const suscribir = (alCambiar: () => void) => {
  addEventListener(CLAVE, alCambiar);
  return () => removeEventListener(CLAVE, alCambiar);
};
function elegido() {
  try {
    return localStorage.getItem(CLAVE) ?? "";
  } catch {
    return "";
  }
}

/** Apaga o prende la medición de Google y Meta en este navegador. Recarga para que /medicion.js lo aplique y borre sus cookies. */
export function ElegirCookies() {
  const apagadas = useSyncExternalStore(suscribir, elegido, () => "") === "no";
  function cambiar() {
    try {
      localStorage.setItem(CLAVE, apagadas ? "si" : "no");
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
