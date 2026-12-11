import { Link } from "react-router";
import { useApp } from "../lib/app";

const UPDATED = "12 de diciembre de 2026";

/** Política de privacidad pública (también es la URL que pide el App Store). */
export function Privacy() {
  const { user } = useApp();
  return (
    <div className="mx-auto max-w-2xl px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <Link to="/" className="text-sm text-zinc-500">← {user ? "Volver" : "Inicio"}</Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Política de privacidad</h1>
      <p className="mt-1 text-sm text-zinc-500">Finanzas · actualizada el {UPDATED}</p>

      <div className="mt-6 space-y-5 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
        <p>
          Finanzas es una app personal para registrar tus ingresos, el diezmo que separas, tus gastos, presupuestos y ahorros.
          Esta página explica qué datos guarda y cómo los cuidamos.
        </p>
        <section>
          <h2 className="mb-1 font-semibold text-zinc-900 dark:text-white">Qué datos guardamos</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Tu correo, tu nombre (opcional) y tu contraseña cifrada (nunca guardamos la contraseña en texto).</li>
            <li>Los montos, fechas, categorías y notas que tú registras.</li>
            <li>Las fotos o PDF de comprobantes de diezmo que decidas subir.</li>
            <li>Si activas Face ID, Touch ID o una llave de acceso: un identificador del dispositivo. Tu rostro o huella nunca salen de tu teléfono; los verifica el propio sistema.</li>
          </ul>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-zinc-900 dark:text-white">Para qué los usamos</h2>
          <p>Solo para mostrarte tus finanzas. No vendemos ni compartimos tus datos, no mostramos publicidad y no usamos herramientas de seguimiento ni analítica de terceros.</p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-zinc-900 dark:text-white">Dónde se guardan</h2>
          <p>
            En servidores en la Unión Europea (Frankfurt): la aplicación en Render, la base de datos en Neon y los comprobantes en Cloudflare R2,
            con conexión cifrada (HTTPS). Los comprobantes son privados y solo se abren con enlaces temporales de 5 minutos.
          </p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-zinc-900 dark:text-white">Cámara y fotos</h2>
          <p>La app solo usa la cámara o tus fotos cuando tú eliges subir un comprobante.</p>
        </section>
        <section>
          <h2 className="mb-1 font-semibold text-zinc-900 dark:text-white">Tus derechos</h2>
          <p>
            Puedes ver, corregir y exportar tus datos desde la app (Más → Historial anual → Exportar). Puedes eliminar tu cuenta y todos tus
            datos en cualquier momento desde Más → Eliminar mi cuenta; el borrado es inmediato y definitivo.
          </p>
        </section>
      </div>
    </div>
  );
}
