import { inject } from "@angular/core";
import type { Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import { filter, map } from "rxjs";
import { withoutModal } from "@app/shared/modal/without-modal";

export { withoutModal };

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
