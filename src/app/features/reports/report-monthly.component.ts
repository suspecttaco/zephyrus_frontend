import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { EmptyStateComponent, formatMoney, type BlockState } from "@app/shared";
import { CategoryBarsComponent } from "./category-bars.component";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent, type StatTone } from "./report-stat.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { ACCOUNT_TYPE_LABELS } from "./reports-format";
import type { MonthlyReport } from "./reports-model";
import { movementSeries, personOf } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-report-monthly",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CategoryBarsComponent, EmptyStateComponent, ReportBlockComponent, ReportTableComponent, StatComponent],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    [attr.aria-label]="texts.summaryRegion"
                >
                    <div
                        class="flex items-center gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-sm"
                    >
                        <span
                            class="material-symbols-outlined shrink-0 text-[18px] text-on-surface-variant"
                            aria-hidden="true"
                            >lock</span
                        >
                        <span class="font-label text-label-md text-on-surface-variant" data-testid="private-note">{{
                            reports.onlyYou
                        }}</span>
                    </div>
                    @if (isEmpty(report)) {
                        <zx-empty-state icon="receipt_long" [title]="texts.emptyTitle" [message]="texts.empty" />
                    } @else {
                        <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-3" data-testid="monthly-stats">
                            <zx-stat
                                [label]="texts.income"
                                [value]="signed(report.totalIncomeInCents)"
                                tone="positive"
                            />
                            <zx-stat
                                [label]="texts.expenses"
                                [value]="signed(-report.totalExpensesInCents)"
                                tone="negative"
                            />
                            <zx-stat
                                [label]="texts.net"
                                [value]="signed(report.netInCents)"
                                [tone]="toneOf(report.netInCents)"
                            />
                            <zx-stat
                                size="md"
                                [label]="texts.cardPayments"
                                [value]="money(report.cardPayments.totalInCents)"
                            />
                            @if (report.reimbursementsInCents !== 0) {
                                <zx-stat
                                    size="md"
                                    [label]="texts.reimbursements"
                                    [value]="money(report.reimbursementsInCents)"
                                />
                            }
                            @if (report.cashLoansInCents !== 0) {
                                <zx-stat
                                    size="md"
                                    [label]="texts.cashLoans"
                                    [value]="signed(report.cashLoansInCents)"
                                />
                            }
                            @if (report.loanRepaymentsInCents !== 0) {
                                <zx-stat
                                    size="md"
                                    [label]="texts.loanRepayments"
                                    [value]="money(report.loanRepaymentsInCents)"
                                />
                            }
                            @if (report.netAfterReimbursementsInCents !== report.netInCents) {
                                <zx-stat
                                    size="md"
                                    [label]="texts.netAfterReimbursements"
                                    [value]="signed(report.netAfterReimbursementsInCents)"
                                />
                            }
                            @if (report.netCashInCents !== 0) {
                                <zx-stat
                                    [label]="texts.netCash"
                                    [value]="signed(report.netCashInCents)"
                                    [tone]="toneOf(report.netCashInCents)"
                                />
                            }
                        </div>
                    }
                </section>

                @if (!isEmpty(report)) {
                    @if (report.byCategory.length > 0) {
                        <section
                            class="rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                            [attr.aria-label]="texts.byCategory"
                        >
                            <zx-category-bars
                                [title]="texts.byCategory"
                                [series]="categorySeries(report)"
                                [columns]="categoryColumns"
                            />
                        </section>
                    }

                    @if (report.byAccount.length > 0) {
                        <section
                            class="rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                            [attr.aria-label]="texts.byAccount"
                        >
                            <zx-report-table
                                [caption]="texts.byAccount"
                                [columns]="accountColumns"
                                [rows]="accountRows(report)"
                            />
                        </section>
                    }

                    @if (withHousehold() && report.byPerson.length > 0) {
                        <section
                            class="rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                            [attr.aria-label]="texts.byPerson"
                        >
                            <zx-report-table
                                [caption]="texts.byPerson"
                                [columns]="personColumns"
                                [rows]="personRows(report)"
                            />
                        </section>
                    }

                    @if (report.cardPayments.payments.length > 0) {
                        <section
                            class="rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                            [attr.aria-label]="texts.cardPaymentsBy"
                        >
                            <zx-report-table
                                [caption]="texts.cardPaymentsBy"
                                [columns]="paymentColumns"
                                [rows]="paymentRows(report)"
                            />
                        </section>
                    }

                    @if (report.cards.length > 0) {
                        <section
                            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                            [attr.aria-label]="texts.cards"
                        >
                            <zx-report-table
                                [caption]="texts.cards"
                                [columns]="cardColumns"
                                [rows]="cardRows(report)"
                            />
                            <span class="font-label text-label-sm text-on-surface-variant" data-testid="cards-note">{{
                                texts.cardsNote
                            }}</span>
                        </section>
                    }
                }
            }
        </zx-report-block>
    `,
})
export class ReportMonthlyComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly state = input.required<BlockState<MonthlyReport>>();
    readonly withHousehold = input(false);
    readonly retry = output();

    protected readonly texts = REPORTS_TEXTS.monthly;
    protected readonly reports = REPORTS_TEXTS.reports;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly accountColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.account },
        { label: REPORTS_TEXTS.monthly.type, muted: true },
        { label: REPORTS_TEXTS.monthly.incomeShort, align: "right" },
        { label: REPORTS_TEXTS.monthly.expensesShort, align: "right" },
    ];
    protected readonly categoryColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.categoryHeader },
        { label: REPORTS_TEXTS.monthly.amountHeader, align: "right" },
    ];
    protected readonly personColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.person },
        { label: REPORTS_TEXTS.monthly.paid, align: "right" },
        { label: REPORTS_TEXTS.monthly.owed, align: "right" },
    ];
    protected readonly paymentColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.account },
        { label: REPORTS_TEXTS.monthly.paymentsShort, muted: true },
        { label: REPORTS_TEXTS.monthly.cardPayments, align: "right" },
    ];
    protected readonly cardColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.account },
        { label: REPORTS_TEXTS.monthly.charges, align: "right" },
        { label: REPORTS_TEXTS.monthly.paymentsShort, align: "right" },
        { label: REPORTS_TEXTS.monthly.debt, align: "right" },
        { label: REPORTS_TEXTS.monthly.limit, align: "right" },
        { label: REPORTS_TEXTS.monthly.installmentDebt, align: "right" },
    ];

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected signed(cents: number): string {
        return formatMoney(cents, { sign: "always" });
    }

    protected toneOf(cents: number): StatTone {
        return cents < 0 ? "negative" : "positive";
    }

    protected isEmpty(report: MonthlyReport): boolean {
        return (
            report.totalIncomeInCents === 0 &&
            report.totalExpensesInCents === 0 &&
            report.cardPayments.totalInCents === 0 &&
            report.byCategory.length === 0 &&
            report.byAccount.length === 0 &&
            report.cards.length === 0
        );
    }

    protected categorySeries(report: MonthlyReport) {
        return movementSeries(report.byCategory);
    }

    protected accountRows(report: MonthlyReport): string[][] {
        return report.byAccount.map((account) => [
            account.name,
            ACCOUNT_TYPE_LABELS[account.type],
            formatMoney(account.incomeInCents),
            formatMoney(account.expensesInCents),
        ]);
    }

    protected personRows(report: MonthlyReport): string[][] {
        return report.byPerson.map((row) => [
            personOf(row.userId, this.me(), this.directory).name,
            formatMoney(row.paidInCents),
            formatMoney(row.owedInCents),
        ]);
    }

    protected paymentRows(report: MonthlyReport): string[][] {
        return report.cardPayments.payments.map((payment) => [
            payment.name,
            this.texts.payments(payment.count),
            formatMoney(payment.totalInCents),
        ]);
    }

    protected cardRows(report: MonthlyReport): string[][] {
        return report.cards.map((card) => [
            card.name,
            formatMoney(card.chargesInCents),
            formatMoney(card.paymentsInCents),
            formatMoney(card.totalDebtInCents),
            card.creditLimitInCents === null ? this.texts.noLimit : formatMoney(card.creditLimitInCents),
            formatMoney(card.installmentDebtInCents),
        ]);
    }
}
