import { BreakpointObserver } from "@angular/cdk/layout";
import { inject, type Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { map } from "rxjs";

export const PHONE_QUERY = "(max-width: 767.98px)";

export function injectIsPhone(): Signal<boolean> {
    return toSignal(
        inject(BreakpointObserver)
            .observe(PHONE_QUERY)
            .pipe(map((state) => state.matches)),
        { initialValue: false },
    );
}
