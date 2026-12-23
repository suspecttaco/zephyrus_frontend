import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { ActiveGroup } from "@app/core/groups";
import { formatMoney, ProgressBarComponent, ValueFlashDirective } from "@app/shared";
import { ListStatusBadgeComponent } from "./list-status-badge.component";
import { barValue, type ShoppingList } from "./shopping-model";
import { SHOPPING_TEXTS } from "./shopping-texts";

@Component({
    selector: "zx-list-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ListStatusBadgeComponent, ProgressBarComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="zx-content-in flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.status"
            data-testid="summary"
        >
            <div class="flex flex-wrap items-center gap-gutter-sm">
                <zx-list-status-badge [status]="list().status" />
                <span
                    class="min-w-0 font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                    data-testid="household"
                    >{{ household() }}</span
                >
            </div>
            <zx-progress-bar [label]="texts.listProgressLabel" [value]="bar()" [valueText]="progress()" />
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span
                    class="font-label text-label-lg text-on-surface"
                    data-testid="progress"
                    [zxValueFlash]="list().purchasedCount"
                    >{{ list().itemCount === 0 ? texts.noItemsYet : progress() }}</span
                >
                <span
                    class="font-mono text-title-md font-medium tabular-nums text-on-surface"
                    data-testid="spent"
                    [zxValueFlash]="list().spentInCents"
                    >{{ spent() }}</span
                >
            </div>
        </section>
    `,
})
export class ListSummaryComponent {
    private readonly active = inject(ActiveGroup);

    readonly list = input.required<ShoppingList>();

    protected readonly texts = SHOPPING_TEXTS.detail;
    protected readonly bar = computed(() => barValue(this.list()));
    protected readonly progress = computed(() =>
        this.texts.progress(this.list().purchasedCount, this.list().itemCount),
    );
    protected readonly spent = computed(() => this.texts.spent(formatMoney(this.list().spentInCents)));
    protected readonly household = computed(() => {
        const name = this.active.groups()?.find((group) => group.id === this.list().groupId)?.name;
        return name === undefined ? SHOPPING_TEXTS.householdFallback : SHOPPING_TEXTS.household(name);
    });
}
