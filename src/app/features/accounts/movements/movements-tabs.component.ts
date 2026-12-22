import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { MOVEMENT_TEXTS } from "./movements-texts";

export type MovementsTab = "movimientos" | "plazos";

const TABS: readonly MovementsTab[] = ["movimientos", "plazos"];

export const tabId = (tab: MovementsTab) => `tab-${tab}`;
export const panelId = (tab: MovementsTab) => `panel-${tab}`;

@Component({
    selector: "zx-movements-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            class="flex items-center gap-gutter-xs overflow-x-auto border-b border-outline-variant pt-gutter-xs"
            role="tablist"
            [attr.aria-label]="texts.tabsLabel"
        >
            @for (item of items(); track item.tab) {
                <button
                    type="button"
                    role="tab"
                    (keydown)="onKey($event)"
                    class="whitespace-nowrap border-b-2 px-gutter-md py-gutter-sm font-label text-label-lg transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [class]="
                        item.selected
                            ? 'border-primary text-primary'
                            : 'border-transparent text-on-surface-variant hover:text-on-surface'
                    "
                    [id]="item.id"
                    [attr.aria-selected]="item.selected ? 'true' : 'false'"
                    [attr.aria-controls]="item.panel"
                    [attr.tabindex]="item.selected ? 0 : -1"
                    [attr.data-testid]="'tab-' + item.tab"
                    (click)="choose(item.tab)"
                >
                    {{ item.label }}
                </button>
            }
        </div>
    `,
})
export class MovementsTabsComponent {
    readonly active = input<MovementsTab>("movimientos");
    readonly movements = input<number | null>(null);
    readonly plans = input<number | null>(null);
    readonly selected = output<MovementsTab>();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly items = computed(() =>
        TABS.map((tab) => ({
            tab,
            id: tabId(tab),
            panel: panelId(tab),
            selected: tab === this.active(),
            label:
                tab === "movimientos"
                    ? MOVEMENT_TEXTS.tabMovements(this.movements())
                    : MOVEMENT_TEXTS.tabInstallments(this.plans()),
        })),
    );

    protected choose(tab: MovementsTab): void {
        if (tab !== this.active()) {
            this.selected.emit(tab);
        }
    }

    protected onKey(event: KeyboardEvent): void {
        const index = TABS.indexOf(this.active());
        const target =
            event.key === "ArrowRight"
                ? TABS[(index + 1) % TABS.length]
                : event.key === "ArrowLeft"
                  ? TABS[(index + TABS.length - 1) % TABS.length]
                  : event.key === "Home"
                    ? TABS[0]
                    : event.key === "End"
                      ? TABS[TABS.length - 1]
                      : null;
        if (target === null) {
            return;
        }
        event.preventDefault();
        this.selected.emit(target);
        const root = event.currentTarget as HTMLElement;
        queueMicrotask(() => root.querySelector<HTMLElement>(`#${tabId(target)}`)?.focus());
    }
}
