# Pedidos de Mich para Fede

Cambios que Mich quiere pero que tocan cómo funciona la tienda (pagos, base, lógica). Los anota su Claude; Fede los hace.

| Fecha | Qué quiere | Dónde |
|---|---|---|
| 2026-12-01 | Regalo desde el carrito: al marcar «Es para regalar» en el carrito, que se abra ahí mismo un campo chiquito «Escribe tu mensaje» para la persona que recibe el regalo, y que ese mensaje llegue al pedido. Después, sacar el bloque «Es para regalar» (con sus campos) de la sección Envío del checkout. Hoy el mensaje se escribe en el checkout, así que hay que pasarlo del carrito al checkout antes de borrar ese bloque. | Carrito en `public/index.html` (#esRegalo) y `src/app/(tienda)/checkout/checkout.tsx` |
| 2026-12-01 | El mensaje del regalo (el cuadrito de 1 o 2 renglones «Escribir mensaje» que se abre al tocar «Es para regalar») tiene que llegar al back office de Edén y al correo hola@casaeden.com.ar junto con el pedido. | Carrito, checkout y mails del pedido |
| 2026-12-04 | Carrito: antes de sacar un producto (botón «Quitar», o «−» cuando queda en 1) que pregunte «¿Estás segura/o de quitar este producto?» con «Sí, quitar» / «No». La idea es que nadie lo borre por error. Que la pregunta tenga el diseño del carrito (no el cartel gris del navegador). | Carrito en `public/index.html` (data-quitar, data-cant) |
| 2026-12-04 | Cartas del jardín por correo: (1) que el mail de cada carta tenga la estética de la carta de la web (fondo crema, sobre rosa como imagen, texto sobre papel, título a mano) y un botón «Abrir tu carta» que lleve a esa carta en la web; (2) una serie automática: mail de bienvenida el día que se suscriben y la Carta I a los 5 días, después las siguientes. Hoy el back office solo manda cada carta a todos a la vez y con el marco de los mails de pedidos. | `src/lib/mails/plantillas.ts` (mailCarta), `src/lib/cartas.ts`, cron |
