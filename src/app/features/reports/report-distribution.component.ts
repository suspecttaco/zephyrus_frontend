import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import {
    ColumnChartComponent,
    DonutChartComponent,
    EmptyStateComponent,
    formatMoney,
    type BlockState,
    type ChartSeries,
} from "@app/shared";
import { ReportBlockComponent } from "./report-block.component";
import { StatComponent } from "./report-stat.component";
import { ReportTableComponent, type TableColumn } from "./report-table.component";
import { formatPercent } from "./reports-format";
import type { DistributionReport } from "./reports-model";
import { moneyFormatter, movementSeries, personOf } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";

@Component({
    selector: "zx-report-distribution",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ColumnChartComponent,
        DonutChartComponent,
        EmptyStateComponent,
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
                    aria-labelledby="dist-household"
                    data-testid="dist-household"
                >
                    <h2 id="dist-household" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ texts.household }}
                    </h2>
                    @if (report.household.expenseCount === 0 && report.household.byCategory.length === 0) {
                        <zx-empty-state icon="donut_large" [title]="texts.empty" [message]="texts.emptyMessage" />
                    } @else {
                        <zx-stat
                            [label]="texts.household"
                            [value]="money(report.household.totalInCents)"
                            [hint]="count(report.household.expenseCount)"
                        />
                        <zx-donut-chart
                            [title]="texts.byCategory"
                            [series]="householdSeries(report)"
                            [valueFormatter]="format"
                            [center]="money(report.household.totalInCents)"
                            nameHeader="Categoría"
                            detailHeader="Gastos"
                        />
                        <zx-column-chart
                            [title]="texts.byPerson"
                            [series]="personSeries(report)"
                            [valueFormatter]="format"
                            nameHeader="Persona"
                            [valueHeader]="texts.paid"
                            [detailHeader]="texts.owed"
                        />
                    }
                </section>

                @if (report.personal.totalInCents > 0) {
                    <section
                        class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                        aria-labelledby="dist-personal"
                        data-testid="dist-personal"
                    >
                        <h2 id="dist-personal" class="m-0 font-headline text-title-lg text-on-surface">
                            {{ reports.yours }}
                        </h2>
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="category-note">
                            {{ texts.categoryNote }}
                        </p>
                        <zx-report-table
                            [sub]="true"
                            [caption]="texts.ownAccounts"
                            [columns]="accountColumns"
                            [rows]="accountRows(report)"
                        />
                        <zx-donut-chart
                            [title]="texts.ownCategories"
                            [series]="ownCategorySeries(report)"
                            [valueFormatter]="format"
                            [center]="money(report.personal.totalInCents)"
                        />
                    </section>
                }
            }
        </zx-report-block>
    `,
})
export class ReportDistributionComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly state = input.required<BlockState<DistributionReport>>();
    readonly retry = output();

    protected readonly texts = REPORTS_TEXTS.distribution;
    protected readonly reports = REPORTS_TEXTS.reports;
    protected readonly format = moneyFormatter;
    protected readonly me = computed(() => this.auth.user()?.id ?? null);
    protected readonly accountColumns: TableColumn[] = [
        { label: REPORTS_TEXTS.distribution.account },
        { label: "Monto", align: "right" },
        { label: "Porcentaje", align: "right" },
    ];

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected count(total: number): string {
        return REPORTS_TEXTS.balance.expensesOf(total);
    }

    // El porcentaje es el del servidor: aquí solo se redondea para mostrarlo.
    protected householdSeries(report: DistributionReport): ChartSeries[] {
        return report.household.byCategory.map((row) => ({
            id: row.categoryId,
            label: this.nameOf(row.categoryName),
            valueInCents: row.totalInCents,
            displayValue: formatMoney(row.totalInCents),
            share: formatPercent(row.percent),
            detail: String(row.count),
        }));
    }

    protected personSeries(report: DistributionReport): ChartSeries[] {
        return report.household.byPerson.map((row) => ({
            id: row.userId,
            label: personOf(row.userId, this.me(), this.directory).name,
            valueInCents: row.paidInCents,
            displayValue: formatMoney(row.paidInCents),
            detail: formatMoney(row.owedInCents),
        }));
    }

    protected ownCategorySeries(report: DistributionReport): ChartSeries[] {
        return movementSeries(report.personal.byCategory);
    }

    protected accountRows(report: DistributionReport): string[][] {
        return report.personal.byAccount.map((row) => [
            row.name,
            formatMoney(row.totalInCents),
            formatPercent(row.percent),
        ]);
    }

    private nameOf(name: string): string {
        const clean = name.trim();
        return clean === "" || clean === "Unknown" ? this.texts.noName : clean;
    }
}
