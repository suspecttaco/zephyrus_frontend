import { Dialog } from "@angular/cdk/dialog";
import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    Injector,
    computed,
    inject,
    signal,
    viewChild,
} from "@angular/core";
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet, type ActivatedRouteSnapshot } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { NoticeWatcher, UnreadCountService } from "@app/core/notifications";
import { LiveNotices, RealtimeClient } from "@app/core/realtime";
import { filter } from "rxjs";
import { AppHeaderComponent } from "./app-header.component";
import { HouseholdSwitcherComponent } from "./household-switcher.component";
import { availableNavItems, listItems, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";
import { openNavDrawer } from "./nav-drawer.component";
import { SHELL_TEXTS } from "./shell-texts";
import { SidebarComponent } from "./sidebar.component";
import { TimeZoneProposalComponent } from "./time-zone-proposal.component";

const MAIN_WIDTH = {
    default: "max-w-content p-gutter-md lg:p-gutter-xl",
    // Solo el relleno lateral cambia; el vertical de escritorio se conserva para que el contenido no suba al pasar de una vista a otra.
    wide: "max-w-wide px-3 sm:px-gutter-md lg:px-gutter-lg lg:py-gutter-xl",
} as const;

export type ShellLayout = keyof typeof MAIN_WIDTH;

function pathOf(url: string): string {
    return url.split(/[?#]/)[0] ?? url;
}

function layoutOf(root: ActivatedRouteSnapshot): ShellLayout {
    let found: ShellLayout = "default";
    for (let node: ActivatedRouteSnapshot | null = root; node !== null; node = node.firstChild) {
        if (node.routeConfig?.data?.["layout"] === "wide") {
            found = "wide";
        }
    }
    return found;
}

@Component({
    selector: "zx-shell",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AppHeaderComponent,
        HouseholdSwitcherComponent,
        RouterOutlet,
        SidebarComponent,
        TimeZoneProposalComponent,
    ],
    host: { class: "zx-below-banner-pad block min-h-dvh bg-background text-on-background" },
    template: `
        <a
            href="#contenido"
            class="sr-only focus:not-sr-only focus:fixed focus:left-gutter-md focus:top-gutter-md focus:z-[1200] focus:rounded focus:bg-primary focus:px-gutter-md focus:py-gutter-sm focus:font-label focus:text-label-lg focus:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            (click)="skip($event)"
            >{{ texts.skipToContent }}</a
        >
        <div class="lg:flex">
            <zx-sidebar [items]="sidebarItems()" />
            <div class="zx-below-banner-min-h flex min-h-dvh min-w-0 flex-1 flex-col">
                <zx-app-header (menuRequested)="openMenu()">
                    <zx-household-switcher zxHouseholdSlot />
                </zx-app-header>
                <main
                    #main
                    id="contenido"
                    tabindex="-1"
                    class="mx-auto w-full flex-1 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] focus:outline-none"
                    [class]="mainClasses()"
                    [attr.data-layout]="layout()"
                >
                    <zx-time-zone-proposal />
                    <div #route [attr.data-route-key]="routeKey()">
                        <router-outlet />
                    </div>
                </main>
            </div>
        </div>
    `,
})
export class ShellComponent {
    private readonly router = inject(Router);
    private readonly dialog = inject(Dialog);
    private readonly injector = inject(Injector);
    private readonly unread = inject(UnreadCountService);
    private readonly main = viewChild.required<ElementRef<HTMLElement>>("main");
    private readonly route = viewChild.required<ElementRef<HTMLElement>>("route");

    protected readonly texts = SHELL_TEXTS;
    private readonly available = availableNavItems(
        SHELL_NAV_ITEMS,
        inject(ActivatedRoute).routeConfig?.children?.map((child) => child.path) ?? [],
    );
    private readonly role = inject(AuthService).role;
    // El rol puede cambiar con la sesión abierta: la lista se recalcula y el panel móvil comparte la misma.
    protected readonly sidebarItems = computed(() => listItems(visibleNavItems(this.available, this.role())));
    protected readonly routeKey = signal<string | null>(null);
    protected readonly layout = signal<ShellLayout>("default");
    protected readonly mainClasses = computed(() => MAIN_WIDTH[this.layout()]);

    constructor() {
        const destroyed = inject(DestroyRef);
        const navigation = this.router.events
            .pipe(filter((event) => event instanceof NavigationEnd))
            .subscribe((event) => {
                this.onNavigated(pathOf(event.urlAfterRedirects));
            });
        destroyed.onDestroy(() => {
            navigation.unsubscribe();
        });

        inject(ActiveGroup).load();
        const realtime = inject(RealtimeClient);
        const liveNotices = inject(LiveNotices);
        const watcher = inject(NoticeWatcher);
        watcher.start();
        liveNotices.start();
        void this.unread.refresh({ reason: "manual" });
        this.unread.startPolling();
        realtime.start();
        // Sin shell no hay sesión que atender: el canal, el sondeo y los avisos se detienen juntos.
        destroyed.onDestroy(() => {
            realtime.stop();
            liveNotices.stop();
            watcher.stop();
            this.unread.stopPolling();
        });
    }

    protected skip(event: Event): void {
        event.preventDefault();
        this.focusMain();
    }

    protected openMenu(): void {
        openNavDrawer(this.dialog, this.injector, this.sidebarItems());
    }

    private onNavigated(path: string): void {
        const previous = this.routeKey();
        this.routeKey.set(path);
        this.layout.set(layoutOf(this.router.routerState.snapshot.root));
        if (previous === null || previous === path) {
            return;
        }
        // Se reinicia la animación sobre el mismo contenedor: recrearlo instanciaría dos veces la pantalla nueva.
        const element = this.route().nativeElement;
        element.classList.remove("zx-route-enter");
        element.getBoundingClientRect();
        element.classList.add("zx-route-enter");
        this.focusMain();
    }

    private focusMain(): void {
        this.main().nativeElement.focus({ preventScroll: true });
    }
}
