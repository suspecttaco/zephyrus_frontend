import { inject } from "@angular/core";
import type { Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter, map } from "rxjs";

// La ruta auxiliar de los modales no cambia en qué vista está el usuario: el origen sigue siendo la ruta primaria.
export function withoutModal(url: string): string {
    return url.replace(/\([^)]*\)/g, "");
}

export function currentUrl(): Signal<string> {
    const router = inject(Router);
    return toSignal(
        router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => withoutModal(event.urlAfterRedirects)),
        ),
        { initialValue: withoutModal(router.url) },
    );
}
