import { InjectionToken, inject, isDevMode } from "@angular/core";
import { BROWSER_WINDOW } from "./browser-window";

export const SERVICE_WORKER_ENABLED = new InjectionToken<boolean>("SERVICE_WORKER_ENABLED", {
    factory: () => !isDevMode(),
});

export function registerServiceWorker(): void {
    const view = inject(BROWSER_WINDOW);
    if (!inject(SERVICE_WORKER_ENABLED) || !view || !("serviceWorker" in view.navigator)) {
        return;
    }
    const register = (): void => {
        // Sin service worker la app funciona igual: el fallo no se muestra.
        void (async () => {
            await view.navigator.serviceWorker.register("/sw.js");
        })().catch(() => undefined);
    };
    // Después de la carga para no competir con el arranque.
    if (view.document.readyState === "complete") {
        register();
    } else {
        view.addEventListener("load", register, { once: true });
    }
}
