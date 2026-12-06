export const SURFACE_EXIT_MS = 150;

// animationend no se dispara si la pestaña está oculta o el movimiento está anulado; el plazo asegura el cierre.
export function waitForExit(element: HTMLElement | null | undefined, timeoutMs = SURFACE_EXIT_MS + 50): Promise<void> {
    if (!element) {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        const finish = () => {
            clearTimeout(timer);
            element.removeEventListener("animationend", finish);
            resolve();
        };
        const timer = setTimeout(finish, timeoutMs);
        element.addEventListener("animationend", finish);
    });
}
