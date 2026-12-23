import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { categoryIcon } from "@app/core/expense-categories";
import { BadgeComponent, formatMoney, type BadgeTone } from "@app/shared";
import { civilRangeLabel } from "./reports-format";
import { budgetPeriodRange, budgetPhase, monthOfBudget, type Budget, type BudgetPhase } from "./reports-model";
import { REPORTS_TEXTS } from "./reports-texts";
import { LINK_ACTION } from "./reports-ui";

const PHASE_TONES: Record<BudgetPhase, BadgeTone> = { active: "success", future: "info", ended: "neutral" };

@Component({
    selector: "zx-budget-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, RouterLink],
    host: { class: "block" },
    template: `
        <div
            class="flex flex-col gap-gutter-sm py-gutter-md sm:flex-row sm:items-center sm:justify-between"
            data-testid="budget-row"
        >
            <div class="flex min-w-0 items-start gap-gutter-sm">
                <span class="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-primary" aria-hidden="true">{{
                    icon()
                }}</span>
                <div class="flex min-w-0 flex-col gap-0.5">
                    <p class="m-0 font-label text-title-md text-on-surface [overflow-wrap:anywhere]">{{ name() }}</p>
                    <p class="m-0 font-label text-label-sm text-on-surface-variant tabular-nums" data-testid="period">
                        {{ period() }}
                    </p>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-gutter-sm">
                <span class="font-mono text-body-md font-medium text-on-surface tabular-nums" data-testid="limit">{{
                    limit()
                }}</span>
                <zx-badge [tone]="tone()" data-testid="phase">{{ phaseLabel() }}</zx-badge>
                <a [class]="linkClasses" [routerLink]="['/presupuestos']" [queryParams]="{ mes: month() }">{{
                    texts.pickMonth
                }}</a>
            </div>
        </div>
    `,
})
export class BudgetRowComponent {
    readonly budget = input.required<Budget>();
    readonly categoryName = input<string | null>(null);
    readonly now = input.required<Date>();

    protected readonly texts = REPORTS_TEXTS.budgets;
    protected readonly linkClasses = LINK_ACTION;
    protected readonly name = computed(() => this.categoryName() ?? this.texts.deletedCategory);
    protected readonly icon = computed(() => categoryIcon(this.categoryName() ?? undefined));
    protected readonly phase = computed(() => budgetPhase(this.budget(), this.now()));
    protected readonly phaseLabel = computed(() => this.texts.phases[this.phase()]);
    protected readonly tone = computed(() => PHASE_TONES[this.phase()]);
    protected readonly limit = computed(() => formatMoney(this.budget().limitAmountInCents));
    protected readonly month = computed(() => monthOfBudget(this.budget()));
    protected readonly period = computed(() => {
        const { first, last } = budgetPeriodRange(this.budget());
        return civilRangeLabel(first, last);
    });
}
