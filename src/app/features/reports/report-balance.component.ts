import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    DivergingBarChartComponent,
    formatMoney,
    ProgressBarComponent,
    type BlockState,
    type ChartSeries,
} from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent } from "./report-stat.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { ACCOUNT_TYPE_LABELS, formatPercent } from "./reports-format";
import { netPhrase, type BalanceReport } from "./reports-model";
import { moneyFormatter, personOf } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-report-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DivergingBarChartComponent,
        ProgressBarComponent,
        ReportBlockComponent,
        ReportTableComponent,
        StatComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="balance-household"
                    data-testid="balance-household"
                >
                    <h2 id="balance-household" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ reports.ofHousehold }}
                    </h2>
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
                        <zx-stat
                            [label]="texts.expenseCount"
                            [value]="money(report.period.expensesInCents)"
                            [hint]="texts.expensesOf(report.period.expenseCount)"
                        />
                        <zx-stat [label]="texts.totalOwed" [value]="money(report.household.totalOwedInCents)" />
                        <zx-stat [label]="texts.openDebts" [value]="money(report.household.openDebtsInCents)" />
                        @if (report.household.disputedDebtsInCents > 0) {
                            <zx-stat [label]="texts.disputed" [value]="money(report.household.disputedDebtsInCents)" />
                        }
                    </div>
                    @if (allEven(report)) {
                        <p class="m-0 text-body-md text-on-surface" data-testid="all-even">{{ texts.settledAll }}</p>
                    } @else {
                        <zx-diverging-bar-chart
                            [title]="texts.nets"
                            [series]="netSeries(report)"
                            [valueFormatter]="format"
                            [nameHeader]="texts.member"
                            [valueHeader]="texts.net"
                            detailHeader="Situación"
                        />
                    }
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="nets-note">{{ texts.netsNote }}</p>
                </section>

                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="balance-personal"
                    data-testid="balance-personal"
                >
                    <h2 id="balance-personal" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ reports.yours }}
                    </h2>
                    @if (report.personal.accounts.length === 0) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="no-accounts">
                            {{ texts.noAccounts }}
                        </p>
                    } @else {
                        <zx-report-table
                            [sub]="true"
                            [caption]="texts.accounts"
                            [columns]="accountColumns"
                            [rows]="accountRows(report)"
                        />
                    }
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
                        <zx-stat [label]="texts.assets" [value]="money(report.personal.assetsInCents)" />
                        <zx-stat [label]="texts.creditUsed" [value]="money(report.personal.creditUsedInCents)" />
                        <zx-stat
                            [label]="texts.creditAvailable"
                            [value]="money(report.personal.availableCreditInCents)"
                        />
                        <zx-stat
                            [label]="texts.installmentDebt"
                            [value]="money(report.personal.installmentDebtInCents)"
                        />
                        <zx-stat [label]="texts.netWorth" [value]="signed(report.personal.netWorthInCents)" />
                        <zx-stat
                            [label]="texts.receivable"
                            [value]="money(report.personal.receivableInCents)"
                            [hint]="receivableHint(report)"
                        />
                    </div>
                    <div class="flex flex-col gap-gutter-xs" data-testid="credit-usage">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.creditUsage }}</span>
                        @if (report.personal.creditUtilizationPercent !== null) {
                            <zx-progress-bar
                                [label]="texts.creditUsage"
                                [value]="report.personal.creditUtilizationPercent"
                                [valueText]="usage(report.personal.creditUtilizationPercent)"
                            />
                        }
                        <span class="font-title text-title-md text-on-surface">{{
                            usage(report.personal.creditUtilizationPercent)
                        }}</span>
                    </div>
                </section>
            }
        </zx-report-block>
    `,
})
export class ReportBalanceComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly state = input.required<BlockState<BalanceReport>>();
    readonly retry = output();

    protected readonly texts = REPORTS_TEXTS.balance;
    protected readonly reports = REPORTS_TEXTS.reports;
    protected readonly format = moneyFormatter;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly accountColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.account },
        { label: REPORTS_TEXTS.monthly.type, muted: true },
        { label: REPORTS_TEXTS.balance.balance, align: "right" },
        { label: REPORTS_TEXTS.balance.creditLimit, align: "right" },
        { label: REPORTS_TEXTS.balance.available, align: "right" },
    ];

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected signed(cents: number): string {
        return formatMoney(cents, { sign: "always" });
    }

    protected usage(percent: number | null): string {
        return formatPercent(percent);
    }

    // Sin otra persona con saldo distinto de cero no hay nada que graficar: se dice y ya.
    protected allEven(report: BalanceReport): boolean {
        const others = report.household.members.filter((member) => member.userId !== this.me());
        return others.length === 0 || report.household.members.every((member) => member.netInCents === 0);
    }

    // El orden es el del servidor: los netos nunca se reordenan por monto.
    protected netSeries(report: BalanceReport): ChartSeries[] {
        return report.household.members.map((member) => ({
            id: member.userId,
            label: personOf(member.userId, this.me(), this.directory).name,
            valueInCents: member.netInCents,
            displayValue: formatMoney(member.netInCents, { sign: "always" }),
            detail: netPhrase(member.netInCents),
        }));
    }

    protected accountRows(report: BalanceReport): string[][] {
        return report.personal.accounts.map((account) => {
            const credit = account.type === "CREDIT";
            return [
                account.name,
                ACCOUNT_TYPE_LABELS[account.type],
                formatMoney(account.balanceInCents),
                credit && account.creditLimitInCents !== null ? formatMoney(account.creditLimitInCents) : "—",
                credit && account.availableCreditInCents !== null ? formatMoney(account.availableCreditInCents) : "—",
            ];
        });
    }

    protected receivableHint(report: BalanceReport): string | undefined {
        const parts: string[] = [];
        if (report.personal.receivableDueNowInCents > 0) {
            parts.push(this.texts.receivableDue(formatMoney(report.personal.receivableDueNowInCents)));
        }
        if (report.personal.cashLoanReceivableInCents > 0) {
            parts.push(this.texts.cashLoans(formatMoney(report.personal.cashLoanReceivableInCents)));
        }
        return parts.length === 0 ? undefined : parts.join(" · ");
    }
}
