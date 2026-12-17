// Carga Google Analytics 4 y el píxel de Meta solo si sus identificadores están en las variables de entorno de Vercel
// (GA_MEDICION_ID = "G-XXXXXXX" y META_PIXEL_ID = solo números). Sin ellos, este archivo no carga nada.
// La web (public/index.html) y las páginas de la tienda llaman a window.edenMedir(evento, datos); lo que se llamó
// antes de que este archivo cargue queda en la cola window._edenM y se manda acá.
// «whatsapp» es el clic en «Consultar por WhatsApp» de un producto: contacto_whatsapp en GA4 y Contact en Meta.
// «suscripcion» es quien se anota a las Cartas del jardín (generate_lead / Lead) y «lista_espera», quien pide aviso de un
// producto agotado (lista_de_espera / ListaEspera). La compra también la manda el servidor: src/lib/medicion-servidor.ts.

const GA = /^G-[A-Z0-9]{4,16}$/;

// Origen de la visita para medir de dónde vienen las ventas, en la portada y en las páginas de la tienda: links con
// ?utm_source=…, anuncios (gclid/fbclid) y el sitio que mandó a la persona (Google, Instagram, ChatGPT, Perplexity…).
// «eden-origen» completa solo la pregunta «¿Cómo nos conociste?» del checkout; «eden-visita» es la última visita que vino
// de algún lado y el checkout la guarda con el pedido (pedidos.medicion). Nada personal. Corre aunque no haya GA ni píxel.
const VISITA = String.raw`try{
  var q=new URLSearchParams(location.search),src=(q.get("utm_source")||"").toLowerCase(),med=(q.get("utm_medium")||"").toLowerCase(),sitio="";
  try{var r=document.referrer?new URL(document.referrer).hostname.replace(/^www\./,""):"";if(r&&r!==location.hostname.replace(/^www\./,""))sitio=r;}catch(_){}
  var ambos=src+" "+sitio,ia=/chatgpt|openai|perplexity|gemini\.google|copilot|claude\.ai/.test(ambos);
  var origen=/paid|cpc|ads|anuncio/.test(med)||q.get("gclid")?"anuncio"
    :["instagram","ig","facebook","fb"].indexOf(src)>=0||/instagram\.com|facebook\.com/.test(sitio)?"instagram"
    :src==="tiktok"||/tiktok\.com/.test(sitio)?"tiktok"
    :!ia&&(src==="google"||/(^|\.)google\./.test(sitio)||/(^|\.)bing\.com$/.test(sitio))?"google":"";
  if(origen)localStorage.setItem("eden-origen",origen);
  if(src||sitio||q.get("gclid")||q.get("fbclid")){
    localStorage.setItem("eden-visita",JSON.stringify({fuente:src||sitio||(q.get("gclid")?"google":"facebook"),medio:med||(sitio?"referral":""),
      campana:q.get("utm_campaign")||"",gclid:q.get("gclid")||"",fbclid:q.get("fbclid")||"",sitio:sitio,
      entrada:(location.pathname+location.hash).slice(0,200),fecha:new Date().toISOString()}));
  }
}catch(_){}`;
const PIXEL = /^\d{6,20}$/;

function script(ga: string, pixel: string) {
  return `(function(){
${VISITA}
var w=window,d=document,GA=${JSON.stringify(ga)},PX=${JSON.stringify(pixel)};
function cargar(src){var s=d.createElement("script");s.async=true;s.src=src;d.head.appendChild(s);}
if(GA){w.dataLayer=w.dataLayer||[];w.gtag=w.gtag||function(){w.dataLayer.push(arguments);};w.gtag("js",new Date());w.gtag("config",GA);cargar("https://www.googletagmanager.com/gtag/js?id="+GA);}
if(PX&&!w.fbq){var f=w.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};if(!w._fbq)w._fbq=f;f.push=f;f.loaded=true;f.version="2.0";f.queue=[];cargar("https://connect.facebook.net/en_US/fbevents.js");w.fbq("init",PX);w.fbq("track","PageView");}
var EVENTOS={ver:["view_item","ViewContent"],agregar:["add_to_cart","AddToCart"],checkout:["begin_checkout","InitiateCheckout"],compra:["purchase","Purchase"],reservado:["pedido_reservado","PedidoReservado",1],whatsapp:["contacto_whatsapp","Contact"],suscripcion:["generate_lead","Lead"],lista_espera:["lista_de_espera","ListaEspera",1]};
function medir(ev,datos){
  var e=EVENTOS[ev];if(!e)return;datos=datos||{};
  var items=datos.items||[],valor=Number(datos.valor)||0,cant=0;
  for(var i=0;i<items.length;i++)cant+=Number(items[i].cantidad)||1;
  try{if(GA&&w.gtag){var p={currency:"ARS",value:valor,items:items.map(function(x){return{item_id:String(x.id),item_name:String(x.nombre||x.id),price:Number(x.precio)||0,quantity:Number(x.cantidad)||1};})};if(datos.pedido)p.transaction_id=String(datos.pedido);w.gtag("event",e[0],p);}}catch(_){}
  try{if(PX&&w.fbq){var m={currency:"ARS",value:valor,content_type:"product",content_ids:items.map(function(x){return String(x.id);}),num_items:cant};var o=datos.pedido?{eventID:ev+"-"+datos.pedido}:undefined;w.fbq(e[2]?"trackCustom":"track",e[1],m,o);}}catch(_){}
}
var cola=w._edenM||[];w.edenMedir=medir;w._edenM=[];
for(var j=0;j<cola.length;j++)medir.apply(null,cola[j]);
})();`;
}

export function GET() {
  const ga = (process.env.GA_MEDICION_ID ?? "").trim().toUpperCase();
  const pixel = (process.env.META_PIXEL_ID ?? "").trim();
  const cuerpo = script(GA.test(ga) ? ga : "", PIXEL.test(pixel) ? pixel : "");
  return new Response(cuerpo, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600",
    },
  });
}
