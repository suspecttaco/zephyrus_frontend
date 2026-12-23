// Con `<base href="/">` un ancla suelta recargaría la aplicación: el salto se hace a mano.
export function jumpTo(event: Event, id: string): void {
    event.preventDefault();
    const target = document.getElementById(id);
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    target?.focus({ preventScroll: true });
}

export function toTop(): void {
    document.documentElement.scrollTop = 0;
}
