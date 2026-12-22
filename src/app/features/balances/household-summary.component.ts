import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import type { AnimationCallbackEvent } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { percentOf, type HouseholdSummary } from "@app/core/balances";
import { categoryIcon, ExpenseCategories } from "@app/core/expense-categories";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    AvatarComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    leaveItem,
    ValueFlashDirective,
} from "@app/shared";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";
import type { BlockState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";

const MAX_STAGGER = 8;

interface CategoryRow {
    id: string;
    name: string;
    icon: string;
    count: number;
    amount: string;
    percent: number;
}

interface PayerRow {
    id: string;
    name: string;
    mine: boolean;
    count: number;
    amount: string;
}

@Component({
    selector: "zx-household-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        BalancesSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block min-w-0" },
    template: `
        <aside
            class="flex flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-lg"
            [attr.aria-label]="texts.summaryTitle"
            [attr.aria-busy]="state().status === 'loading'"
        >
            <div class="flex flex-col gap-gutter-xs">
                <h2 id="summary-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.summaryTitle }}
                </h2>
                @if (summary(); as data) {
                    @if (data.expenses.count > 0) {
                        <div class="zx-content-in flex flex-col gap-gutter-xs">
                            <span class="font-label text-label-sm text-on-surface-variant">{{ texts.totalLabel }}</span>
                            <span
                                class="whitespace-nowrap font-mono text-headline-md font-medium tabular-nums text-on-surface"
                                data-testid="summary-total"
                                [zxValueFlash]="totalText()"
                            >
                                {{ totalText() }}
                            </span>
                            <span
                                class="font-body text-body-md tabular-nums text-on-surface-variant"
                                data-testid="summary-count"
                            >
                                {{ texts.expenseCount(data.expenses.count) }}
                            </span>
                        </div>
                    }
                }
            </div>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (summary(); as data) {
                @if (data.expenses.count === 0) {
                    <zx-empty-state
                        icon="payments"
                        [title]="texts.summaryEmptyTitle"
                        [message]="texts.summaryEmptyMessage"
                    >
                        <a [class]="secondaryClasses" routerLink="/gastos-grupo">{{ texts.goToExpenses }}</a>
                    </zx-empty-state>
                } @else {
                    <div class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md">
                        <h3 class="font-label text-label-lg text-on-surface">{{ texts.byCategoryTitle }}</h3>
                        <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0">
                            @for (row of categoryRows(); track row.id; let index = $index) {
                                <li
                                    class="zx-item-in flex flex-col gap-1"
                                    data-testid="category-row"
                                    [style.--zx-index]="stagger(index)"
                                >
                                    <div class="flex items-center justify-between gap-gutter-sm">
                                        <span
                                            class="inline-flex min-w-0 items-center gap-1.5 font-body text-body-md text-on-surface"
                                        >
                                            <span
                                                class="material-symbols-outlined text-[16px] text-primary"
                                                aria-hidden="true"
                                                >{{ row.icon }}</span
                                            >
                                            <span class="[overflow-wrap:anywhere]">{{ row.name }}</span>
                                        </span>
                                        <span
                                            class="shrink-0 whitespace-nowrap font-mono text-body-md font-normal tabular-nums text-on-surface"
                                            >{{ row.amount }}</span
                                        >
                                    </div>
                                    <div
                                        class="h-2 w-full overflow-hidden rounded-full bg-surface-container"
                                        role="progressbar"
                                        [attr.aria-label]="texts.categoryProgress(row.name, row.percent)"
                                        aria-valuemin="0"
                                        aria-valuemax="100"
                                        [attr.aria-valuenow]="row.percent"
                                    >
                                        <div
                                            class="h-full rounded-full bg-primary transition-[width] duration-state-change motion-reduce:transition-none"
                                            data-testid="category-bar"
                                            [style.width.%]="row.percent"
                                        ></div>
                                    </div>
                                    <span class="font-label text-label-sm tabular-nums text-on-surface-variant">
                                        {{ texts.expenseCount(row.count) }} · {{ texts.percent(row.percent) }}
                                    </span>
                                </li>
                            }
                        </ul>
                    </div>

                    <div class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md">
                        <h3 class="font-label text-label-lg text-on-surface">{{ texts.byPayerTitle }}</h3>
                        @for (row of payerRows(); track row.id; let index = $index) {
                            <div
                                class="zx-item-in flex items-center justify-between gap-gutter-sm"
                                data-testid="payer-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex min-w-0 items-center gap-gutter-sm">
                                    <zx-avatar size="sm" [name]="row.name" [tone]="row.mine ? 'primary' : 'muted'" />
                                    <div class="flex min-w-0 flex-col">
                                        <span
                                            class="font-label text-label-md text-on-surface [overflow-wrap:anywhere]"
                                            >{{ row.name }}</span
                                        >
                                        <span class="font-label text-label-sm tabular-nums text-on-surface-variant">{{
                                            texts.expenseCount(row.count)
                                        }}</span>
                                    </div>
                                </div>
                                <span
                                    class="shrink-0 whitespace-nowrap font-mono text-body-md font-normal tabular-nums text-on-surface"
                                    >{{ row.amount }}</span
                                >
                            </div>
                        }
                        <span
                            class="pt-gutter-xs font-label text-label-sm tabular-nums text-on-surface-variant"
                            data-testid="summary-pending"
                        >
                            {{ pendingText() }}
                        </span>
                    </div>
                }
                @if (data.expenses.count === 0) {
                    <span
                        class="font-label text-label-sm tabular-nums text-on-surface-variant"
                        data-testid="summary-pending"
                    >
                        {{ pendingText() }}
                    </span>
                }
                @if (data.consistency.stale) {
                    <div class="zx-item-in" (animate.leave)="leave($event)">
                        <zx-alert variant="info" icon="info">{{ texts.staleNotice }}</zx-alert>
                    </div>
                }
            } @else {
                <zx-balances-skeleton kind="summary" />
            }
        </aside>
    `,
})
export class HouseholdSummaryComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly categories = inject(ExpenseCategories);

    readonly state = input.required<BlockState<HouseholdSummary>>();
    readonly retry = output();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly summary = computed(() => (this.state().status === "error" ? null : this.state().data));
    protected readonly totalText = computed(() => formatMoney(this.summary()?.expenses.totalInCents ?? 0));
    protected readonly pendingText = computed(() => {
        const settlements = this.summary()?.settlements;
        return settlements === undefined || settlements.pendingCount === 0
            ? this.texts.noPending
            : this.texts.pendingLine(settlements.pendingCount, formatMoney(settlements.pendingInCents));
    });
    protected readonly categoryRows = computed<CategoryRow[]>(() => {
        const expenses = this.summary()?.expenses;
        if (expenses === undefined) {
            return [];
        }
        return [...expenses.byCategory]
            .sort((a, b) => b.totalInCents - a.totalInCents)
            .map((entry) => {
                const known = this.categories.byId(entry.categoryId)?.name;
                return {
                    id: entry.categoryId,
                    name: known ?? this.texts.otherCategory,
                    icon: categoryIcon(known),
                    count: entry.count,
                    amount: formatMoney(entry.totalInCents),
                    percent: percentOf(entry.totalInCents, expenses.totalInCents),
                };
            });
    });
    protected readonly payerRows = computed<PayerRow[]>(() => {
        const expenses = this.summary()?.expenses;
        if (expenses === undefined) {
            return [];
        }
        const me = this.auth.user()?.id;
        return [...expenses.byPayer]
            .sort((a, b) => b.totalInCents - a.totalInCents)
            .map((entry) => ({
                id: entry.userId,
                name: entry.userId === me ? this.texts.you : this.directory.nameOf(entry.userId),
                mine: entry.userId === me,
                count: entry.count,
                amount: formatMoney(entry.totalInCents),
            }));
    });

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }
}
