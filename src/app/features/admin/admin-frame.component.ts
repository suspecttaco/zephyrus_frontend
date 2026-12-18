import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    afterNextRender,
    inject,
    signal,
    viewChild,
} from "@angular/core";
import { Router, RouterOutlet } from "@angular/router";
import { AlertComponent, PageHeaderComponent, TabsComponent, paneClass, type TabOption } from "@app/shared";
import { ADMIN_TEXTS } from "./admin-texts";

export type AdminTab = "usuarios" | "auditoria";

const TAB_PREFIX = "adm-tab";
const PANEL_ID = "adm-panel";
const ORDER: readonly AdminTab[] = ["usuarios", "auditoria"];

@Component({
    selector: "zx-admin-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, PageHeaderComponent, RouterOutlet, TabsComponent],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="texts.subtitle" />
        <zx-alert variant="info" icon="lock" data-testid="privacy-note">{{ texts.privacy }}</zx-alert>
        <zx-tabs
            [idPrefix]="tabPrefix"
            [label]="texts.tabsLabel"
            [options]="tabOptions"
            [value]="tab()"
            (valueChange)="goTo($event)"
        />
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
    `,
})
export class AdminFrameComponent {
    private readonly router = inject(Router);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly pane = viewChild.required<ElementRef<HTMLElement>>("pane");

    protected readonly texts = ADMIN_TEXTS.frame;
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly panelId = PANEL_ID;
    protected readonly tabOptions: readonly TabOption[] = [
        { value: "usuarios", label: ADMIN_TEXTS.frame.tabUsers, controls: PANEL_ID },
        { value: "auditoria", label: ADMIN_TEXTS.frame.tabAudit, controls: PANEL_ID },
    ];
    protected readonly tab = signal<AdminTab>("usuarios");

    constructor() {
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
        this.show(path === "auditoria" ? "auditoria" : "usuarios");
    }

    protected goTo(value: string): void {
        const next: AdminTab = value === "auditoria" ? "auditoria" : "usuarios";
        if (next === this.tab()) {
            return;
        }
        const inTabs = document.activeElement?.closest("[role='tablist']") != null;
        void this.router.navigate(["/administracion", next]).then(() => {
            if (inTabs) {
                setTimeout(() => document.getElementById(`${TAB_PREFIX}-${next}`)?.focus({ preventScroll: true }), 80);
            }
        });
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
