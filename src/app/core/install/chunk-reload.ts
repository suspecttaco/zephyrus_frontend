import { inject } from "@angular/core";
import { NavigationEnd, Router, type NavigationError } from "@angular/router";
import { filter } from "rxjs";
import { BROWSER_WINDOW } from "./browser-window";

const RELOADED = "zx.chunk-reload";

// Chromium, Firefox y Safari; el último es el de Safari cuando el servidor devuelve index.html en lugar del módulo.
const MISSING_CHUNK =
    /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|is not a valid JavaScript MIME type/i;

// El contenido de un modal no lo carga el enrutador y su navegación termina bien: con la marca de las rutas, que se
// borra al navegar, recargaría en bucle. La suya solo se borra cuando un modal carga.
const MODAL_RELOADED = "zx.modal-chunk-reload";

// Tras un despliegue los chunks anteriores ya no existen: se recarga en el destino, una sola vez.
export function reloadOnMissingChunk({ error, url }: NavigationError): void {
    const view = inject(BROWSER_WINDOW);
    if (canReload(view, RELOADED, error)) {
        view.location.assign(url);
    }
}

// Se llama con la navegación ya hecha: la dirección actual es la de destino, y asignarla con fragmento no recargaría.
export function reloadOnMissingModalChunk(view: Window | null, error: unknown): boolean {
    const reload = canReload(view, MODAL_RELOADED, error);
    if (reload) {
        view.location.reload();
    }
    return reload;
}

export function clearModalChunkReloadMark(view: Window | null): void {
    removeMark(view, MODAL_RELOADED);
}

function canReload(view: Window | null, mark: string, error: unknown): view is Window {
    const message = error instanceof Error ? error.message : String(error);
    if (!view?.navigator.onLine || !MISSING_CHUNK.test(message)) {
        return false;
    }
    try {
        if (view.sessionStorage.getItem(mark) !== null) {
            return false;
        }
        view.sessionStorage.setItem(mark, "1");
    } catch {
        // Sin dónde dejar la marca no hay forma de evitar el bucle.
        return false;
    }
    return true;
}

function removeMark(view: Window | null, mark: string): void {
    try {
        view?.sessionStorage.removeItem(mark);
    } catch {
        return;
    }
}

export function clearChunkReloadMark(): void {
    const view = inject(BROWSER_WINDOW);
    inject(Router)
        .events.pipe(filter((event) => event instanceof NavigationEnd))
        .subscribe(() => {
            removeMark(view, RELOADED);
        });
}
