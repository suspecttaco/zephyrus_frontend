import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    afterNextRender,
    computed,
    inject,
    signal,
    viewChild,
} from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { SectionTabsComponent, paneClass, type SectionTab } from "@app/shared";
import { ADMIN_TEXTS } from "./admin-texts";
import { FeedbackCount } from "./feedback/feedback-count.service";

export type AdminTab = "usuarios" | "auditoria" | "comentarios" | "soporte" | "novedades";

const TAB_PREFIX = "adm-tab";
const PANEL_ID = "adm-panel";
const ORDER: readonly AdminTab[] = ["usuarios", "auditoria", "comentarios", "soporte", "novedades"];

@Component({
    selector: "zx-admin-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterOutlet, SectionTabsComponent],
    providers: [FeedbackCount],
    // Mismo encaje de ancho que las demás vistas rediseñadas.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <section class="flex flex-col gap-gutter-sm">
                <div class="flex flex-col gap-gutter-xs">
                    <h1 class="font-headline text-headline-lg text-balance text-on-surface focus:outline-none">
                        {{ texts.title }}
                    </h1>
                    <p class="font-body text-body-md text-pretty text-on-surface-variant">{{ texts.subtitle }}</p>
                </div>
                <div
                    class="flex items-center gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
                    data-testid="privacy-note"
                >
                    <span
                        class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                        aria-hidden="true"
                        >lock</span
                    >
                    <span class="font-label text-label-md text-on-surface">{{ texts.privacy }}</span>
                </div>
                <zx-section-tabs
                    [idPrefix]="tabPrefix"
                    [panelId]="panelId"
                    [active]="tab()"
                    [items]="tabs()"
                    [ariaLabel]="texts.tabsLabel"
                />
            </section>
            <!-- El panel se alinea arriba; sin esta rejilla, en la columna flexible se encogería a su contenido. -->
            <div class="grid">
                <div
                    #pane
                    role="tabpanel"
                    [id]="panelId"
                    tabindex="-1"
                    class="zx-pane"
                    [attr.aria-labelledby]="tabPrefix + '-' + tab()"
                >
                    <router-outlet #outlet="outlet" (activate)="onActivate(outlet.activatedRoute.routeConfig?.path)" />
                </div>
            </div>
        </div>
    `,
})
export class AdminFrameComponent {
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly pane = viewChild.required<ElementRef<HTMLElement>>("pane");
    private readonly feedback = inject(FeedbackCount);

    protected readonly texts = ADMIN_TEXTS.frame;
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly panelId = PANEL_ID;
    protected readonly tabs = computed<readonly SectionTab[]>(() => {
        const badge = this.feedback.badge();
        return [
            { key: "usuarios", label: ADMIN_TEXTS.frame.tabUsers, path: "/administracion/usuarios" },
            { key: "auditoria", label: ADMIN_TEXTS.frame.tabAudit, path: "/administracion/auditoria" },
            {
                key: "comentarios",
                label: ADMIN_TEXTS.frame.tabFeedback,
                path: "/administracion/comentarios",
                ...(badge === null ? {} : { badge, ariaLabel: ADMIN_TEXTS.frame.tabFeedbackWithNew(badge) }),
            },
            { key: "soporte", label: ADMIN_TEXTS.frame.tabSupport, path: "/administracion/soporte" },
            { key: "novedades", label: ADMIN_TEXTS.frame.tabNews, path: "/administracion/novedades" },
        ];
    });
    protected readonly tab = signal<AdminTab>("usuarios");

    constructor() {
        this.feedback.refresh();
        // El shell mueve el foco al contenido en cada navegación; el título lo recupera una vez que ese movimiento ocurrió.
        afterNextRender(() => {
            setTimeout(() => {
                const title = this.host.nativeElement.querySelector("h1");
                title?.setAttribute("tabindex", "-1");
                title?.focus({ preventScroll: true });
            }, 0);
        });
    }

    protected onActivate(path: string | undefined): void {
        const section = path?.split("/")[0];
        this.show(ORDER.find((tab) => tab === section) ?? "usuarios");
    }

    private show(next: AdminTab): void {
        const previous = this.tab();
        this.tab.set(next);
        if (previous === next) {
            return;
        }
        const direction = ORDER.indexOf(next) > ORDER.indexOf(previous) ? "forward" : "backward";
        const element = this.pane().nativeElement;
        element.className = "zx-pane";
        element.getBoundingClientRect();
        element.className = paneClass(direction);
    }
}
