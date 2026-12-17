import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { categoryIcon } from "@app/core/expense-categories";
import { CardDirective, formatMoney, ProgressBarComponent, ValueFlashDirective } from "@app/shared";
import { civilRangeLabel, formatPercent } from "./reports-format";
import { budgetPeriodRange, progressState, PROGRESS_META, type BudgetReportRow } from "./reports-model";
import { REPORTS_TEXTS } from "./reports-texts";

const TONES = {
    normal: "text-success",
    warning: "text-warning",
    exceeded: "text-error",
} as const;

@Component({
    selector: "zx-budget-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, ProgressBarComponent, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <article zxCard class="flex flex-col gap-gutter-sm" [attr.data-state]="state()" data-testid="budget-card">
            <header class="flex items-start justify-between gap-gutter-sm">
                <div class="flex min-w-0 items-center gap-gutter-sm">
                    <span class="material-symbols-outlined text-primary" aria-hidden="true">{{ icon() }}</span>
                    <div class="min-w-0">
                        <h3 class="m-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]">
                            {{ row().categoryName || texts.deletedCategory }}
                        </h3>
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="period">{{ period() }}</p>
                    </div>
                </div>
                <span class="whitespace-nowrap font-title text-title-md" [class]="tone()" data-testid="percent">{{
                    percent()
                }}</span>
            </header>
            <zx-progress-bar
                [label]="barLabel()"
                [value]="row().usedPercent"
                [variant]="meta().variant"
                [valueText]="texts.usedText(percent())"
            />
            <p
                class="m-0 font-label text-label-lg text-on-surface"
                data-testid="amounts"
                [zxValueFlash]="row().consumedInCents"
                [zxValueFlashKey]="'budget:' + row().budgetId"
            >
                {{ amounts() }}
            </p>
            <p
                class="m-0 flex items-center gap-gutter-xs font-label text-label-lg"
                [class]="tone()"
                data-testid="state"
            >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{ meta().icon }}</span>
                {{ meta().label }}
            </p>
            @if (message(); as text) {
                <p class="m-0 text-body-md" [class]="tone()" data-testid="message">{{ text }}</p>
            }
            @if (longPeriod()) {
                <p class="m-0 text-body-md text-on-surface-variant" data-testid="long-period">{{ texts.longPeriod }}</p>
            }
        </article>
    `,
})
export class BudgetCardComponent {
    readonly row = input.required<BudgetReportRow>();
    readonly longPeriod = input(false);

    protected readonly texts = REPORTS_TEXTS.budgets;
    protected readonly state = computed(() => progressState(this.row()));
    protected readonly meta = computed(() => PROGRESS_META[this.state()]);
    protected readonly tone = computed(() => TONES[this.state()]);
    protected readonly icon = computed(() => categoryIcon(this.row().categoryName));
    protected readonly percent = computed(() =>
        formatPercent(this.row().usedPercent, { exceeded: this.row().exceeded }),
    );
    protected readonly period = computed(() => {
        const { first, last } = budgetPeriodRange(this.row());
        return civilRangeLabel(first, last);
    });
    protected readonly amounts = computed(() =>
        this.texts.spentOf(formatMoney(this.row().consumedInCents), formatMoney(this.row().limitInCents)),
    );
    protected readonly barLabel = computed(
        () => `${this.row().categoryName || this.texts.deletedCategory}: ${this.meta().label}`,
    );
    protected readonly message = computed(() => {
        const state = this.state();
        if (state === "exceeded") {
            return this.texts.exceededBy(formatMoney(this.row().deviationInCents));
        }
        return state === "warning" ? this.texts.warning : null;
    });
}
