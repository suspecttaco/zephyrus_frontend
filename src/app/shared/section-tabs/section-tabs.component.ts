import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink, type Params } from "@angular/router";

export interface SectionTab {
    key: string;
    label: string;
    path: string | readonly string[];
    queryParams?: Params;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TAB = "flex items-center justify-center whitespace-nowrap font-label transition duration-state-change";
// La barra de contactos dibuja esquinas de `rounded-lg`/`rounded-md` y texto `label-lg` a cualquier ancho.
const SHAPES = {
    pill: {
        list: "rounded-full",
        tab: `${TAB} min-h-11 rounded-full px-gutter-md text-label-md md:min-h-0 md:py-2 md:text-label-lg`,
    },
    segmented: { list: "rounded-lg", tab: `${TAB} min-h-11 rounded-md px-gutter-md text-label-lg md:min-h-0 md:py-2` },
} as const;

@Component({
    selector: "zx-section-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block" },
    template: `
        <div
            class="grid border border-outline-variant bg-surface-container p-1"
            [class]="shapes[shape()].list + (items().length === 3 ? ' grid-cols-3' : ' grid-cols-2')"
            role="tablist"
            [attr.aria-label]="ariaLabel()"
            data-testid="section-tabs"
        >
            @for (item of items(); track item.key) {
                <a
                    role="tab"
                    [id]="idPrefix() + '-' + item.key"
                    [routerLink]="item.path"
                    [queryParams]="item.queryParams"
                    [attr.aria-selected]="item.key === active() ? 'true' : 'false'"
                    [attr.aria-current]="item.key === active() ? 'page' : null"
                    [attr.aria-controls]="panelId()"
                    [attr.tabindex]="item.key === active() ? 0 : -1"
                    [attr.data-testid]="'section-tab-' + item.key"
                    [class]="
                        shapes[shape()].tab +
                        (items().length === 3 ? ' max-md:px-0.5' : '') +
                        ' ' +
                        (item.key === active()
                            ? 'bg-surface text-on-surface shadow-sm'
                            : 'text-on-surface-variant hover:text-on-surface') +
                        ' ' +
                        focus
                    "
                    (keydown)="onKey($event)"
                    >{{ item.label }}</a
                >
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
    readonly shape = input<"pill" | "segmented">("pill");

    protected readonly focus = FOCUS;
    protected readonly shapes = SHAPES;

    // Activación manual: las flechas solo mueven el foco; Enter sigue el enlace.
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
        const list = origin.parentElement;
        list?.querySelector<HTMLElement>(`[data-testid="section-tab-${target.key}"]`)?.focus();
    }
}
