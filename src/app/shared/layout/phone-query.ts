import { BreakpointObserver } from "@angular/cdk/layout";
import { inject, type Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { map } from "rxjs";

export const PHONE_QUERY = "(max-width: 767.98px)";

export const NARROW_QUERY = "(max-width: 639.98px)";

export function injectIsPhone(): Signal<boolean> {
    return injectMatches(PHONE_QUERY);
}

export function injectIsNarrow(): Signal<boolean> {
    return injectMatches(NARROW_QUERY);
}

function injectMatches(query: string): Signal<boolean> {
    return toSignal(
        inject(BreakpointObserver)
            .observe(query)
            .pipe(map((state) => state.matches)),
        { initialValue: false },
    );
}
