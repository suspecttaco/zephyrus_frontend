import { computed, Directive, input } from "@angular/core";
import { patternFill } from "./chart-patterns";
import type { ChartTableRow } from "./chart-table.component";
import type { ChartSeries } from "./chart-model";

let nextChartId = 0;

@Directive()
export abstract class ChartBase {
    readonly title = input.required<string>();
    readonly caption = input<string>();
    readonly series = input.required<readonly ChartSeries[]>();
    readonly valueFormatter = input<(cents: number) => string>((cents) => String(cents));
    readonly nameHeader = input("Categoría");
    readonly valueHeader = input("Monto");
    readonly shareHeader = input("Porcentaje");
    readonly detailHeader = input("Detalle");
    readonly emptyText = input("Sin datos para graficar.");

    protected readonly prefix = `zx-chart-${String(nextChartId++)}`;
    protected readonly titleId = `${this.prefix}-title`;
    protected readonly descId = `${this.prefix}-desc`;

    protected fill(index: number): string {
        return patternFill(this.prefix, index);
    }

    protected swatchRows(swatchOf: (series: ChartSeries, index: number) => number | null): ChartTableRow[] {
        return this.series().map((series, index) => {
            const pattern = swatchOf(series, index);
            return { series, swatch: pattern === null ? null : this.fill(pattern) };
        });
    }

    protected readonly captionText = computed(() => this.caption() ?? this.title());
}
