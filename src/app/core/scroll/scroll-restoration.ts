import { ViewportScroller } from "@angular/common";
import { afterNextRender, inject, Injectable, Injector } from "@angular/core";
import { NavigationEnd, NavigationStart, Router } from "@angular/router";

const withoutModal = (url: string) => url.replace(/\([^)]*\)/g, "");

// Abrir o cerrar un modal solo cambia la salida auxiliar: la vista de atrás no debe moverse.
export function isModalOnlyChange(from: string, to: string): boolean {
    return from !== to && withoutModal(from) === withoutModal(to);
}

type Position = [number, number];

// Sustituye `scrollPositionRestoration: "enabled"`, que lleva al inicio también al cambiar solo el modal.
@Injectable({ providedIn: "root" })
export class ScrollRestoration {
    private readonly router = inject(Router);
    private readonly viewport = inject(ViewportScroller);
    private readonly injector = inject(Injector);
    private readonly positions = new Map<number, Position>();
    private currentId = 0;
    private currentUrl = "";
    private target: number | null = null;

    start(): void {
        this.currentUrl = this.router.url;
        this.router.events.subscribe((event) => {
            if (event instanceof NavigationStart) {
                this.target =
                    event.navigationTrigger === "popstate" ? (event.restoredState?.navigationId ?? null) : null;
                if (!isModalOnlyChange(this.currentUrl, event.url)) {
                    this.positions.set(this.currentId, this.viewport.getScrollPosition());
                }
            } else if (event instanceof NavigationEnd) {
                const modalOnly = isModalOnlyChange(this.currentUrl, event.urlAfterRedirects);
                this.currentUrl = event.urlAfterRedirects;
                this.currentId = event.id;
                if (!modalOnly) {
                    const position = (this.target !== null ? this.positions.get(this.target) : undefined) ?? [0, 0];
                    afterNextRender(
                        () => {
                            this.viewport.scrollToPosition(position);
                        },
                        { injector: this.injector },
                    );
                }
            }
        });
    }
}
