import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { PROGRESS_META, reportErrorText, type ProgressState } from "@app/core/budgets";
import { ErrorStateComponent, ProgressBarComponent, SkeletonComponent, type BlockState } from "@app/shared";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import { budgetViews, monthName, type BudgetReport } from "./household-dashboard-model";

@Component({
    selector: "zx-dashboard-budgets",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, ProgressBarComponent, RouterLink, SkeletonComponent],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            style="--zx-index: 7"
            aria-labelledby="dashboard-budgets"
            data-testid="dashboard-budgets"
        >
            <div class="flex items-center justify-between gap-gutter-sm">
                <h2 id="dashboard-budgets" class="font-headline text-headline-md text-on-surface">
                    {{ texts.budgetsTitle }}
                </h2>
                <a
                    class="inline-flex min-h-11 items-center whitespace-nowrap font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                    routerLink="/presupuestos"
                    >{{ texts.adjust }}</a
                >
            </div>
            @if (state().status === "error") {
                <zx-error-state
                    [compact]="true"
                    [error]="state().error"
                    [message]="errorText()?.message"
                    [retryable]="errorText()?.retryable"
                    (retry)="retry.emit()"
                />
            } @else if (rows(); as list) {
                @if (list.length === 0) {
                    <p class="zx-content-in font-body text-body-md text-on-surface-variant" data-testid="budgets-empty">
                        {{ texts.noBudgets(monthLabel()) }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-md p-0">
                        @for (row of list; track row.id; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-xs"
                                [style.--zx-index]="index"
                                data-testid="budget-row"
                            >
                                <div class="flex items-center justify-between gap-gutter-sm">
                                    <span
                                        class="min-w-0 truncate font-label text-label-lg text-on-surface"
                                        [title]="row.name"
                                        >{{ row.name }}</span
                                    >
                                    <span
                                        class="shrink-0 font-mono text-label-md text-on-surface-variant tabular-nums"
                                        >{{ row.amounts }}</span
                                    >
                                </div>
                                <zx-progress-bar
                                    [slim]="true"
                                    [neutralTrack]="true"
                                    [value]="row.value"
                                    [variant]="meta(row.state).variant"
                                    [label]="row.name"
                                    [valueText]="texts.budgetState(row.percent, meta(row.state).label)"
                                />
                                <span class="sr-only">{{ texts.budgetState(row.percent, meta(row.state).label) }}</span>
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
        </section>
    `,
})
export class DashboardBudgetsComponent {
    readonly month = input.required<string>();
    readonly state = input.required<BlockState<BudgetReport>>();
    readonly retry = output();

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly monthLabel = computed(() => monthName(this.month()));
    protected readonly errorText = computed(() => reportErrorText(this.state().error));
    protected readonly rows = computed(() => {
        const state = this.state();
        return state.status === "ready" && state.data !== null ? budgetViews(state.data.rows) : null;
    });

    protected meta(state: ProgressState) {
        return PROGRESS_META[state];
    }
}
