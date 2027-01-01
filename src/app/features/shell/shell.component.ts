import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    DOCUMENT,
    computed,
    inject,
    signal,
    viewChild,
} from "@angular/core";
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet, type ActivatedRouteSnapshot } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { NoticeWatcher, UnreadCountService } from "@app/core/notifications";
import { ReleaseNotesNotice } from "@app/core/release-notes/release-notes-notice.service";
import { EmailChangeBannerComponent } from "@app/shared/account/email-change-banner.component";
import { filter } from "rxjs";
import { AppHeaderComponent } from "./app-header.component";
import { BottomNavComponent } from "./bottom-nav.component";
import { currentUrl, withoutModal } from "./current-url";
import { headerTitle } from "./header-title";
import { availableNavItems, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";
import { SHELL_TEXTS } from "./shell-texts";
import { TimeZoneProposalComponent } from "./time-zone-proposal.component";

const MAIN_WIDTH = {
    default: "max-w-content p-gutter-md lg:p-gutter-xl",
    // Solo el relleno lateral cambia; el vertical de escritorio se conserva para que el contenido no suba al pasar de una vista a otra.
    wide: "max-w-wide px-3 pt-gutter-md sm:px-gutter-md lg:px-gutter-lg lg:py-gutter-xl",
} as const;

export type ShellLayout = keyof typeof MAIN_WIDTH;

function pathOf(url: string): string {
    const primary = withoutModal(url);
    return primary.split(/[?#]/)[0] ?? primary;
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
        BottomNavComponent,
        EmailChangeBannerComponent,
        RouterOutlet,
        TimeZoneProposalComponent,
    ],
    host: { class: "zx-below-banner-pad flex min-h-dvh flex-col bg-background text-on-background" },
    template: `
        <a
            href="#contenido"
            class="sr-only focus:not-sr-only focus:fixed focus:left-gutter-md focus:top-gutter-md focus:z-[1200] focus:rounded focus:bg-primary focus:px-gutter-md focus:py-gutter-sm focus:font-label focus:text-label-lg focus:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            (click)="skip($event)"
            >{{ texts.skipToContent }}</a
        >
        <zx-app-header [items]="items()" [title]="title()" />
        <main
            #main
            id="contenido"
            tabindex="-1"
            class="mx-auto w-full flex-1 pb-[calc(env(safe-area-inset-bottom)+1rem)] focus:outline-none max-lg:pb-[calc(7rem+env(safe-area-inset-bottom))]"
            [class]="mainClasses()"
            [attr.data-layout]="layout()"
        >
            <zx-email-change-banner />
            <zx-time-zone-proposal />
            <div #route [attr.data-route-key]="routeKey()">
                <router-outlet />
            </div>
        </main>
        <zx-bottom-nav [items]="items()" />
        <router-outlet name="modal" />
    `,
})
export class ShellComponent {
    private readonly router = inject(Router);
    private readonly url = currentUrl();
    private readonly unread = inject(UnreadCountService);
    private readonly main = viewChild.required<ElementRef<HTMLElement>>("main");
    private readonly route = viewChild.required<ElementRef<HTMLElement>>("route");

    protected readonly texts = SHELL_TEXTS;
    private readonly available = availableNavItems(
        SHELL_NAV_ITEMS,
        inject(ActivatedRoute).routeConfig?.children?.map((child) => child.path) ?? [],
    );
    private readonly role = inject(AuthService).role;
    // El rol puede cambiar con la sesión abierta: la lista se recalcula y cabecera, barra y hoja comparten la misma.
    protected readonly items = computed(() => visibleNavItems(this.available, this.role()));
    protected readonly title = computed(() => headerTitle(this.items(), this.url()));
    protected readonly routeKey = signal<string | null>(null);
    protected readonly layout = signal<ShellLayout>("default");
    protected readonly mainClasses = computed(() => MAIN_WIDTH[this.layout()]);

    constructor() {
        const destroyed = inject(DestroyRef);
        // La barra inferior reserva espacio a los toasts mientras el shell está montado (ver styles.css).
        const root = inject(DOCUMENT).documentElement;
        root.classList.add("zx-bottom-bar");
        destroyed.onDestroy(() => {
            root.classList.remove("zx-bottom-bar");
        });
        const navigation = this.router.events
            .pipe(filter((event) => event instanceof NavigationEnd))
            .subscribe((event) => {
                this.onNavigated(pathOf(event.urlAfterRedirects));
            });
        destroyed.onDestroy(() => {
            navigation.unsubscribe();
        });

        inject(ActiveGroup).load();
        const news = inject(ReleaseNotesNotice);
        void news.check();
        destroyed.onDestroy(() => {
            news.cancel();
        });
        const watcher = inject(NoticeWatcher);
        watcher.start();
        void this.unread.refresh({ reason: "manual" });
        this.unread.startPolling();
        // El canal en vivo no se abre: el proxy de producción no reenvía WebSocket y solo quedaba reintentando.
        // Sin shell no hay sesión que atender: el sondeo y los avisos se detienen juntos.
        destroyed.onDestroy(() => {
            watcher.stop();
            this.unread.stopPolling();
        });
    }

    protected skip(event: Event): void {
        event.preventDefault();
        this.focusMain();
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
