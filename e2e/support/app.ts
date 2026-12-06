import type { Page } from "@playwright/test";

// Aún no hay pantallas que pidan datos autenticados: se dispara una petición por el mismo
// cliente y los interceptores de la aplicación, tomándolo de la pantalla de inicio en modo desarrollo.
export function requestThroughApp(page: Page, path: string): Promise<void> {
    return page.evaluate((url) => {
        const ng = (
            window as unknown as {
                ng: {
                    getComponent: (el: Element) => {
                        auth: { api: { get: (p: string) => { subscribe: (o: object) => void } } };
                    };
                };
            }
        ).ng;
        const element = document.querySelector("zx-home-placeholder");
        if (!element) {
            throw new Error("zx-home-placeholder no está en la página");
        }
        ng.getComponent(element)
            .auth.api.get(url)
            .subscribe({ error: () => undefined });
    }, path);
}
