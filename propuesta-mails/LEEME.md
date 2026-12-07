# Propuesta: todos los mails con el estilo de la Carta I

Esto es para **Fede** (los mails viven en `src/lib/`, que Mich y Claude no tocan).

- `html.ts` y `plantillas.ts`: versiones nuevas de `src/lib/mails/html.ts` y `src/lib/mails/plantillas.ts`.
  Mismas funciones, parámetros y textos: solo cambia el diseño (foto del jardín de fondo, hoja crema,
  rótulos dorados en máquina de escribir, títulos a mano en verde, notas punteadas, botón verde).
- Nuevo en `ItemMail`: `foto?: string | null` → hay que pasarla en `src/lib/mensajes.ts` (foto principal del producto)
  para que se vea la fotito de cada pieza en «Tu pedido».
- `marco()` ya no muestra la línea del botón de arrepentimiento (pedido de Mich). Revisar la Resolución 424/2020 antes de publicar.
- `1-…html` a `7-…html`: cómo queda cada mail con los datos de ejemplo. `Eden-todos-los-mails-estilo-Carta-I.pdf`: los 7 juntos.
- Gmail no carga letras de Google: ahí Caveat y Courier Prime se ven con letras parecidas. Apple Mail las muestra bien.
- No se corrió `npm run build` con estos archivos dentro del repo: probalo antes de publicar.
- `mailCarta`: la carta por mail es igual a la carta abierta en la web. Nuevos datos opcionales: `numero`, `fecha`, `foto`, `epigrafe`. En el texto: párrafo que empieza con `>` = frase a mano en verde; `+ cita | referencia` = versículo en notita. El cierre usa `/marca/mono.png`.
