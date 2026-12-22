import { pixelMeta } from "@/lib/medicion-meta";

// Carga Google Analytics 4 y el píxel de Meta solo si sus identificadores están en las variables de entorno de Vercel
// (GA_MEDICION_ID = "G-XXXXXXX" y META_PIXEL_ID = solo números). Sin ellos, este archivo no carga nada.
// La web (public/index.html) y las páginas de la tienda llaman a window.edenMedir(evento, datos); lo que se llamó
// antes de que este archivo cargue queda en la cola window._edenM y se manda acá.
// «whatsapp» es el clic en «Consultar por WhatsApp» de un producto: contacto_whatsapp en GA4 y Contact en Meta.
// «suscripcion» es quien se anota a las Cartas del jardín (generate_lead / Lead) y «lista_espera», quien pide aviso de un
// producto agotado (lista_de_espera / ListaEspera). La compra la manda el servidor: src/lib/medicion-servidor.ts (Google) y
// src/lib/medicion-meta.ts (Meta).
//
// El píxel de Meta corre solo en la vidriera (VIDRIERA): nunca en el checkout, en el link privado de un pedido ni en la baja
// de las Cartas, donde la dirección o los campos tienen datos de la persona. Recibe el evento y el monto, no el producto; con
// «autoConfig» apagado no lee los botones ni los datos de la página, y con «disablePushState» no anota cada cambio de vista.
// No hay cartel para aceptar cookies (decisión de Fede, 22/12/2026): Google y Meta se cargan al entrar. Quien no quiere los apaga
// en /privacidad, que borra sus cookies y lo recuerda en ese navegador (localStorage «eden-cookies» = "no").
// Al volver con «atrás» el celular muestra la página como estaba, sin correr esto de nuevo: por eso ahí se relee la elección.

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

function script(ga: string, pixel: string) {
  return `(function(){
${VISITA}
var w=window,d=document,GA=${JSON.stringify(ga)},PX=${JSON.stringify(pixel)};
var VIDRIERA=/^\\/(index\\.html|coleccion(\\/.*)?|preguntas-frecuentes|privacidad)?$/;
function dijoNo(){try{return localStorage.getItem("eden-cookies")==="no";}catch(_){return false;}}
function vidriera(){return VIDRIERA.test(location.pathname);}
function cargar(src){var s=d.createElement("script");s.async=true;s.src=src;d.head.appendChild(s);}
function apagar(){
  if(GA)w["ga-disable-"+GA]=true;
  if(w.fbq){if(w.fbq.callMethod)w.fbq("consent","revoke");else w.fbq.queue.length=0;}
  GA=PX="";
  var host=location.hostname.split(".");
  d.cookie.split("; ").forEach(function(c){
    var n=c.split("=")[0];if(!/^_(ga|fbp$|fbc$)/.test(n))return;
    for(var i=0;i<=host.length;i++)d.cookie=n+"=;path=/;max-age=0"+(i<host.length?";domain="+host.slice(i).join("."):"");
  });
}
w.addEventListener("pageshow",function(e){if(e.persisted&&dijoNo())apagar();});
w.addEventListener("storage",function(e){if(e.key==="eden-cookies"&&dijoNo())apagar();});
if(dijoNo())apagar();
if(GA){w.dataLayer=w.dataLayer||[];w.gtag=w.gtag||function(){w.dataLayer.push(arguments);};w.gtag("js",new Date());w.gtag("config",GA);cargar("https://www.googletagmanager.com/gtag/js?id="+GA);}
if(PX&&vidriera()&&!w.fbq){
  var f=w.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};if(!w._fbq)w._fbq=f;f.push=f;f.loaded=true;f.version="2.0";f.queue=[];
  f.disablePushState=true;w.fbq("set","autoConfig",false,PX);w.fbq("init",PX);w.fbq("track","PageView");cargar("https://connect.facebook.net/en_US/fbevents.js");
}
var EVENTOS={ver:["view_item","ViewContent"],agregar:["add_to_cart","AddToCart"],checkout:["begin_checkout"],compra:["purchase"],reservado:["pedido_reservado"],whatsapp:["contacto_whatsapp","Contact"],suscripcion:["generate_lead","Lead"],lista_espera:["lista_de_espera","ListaEspera",1]};
function medir(ev,datos){
  var e=EVENTOS[ev];if(!e)return;datos=datos||{};
  var items=datos.items||[],valor=Number(datos.valor)||0;
  try{if(GA&&w.gtag){var p={currency:"ARS",value:valor,items:items.map(function(x){return{item_id:String(x.id),item_name:String(x.nombre||x.id),price:Number(x.precio)||0,quantity:Number(x.cantidad)||1};})};if(datos.pedido)p.transaction_id=String(datos.pedido);w.gtag("event",e[0],p);}}catch(_){}
  try{if(PX&&e[1]&&w.fbq&&vidriera())w.fbq(e[2]?"trackCustom":"track",e[1],valor?{currency:"ARS",value:valor}:{});}catch(_){}
}
var cola=w._edenM||[];w.edenMedir=medir;w._edenM=[];
for(var j=0;j<cola.length;j++)medir.apply(null,cola[j]);
})();`;
}

export function GET() {
  const ga = (process.env.GA_MEDICION_ID ?? "").trim().toUpperCase();
  const cuerpo = script(GA.test(ga) ? ga : "", pixelMeta());
  return new Response(cuerpo, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=3600",
    },
  });
}
