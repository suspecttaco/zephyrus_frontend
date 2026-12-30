import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { formatMoney, ProgressBarComponent, type BlockState } from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent } from "./report-stat.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { ACCOUNT_TYPE_LABELS, formatPercent } from "./reports-format";
import type { PersonalBalanceReport } from "./reports-model";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-my-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ProgressBarComponent, ReportBlockComponent, ReportTableComponent, StatComponent],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    [attr.aria-label]="texts.accounts"
                    data-testid="balance-personal"
                >
                    @if (report.personal.accounts.length === 0) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="no-accounts">
                            {{ texts.noAccounts }}
                        </p>
                    } @else {
                        <zx-report-table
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
export class MyBalanceComponent {
    readonly state = input.required<BlockState<PersonalBalanceReport>>();
    readonly retry = output();

    protected readonly texts = REPORTS_TEXTS.balance;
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

    protected accountRows(report: PersonalBalanceReport): string[][] {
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

    protected receivableHint(report: PersonalBalanceReport): string | undefined {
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
