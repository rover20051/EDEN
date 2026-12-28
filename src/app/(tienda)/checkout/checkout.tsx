"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { PagoTarjeta } from "@/components/pago-tarjeta/pago-tarjeta";
import type { CatalogoPublico, PackPublico, ProductoPublico } from "@/lib/catalogo";
import { ars, numeroPedido } from "@/lib/format";
import { PROVINCIAS } from "@/lib/provincias";
import { confirmarPedido, cotizarEnvio, validarCupon, type CuponPublico, type DatosCheckout } from "../acciones";
import { cp4, type OpcionEnvio, type ResultadoCotizacion } from "@/lib/envios/empresas";
import { PREFIJO_PACK } from "@/lib/pack";
import { PAISES, PAIS_POR_DEFECTO, formatoWhatsApp, normalizarWhatsApp } from "@/lib/telefono";
import { CAMPOS, OBLIGATORIOS, esObligatorio, type CampoObligatorio } from "./validar";
import { Medir } from "../medir";

type Linea = { slug: string; cantidad: number; foto?: string };

// Foto que trae el carrito (la que se vio en la tienda): solo del mismo sitio o del bucket de fotos de Edén.
const FOTOS_PERMITIDAS = /^(\/img\/[\w.-]+|https:\/\/fcosmcixumhqhbnsukva\.supabase\.co\/storage\/v1\/object\/public\/[\w./%-]+)$/;
const fotoSegura = (f: unknown) => (typeof f === "string" && FOTOS_PERMITIDAS.test(f) ? f : undefined);
type LineaProducto = Linea & { tipo: "producto"; p: ProductoPublico };
type LineaPack = Linea & { tipo: "pack"; k: PackPublico; lista: number; contenido: string };

// El carrito vive en el navegador (lo arma la web). Se lee sin efectos para que no haya parpadeos.
const leerCarrito = () => {
  try {
    return localStorage.getItem("eden-checkout") ?? "[]";
  } catch {
    return "[]";
  }
};
// Datos de contacto y envío de la última compra en este navegador: el formulario vuelve a aparecer completo.
// Nunca se guarda nada de la tarjeta.
const DATOS_GUARDADOS = ["nombre", "email", "whatsapp", "whatsapp_pais", "direccion", "provincia", "ciudad", "codigo_postal"] as const;
type DatosGuardados = Partial<Record<(typeof DATOS_GUARDADOS)[number], string>>;
const leerDatos = () => {
  try {
    return localStorage.getItem("eden-datos") ?? "";
  } catch {
    return "";
  }
};
function guardarDatos(form: FormData, provincia: string) {
  const datos: DatosGuardados = {};
  for (const k of DATOS_GUARDADOS) datos[k] = k === "provincia" ? provincia : String(form.get(k) ?? "").trim();
  try {
    localStorage.setItem("eden-datos", JSON.stringify(datos));
  } catch {}
}
const suscribir = (cb: () => void) => {
  addEventListener("storage", cb);
  return () => removeEventListener("storage", cb);
};
// Pedido recién creado en esta pestaña. Si el celular recarga la página en el paso de pago (por ejemplo, al volver de la
// app del banco), el carrito ya está vacío: así se ofrece el link al pedido en vez de dejar a la persona sin salida.
const PEDIDO_EN_CURSO = "eden-pedido-en-curso";
const leerPedidoEnCurso = () => {
  try {
    return sessionStorage.getItem(PEDIDO_EN_CURSO) ?? "";
  } catch {
    return "";
  }
};

const ORIGENES: [string, string][] = [
  ["instagram", "Instagram"],
  ["recomendacion", "Me lo recomendaron"],
  ["iglesia", "En mi iglesia"],
  ["anuncio", "Un anuncio"],
  ["tiktok", "TikTok"],
  ["google", "Google"],
  ["otro", "Otro"],
];

/**
 * De dónde vino la visita (lo guarda la portada en «eden-visita») y el id de Google Analytics de este navegador
 * (cookies _ga y _ga_XXXX), para que la venta llegue a Analytics con su origen cuando se confirma el pago.
 * Nada personal: ni mail ni nombre.
 */
function medicionDelNavegador(): DatosCheckout["medicion"] {
  const m: Record<string, string> = {};
  try {
    const visita = JSON.parse(localStorage.getItem("eden-visita") ?? "null") as Record<string, unknown> | null;
    if (visita && typeof visita === "object")
      for (const k of ["fuente", "medio", "campana", "gclid", "fbclid", "sitio", "entrada", "fecha"])
        if (typeof visita[k] === "string" && visita[k]) m[k] = String(visita[k]).slice(0, 200);
  } catch {}
  try {
    const cookies = Object.fromEntries(document.cookie.split("; ").map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)]));
    // _ga = GA1.1.<número>.<fecha>: el id del navegador son las dos últimas partes.
    const ga = /^GA\d\.\d\.(\d+\.\d+)$/.exec(cookies._ga ?? "");
    if (ga) m.ga_cliente = ga[1];
    // _ga_<flujo> = GS1.1.<sesión>.… o GS2.1.s<sesión>$…
    const flujo = Object.keys(cookies).find((k) => k.startsWith("_ga_"));
    const ses = flujo ? /^GS\d\.\d\.s?(\d+)/.exec(cookies[flujo]) : null;
    if (ses) m.ga_sesion = ses[1];
  } catch {}
  return Object.keys(m).length ? m : undefined;
}

/** Origen que dejó la web si la visita vino de un link con ?utm_source=… */
function origenGuardado() {
  try {
    return localStorage.getItem("eden-origen") ?? "";
  } catch {
    return "";
  }
}

// Todos los campos miden lo mismo, así las líneas de una misma fila quedan parejas (los select miden distinto si no).
// Letra de más de 16px (el iPhone no hace zoom al tocar) y margen de scroll para que la barra de pagar no tape el campo.
const campoBase =
  "w-full scroll-mt-24 scroll-mb-40 rounded-none border-0 bg-transparent px-0 text-[1.15rem] outline-none placeholder:italic placeholder:text-tenue/70 focus-visible:outline-none!";
const campo = `h-9 ${campoBase}`;
// Caja de cada campo, como en las pasarelas de pago: borde suave y redondeado, verde al escribir, roja si hay error.
const caja =
  "rounded-xl border border-tinta/20 bg-fondo-input px-4 pt-2 pb-1 transition-colors focus-within:border-musgo focus-within:shadow-[0_0_0_1px_var(--musgo)] has-[[aria-invalid=true]]:border-error";
const desplegable = `${campo} cursor-pointer appearance-none bg-[length:12px] bg-[right_2px_center] bg-no-repeat pr-6`;
const FLECHA = {
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8' fill='none' stroke='%234e4540' stroke-width='1.5'%3E%3Cpath d='m1 1.5 5 5 5-5'/%3E%3C/svg%3E")`,
};
/** País elegido para el WhatsApp en el formulario. */
const paisDe = (f: HTMLFormElement) => (f.elements.namedItem("whatsapp_pais") as HTMLSelectElement | null)?.value || PAIS_POR_DEFECTO;
const Etiqueta = ({ children }: { children: React.ReactNode }) => (
  <span className="text-[0.95rem] leading-tight text-tenue">{children}</span>
);

/** Rótulo, campo y su error. Los obligatorios llevan * y los demás dicen "(opcional)". */
function Campo({
  etiqueta,
  error,
  id,
  opcional = false,
  className = "",
  ayuda,
  children,
}: {
  etiqueta: string;
  error?: string;
  id?: string;
  opcional?: boolean;
  className?: string;
  /** Texto chico debajo del campo (se reemplaza por el error si hay uno). */
  ayuda?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex min-w-0 flex-col ${className}`}>
      <span className={`flex flex-col ${caja}`}>
      <Etiqueta>
        {etiqueta}
        {opcional ? " (opcional)" : <span aria-hidden className="text-error"> *</span>}
      </Etiqueta>
      {children}
      </span>
      {error ? (
        <span id={id} className="mt-1.5 text-base italic text-error">
          {error}
        </span>
      ) : (
        ayuda && (
          <span className="mt-1.5 text-[0.95rem] leading-snug text-tenue" aria-live="polite">
            {ayuda}
          </span>
        )
      )}
    </label>
  );
}

/** Dónde está la persona: Carrito → Datos y pago → Listo. */
function Pasos({ volver = true }: { volver?: boolean }) {
  const pasos = ["Carrito", "Datos y pago", "Listo"];
  return (
    <nav aria-label="Pasos de la compra" className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
      {/* La web es HTML estático: link común, no <Link>. */}
      {volver && (
        <a href="/#carrito" className="mr-3 inline-flex min-h-11 items-center italic text-tenue underline underline-offset-4 hover:text-tinta">
          ← Volver al carrito
        </a>
      )}
      <ol className="flex items-center gap-1.5 whitespace-nowrap font-maquina sm:gap-2 text-[0.7rem] uppercase tracking-[0.12em]">
        {pasos.map((p, i) => (
          <li key={p} className="flex items-center gap-1.5 sm:gap-2">
            {i > 0 && <span aria-hidden className="h-px w-3 bg-oro/50 sm:w-5" />}
            <span aria-current={i === 1 ? "step" : undefined} className={i === 1 ? "text-oro" : i === 0 ? "text-musgo" : "text-tenue"}>
              {i === 0 ? "✓ " : `${i + 1}. `}
              {p}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Capitulo({ num, titulo, children }: { num: string; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-label={`${num} ${titulo}`}>
      <h2 className="mb-4 text-[1.9rem] leading-tight font-semibold text-musgo">{titulo}</h2>
      {children}
    </section>
  );
}

/** Envío: undefined = falta el destino (o se está calculando), null = a coordinar, 0 = gratis. */
function textoEnvio(envio: number | null | undefined, calculando = false) {
  if (envio === undefined) return calculando ? "calculando…" : "según tu C. P.";
  if (envio === null) return "a coordinar";
  if (envio === 0) return "Gratis";
  return ars(envio);
}

/** Lo que se cotiza: las líneas del carrito que siguen en el catálogo (las mismas que se mandan al confirmar). */
function itemsParaEnvio(crudo: string, catalogo: CatalogoPublico) {
  try {
    const leido: unknown = JSON.parse(crudo);
    if (!Array.isArray(leido)) return [];
    const productos = new Set(catalogo.productos.map((p) => p.slug));
    const packs = new Set(catalogo.packs.map((k) => PREFIJO_PACK + k.slug));
    return leido
      .filter((l): l is Linea => typeof l?.slug === "string" && Number(l?.cantidad) > 0 && (productos.has(l.slug) || packs.has(l.slug)))
      .map((l) => ({ slug: l.slug, cantidad: Number(l.cantidad) }));
  } catch {
    return [];
  }
}

/** "Correo Argentino · A sucursal"; la tabla general es solo "Envío a domicilio". */
const nombreOpcion = (o: OpcionEnvio) => (o.id === "general" ? "Envío a domicilio" : `${o.empresa} · ${o.servicio}`);
const textoDias = (d: OpcionEnvio["dias"]) =>
  !d ? null : d.min === d.max ? `Llega en ${d.min} ${d.min === 1 ? "día hábil" : "días hábiles"}` : `Llega en ${d.min} a ${d.max} días hábiles`;

type PedidoCreado = { token: string; numero: number; total: number; soloEfectivo: boolean };

export function Checkout({
  catalogo,
  modoTarjeta,
  clavePublica = "",
  entorno = "real",
  efectivoAparte = false,
  clavePublicaEfectivo = "",
  envioPorEmpresas = false,
}: {
  catalogo: CatalogoPublico;
  modoTarjeta: "mercadopago" | "nave" | "prueba" | null;
  /** Llave pública de la pasarela de la tarjeta (Mercado Pago o Nave). */
  clavePublica?: string;
  entorno?: "real" | "prueba";
  /** Tarjeta con Nave y efectivo con Mercado Pago: el efectivo es otra opción. */
  efectivoAparte?: boolean;
  clavePublicaEfectivo?: string;
  /** Hay alguna empresa de envío activa en Ajustes → Envíos. Si no, la web sigue con el envío por moto. */
  envioPorEmpresas?: boolean;
}) {
  const crudo = useSyncExternalStore(suscribir, leerCarrito, () => "[]");
  const router = useRouter();
  const [medio, setMedio] = useState<"tarjeta" | "efectivo" | "transferencia">(modoTarjeta ? "tarjeta" : "transferencia");
  const datosCrudos = useSyncExternalStore(suscribir, leerDatos, () => "");
  let guardados: DatosGuardados = {};
  try {
    const d: unknown = datosCrudos ? JSON.parse(datosCrudos) : {};
    if (d && typeof d === "object") guardados = d as DatosGuardados;
  } catch {}
  const [provinciaElegida, setProvincia] = useState<string | null>(null);
  /** Cómo va a quedar el WhatsApp con el código de país (se muestra debajo del campo). */
  const [vistaWhatsApp, setVistaWhatsApp] = useState<string | null | undefined>(undefined);
  const [paisOtro, setPaisOtro] = useState(guardados.whatsapp_pais === "otro");
  const whatsappFinal = vistaWhatsApp === undefined ? normalizarWhatsApp(guardados.whatsapp, guardados.whatsapp_pais || PAIS_POR_DEFECTO) : vistaWhatsApp;
  const provincia = provinciaElegida ?? ((PROVINCIAS as readonly string[]).includes(guardados.provincia ?? "") ? (guardados.provincia as string) : "");
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Partial<Record<CampoObligatorio, string>>>({});
  const [pendiente, iniciar] = useTransition();
  // Pedido con tarjeta ya creado: la misma página pasa a mostrar el formulario de pago.
  const [creado, setCreado] = useState<PedidoCreado | null>(null);

  // Cupón
  const [cuponAbierto, setCuponAbierto] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [cupon, setCupon] = useState<CuponPublico | null>(null);
  const [errorCupon, setErrorCupon] = useState<string | null>(null);
  const [validando, iniciarCupon] = useTransition();
  const enCursoCrudo = useSyncExternalStore(suscribir, leerPedidoEnCurso, () => "");

  // Envío: se cotiza con la provincia, el C. P. y el carrito; la persona elige empresa y servicio.
  const [cpEscrito, setCp] = useState<string | null>(null);
  const cpActual = cp4(cpEscrito ?? guardados.codigo_postal ?? "");
  const [cotizacion, setCotizacion] = useState<{ clave: string; r: ResultadoCotizacion } | null>(null);
  const [elegidaId, setElegida] = useState<string | null>(null);
  const [vueltaEnvio, setVueltaEnvio] = useState(0);
  const itemsEnvio = itemsParaEnvio(crudo, catalogo);
  // Sin empresas activas (envío solo por moto) no se cotiza: el envío sale de la tabla por provincia, como siempre.
  const claveEnvio = envioPorEmpresas && provincia && cpActual && itemsEnvio.length ? JSON.stringify([provincia, cpActual, itemsEnvio, vueltaEnvio]) : "";
  useEffect(() => {
    if (!claveEnvio) return;
    let vigente = true;
    const t = setTimeout(async () => {
      const [prov, cp, items] = JSON.parse(claveEnvio) as [string, string, { slug: string; cantidad: number }[]];
      let r: ResultadoCotizacion;
      try {
        r = await cotizarEnvio({ provincia: prov, codigo_postal: cp, items });
      } catch {
        r = { ok: false, error: "No pudimos calcular el envío." };
      }
      if (vigente) setCotizacion({ clave: claveEnvio, r });
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [claveEnvio]);
  const cotizado = cotizacion && cotizacion.clave === claveEnvio ? cotizacion.r : null;
  const calculandoEnvio = Boolean(claveEnvio) && !cotizado;
  const opcionesEnvio = cotizado?.ok ? cotizado.opciones : [];
  // Si no eligió (o lo que eligió ya no está), va la más barata.
  const elegida = opcionesEnvio.find((o) => o.id === elegidaId) ?? opcionesEnvio[0] ?? null;

  if (creado && modoTarjeta) {
    return (
      <div className="mx-auto max-w-xl">
        <Pasos volver={false} />
        <p className="font-maquina text-xs uppercase tracking-[0.14em] text-tenue">Pedido {numeroPedido(creado.numero)}</p>
        <h1 className="mt-2 text-4xl font-light md:text-5xl">Último paso: el pago</h1>
        <p className="mt-2 italic text-tenue">Ya reservamos tus piezas. Completá el pago y empezamos a prepararlas.</p>
        <p className="mb-6 mt-5 flex items-baseline justify-between gap-4 border-y border-borde py-3">
          <span className="font-maquina text-[0.7rem] uppercase tracking-[0.12em] text-tenue">Total a pagar</span>
          <span className="text-2xl tabular-nums">{ars(creado.total)}</span>
        </p>
        {creado.soloEfectivo ? (
          <PagoTarjeta token={creado.token} total={creado.total} modo="mercadopago" clavePublica={clavePublicaEfectivo} entorno={entorno} soloEfectivo otros={["tarjeta"]} />
        ) : (
          <PagoTarjeta
            token={creado.token}
            total={creado.total}
            modo={modoTarjeta}
            clavePublica={clavePublica}
            entorno={entorno}
            otros={modoTarjeta === "nave" && efectivoAparte ? ["efectivo"] : []}
          />
        )}
        <p className="mt-6 text-center text-base italic text-tenue">
          ¿Preferís pagar más tarde?{" "}
          <Link href={`/pedido/${creado.token}`} className="text-tinta underline underline-offset-4">
            Guardá el link de tu pedido
          </Link>
          : desde ahí también podés pagar.
        </p>
      </div>
    );
  }

  let carrito: Linea[] = [];
  try {
    const leido: unknown = JSON.parse(crudo);
    if (Array.isArray(leido))
      carrito = leido
        .filter((l): l is Linea => typeof l?.slug === "string" && Number(l?.cantidad) > 0)
        .map((l) => ({ slug: l.slug, cantidad: l.cantidad, foto: fotoSegura(l.foto) }));
  } catch {}

  const porSlug = new Map(catalogo.productos.map((p) => [p.slug, p]));
  const lineas: (LineaProducto | LineaPack)[] = [];
  for (const l of carrito) {
    if (l.slug.startsWith(PREFIJO_PACK)) {
      const k = catalogo.packs.find((x) => x.slug === l.slug.slice(PREFIJO_PACK.length));
      if (!k) continue;
      const lista = k.items.reduce((s, i) => s + (porSlug.get(i.slug)?.precio ?? 0) * i.cantidad, 0);
      const contenido = k.items.map((i) => `${i.cantidad > 1 ? `${i.cantidad} × ` : ""}${porSlug.get(i.slug)?.nombre ?? i.slug}`).join(" + ");
      lineas.push({ ...l, tipo: "pack", k, lista, contenido });
    } else {
      const p = porSlug.get(l.slug);
      if (p) lineas.push({ ...l, tipo: "producto", p });
    }
  }
  const sueltos = lineas.filter((l): l is LineaProducto => l.tipo === "producto");
  const packs = lineas.filter((l): l is LineaPack => l.tipo === "pack");

  // Estimación para mostrar; el total de verdad lo calcula la base al crear el pedido.
  const subtotalSueltos = sueltos.reduce((s, l) => s + l.p.precio * l.cantidad, 0);
  const cuenta = (t: ProductoPublico["tipo"]) => sueltos.filter((l) => l.p.tipo === t).reduce((s, l) => s + l.cantidad, 0);
  const minimo = (t: ProductoPublico["tipo"]) => Math.min(...sueltos.filter((l) => l.p.tipo === t).map((l) => l.p.precio));
  const pares = Math.min(cuenta("biblia"), cuenta("journal"));
  const ahorroSet = pares && catalogo.precio_set ? Math.max(0, pares * (minimo("biblia") + minimo("journal") - catalogo.precio_set)) : 0;
  const totalPacks = packs.reduce((s, l) => s + l.k.precio * l.cantidad, 0);
  const base = subtotalSueltos - ahorroSet + totalPacks;
  const cuponFaltaMinimo = cupon ? base < cupon.minimo : false;
  const descCupon =
    cupon && !cuponFaltaMinimo ? (cupon.tipo === "porcentaje" ? Math.round((base * cupon.valor) / 100) : Math.min(cupon.valor, base)) : 0;
  const neto = base - descCupon;
  const gratisDesde = catalogo.envio.gratis_desde;
  // "Envío gratis desde": la opción más barata queda sin cargo (la base hace la misma cuenta al crear el pedido).
  const alcanzaGratis = gratisDesde !== null && neto >= gratisDesde;
  const precioOpcion = (o: OpcionEnvio) => (o.masBarata && alcanzaGratis ? 0 : o.precio);
  const envio: number | null | undefined = !envioPorEmpresas
    ? !provincia
      ? undefined
      : gratisDesde !== null && neto >= gratisDesde
        ? 0
        : (catalogo.envio.tarifas[provincia] ?? null)
    : !cotizado?.ok
      ? undefined
      : elegida
        ? precioOpcion(elegida)
        : cotizado.aCoordinar
          ? null
          : undefined;
  const total = neto + (envio ?? 0);
  const faltaParaGratis = gratisDesde !== null && neto < gratisDesde ? gratisDesde - neto : 0;

  const sinStock = new Set(
    lineas
      .filter((l) => (l.tipo === "producto" ? l.p.stock < l.cantidad || !l.p.activo : l.k.stock < l.cantidad || !l.k.activo))
      .map((l) => l.slug),
  );

  if (lineas.length === 0) {
    let enCurso: { token: string; numero: number } | null = null;
    try {
      const d: unknown = enCursoCrudo ? JSON.parse(enCursoCrudo) : null;
      if (d && typeof d === "object" && typeof (d as { token?: unknown }).token === "string") enCurso = d as { token: string; numero: number };
    } catch {}
    if (enCurso) {
      return (
        <div className="mx-auto max-w-xl py-16 text-center">
          <h1 className="mb-4 text-4xl font-light">Tu pedido ya está hecho</h1>
          <p className="mb-8 italic text-tenue">
            Pedido {numeroPedido(enCurso.numero)}. En su página ves en qué está y, si falta, podés pagarlo.
          </p>
          <Link href={`/pedido/${enCurso.token}`} className="inline-flex min-h-12 items-center rounded-full bg-cafe px-7 py-3 text-papel hover:bg-raiz">
            Ver mi pedido
          </Link>
          <p className="mt-6">
            <a href="/#tienda" className="inline-flex min-h-11 items-center italic text-tenue underline underline-offset-4 hover:text-tinta">
              Ver la colección
            </a>
          </p>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <h1 className="mb-4 text-4xl font-light">Tu carrito está vacío</h1>
        <p className="mb-8 italic text-tenue">La primera colección te espera.</p>
        <a href="/#tienda" className="inline-flex min-h-12 items-center rounded-full bg-cafe px-7 py-3 text-papel hover:bg-raiz">
          Ver la colección
        </a>
      </div>
    );
  }

  function aplicarCupon() {
    const c = codigo.trim();
    if (!c) return setErrorCupon("Escribí el código del cupón");
    setErrorCupon(null);
    iniciarCupon(async () => {
      const r = await validarCupon(c);
      if (!r.ok) {
        setCupon(null);
        setErrorCupon(r.error);
        return;
      }
      setCupon(r.cupon);
      setCodigo(r.cupon.codigo);
    });
  }

  function quitarCupon() {
    setCupon(null);
    setCodigo("");
    setErrorCupon(null);
  }

  /** Atributos de un campo obligatorio: su nombre y cómo avisa que tiene un error. */
  const obligatorio = (n: CampoObligatorio) => ({
    name: n,
    required: true,
    "aria-invalid": errores[n] ? true : undefined,
    "aria-describedby": errores[n] ? `error-${n}` : undefined,
  });

  /** Revisa un campo al salir de él. Después, mientras se corrige, el error se va apenas el dato está bien. */
  function revisar(e: React.FocusEvent<HTMLFormElement> | React.ChangeEvent<HTMLFormElement>) {
    const { name: nombreCampo, value: valor } = e.target as unknown as HTMLInputElement;
    // Al cambiar el país se revisa de nuevo el número.
    const name = nombreCampo === "whatsapp_pais" ? "whatsapp" : nombreCampo;
    if (!esObligatorio(name)) return;
    const f = e.currentTarget;
    const value = nombreCampo === "whatsapp_pais" ? (f.elements.namedItem("whatsapp") as HTMLInputElement).value : valor;
    if (name === "whatsapp") {
      setVistaWhatsApp(normalizarWhatsApp(value, paisDe(f)));
      setPaisOtro(paisDe(f) === "otro");
    }
    const problema = (name === "whatsapp" ? OBLIGATORIOS.whatsapp(value, paisDe(f)) : OBLIGATORIOS[name](value)) ?? undefined;
    if (e.type === "change" && !errores[name]) return;
    if (errores[name] !== problema) setErrores((x) => ({ ...x, [name]: problema }));
  }

  function alEnviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); // con onSubmit, un error del servidor no borra lo que la persona ya escribió
    const form = new FormData(e.currentTarget);
    const nuevos: Partial<Record<CampoObligatorio, string>> = {};
    for (const n of CAMPOS) {
      const v = String(form.get(n) ?? "");
      const problema = n === "whatsapp" ? OBLIGATORIOS.whatsapp(v, String(form.get("whatsapp_pais") ?? "")) : OBLIGATORIOS[n](v);
      if (problema) nuevos[n] = problema;
    }
    setErrores(nuevos);
    const faltan = CAMPOS.filter((n) => nuevos[n]);
    if (faltan.length) {
      setError(faltan.length === 1 ? "Revisá el dato marcado para seguir." : `Revisá los ${faltan.length} datos marcados para seguir.`);
      // Al primer dato con problema: centrado en la pantalla (que no quede detrás de la barra de pagar) y con el foco.
      const primero = e.currentTarget.elements.namedItem(faltan[0]) as HTMLElement | null;
      primero?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      primero?.focus({ preventScroll: true });
      return;
    }
    enviar(form);
  }

  function enviar(form: FormData) {
    const texto = (k: string) => String(form.get(k) ?? "");
    const origen = texto("origen") || origenGuardado();
    const datos: DatosCheckout = {
      nombre: texto("nombre"),
      email: texto("email"),
      whatsapp: normalizarWhatsApp(texto("whatsapp"), texto("whatsapp_pais") || PAIS_POR_DEFECTO) ?? texto("whatsapp"),
      direccion: texto("direccion"),
      ciudad: texto("ciudad"),
      provincia,
      codigo_postal: texto("codigo_postal"),
      nota: texto("nota"),
      origen: (origen || undefined) as DatosCheckout["origen"],
      medio_pago: medio,
      cupon: cupon && !cuponFaltaMinimo ? cupon.codigo : undefined,
      novedades: texto("novedades") === "on",
      items: lineas.map((l) => ({ slug: l.slug, cantidad: l.cantidad })),
      envio: elegida ? { id: elegida.id, precio: elegida.precio } : undefined,
      web: texto("web"),
      medicion: medicionDelNavegador(),
    };
    setError(null);
    guardarDatos(form, provincia);
    iniciar(async () => {
      const r = await confirmarPedido(datos);
      if (!r.ok) {
        if (r.recotizar) setVueltaEnvio((n) => n + 1);
        return setError(r.error);
      }
      // El pedido ya existe: el carrito se vacía aunque falte pagar (desde el link del pedido se puede pagar después).
      try {
        localStorage.removeItem("eden-checkout");
        localStorage.removeItem("eden-carrito");
        localStorage.removeItem("eden-regalo");
        localStorage.removeItem("eden-regalo-mensaje");
      } catch {}
      try {
        sessionStorage.setItem(PEDIDO_EN_CURSO, JSON.stringify({ token: r.token, numero: r.numero }));
      } catch {}
      if (r.pagarConTarjeta && modoTarjeta) {
        setCreado({ token: r.token, numero: r.numero, total: r.total, soloEfectivo: r.soloEfectivo });
        scrollTo({ top: 0 });
      } else router.push(`/pedido/${r.token}`);
    });
  }

  const resumen = (
    <>
      <ul className="flex flex-col">
        {lineas.map((l) => {
          const nombre = l.tipo === "producto" ? l.p.nombre : l.k.nombre;
          const precio = (l.tipo === "producto" ? l.p.precio : l.k.precio) * l.cantidad;
          const foto = (l.tipo === "producto" ? l.p.foto_url : l.k.foto_url) ?? l.foto;
          return (
            <li key={l.slug} className="flex items-center justify-between gap-4 py-2.5">
              {foto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={foto} alt="" width={56} height={70} loading="lazy" className="h-16 w-16 shrink-0 rounded-lg border border-tinta/10 bg-white object-cover" />
              ) : (
                <span aria-hidden className="h-16 w-16 shrink-0 rounded-lg border border-tinta/10 bg-white" />
              )}
              <span className="min-w-0 flex-1 leading-tight">
                {nombre}
                {l.cantidad > 1 && <span className="font-serif text-[1.05rem] text-tenue"> × {l.cantidad}</span>}
                {l.tipo === "pack" && <span className="mt-1 block font-serif text-base italic text-tenue">{l.contenido}</span>}
                {sinStock.has(l.slug) && <span className="mt-1 block font-serif text-base italic text-error">Sin stock suficiente</span>}
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {l.tipo === "pack" && l.lista > l.k.precio && (
                  <span className="block text-base text-tenue line-through">{ars(l.lista * l.cantidad)}</span>
                )}
                {ars(precio)}
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="mt-4 flex flex-col gap-2 border-t border-tinta/10 pt-4 text-base">
        {ahorroSet > 0 && (
          <div className="flex justify-between text-[#7a1f2b]">
            <dt>Set Biblia + Journal (Promo)</dt>
            <dd className="tabular-nums">−{ars(ahorroSet)}</dd>
          </div>
        )}
        {cupon && (
          <div className={`flex justify-between gap-4 ${cuponFaltaMinimo ? "text-tenue" : "text-musgo"}`}>
            <dt>
              Cupón <span className="font-maquina text-[0.85rem]">{cupon.codigo}</span>
              {cupon.tipo === "porcentaje" && <span> ({cupon.valor}%)</span>}
              {cuponFaltaMinimo && <span className="block italic">Es para compras desde {ars(cupon.minimo)}</span>}
            </dt>
            <dd className="shrink-0 tabular-nums">{cuponFaltaMinimo ? "—" : `−${ars(descCupon)}`}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 text-tenue">
          <dt>
            {elegida ? "Envío" : "Envío por moto"}
            {elegida ? (
              <span className="block text-[0.9rem] italic">{nombreOpcion(elegida)}</span>
            ) : (
              provincia && <span className="block text-[0.9rem] italic">a {provincia}</span>
            )}
          </dt>
          <dd className={`shrink-0 tabular-nums ${envio === 0 ? "text-musgo" : envio === undefined || envio === null ? "italic" : ""}`}>
            {textoEnvio(envio, calculandoEnvio)}
          </dd>
        </div>
        {faltaParaGratis > 0 && (!envioPorEmpresas || opcionesEnvio.length > 0) && <p className="text-[0.95rem] italic text-tenue">Te faltan {ars(faltaParaGratis)} para el envío gratis.</p>}
        <div className="mt-2 flex items-baseline justify-between border-t border-tinta/10 pt-4 text-2xl font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{ars(total)}</dd>
        </div>
      </dl>
    </>
  );

  const bloqueado = sinStock.size > 0;
  // Mientras se calcula el envío no se puede confirmar: el total todavía no está.
  const sinEnvio = calculandoEnvio;
  const piezas = lineas.reduce((s, l) => s + l.cantidad, 0);
  const avisoStock = bloqueado && (
    <p className="text-base italic text-error">
      {sinStock.size === 1 ? "Una pieza" : "Algunas piezas"} no {sinStock.size === 1 ? "tiene" : "tienen"} stock suficiente.{" "}
      <a href="/#carrito" className="underline underline-offset-4">
        Ajustá tu carrito
      </a>{" "}
      para seguir.
    </p>
  );

  return (
    <form key={datosCrudos ? "con-datos" : "sin-datos"} onSubmit={alEnviar} onBlur={revisar} onChange={revisar} noValidate className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-16">
      <Medir
        evento="checkout"
        datos={{
          valor: base,
          items: lineas.map((l) =>
            l.tipo === "pack"
              ? { id: `pack-${l.k.slug}`, nombre: l.k.nombre, precio: l.k.precio, cantidad: l.cantidad }
              : { id: l.p.slug, nombre: l.p.nombre, precio: l.p.precio, cantidad: l.cantidad },
          ),
        }}
      />
      <div className="flex min-w-0 flex-col gap-10">
        <header>
          <Pasos />
          <h1 className="mt-2 text-[2.6rem] leading-tight font-semibold text-musgo md:text-[3rem]">Tu pedido</h1>
          <p className="mt-1 text-base italic text-raiz">
            Los datos con <span className="text-error">*</span> son obligatorios.
          </p>
        </header>

        {/* Celular: resumen plegable arriba */}
        {/* Se abre solo si algo impide comprar (sin stock), así el motivo queda a la vista. */}
        <details open={bloqueado || undefined} className="group -mx-5 border-y border-tinta/10 bg-nota md:-mx-10 lg:hidden">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 text-musgo md:px-10 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2.5">
              <svg aria-hidden viewBox="0 0 12 8" className="h-2 w-3 shrink-0 text-tenue transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="m1 1.5 5 5 5-5" />
              </svg>
              <span className="italic">
                <span className="group-open:hidden">Resumen del pedido</span>
                <span className="hidden group-open:inline">Ocultar resumen</span>
                <span className="text-tenue"> · {piezas === 1 ? "1 pieza" : `${piezas} piezas`}</span>
              </span>
            </span>
            <span className="text-xl font-semibold text-tinta tabular-nums">{ars(total)}</span>
          </summary>
          <div className="border-t border-tinta/10 px-5 pt-3 pb-5 md:px-10">{resumen}</div>
        </details>

        <Capitulo num="I." titulo="Tus datos">
          <div className="grid items-start gap-3 md:grid-cols-2">
            <Campo etiqueta="Nombre y apellido" error={errores.nombre} id="error-nombre" className="md:col-span-2">
              <input
                {...obligatorio("nombre")}
                defaultValue={guardados.nombre}
                autoComplete="name"
                autoCapitalize="words"
                maxLength={120}
                className={campo}
              />
            </Campo>
            <Campo etiqueta="Mail" error={errores.email} id="error-email">
              <input
                {...obligatorio("email")}
                defaultValue={guardados.email}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={200}
                placeholder="nombre@ejemplo.com"
                className={campo}
              />
            </Campo>
            <Campo
              etiqueta="WhatsApp"
              error={errores.whatsapp}
              id="error-whatsapp"
              ayuda={
                whatsappFinal ? `Te escribimos al ${formatoWhatsApp(whatsappFinal)}` : paisOtro ? "Escribilo con + y el código de tu país" : "Código de área y número, sin 0 ni 15"
              }
            >
              <span className="flex items-center gap-3">
                {/* Código de país: sin él los WhatsApp no llegan. Argentina viene elegido. */}
                <select
                  name="whatsapp_pais"
                  aria-label="Código de país"
                  defaultValue={guardados.whatsapp_pais || PAIS_POR_DEFECTO}
                  className={`${desplegable.replace("w-full ", "")} w-[5.5rem] shrink-0`}
                  style={FLECHA}
                >
                  {PAISES.map((p) => (
                    <option key={p.codigo} value={p.codigo}>
                      {p.codigo === "otro" ? `${p.bandera} Otro` : `${p.bandera} +${p.codigo}`}
                    </option>
                  ))}
                </select>
                <input
                  {...obligatorio("whatsapp")}
                  defaultValue={guardados.whatsapp}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  maxLength={40}
                  placeholder="11 2345 6789"
                  className={`${campo} min-w-0 flex-1`}
                />
              </span>
            </Campo>
          </div>
        </Capitulo>

        <Capitulo num="II." titulo="Envío">
          {/* Celular: ciudad y C. P. en la misma fila, para que el formulario sea más corto. */}
          <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-x-5 gap-y-6 md:grid-cols-5 md:gap-6">
            <Campo etiqueta="Dirección" error={errores.direccion} id="error-direccion" className="col-span-2 md:col-span-5">
              <input
                {...obligatorio("direccion")}
                defaultValue={guardados.direccion}
                autoComplete="street-address"
                maxLength={200}
                placeholder="Calle, número, piso"
                className={campo}
              />
            </Campo>
            <Campo etiqueta="Provincia" error={errores.provincia} id="error-provincia" className="col-span-2">
              <select
                {...obligatorio("provincia")}
                autoComplete="address-level1"
                value={provincia}
                onChange={(e) => setProvincia(e.target.value)}
                style={FLECHA}
                className={`${desplegable} ${provincia ? "" : "italic text-tenue"}`}
              >
                <option value="" disabled>
                  Elegí tu provincia
                </option>
                {PROVINCIAS.map((p) => (
                  <option key={p} value={p} className="not-italic text-tinta">
                    {p}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Ciudad" error={errores.ciudad} id="error-ciudad" className="md:col-span-2">
              <input
                {...obligatorio("ciudad")}
                defaultValue={guardados.ciudad}
                autoComplete="address-level2"
                autoCapitalize="words"
                maxLength={100}
                className={campo}
              />
            </Campo>
            {/* Teclado de texto (no numérico): el C. P. puede venir con letras, como C1425ABC. */}
            <Campo etiqueta="C. P." error={errores.codigo_postal} id="error-codigo_postal">
              <input
                {...obligatorio("codigo_postal")}
                defaultValue={guardados.codigo_postal}
                onChange={(e) => setCp(e.target.value)}
                autoComplete="postal-code"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={10}
                placeholder="1425"
                className={campo}
              />
            </Campo>
          </div>
          {envioPorEmpresas && opcionesEnvio.length > 0 ? (
            <fieldset className="mt-5 flex flex-col overflow-hidden rounded-xl border border-tinta/20 bg-fondo-input">
              <legend className="sr-only">Forma de envío</legend>
              {opcionesEnvio.map((o) => {
                const precio = precioOpcion(o);
                const marcada = elegida?.id === o.id;
                return (
                  <label
                    key={o.id}
                    className={`flex cursor-pointer items-start gap-4 border-b p-4 transition-colors last:border-b-0 hover:bg-nota ${
                      marcada ? "border-musgo bg-[#eef0e2] shadow-[inset_0_0_0_1px_var(--musgo)]" : "border-tinta/15"
                    }`}
                  >
                    <input type="radio" name="envio" checked={marcada} onChange={() => setElegida(o.id)} className="mt-1 h-5 w-5 shrink-0 accent-musgo" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{nombreOpcion(o)}</span>
                      {textoDias(o.dias) && <span className="block text-base italic text-tenue">{textoDias(o.dias)}</span>}
                    </span>
                    <span className={`shrink-0 tabular-nums ${precio === 0 ? "text-musgo" : ""}`}>{precio === 0 ? "Gratis" : ars(precio)}</span>
                  </label>
                );
              })}
            </fieldset>
          ) : null}
          <p className="mt-4 text-base italic text-tenue" aria-live="polite">
            {!envioPorEmpresas
              ? !provincia
                ? "Por ahora enviamos únicamente por moto. El día y el horario de entrega los coordinamos por WhatsApp."
                : envio === null
                  ? "El envío es por moto: lo coordinamos por WhatsApp antes de despacharlo."
                  : envio === 0
                    ? "Tu envío por moto es gratis. Te escribimos por WhatsApp para coordinar la entrega."
                    : `El envío por moto a ${provincia} cuesta ${ars(envio)}. Te escribimos por WhatsApp para coordinar la entrega.`
              : !provincia || !cpActual
                ? "Enviamos a todo el país. Completá tu provincia y tu código postal y te mostramos las opciones de envío."
                : calculandoEnvio
                  ? "Calculando el envío a tu código postal…"
                  : cotizado && !cotizado.ok
                    ? (
                        <>
                          {cotizado.error}{" "}
                          <button type="button" onClick={() => setVueltaEnvio((n) => n + 1)} className="not-italic text-tinta underline underline-offset-4">
                            Probar de nuevo
                          </button>
                        </>
                      )
                    : cotizado?.ok && cotizado.aCoordinar
                      ? "El envío a tu zona lo coordinamos por WhatsApp antes de despacharlo."
                      : "Elegí cómo te lo enviamos. Te escribimos por WhatsApp cuando salga."}
          </p>
        </Capitulo>

        <section>
          <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-4 px-4 py-2.5">
            <input type="checkbox" name="novedades" className="mt-0.5 h-5 w-5 shrink-0 accent-musgo" />
            <span className="text-base text-tenue">Quiero recibir las cartas y novedades de Edén por mail.</span>
          </label>
        </section>

        <Capitulo num="III." titulo="Pago">
          <p className="-mt-3 mb-4 text-tenue">Todas las transacciones son seguras y están encriptadas.</p>
          <div className="mb-4">
            {cupon ? (
              <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border border-musgo/30 bg-chip-hierba px-4 py-3">
                <span>
                  Cupón <span className="font-maquina">{cupon.codigo}</span>{" "}
                  <span className="italic text-tenue">
                    · {cupon.tipo === "porcentaje" ? `${cupon.valor}% de descuento` : `${ars(cupon.valor)} de descuento`}
                    {cupon.minimo > 0 && ` en compras desde ${ars(cupon.minimo)}`}
                  </span>
                </span>
                <button type="button" onClick={quitarCupon} className="-my-2 inline-flex min-h-11 items-center italic text-tenue underline underline-offset-4 hover:text-tinta">
                  Quitar
                </button>
              </p>
            ) : !cuponAbierto ? (
              <button
                type="button"
                onClick={() => setCuponAbierto(true)}
                className="flex min-h-14 w-full items-center justify-between rounded-xl border border-tinta/20 bg-fondo-input px-4 text-left transition-colors hover:border-musgo"
              >
                <span>Agregar cupón</span>
                <span aria-hidden className="text-2xl leading-none text-musgo">+</span>
              </button>
            ) : (
              <div>
                <label htmlFor="cupon" className="mb-1.5 block">
                  <Etiqueta>Agregar cupón</Etiqueta>
                </label>
                <div className="flex items-end gap-3">
                  <input
                    id="cupon"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        aplicarCupon();
                      }
                    }}
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="go"
                    maxLength={30}
                    placeholder="Escribí el código"
                    aria-invalid={Boolean(errorCupon)}
                    aria-describedby={errorCupon ? "error-cupon" : undefined}
                    className={`h-12 ${campoBase} min-w-0 flex-1 rounded-xl border border-tinta/20 bg-fondo-input px-4 font-maquina uppercase placeholder:normal-case focus:border-musgo`}
                  />
                  <button
                    type="button"
                    onClick={aplicarCupon}
                    disabled={validando}
                    className="min-h-12 shrink-0 rounded-xl border border-musgo px-5 py-2 text-musgo transition-colors hover:bg-musgo hover:text-papel disabled:opacity-50"
                  >
                    {validando ? "Revisando…" : "Aplicar"}
                  </button>
                </div>
                {errorCupon && (
                  <p id="error-cupon" role="alert" className="mt-2 text-base italic text-error">
                    {errorCupon}
                  </p>
                )}
              </div>
            )}
          </div>

          <fieldset className="flex flex-col overflow-hidden rounded-xl border border-tinta/20 bg-fondo-input">
            <legend className="sr-only">Medio de pago</legend>
            {[
              {
                v: "tarjeta" as const,
                titulo: modoTarjeta === "mercadopago" ? "Tarjeta o efectivo" : "Tarjeta de crédito o débito",
                texto:
                  modoTarjeta === "mercadopago"
                    ? "Con tarjeta pagás acá mismo, sin salir de la página. En efectivo te damos un cupón para pagar en Rapipago o Pago Fácil."
                    : modoTarjeta
                      ? "Pagás acá mismo, sin salir de la página."
                      : "Muy pronto.",
                deshabilitado: !modoTarjeta,
              },
              ...(efectivoAparte
                ? [
                    {
                      v: "efectivo" as const,
                      titulo: "Efectivo",
                      texto: "Te damos un cupón para pagar en Rapipago o Pago Fácil, con 3 días para usarlo.",
                      deshabilitado: false,
                    },
                  ]
                : []),
              {
                v: "transferencia" as const,
                titulo: "Transferencia",
                texto: "Desde tu banco o tu billetera virtual, también Mercado Pago. Te mostramos los datos y nos mandás el comprobante. Reservamos tu pedido durante 48 horas.",
                deshabilitado: false,
              },
            ].map((o) => (
              <label
                key={o.v}
                className={`flex cursor-pointer gap-4 border-b p-4 transition-colors last:border-b-0 ${
                  medio === o.v ? "border-musgo bg-[#eef0e2] shadow-[inset_0_0_0_1px_var(--musgo)]" : "border-tinta/15"
                } ${o.deshabilitado ? "cursor-not-allowed opacity-50" : "hover:bg-nota"}`}
              >
                <input
                  type="radio"
                  name="medio"
                  checked={medio === o.v}
                  disabled={o.deshabilitado}
                  onChange={() => setMedio(o.v)}
                  className="mt-1 h-5 w-5 shrink-0 accent-musgo"
                />
                <span>
                  <span className="block font-semibold">
                    {o.titulo}
                    {o.v === "tarjeta" && modoTarjeta === "prueba" && (
                      <span className="ml-2 inline-block bg-chip-oro px-1.5 py-0.5 align-middle font-maquina text-[0.62rem] uppercase tracking-[0.12em] text-raiz">
                        Modo prueba
                      </span>
                    )}
                  </span>
                  <span className="block text-base italic text-tenue">{o.texto}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </Capitulo>

        <section className="grid items-start gap-3 md:grid-cols-2">
          <Campo etiqueta="¿Cómo nos conociste?" opcional>
            <select name="origen" defaultValue="" style={FLECHA} className={desplegable}>
              <option value="">Elegí una opción</option>
              {ORIGENES.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="¿Algo que debamos saber?" opcional>
            <input name="nota" maxLength={500} placeholder="Horario de entrega, timbre…" className={campo} />
          </Campo>
          {/* Trampa para bots: invisible para las personas */}
          <input name="web" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
        </section>

        {/* Celular: total y botón siempre a mano, pegados abajo mientras se completa el formulario (con el margen de la
            rayita del iPhone). Al llegar al final quedan en su lugar, debajo del último campo. Con el celular acostado (poca
            altura) no se pegan, para no comerse la pantalla. */}
        <div className="sticky bottom-0 z-20 -mx-5 -mt-4 flex flex-col gap-2 border-t border-oro/40 bg-papel/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-14px_24px_-22px_rgba(44,34,28,.55)] backdrop-blur-sm md:-mx-10 md:px-10 lg:hidden [@media(max-height:480px)]:static">
          {error && (
            <p role="alert" className="text-base italic text-error">
              {error}
            </p>
          )}
          {avisoStock}
          <div className="flex items-center gap-4">
            <p className="flex shrink-0 flex-col leading-tight">
              <span className="font-maquina text-[0.68rem] uppercase tracking-[0.12em] text-tenue">
                Total{envio === undefined || envio === null ? <span className="normal-case tracking-normal"> + envío</span> : null}
              </span>
              <span className="text-xl tabular-nums">{ars(total)}</span>
            </p>
            <BotonConfirmar medio={medio} total={total} pendiente={pendiente} bloqueado={bloqueado || sinEnvio} corto className="min-w-0 flex-1" />
          </div>
        </div>
      </div>

      {/* Compu: resumen fijo a la derecha */}
      <aside className="hidden lg:block">
        <div className="sticky top-8 rounded-2xl border border-tinta/10 bg-nota p-7">
          <h2 className="mb-3 text-[1.9rem] leading-tight font-semibold text-musgo">Tu pedido</h2>
          {resumen}
          {error && (
            <p role="alert" className="mt-4 italic text-error">
              {error}
            </p>
          )}
          {avisoStock && <div className="mt-4">{avisoStock}</div>}
          <div className="mt-6 grid">
            <BotonConfirmar medio={medio} total={total} pendiente={pendiente} bloqueado={bloqueado || sinEnvio} />
          </div>
          <p className="mt-4 text-center italic text-tenue">De regreso al Jardín.</p>
          <p className="mt-3 text-center font-maquina text-[0.58rem] uppercase tracking-[0.14em] text-tenue">Hecho a mano en Argentina</p>
        </div>
      </aside>
    </form>
  );
}

/** `corto`: en la barra del celular el total ya está al lado, así que el botón no lo repite. */
function BotonConfirmar({
  medio,
  total,
  pendiente,
  bloqueado,
  corto = false,
  className = "",
}: {
  medio: string;
  total: number;
  pendiente: boolean;
  bloqueado: boolean;
  corto?: boolean;
  className?: string;
}) {
  return (
    <button
      type="submit"
      disabled={pendiente || bloqueado}
      aria-busy={pendiente || undefined}
      className={`min-h-14 rounded-xl bg-musgo px-6 py-3 font-semibold text-[1.15rem] leading-tight text-papel transition-colors hover:bg-[#3a4a1a] disabled:opacity-50 ${className}`}
    >
      {pendiente ? "Confirmando…" : medio === "transferencia" ? "Confirmar pedido" : corto ? "Pagar ahora" : `Pagar ahora · ${ars(total)}`}
    </button>
  );
}
