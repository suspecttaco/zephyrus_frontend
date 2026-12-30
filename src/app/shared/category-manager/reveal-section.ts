import { afterNextRender, effect, inject, Injector } from "@angular/core";
import { ActivatedRoute } from "@angular/router";

function scrollToSection(target: HTMLElement): void {
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if ("scrollIntoView" in target) {
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    }
}

// Con esqueletos el documento es corto y el desplazamiento se recorta: espera a que todo resuelva.
export function revealSectionOnFragment(fragment: string, settled: () => boolean, anchor: () => HTMLElement): void {
    if (inject(ActivatedRoute).snapshot.fragment !== fragment) {
        return;
    }
    const injector = inject(Injector);
    const watch = effect(() => {
        if (!settled()) {
            return;
        }
        watch.destroy();
        afterNextRender(
            () => {
                // La navegación deja la vista arriba: otra posición es que la persona ya se desplazó.
                if (window.scrollY === 0) {
                    scrollToSection(anchor());
                }
            },
            { injector },
        );
    });
}
