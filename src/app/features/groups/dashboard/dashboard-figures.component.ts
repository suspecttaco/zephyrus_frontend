import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { NetBalance } from "@app/core/balances";
import { PROGRESS_META, reportErrorText } from "@app/core/budgets";
import { formatMoney, ProgressBarComponent, ValueFlashDirective, type BlockState } from "@app/shared";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import { FigureStatusComponent } from "./figure-status.component";
import type { LoansSummary } from "./household-dashboard-api.service";
import { budgetTotalView, monthName, netView, type BudgetReport, type ExpensePage } from "./household-dashboard-model";

export type FigureSource = "expenses" | "nets" | "budgets" | "debts" | "loans";

const CARD =
    "zx-item-in flex min-w-0 flex-col justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg";
const LABEL = "font-label text-label-md text-on-surface-variant";
const VALUE = "font-mono text-headline-md tabular-nums [overflow-wrap:anywhere]";

const LINK_CARD = `${CARD} transition duration-state-change hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`;

const NET_COLORS = {
    credit: "text-success",
    debit: "text-error",
    even: "text-on-surface",
    none: "text-on-surface",
} as const;

@Component({
    selector: "zx-dashboard-figures",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FigureStatusComponent, NgTemplateOutlet, ProgressBarComponent, RouterLink, ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-4"
            [attr.aria-label]="texts.figuresLabel"
        >
            <ng-template #expenseLabel>
                <span class="flex items-center justify-between gap-gutter-xs">
                    <span [class]="label">{{ texts.totalExpense }}</span>
                    <span class="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true"
                        >receipt_long</span
                    >
                </span>
            </ng-template>
            @if (expenses().status === "error") {
                <article [class]="card" data-testid="figure-expense" style="--zx-index: 1">
                    <ng-container [ngTemplateOutlet]="expenseLabel" />
                    <zx-figure-status [failed]="true" [error]="expenses().error" (retry)="retry.emit('expenses')" />
                </article>
            } @else {
                <a
                    [class]="linkCard"
                    routerLink="/reportes-hogar"
                    [queryParams]="{ vista: 'distribucion', periodo: 'mes', mes: month() }"
                    data-testid="figure-expense"
                    style="--zx-index: 1"
                >
                    <ng-container [ngTemplateOutlet]="expenseLabel" />
                    @if (expenses().status === "ready" && expenses().data; as page) {
                        <span class="zx-content-in flex flex-col gap-gutter-xs">
                            <span
                                [class]="value + ' text-on-surface'"
                                data-testid="figure-value"
                                [zxValueFlash]="page.totalInCents"
                                >{{ money(page.totalInCents) }}</span
                            >
                            <span class="font-body text-body-md text-on-surface-variant tabular-nums">{{
                                texts.expenseCount(page.total, monthLabel())
                            }}</span>
                        </span>
                    } @else {
                        <zx-figure-status />
                    }
                </a>
            }

            <article [class]="card" data-testid="figure-net" style="--zx-index: 2">
                <div class="flex items-center justify-between gap-gutter-xs">
                    <span [class]="label">{{ texts.netBalance }}</span>
                    <span class="material-symbols-outlined text-[18px]" [class]="netColor()" aria-hidden="true">{{
                        net()?.icon ?? "trending_up"
                    }}</span>
                </div>
                @if (net(); as view) {
                    <div class="zx-content-in flex flex-col gap-gutter-xs">
                        <p [class]="value + ' ' + netColor()" data-testid="figure-value">{{ view.value }}</p>
                        <p class="font-body text-body-md text-on-surface-variant">{{ view.note }}</p>
                    </div>
                } @else {
                    <zx-figure-status
                        [failed]="nets().status === 'error'"
                        [error]="nets().error"
                        (retry)="retry.emit('nets')"
                    />
                }
            </article>

            <article [class]="card" data-testid="figure-budget" style="--zx-index: 3">
                <div class="flex items-center justify-between gap-gutter-xs">
                    <span [class]="label">{{ texts.budget }}</span>
                    @if (budget()?.kind === "budget") {
                        <span class="font-label text-label-md text-primary tabular-nums" data-testid="budget-percent">{{
                            budgetPercent()
                        }}</span>
                    }
                </div>
                @if (budget(); as view) {
                    @if (view.kind === "budget") {
                        <div class="zx-content-in flex flex-col gap-gutter-sm">
                            <p [class]="value + ' text-on-surface'" data-testid="figure-value">{{ view.limit }}</p>
                            <zx-progress-bar
                                [slim]="true"
                                [neutralTrack]="true"
                                [value]="view.value"
                                [variant]="meta(view.state).variant"
                                [label]="texts.budgetUsed(view.percent)"
                                [valueText]="texts.budgetState(view.percent, meta(view.state).label)"
                            />
                        </div>
                    } @else {
                        <p class="zx-content-in font-body text-body-md text-on-surface-variant" data-testid="no-budget">
                            {{ texts.noBudget }}
                        </p>
                    }
                } @else {
                    <zx-figure-status
                        [failed]="budgets().status === 'error'"
                        [error]="budgets().error"
                        [message]="budgetError()?.message"
                        [retryable]="budgetError()?.retryable ?? true"
                        (retry)="retry.emit('budgets')"
                    />
                }
            </article>

            <article [class]="card" data-testid="figure-commitments" style="--zx-index: 4">
                <div class="flex items-center justify-between gap-gutter-xs">
                    <span [class]="label">{{ texts.commitments }}</span>
                    <span class="material-symbols-outlined text-[18px] text-secondary" aria-hidden="true">home</span>
                </div>
                @if (commitments(); as data) {
                    <div class="zx-content-in flex flex-col gap-gutter-xs">
                        <p [class]="value + ' text-on-surface'" data-testid="figure-value">
                            {{ texts.activeCount(data.debts + data.loans) }}
                        </p>
                        <a
                            class="inline-flex min-h-11 items-center gap-1 self-start font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                            routerLink="/deudas"
                            data-testid="commitments-link"
                        >
                            <span>{{ texts.commitmentsLink(data.debts, data.loans) }}</span>
                            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">arrow_forward</span>
                        </a>
                    </div>
                } @else {
                    <zx-figure-status
                        [failed]="debts().status === 'error' || loans().status === 'error'"
                        [error]="debts().error ?? loans().error"
                        (retry)="retryCommitments()"
                    />
                }
            </article>
        </section>
    `,
})
export class DashboardFiguresComponent {
    readonly month = input.required<string>();
    readonly myId = input<string | null>(null);
    readonly expenses = input.required<BlockState<ExpensePage>>();
    readonly nets = input.required<BlockState<NetBalance[]>>();
    readonly budgets = input.required<BlockState<BudgetReport>>();
    readonly debts = input.required<BlockState<number>>();
    readonly loans = input.required<BlockState<LoansSummary>>();
    readonly retry = output<FigureSource>();

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly card = CARD;
    protected readonly linkCard = LINK_CARD;
    protected readonly label = LABEL;
    protected readonly value = VALUE;
    protected readonly monthLabel = computed(() => monthName(this.month()));
    protected readonly net = computed(() => {
        const state = this.nets();
        return state.status === "ready" && state.data !== null ? netView(state.data, this.myId()) : null;
    });
    protected readonly netColor = computed(() => NET_COLORS[this.net()?.tone ?? "none"]);
    protected readonly budget = computed(() => {
        const state = this.budgets();
        return state.status === "ready" && state.data !== null ? budgetTotalView(state.data) : null;
    });
    protected readonly budgetPercent = computed(() => {
        const view = this.budget();
        return view?.kind === "budget" ? view.percent : "";
    });
    protected readonly budgetError = computed(() => reportErrorText(this.budgets().error));
    protected readonly commitments = computed(() => {
        const debts = this.debts();
        const loans = this.loans();
        return debts.status === "ready" && debts.data !== null && loans.status === "ready" && loans.data !== null
            ? { debts: debts.data, loans: loans.data.count }
            : null;
    });

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected meta(state: keyof typeof PROGRESS_META) {
        return PROGRESS_META[state];
    }

    protected retryCommitments(): void {
        if (this.debts().status === "error") {
            this.retry.emit("debts");
        }
        if (this.loans().status === "error") {
            this.retry.emit("loans");
        }
    }
}
