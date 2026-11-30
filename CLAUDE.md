@AGENTS.md

# EDEN · reglas para trabajar en este repo

Tienda online de EDEN (casaeden.com.ar): Biblias y Journals. Next.js + Supabase, publicada en Vercel.
Cada push a `main` sale publicado en la web real al instante y la tienda cobra de verdad. Por eso:

## Reglas que no se rompen

1. **Nunca trabajes, commitees ni pushees en `main`.** Mich trabaja siempre en la rama `mich`. Si estás en otra rama, pasate a `mich` antes de tocar nada (`git switch mich`; si no existe localmente, `git switch -c mich --track origin/mich`).
2. **Al empezar cada sesión, traé lo último:** `git fetch origin && git switch mich && git merge origin/main`. Si hay conflictos, no los resuelvas a ciegas: explicale a Mich qué choca y frená.
3. **Solo cambios de diseño y textos.** Colores, tipografías, tamaños, espacios, orden de los elementos, textos visibles, fotos.
4. **No toques nunca:**
   - `src/app/api/` (pagos, avisos de Nave y Mercado Pago, formularios).
   - `src/lib/` (conexión a la base, pagos, mails, seguridad).
   - `supabase/` (base de datos).
   - `src/components/pago-tarjeta/` salvo `pago-tarjeta.tsx` (el formulario de la tarjeta lo dibujan Nave y Mercado Pago; no se toca).
   - `src/proxy.ts`, `next.config.ts`, `vercel.json`, `package.json`, `package-lock.json`.
   - Archivos `acciones.ts` / `actions.ts` o cualquier archivo con `"use server"`.
   - Archivos `.env*`, claves, tokens o credenciales. Nunca escribas una clave en el código ni en un commit.
5. **Dentro de los `.tsx` que sí se pueden tocar**, cambiá solo lo visual (JSX, clases de Tailwind, textos). No cambies consultas a la base, validaciones, cálculos de precios o totales, ni la lógica de pago.
6. Si lo que pide Mich necesita tocar algo de la lista prohibida o cambiar cómo funciona algo (no solo cómo se ve), **no lo hagas**: decile «Esto lo tiene que hacer Fede» y anotá el pedido en `PEDIDOS-PARA-FEDE.md` (en la raíz del repo, crealo si no existe) con fecha y una descripción clara.

## Dónde está cada cosa

| Pantalla | Archivo |
|---|---|
| Portada / landing (todo lo que se ve en casaeden.com.ar) | `public/index.html` |
| Fotos y video de la portada | `public/img/` |
| Checkout (datos, envío, resumen del pedido) | `src/app/(tienda)/checkout/checkout.tsx` |
| Pago con tarjeta (solo el marco que lo rodea) | `src/components/pago-tarjeta/pago-tarjeta.tsx` |
| Página del pedido (después de comprar) | `src/app/(tienda)/pedido/[token]/page.tsx` |
| Diseño general de la tienda (letras, fondo) | `src/app/(tienda)/layout.tsx` y `src/app/globals.css` |
| Back office (casaeden.com.ar/admin) | `src/app/admin/` — una carpeta por sección |

Notas:
- `public/index.html` es un archivo grande con HTML, CSS y JavaScript juntos. Cambiá solo lo necesario y no reescribas bloques enteros. La parte de la tienda (carrito, colores, precios, «Armá tu set») está conectada al back office: no cambies los `id`, `data-*` ni las funciones de JavaScript; sí podés cambiar estilos y textos.
- Muchas cosas no necesitan código: productos, fotos de productos, precios, colores, etiquetas, sets, cupones y textos de los mails se cambian desde el back office.

## Antes de subir

1. Corré `npm run build`. Si falla, arreglalo antes de seguir (sin tocar lo prohibido). Si falla por algo que no tocaste, avisale a Mich.
2. Commit con un mensaje en español que diga qué cambió («Checkout: resumen con letra más grande»).
3. `git push origin mich`.
4. Pasale a Mich el link de la vista previa: **https://eden-git-mich-federicos-projects-55bb76e3.vercel.app** (tarda 1 o 2 minutos en actualizarse). En la vista previa no se toman pedidos ni se guardan formularios: es solo para ver.
5. Cuando Mich esté conforme, ella le avisa a Fede. **Fede revisa y publica**; vos no fusionás nada a `main`.
