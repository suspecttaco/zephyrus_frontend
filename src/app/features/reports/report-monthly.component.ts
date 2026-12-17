import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { AlertComponent, ColumnChartComponent, EmptyStateComponent, formatMoney, type BlockState } from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent } from "./report-stat.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { ACCOUNT_TYPE_LABELS } from "./reports-format";
import type { MonthlyReport } from "./reports-model";
import { moneyFormatter, movementSeries, personOf } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-report-monthly",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ColumnChartComponent,
        EmptyStateComponent,
        ReportBlockComponent,
        ReportTableComponent,
        StatComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <zx-alert variant="info" icon="lock" data-testid="private-note">{{ reports.onlyYou }}</zx-alert>
                @if (isEmpty(report)) {
                    <zx-empty-state icon="receipt_long" [title]="texts.emptyTitle" [message]="texts.empty" />
                } @else {
                    <section
                        class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3"
                        data-testid="monthly-stats"
                    >
                        <zx-stat [label]="texts.income" [value]="signed(report.totalIncomeInCents)" />
                        <zx-stat [label]="texts.expenses" [value]="signed(-report.totalExpensesInCents)" />
                        <zx-stat [label]="texts.net" [value]="signed(report.netInCents)" />
                        <zx-stat [label]="texts.cardPayments" [value]="money(report.cardPayments.totalInCents)" />
                        @if (report.reimbursementsInCents !== 0) {
                            <zx-stat [label]="texts.reimbursements" [value]="money(report.reimbursementsInCents)" />
                        }
                        @if (report.cashLoansInCents !== 0) {
                            <zx-stat [label]="texts.cashLoans" [value]="signed(report.cashLoansInCents)" />
                        }
                        @if (report.loanRepaymentsInCents !== 0) {
                            <zx-stat [label]="texts.loanRepayments" [value]="money(report.loanRepaymentsInCents)" />
                        }
                        @if (report.netAfterReimbursementsInCents !== report.netInCents) {
                            <zx-stat
                                [label]="texts.netAfterReimbursements"
                                [value]="signed(report.netAfterReimbursementsInCents)"
                            />
                        }
                        @if (report.netCashInCents !== 0) {
                            <zx-stat [label]="texts.netCash" [value]="signed(report.netCashInCents)" />
                        }
                    </section>

                    @if (report.byCategory.length > 0) {
                        <section class="rounded border border-outline-variant bg-surface p-gutter-lg">
                            <zx-column-chart
                                [title]="texts.byCategory"
                                [series]="categorySeries(report)"
                                [valueFormatter]="format"
                                [nameHeader]="texts.categoryHeader"
                            />
                        </section>
                    }

                    @if (report.byAccount.length > 0) {
                        <section class="rounded border border-outline-variant bg-surface p-gutter-lg">
                            <zx-report-table
                                [caption]="texts.byAccount"
                                [columns]="accountColumns"
                                [rows]="accountRows(report)"
                            />
                        </section>
                    }

                    @if (withHousehold() && report.byPerson.length > 0) {
                        <section class="rounded border border-outline-variant bg-surface p-gutter-lg">
                            <zx-report-table
                                [caption]="texts.byPerson"
                                [columns]="personColumns"
                                [rows]="personRows(report)"
                            />
                        </section>
                    }

                    @if (report.cardPayments.payments.length > 0) {
                        <section class="rounded border border-outline-variant bg-surface p-gutter-lg">
                            <zx-report-table
                                [caption]="texts.cardPaymentsBy"
                                [columns]="paymentColumns"
                                [rows]="paymentRows(report)"
                            />
                        </section>
                    }

                    @if (report.cards.length > 0) {
                        <section
                            class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg"
                        >
                            <zx-report-table
                                [caption]="texts.cards"
                                [columns]="cardColumns"
                                [rows]="cardRows(report)"
                            />
                            <p class="m-0 text-body-md text-on-surface-variant" data-testid="cards-note">
                                {{ texts.cardsNote }}
                            </p>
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
    protected readonly format = moneyFormatter;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly accountColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.account },
        { label: REPORTS_TEXTS.monthly.type },
        { label: REPORTS_TEXTS.monthly.incomeShort, align: "right" },
        { label: REPORTS_TEXTS.monthly.expensesShort, align: "right" },
    ];
    protected readonly personColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.person },
        { label: REPORTS_TEXTS.monthly.paid, align: "right" },
        { label: REPORTS_TEXTS.monthly.owed, align: "right" },
    ];
    protected readonly paymentColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.account },
        { label: REPORTS_TEXTS.monthly.paymentsShort, align: "right" },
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
