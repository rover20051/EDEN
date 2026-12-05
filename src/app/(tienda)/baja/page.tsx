import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { bajaValida, darDeBaja } from "@/lib/carta-del-mes";

export const metadata: Metadata = { title: "Cartas del jardín · Edén", robots: { index: false } };

// Baja de las Cartas del jardín desde el link de cada mail de la serie. Pide confirmar con un botón:
// los programas que revisan links (antivirus del correo) abren la página pero no la confirman.

async function confirmar(form: FormData) {
  "use server";
  const email = String(form.get("e") ?? "").toLowerCase();
  const t = String(form.get("t") ?? "");
  if (!bajaValida(email, t)) redirect("/baja?error=1");
  await darDeBaja(email);
  redirect("/baja?listo=1");
}

export default async function Baja({ searchParams }: PageProps<"/baja">) {
  const sp = await searchParams;
  const email = typeof sp.e === "string" ? sp.e.toLowerCase() : "";
  const t = typeof sp.t === "string" ? sp.t : "";
  const valido = bajaValida(email, t);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <p className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Cartas del jardín</p>
      {sp.listo ? (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">Listo</h1>
          <p>Ya no vas a recibir más cartas por mail. Si algún día querés volver, te anotás de nuevo en la web.</p>
          <a href="/" className="italic text-tenue underline underline-offset-4 hover:text-tinta">
            Volver al jardín
          </a>
        </>
      ) : valido ? (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">¿Dejar de recibir las cartas?</h1>
          <p>
            Vamos a dejar de mandarle las Cartas del jardín a <b className="break-all">{email}</b>.
          </p>
          <form action={confirmar} className="flex flex-col items-center gap-3">
            <input type="hidden" name="e" value={email} />
            <input type="hidden" name="t" value={t} />
            <button className="min-h-12 rounded-full bg-musgo px-7 py-3 text-papel hover:opacity-90">Sí, darme de baja</button>
            <a href="/" className="italic text-tenue underline underline-offset-4 hover:text-tinta">
              No, seguir recibiéndolas
            </a>
          </form>
        </>
      ) : (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">Este link no sirve</h1>
          <p>Puede que esté incompleto. Usá el link «Darme de baja» del último mail que te llegó, o escribinos y lo hacemos por vos.</p>
        </>
      )}
    </main>
  );
}
