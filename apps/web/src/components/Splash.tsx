import { useEffect, useState } from "react";

// Pantalla mientras se comprueba la sesión. El servidor gratuito se duerme y puede tardar
// hasta un minuto en despertar: en vez de una pantalla vacía, explicamos qué está pasando.
export function Splash({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (error) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-8 text-center">
      <img src="/icon.svg" alt="" className="size-14" />
      <div className="mt-8 min-h-24">
        {error ? (
          <>
            <p className="font-medium">No se pudo conectar con el servidor</p>
            <p className="mt-1 text-sm text-zinc-500">Revisa tu conexión a internet e inténtalo otra vez.</p>
            <button onClick={onRetry} className="btn btn-primary mt-5 px-6 py-3">
              Reintentar
            </button>
          </>
        ) : (
          elapsed >= 1 && (
            <>
              <div className="mx-auto size-6 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-white" />
              <p className="mt-4 text-sm text-zinc-500">Conectando con el servidor…</p>
              {elapsed >= 5 && (
                <p className="mt-1 text-xs text-zinc-500">Si la app no se usó en un rato, puede tardar hasta un minuto.</p>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}
