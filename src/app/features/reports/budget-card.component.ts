import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { categoryIcon, resolvedName } from "@app/core/categories";
import { formatMoney, ProgressBarComponent, ValueFlashDirective } from "@app/shared";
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
    imports: [ProgressBarComponent, ValueFlashDirective],
    host: { class: "block h-full min-w-0" },
    template: `
        <article
            class="flex h-full flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.data-state]="state()"
            data-testid="budget-card"
        >
            <div class="flex items-start justify-between gap-gutter-sm">
                <div class="flex min-w-0 items-start gap-gutter-sm">
                    <span
                        class="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-primary"
                        aria-hidden="true"
                        >{{ icon() }}</span
                    >
                    <div class="flex min-w-0 flex-col gap-0.5">
                        <h2 class="font-label text-title-md text-on-surface [overflow-wrap:anywhere]">
                            {{ name() }}
                        </h2>
                        <span
                            class="font-label text-label-sm text-on-surface-variant tabular-nums"
                            data-testid="period"
                            >{{ period() }}</span
                        >
                    </div>
                </div>
                <span
                    class="shrink-0 whitespace-nowrap font-mono text-title-md font-medium tabular-nums"
                    [class]="tone()"
                    data-testid="percent"
                    >{{ percent() }}</span
                >
            </div>
            <zx-progress-bar
                [label]="barLabel()"
                [value]="row().usedPercent"
                [variant]="meta().variant"
                [neutralTrack]="true"
                [valueText]="texts.usedText(percent())"
            />
            <div class="flex flex-col gap-1">
                <span
                    class="font-mono text-body-md font-medium text-on-surface tabular-nums"
                    data-testid="amounts"
                    [zxValueFlash]="row().consumedInCents"
                    [zxValueFlashKey]="'budget:' + row().budgetId"
                    >{{ consumed() }}&ngsp;<span class="font-body text-on-surface-variant">{{ limit() }}</span></span
                >
                <div
                    class="inline-flex items-center gap-1 font-label text-label-md"
                    [class]="tone()"
                    data-testid="state"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{ meta().icon }}</span>
                    <span>{{ meta().label }}</span>
                </div>
                @if (message(); as text) {
                    <span class="font-label text-label-sm" [class]="tone()" data-testid="message">{{ text }}</span>
                }
                @if (longPeriod()) {
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="long-period">{{
                        texts.longPeriod
                    }}</span>
                }
            </div>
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
    protected readonly icon = computed(() => categoryIcon(this.row().categoryId));
    protected readonly name = computed(() => resolvedName(this.row().categoryName) ?? this.texts.deletedCategory);
    protected readonly percent = computed(() =>
        formatPercent(this.row().usedPercent, { exceeded: this.row().exceeded }),
    );
    protected readonly period = computed(() => {
        const { first, last } = budgetPeriodRange(this.row());
        return civilRangeLabel(first, last);
    });
    protected readonly consumed = computed(() => formatMoney(this.row().consumedInCents));
    protected readonly limit = computed(() => this.texts.ofLimit(formatMoney(this.row().limitInCents)));
    protected readonly barLabel = computed(() => `${this.name()}: ${this.meta().label}`);
    protected readonly message = computed(() => {
        const state = this.state();
        if (state === "exceeded") {
            return this.texts.exceededBy(formatMoney(this.row().deviationInCents));
        }
        return state === "warning" ? this.texts.warning : null;
    });
}
