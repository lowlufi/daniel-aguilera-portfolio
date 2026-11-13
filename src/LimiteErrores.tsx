import { Component, type ErrorInfo, type ReactNode } from 'react';

/** What Chrome, Safari and Firefox say when a lazy chunk can't be fetched. */
const FALLO_DE_CHUNK = /dynamically imported module|Importing a module script failed|error loading dynamically imported/i;
const MARCA = 'recarga-por-chunk';
/** No second automatic reload within this time: a reload that didn't help must not loop. */
const ESPERA_RECARGA = 30_000;

/**
 * A chunk that fails to load usually means the tab has the HTML of an earlier deploy,
 * whose hashed files are gone from the server. One reload brings the new HTML (the page
 * is served no-cache, and the service worker asks the network first). Only once, and only
 * when online; otherwise the person gets the screen with the «Reintentar» button.
 * Returns whether a reload was started.
 */
export function recargarUnaVez(): boolean {
  try {
    if (!navigator.onLine) return false;
    const antes = Number(sessionStorage.getItem(MARCA) ?? 0);
    if (Date.now() - antes < ESPERA_RECARGA) return false;
    sessionStorage.setItem(MARCA, String(Date.now()));
    location.reload();
    return true;
  } catch {
    // No sessionStorage (some private modes): no way to guard against a loop, so no reload.
    return false;
  }
}

type Props = {
  children: ReactNode;
  /** What couldn't be loaded, for the message: «el juego», «la isla», «la página». */
  que?: string;
  /** Classes of the failure screen (background and text colour of the route it replaces). */
  clase?: string;
  /** Show nothing on failure: for optional parts that mustn't take the page down. */
  silencioso?: boolean;
};
type State = { fallo: boolean };

/**
 * Error boundary for the lazy routes: without it a rejected import() unmounts the whole
 * app and leaves an empty screen.
 */
export class LimiteErrores extends Component<Props, State> {
  state: State = { fallo: false };

  static getDerivedStateFromError(): State {
    return { fallo: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[LimiteErrores]', error, info.componentStack);
    const mensaje = error instanceof Error ? error.message : String(error);
    if (!this.props.silencioso && FALLO_DE_CHUNK.test(mensaje)) recargarUnaVez();
  }

  render() {
    if (!this.state.fallo) return this.props.children;
    if (this.props.silencioso) return null;
    return (
      <div role="alert" className={this.props.clase ?? 'absolute inset-0 grid place-items-center p-6 text-center font-cozy'}>
        <div>
          <p className="text-lg font-extrabold">No se pudo cargar {this.props.que ?? 'la página'}. Revisa tu conexión.</p>
          {/* A reload, not a re-render: lazy() keeps the rejected import for good. */}
          <button
            type="button"
            onClick={() => location.reload()}
            className="mt-4 cursor-pointer border-[3px] border-current px-5 py-2 text-base font-black shadow-[0_3px_0_currentColor] active:translate-y-[2px] active:shadow-none"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }
}

/** The game's loading cover: the same one index.html paints before any script runs. */
export function PortadaCarga() {
  return (
    <div className="portada" role="status">
      <img className="portada-icono" src="/aviones-icono.svg" width={96} height={96} alt="" />
      <p className="portada-titulo">Escuadrón Dui</p>
      <div className="portada-barra">
        <span />
      </div>
      <p className="portada-texto">Preparando el avión…</p>
    </div>
  );
}
