import { computed, effect, inject, untracked, type Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";
import { parseHogar } from "./loans-investments-params";

// `?hogar=` se consume una sola vez: selecciona el hogar si es de la persona y se quita de la URL.
export function consumeHogar(): Signal<boolean> {
    const active = inject(ActiveGroup);
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    const query = toSignal(route.queryParamMap, { requireSync: true });
    const consuming = computed(() => query().has("hogar"));
    let consumed = false;
    effect(() => {
        if (active.status() !== "ready" || !consuming() || consumed) {
            return;
        }
        untracked(() => {
            consumed = true;
            const target = parseHogar(query());
            if (target !== null) {
                active.select(target);
            }
            void router.navigate([], {
                relativeTo: route,
                queryParams: { hogar: null },
                queryParamsHandling: "merge",
                replaceUrl: true,
            });
        });
    });
    return consuming;
}
