function reveal(id: string): HTMLElement | null {
    const target = document.getElementById(id);
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    // jsdom no implementa el desplazamiento.
    if (target !== null && "scrollIntoView" in target) {
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    }
    return target;
}

// Con `<base href="/">` un ancla suelta recargaría la aplicación: el salto se hace a mano.
export function jumpTo(event: Event, id: string): void {
    event.preventDefault();
    reveal(id)?.focus({ preventScroll: true });
}

export function showCard(): void {
    reveal("acceso-card");
}

export function toTop(): void {
    document.documentElement.scrollTop = 0;
}
