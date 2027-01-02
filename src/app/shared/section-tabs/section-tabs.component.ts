import {
    afterNextRender,
    afterRenderEffect,
    ChangeDetectionStrategy,
    Component,
    DOCUMENT,
    ApplicationRef,
    ElementRef,
    inject,
    Injector,
    input,
} from "@angular/core";
import { NavigationEnd, Router, RouterLink, type Params } from "@angular/router";
import { filter, take, type Subscription } from "rxjs";
import { TAB_LIST, tabClass } from "../tabs/tab-styles";

export interface SectionTab {
    key: string;
    label: string;
    path: string | readonly string[];
    queryParams?: Params;
    badge?: string;
    // Nombre accesible cuando el texto visible no basta (el contador).
    ariaLabel?: string;
}

// Compartida entre barras: cambiar de sección puede destruir la que recibió la tecla.
let refocus: Subscription | undefined;

@Component({
    selector: "zx-section-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block" },
    template: `
        <div [class]="list" role="tablist" [attr.aria-label]="ariaLabel()" data-testid="section-tabs">
            @for (item of items(); track item.key) {
                <a
                    role="tab"
                    [id]="idPrefix() + '-' + item.key"
                    [routerLink]="item.path"
                    [queryParams]="item.queryParams"
                    [attr.aria-selected]="item.key === active() ? 'true' : 'false'"
                    [attr.aria-current]="item.key === active() ? 'page' : null"
                    [attr.aria-controls]="panelId()"
                    [attr.aria-label]="item.ariaLabel ?? null"
                    [attr.tabindex]="item.key === active() ? 0 : -1"
                    [attr.data-testid]="'section-tab-' + item.key"
                    [class]="tabClass(item.key === active())"
                    (keydown)="onKey($event)"
                    >{{ item.label }}
                    @if (item.badge; as badge) {
                        <span
                            class="zx-surface-in ml-gutter-xs inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-error px-gutter-xs font-label text-label-sm text-on-error"
                            aria-hidden="true"
                            data-testid="section-tab-badge"
                            >{{ badge }}</span
                        >
                    }
                </a>
            }
        </div>
    `,
})
export class SectionTabsComponent {
    readonly items = input.required<readonly SectionTab[]>();
    readonly active = input.required<string>();
    readonly ariaLabel = input.required<string>();
    readonly idPrefix = input("section-tab");
    readonly panelId = input<string | null>(null);

    private readonly router = inject(Router);
    private readonly injector = inject(ApplicationRef).injector.get(Injector);
    private readonly document = inject(DOCUMENT);

    // Cuando las pestañas no caben se desplazan dentro de su barra, sin ensanchar la página.
    protected readonly list = `${TAB_LIST} overflow-x-auto [scrollbar-width:none]`;
    protected readonly tabClass = tabClass;

    constructor() {
        const host = inject<ElementRef<HTMLElement>>(ElementRef);
        afterRenderEffect(() => {
            const key = this.active();
            this.items();
            const list = host.nativeElement.querySelector<HTMLElement>("[role=tablist]");
            const tab = list?.querySelector<HTMLElement>(`[data-testid="section-tab-${key}"]`);
            if (!list || !tab) {
                return;
            }
            const bar = list.getBoundingClientRect();
            const box = tab.getBoundingClientRect();
            list.scrollLeft += Math.max(0, box.right - bar.right) + Math.min(0, box.left - bar.left);
        });
    }

    protected onKey(event: KeyboardEvent): void {
        const items = this.items();
        const origin = event.currentTarget as HTMLElement;
        const current = Math.max(
            items.findIndex((item) => origin.getAttribute("data-testid") === `section-tab-${item.key}`),
            0,
        );
        const last = items.length - 1;
        const next =
            event.key === "ArrowRight"
                ? (current + 1) % items.length
                : event.key === "ArrowLeft"
                  ? (current + last) % items.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? last
                      : null;
        const target = next === null ? undefined : items[next];
        if (target === undefined) {
            return;
        }
        event.preventDefault();
        const tab = origin.parentElement?.querySelector<HTMLElement>(`[data-testid="section-tab-${target.key}"]`);
        if (!tab || tab === origin) {
            return;
        }
        tab.focus();
        this.keepFocus(tab.id);
        tab.click();
    }

    // El shell lleva el foco al contenido al navegar; la pestaña activa lo recupera cuando el destino ya se pintó.
    private keepFocus(id: string): void {
        refocus?.unsubscribe();
        const { document, injector } = this;
        refocus = this.router.events
            .pipe(
                filter((event) => event instanceof NavigationEnd),
                take(1),
            )
            .subscribe(() => {
                const restore = () => document.getElementById(id)?.focus({ preventScroll: true });
                afterNextRender(() => setTimeout(restore), { injector });
            });
    }
}
