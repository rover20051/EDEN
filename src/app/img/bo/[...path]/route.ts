import sharp from "sharp";

/**
 * Fotos del back office servidas desde la memoria de Vercel (y no directo desde Supabase).
 * Cada foto se baja de Supabase una sola vez por región, se guarda más liviana y queda en la memoria de Vercel un año:
 * las rutas nunca se reusan (cada subida lleva la hora en el nombre), así que no hace falta invalidar nada.
 */
// Tope de 2000 px y calidad alta: a la vista queda igual a la original (también en la foto ampliada), pero pesa la mitad o menos.
const ANCHO = 2000;
const CALIDAD = 86;
const UN_ANIO = 31536000;
// La dirección del almacenamiento es pública (la portada ya la usa); queda de respaldo para las vistas previas sin variables.
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fcosmcixumhqhbnsukva.supabase.co";
const RUTA_VALIDA = /^[a-z0-9][a-z0-9/_.-]*\.(jpe?g|png|webp)$/i;

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const ruta = path.join("/");
  if (!RUTA_VALIDA.test(ruta) || ruta.includes("..") || ruta.includes("//")) return new Response("No existe", { status: 404 });

  const origen = await fetch(`${SUPABASE}/storage/v1/object/public/productos/${ruta}`, { cache: "no-store" });
  if (!origen.ok) return new Response("No existe", { status: origen.status === 404 || origen.status === 400 ? 404 : 502, headers: { "Cache-Control": "public, s-maxage=60" } });
  const original = Buffer.from(await origen.arrayBuffer());

  let cuerpo: Buffer = original;
  let tipo = origen.headers.get("content-type") ?? "image/jpeg";
  try {
    const foto = sharp(original, { failOn: "none" }).rotate().resize({ width: ANCHO, withoutEnlargement: true });
    const meta = await sharp(original).metadata();
    // Las que tienen transparencia (png) siguen siendo png; el resto pasa a jpg liviano
    const achicada = meta.hasAlpha ? await foto.png({ compressionLevel: 9, palette: true }).toBuffer() : await foto.jpeg({ quality: CALIDAD, mozjpeg: true }).toBuffer();
    if (achicada.length < original.length) {
      cuerpo = achicada;
      tipo = meta.hasAlpha ? "image/png" : "image/jpeg";
    }
  } catch {
    // Si no se puede achicar, va la original tal cual
  }

  return new Response(new Uint8Array(cuerpo), {
    headers: {
      "Content-Type": tipo,
      "Cache-Control": `public, max-age=${UN_ANIO}, s-maxage=${UN_ANIO}, immutable`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
