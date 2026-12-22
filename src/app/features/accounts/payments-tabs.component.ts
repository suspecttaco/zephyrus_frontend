import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { PAYMENTS_TABS_TEXTS } from "./payments-tabs-texts";

export type PaymentsTab = "cortes" | "recurrentes";

const TABS: readonly { tab: PaymentsTab; path: string; label: string }[] = [
    { tab: "cortes", path: "/cortes", label: PAYMENTS_TABS_TEXTS.cutoffs },
    { tab: "recurrentes", path: "/pagos-recurrentes", label: PAYMENTS_TABS_TEXTS.recurring },
];

export const PAYMENTS_PANEL_ID = "payments-panel";
export const paymentsTabId = (tab: PaymentsTab, segmented = false) =>
    segmented ? `payments-segment-${tab}` : `payments-tab-${tab}`;

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-payments-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block" },
    template: `
        <div
            class="flex items-center gap-gutter-xs overflow-x-auto border-b border-outline-variant"
            [class.max-md:hidden]="layout() === 'responsive'"
            role="tablist"
            [attr.aria-label]="texts.tabsLabel"
            data-testid="payments-tabs-bar"
        >
            @for (item of items(); track item.tab) {
                <a
                    role="tab"
                    [id]="item.id"
                    [routerLink]="item.path"
                    [attr.aria-selected]="item.selected ? 'true' : 'false'"
                    [attr.aria-controls]="panelId"
                    [attr.tabindex]="item.selected ? 0 : -1"
                    [attr.data-testid]="'payments-tab-' + item.tab"
                    class="whitespace-nowrap border-b-2 px-gutter-md py-gutter-sm font-label text-label-lg transition-colors duration-state-change"
                    [class]="
                        (item.selected
                            ? 'border-primary text-primary'
                            : 'border-transparent text-on-surface-variant hover:text-on-surface') +
                        ' ' +
                        focus
                    "
                    (keydown)="onKey($event)"
                    >{{ item.label }}</a
                >
            }
        </div>
        @if (layout() === "responsive") {
            <div
                class="grid grid-cols-2 rounded-lg border border-outline-variant bg-surface-container p-1 md:hidden"
                role="tablist"
                [attr.aria-label]="texts.tabsLabel"
                data-testid="payments-tabs-segmented"
            >
                @for (item of segments(); track item.tab) {
                    <a
                        role="tab"
                        [id]="item.id"
                        [routerLink]="item.path"
                        [attr.aria-selected]="item.selected ? 'true' : 'false'"
                        [attr.aria-controls]="panelId"
                        [attr.tabindex]="item.selected ? 0 : -1"
                        [attr.data-testid]="'payments-segment-' + item.tab"
                        class="flex min-h-11 items-center justify-center rounded-md font-label text-label-lg transition-colors duration-state-change"
                        [class]="
                            (item.selected
                                ? 'border border-outline-variant/60 bg-surface font-semibold text-on-surface shadow-sm'
                                : 'font-medium text-on-surface-variant hover:text-on-surface') +
                            ' ' +
                            focus
                        "
                        (keydown)="onKey($event)"
                        >{{ item.label }}</a
                    >
                }
            </div>
        }
    `,
})
export class PaymentsTabsComponent {
    readonly active = input.required<PaymentsTab>();
    // «bar» pinta solo la barra subrayada; «responsive» la cambia por el control de dos columnas bajo 768 px.
    readonly layout = input<"bar" | "responsive">("bar");

    protected readonly texts = PAYMENTS_TABS_TEXTS;
    protected readonly panelId = PAYMENTS_PANEL_ID;
    protected readonly focus = FOCUS;
    protected readonly items = computed(() => this.build(false));
    protected readonly segments = computed(() => this.build(true));

    private build(segmented: boolean) {
        return TABS.map((item) => ({
            ...item,
            id: paymentsTabId(item.tab, segmented),
            selected: item.tab === this.active(),
        }));
    }

    // Activación manual: las flechas solo mueven el foco; Enter sigue el enlace.
    protected onKey(event: KeyboardEvent): void {
        const origin = event.currentTarget as HTMLElement;
        const focused = origin.getAttribute("data-testid") ?? "";
        const current = Math.max(
            TABS.findIndex((item) => focused.endsWith(`-${item.tab}`)),
            0,
        );
        const last = TABS.length - 1;
        const next =
            event.key === "ArrowRight"
                ? (current + 1) % TABS.length
                : event.key === "ArrowLeft"
                  ? (current + last) % TABS.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? last
                      : null;
        const target = next === null ? undefined : TABS[next];
        if (target === undefined) {
            return;
        }
        event.preventDefault();
        const list = origin.parentElement;
        list?.querySelector<HTMLElement>(`[data-testid$="-${target.tab}"]`)?.focus();
    }
}
