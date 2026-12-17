import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ChartSeries } from "./chart-model";

export interface ChartTableRow {
    series: ChartSeries;
    swatch: string | null;
}

@Component({
    selector: "zx-chart-table",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block min-w-0 overflow-x-auto" },
    template: `
        <table class="w-full border-collapse text-left text-body-md text-on-surface">
            <caption class="sr-only">
                {{
                    caption()
                }}
            </caption>
            <thead>
                <tr class="border-b border-outline-variant font-label text-label-md text-on-surface-variant">
                    <th scope="col" class="py-gutter-xs pr-gutter-sm font-medium">{{ nameHeader() }}</th>
                    <th scope="col" class="py-gutter-xs pr-gutter-sm text-right font-medium">{{ valueHeader() }}</th>
                    @if (hasShare()) {
                        <th scope="col" class="py-gutter-xs pr-gutter-sm text-right font-medium">
                            {{ shareHeader() }}
                        </th>
                    }
                    @if (hasDetail()) {
                        <th scope="col" class="py-gutter-xs text-right font-medium">{{ detailHeader() }}</th>
                    }
                </tr>
            </thead>
            <tbody>
                @for (row of rows(); track row.series.id) {
                    <tr class="border-b border-outline-variant last:border-b-0" data-testid="chart-row">
                        <th scope="row" class="py-gutter-xs pr-gutter-sm font-normal [overflow-wrap:anywhere]">
                            <span class="inline-flex items-center gap-gutter-sm">
                                @if (row.swatch; as fill) {
                                    <svg width="16" height="16" aria-hidden="true" class="shrink-0 rounded-sm">
                                        <rect width="16" height="16" [attr.fill]="fill" />
                                    </svg>
                                }
                                {{ row.series.label }}
                            </span>
                        </th>
                        <td class="py-gutter-xs pr-gutter-sm text-right tabular-nums">{{ row.series.displayValue }}</td>
                        @if (hasShare()) {
                            <td class="py-gutter-xs pr-gutter-sm text-right tabular-nums">
                                {{ row.series.share ?? "—" }}
                            </td>
                        }
                        @if (hasDetail()) {
                            <td class="py-gutter-xs text-right tabular-nums">{{ row.series.detail ?? "—" }}</td>
                        }
                    </tr>
                }
            </tbody>
        </table>
    `,
})
export class ChartTableComponent {
    readonly caption = input.required<string>();
    readonly rows = input.required<readonly ChartTableRow[]>();
    readonly nameHeader = input("Categoría");
    readonly valueHeader = input("Monto");
    readonly shareHeader = input("Porcentaje");
    readonly detailHeader = input("Detalle");

    protected readonly hasShare = computed(() => this.rows().some((row) => row.series.share !== undefined));
    protected readonly hasDetail = computed(() => this.rows().some((row) => row.series.detail !== undefined));
}
