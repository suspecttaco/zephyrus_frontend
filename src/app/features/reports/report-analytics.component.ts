import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { ColumnChartComponent, formatMoney, type BlockState, type ChartSeries } from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent } from "./report-stat.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { formatMonth, formatPercent } from "./reports-format";
import { TREND_META, type AnalyticsReport } from "./reports-model";
import { moneyFormatter, personOf, shortMonth } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-report-analytics",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ColumnChartComponent, ReportBlockComponent, ReportTableComponent, StatComponent],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                >
                    <zx-column-chart
                        [title]="texts.byMonth"
                        [series]="monthSeries(report)"
                        [valueFormatter]="format"
                        [emptyText]="texts.emptyMonths"
                        [nameHeader]="texts.month"
                        [shareHeader]="texts.change"
                        detailHeader="Estado"
                    />
                    <p class="m-0 text-body-md text-on-surface-variant">
                        La trama rayada marca un mes parcial: todavía no termina.
                    </p>
                </section>

                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="analytics-summary"
                    data-testid="analytics-summary"
                >
                    <h2 id="analytics-summary" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ texts.summary }}
                    </h2>
                    <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
                        <zx-stat [label]="texts.total" [value]="money(report.summary.totalInCents)" />
                        <zx-stat [label]="texts.expenseCount" [value]="count(report.summary.expenseCount)" />
                        <zx-stat
                            [label]="texts.averageMonthly"
                            [value]="orDash(report.summary.averageMonthlyInCents)"
                        />
                        <zx-stat [label]="texts.medianMonthly" [value]="orDash(report.summary.medianMonthlyInCents)" />
                        @if (report.summary.highestMonth; as highest) {
                            @if (highest.totalInCents > 0) {
                                <zx-stat
                                    [label]="texts.highest"
                                    [value]="money(highest.totalInCents)"
                                    [hint]="month(highest.month)"
                                />
                            }
                        }
                        @if (report.summary.lowestMonth; as lowest) {
                            @if (lowest.totalInCents > 0) {
                                <zx-stat
                                    [label]="texts.lowest"
                                    [value]="money(lowest.totalInCents)"
                                    [hint]="month(lowest.month)"
                                />
                            }
                        }
                    </div>
                    <h3 class="m-0 font-title text-title-md text-on-surface">{{ texts.perExpense }}</h3>
                    <div class="grid grid-cols-2 gap-gutter-md lg:grid-cols-4">
                        <zx-stat [label]="texts.average" [value]="money(report.summary.expense.averageInCents)" />
                        <zx-stat [label]="texts.p50" [value]="money(report.summary.expense.p50InCents)" />
                        <zx-stat [label]="texts.p90" [value]="money(report.summary.expense.p90InCents)" />
                        <zx-stat [label]="texts.max" [value]="money(report.summary.expense.maxInCents)" />
                    </div>
                </section>

                <section
                    class="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="analytics-trend"
                    data-testid="analytics-trend"
                >
                    <h2 id="analytics-trend" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ texts.trend }}
                    </h2>
                    <p
                        class="m-0 flex items-center gap-gutter-sm font-title text-title-md text-on-surface"
                        data-testid="trend-label"
                    >
                        <span class="material-symbols-outlined" aria-hidden="true">{{ trendIcon(report) }}</span>
                        {{ trendText(report) }}
                    </p>
                    @if (report.trend.slopeInCentsPerMonth !== null) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="trend-slope">
                            {{ slope(report.trend.slopeInCentsPerMonth) }}
                        </p>
                    }
                    @if (report.trend.direction === "insufficient_data" && singleMonth()) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="trend-suggest">
                            {{ texts.suggestSix }}
                        </p>
                    }
                </section>

                @if (report.members.length > 0) {
                    <section class="rounded-lg border border-outline-variant bg-surface p-gutter-lg">
                        <zx-report-table
                            [caption]="texts.members"
                            [columns]="memberColumns"
                            [rows]="memberRows(report)"
                        />
                    </section>
                }

                <section
                    class="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="analytics-debts"
                    data-testid="analytics-debts"
                >
                    <h2 id="analytics-debts" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ texts.debts }}
                    </h2>
                    @if (report.debts.settled || report.debts.edges.length === 0) {
                        <p class="m-0 text-body-md text-on-surface" data-testid="debts-settled">
                            {{ texts.allSettled }}
                        </p>
                    } @else {
                        <ul
                            class="m-0 flex list-none flex-col gap-gutter-xs p-0 text-body-md text-on-surface"
                            data-testid="debt-edges"
                        >
                            @for (edge of report.debts.edges; track $index) {
                                <li>{{ edgeText(edge) }}</li>
                            }
                        </ul>
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="debts-total">
                            {{ texts.transfers(report.debts.transferCount, money(report.debts.totalTransferInCents)) }}
                        </p>
                    }
                    <p class="m-0 text-body-md text-on-surface-variant">{{ texts.debtsNote }}</p>
                </section>
            }
        </zx-report-block>
    `,
})
export class ReportAnalyticsComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly state = input.required<BlockState<AnalyticsReport>>();
    readonly singleMonth = input(false);
    readonly retry = output();

    protected readonly texts = REPORTS_TEXTS.analytics;
    protected readonly format = moneyFormatter;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly memberColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.monthly.person },
        { label: REPORTS_TEXTS.analytics.paid, align: "right" },
        { label: REPORTS_TEXTS.analytics.owed, align: "right" },
        { label: REPORTS_TEXTS.analytics.balance, align: "right" },
        { label: REPORTS_TEXTS.analytics.paidShare, align: "right" },
        { label: REPORTS_TEXTS.analytics.owedShare, align: "right" },
        { label: REPORTS_TEXTS.analytics.averagePaid, align: "right" },
    ];

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected orDash(cents: number | null): string {
        return cents === null ? "—" : formatMoney(cents);
    }

    protected count(total: number): string {
        return String(total);
    }

    protected month(month: string): string {
        return formatMonth(month);
    }

    protected monthSeries(report: AnalyticsReport): ChartSeries[] {
        return report.series.map((row) => ({
            id: row.month,
            label: shortMonth(row.month),
            valueInCents: row.totalInCents,
            displayValue: formatMoney(row.totalInCents),
            share: formatPercent(row.changePercent, { sign: true }),
            partial: !row.complete,
            detail: row.complete ? "Completo" : this.texts.partial,
        }));
    }

    protected trendText(report: AnalyticsReport): string {
        return TREND_META[report.trend.direction].label;
    }

    protected trendIcon(report: AnalyticsReport): string {
        return TREND_META[report.trend.direction].icon;
    }

    protected slope(cents: number): string {
        return this.texts.perMonth(formatMoney(cents, { sign: "always" }));
    }

    protected memberRows(report: AnalyticsReport): string[][] {
        return report.members.map((member) => [
            personOf(member.userId, this.me(), this.directory).name,
            formatMoney(member.paidInCents),
            formatMoney(member.owedInCents),
            formatMoney(member.balanceInCents, { sign: "always" }),
            formatPercent(member.paidPercent),
            formatPercent(member.owedPercent),
            this.orDash(member.averageMonthlyPaidInCents),
        ]);
    }

    protected edgeText(edge: AnalyticsReport["debts"]["edges"][number]): string {
        const me = this.me();
        return this.texts.owes(
            personOf(edge.debtorId, me, this.directory).name,
            personOf(edge.creditorId, me, this.directory).name,
            formatMoney(edge.amountInCents),
            edge.debtorId === me,
        );
    }
}
