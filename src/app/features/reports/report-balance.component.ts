import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { DivergingBarChartComponent, formatMoney, type BlockState, type ChartSeries } from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent } from "./report-stat.component";
import { netPhrase, type BalanceReport } from "./reports-model";
import { moneyFormatter, personOf } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-report-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DivergingBarChartComponent, ReportBlockComponent, StatComponent],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    [attr.aria-label]="texts.household"
                    data-testid="balance-household"
                >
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
    protected readonly format = moneyFormatter;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);
    protected money(cents: number): string {
        return formatMoney(cents);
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
}
