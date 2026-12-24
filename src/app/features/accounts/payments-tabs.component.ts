import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { TAB_LIST, tabClass } from "@app/shared";
import { PAYMENTS_TABS_TEXTS } from "./payments-tabs-texts";

export type PaymentsTab = "cortes" | "recurrentes";

const TABS: readonly { tab: PaymentsTab; path: string; label: string }[] = [
    { tab: "cortes", path: "/cortes", label: PAYMENTS_TABS_TEXTS.cutoffs },
    { tab: "recurrentes", path: "/pagos-recurrentes", label: PAYMENTS_TABS_TEXTS.recurring },
];

export const PAYMENTS_PANEL_ID = "payments-panel";
export const paymentsTabId = (tab: PaymentsTab) => `payments-tab-${tab}`;

@Component({
    selector: "zx-payments-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block" },
    template: `
        <div [class]="list" role="tablist" [attr.aria-label]="texts.tabsLabel" data-testid="payments-tabs-bar">
            @for (item of items(); track item.tab) {
                <a
                    role="tab"
                    [id]="item.id"
                    [routerLink]="item.path"
                    [attr.aria-selected]="item.selected ? 'true' : 'false'"
                    [attr.aria-controls]="panelId"
                    [attr.tabindex]="item.selected ? 0 : -1"
                    [attr.data-testid]="'payments-tab-' + item.tab"
                    [class]="tabClass(item.selected)"
                    (keydown)="onKey($event)"
                    >{{ item.label }}</a
                >
            }
        </div>
    `,
})
export class PaymentsTabsComponent {
    readonly active = input.required<PaymentsTab>();

    protected readonly texts = PAYMENTS_TABS_TEXTS;
    protected readonly panelId = PAYMENTS_PANEL_ID;
    protected readonly list = TAB_LIST;
    protected readonly tabClass = tabClass;
    protected readonly items = computed(() =>
        TABS.map((item) => ({ ...item, id: paymentsTabId(item.tab), selected: item.tab === this.active() })),
    );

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
