import "server-only";

/**
 * Vista previa para mostrar cambios (una rama de Vercel con VISTA_PREVIA=1): se recorre la tienda entera, pero no se
 * toman pedidos ni se guardan formularios, porque usa la base real. En producción y en la compu no hace nada.
 */
export const esVistaPrevia = () => process.env.VERCEL_ENV === "preview" && process.env.VISTA_PREVIA === "1";
