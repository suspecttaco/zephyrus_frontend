import { inject } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { filter, type Observable } from "rxjs";

interface Closable {
    close(): void;
    closed: Observable<unknown>;
}

// closeOnNavigation de CDK solo escucha el historial del navegador, no las navegaciones del router.
export function closeOnRouterNavigation(ref: Closable, router: Router = inject(Router)): void {
    const subscription = router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
        ref.close();
    });
    ref.closed.subscribe({
        complete: () => {
            subscription.unsubscribe();
        },
    });
}
