import { afterNextRender, effect, inject, Injector, type Signal } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";

// El token sale de la barra de direcciones antes de cualquier petición; con el enrutador, para que tampoco
// quede en su URL (que se copia a `retorno` si la sesión termina aquí).
export function takeLinkToken(): { token: string | null; cleaned: Promise<unknown> } {
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    const fragment = route.snapshot.fragment;
    return {
        token: new URLSearchParams(fragment ?? "").get("token") ?? null,
        cleaned: fragment === null ? Promise.resolve() : router.navigate([], { relativeTo: route, replaceUrl: true }),
    };
}

export function focusTitleOnChange(state: Signal<string>): void {
    const injector = inject(Injector);
    const initial = state();
    let moved = false;
    effect(() => {
        if (state() === initial && !moved) {
            return;
        }
        moved = true;
        afterNextRender(
            () => {
                document.getElementById("link-title")?.focus();
            },
            { injector },
        );
    });
}
