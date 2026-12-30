import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { DonutChartComponent, formatMoney, type BlockState, type ChartSeries } from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { formatPercent } from "./reports-format";
import type { PersonalDistributionReport } from "./reports-model";
import { moneyFormatter, movementSeries } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-my-distribution",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DonutChartComponent, ReportBlockComponent, ReportTableComponent],
    host: { class: "block" },
    template: `
        <zx-report-block [state]="state()" (retry)="retry.emit()">
            @if (state().data; as report) {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    [attr.aria-label]="texts.own"
                    data-testid="dist-personal"
                >
                    @if (report.personal.totalInCents === 0) {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="no-expenses">
                            {{ texts.ownEmpty }}
                        </p>
                    } @else {
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="category-note">
                            {{ texts.categoryNote }}
                        </p>
                        <zx-report-table
                            [caption]="texts.ownAccounts"
                            [columns]="accountColumns"
                            [rows]="accountRows(report)"
                        />
                        <zx-donut-chart
                            [title]="texts.ownCategories"
                            [series]="categorySeries(report)"
                            [valueFormatter]="format"
                            [center]="money(report.personal.totalInCents)"
                        />
                    }
                </section>
            }
        </zx-report-block>
    `,
})
export class MyDistributionComponent {
    readonly state = input.required<BlockState<PersonalDistributionReport>>();
    readonly retry = output();

    protected readonly texts = REPORTS_TEXTS.distribution;
    protected readonly format = moneyFormatter;
    protected readonly accountColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.distribution.account },
        { label: "Monto", align: "right" },
        { label: "Porcentaje", align: "right" },
    ];

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected categorySeries(report: PersonalDistributionReport): ChartSeries[] {
        return movementSeries(report.personal.byCategory);
    }

    protected accountRows(report: PersonalDistributionReport): string[][] {
        return report.personal.byAccount.map((row) => [
            row.name,
            formatMoney(row.totalInCents),
            formatPercent(row.percent),
        ]);
    }
}
