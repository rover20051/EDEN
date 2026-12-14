// Hojas de los journals: rayadas o lisas. Cada una es un producto propio (con su stock), igual que cada color.
// El nombre la lleva al final ("Journal Anaj · Marrón · Liso") para que se vea en pedidos, mails y etiquetas.

export const HOJAS = { rayado: "Rayado", liso: "Liso" } as const;
export type Hoja = keyof typeof HOJAS;

export const esHoja = (v: unknown): v is Hoja => v === "rayado" || v === "liso";

/** "Journal Anaj" + "Marrón" + "liso" → "Journal Anaj · Marrón · Liso". */
export const nombreVariante = (base: string, color: string | null | undefined, hoja: Hoja | null | undefined) =>
  [base.trim(), color, hoja ? HOJAS[hoja] : null].filter(Boolean).join(" · ");
