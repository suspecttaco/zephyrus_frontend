import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { type ChartSeries } from "@app/shared";
import { ReportTableComponent, type TableColumn } from "./report-table.component";

const MAX_BAR_PX = 160;
const MIN_BAR_PX = 4;

@Component({
    selector: "zx-category-bars",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ReportTableComponent],
    host: { class: "block min-w-0" },
    template: `
        <zx-report-table [roomy]="true" [caption]="title()" [columns]="columns()" [rows]="rows()">
            <div
                class="grid min-h-56 grid-cols-2 items-end gap-gutter-md border-b border-outline-variant pb-gutter-md pt-gutter-md sm:grid-cols-6"
                aria-hidden="true"
                data-testid="category-bars"
            >
                @for (bar of bars(); track bar.id; let index = $index) {
                    <div class="flex min-w-0 flex-col items-center gap-gutter-xs" data-testid="category-bar">
                        <span class="font-mono text-label-md tabular-nums text-on-surface">{{ bar.amount }}</span>
                        <div
                            class="zx-chart-grow-y w-16 max-w-full rounded-t-md bg-primary"
                            [style.--zx-index]="index"
                            [style.height.px]="bar.height"
                        ></div>
                        <span
                            class="max-w-full text-center font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                            >{{ bar.label }}</span
                        >
                    </div>
                }
            </div>
        </zx-report-table>
    `,
})
export class CategoryBarsComponent {
    readonly title = input.required<string>();
    readonly series = input.required<readonly ChartSeries[]>();
    readonly columns = input.required<readonly TableColumn[]>();

    protected readonly rows = computed(() => this.series().map((item) => [item.label, item.displayValue]));
    protected readonly bars = computed(() => {
        const max = Math.max(...this.series().map((item) => item.valueInCents), 0);
        return this.series().map((item) => ({
            id: item.id,
            label: item.label,
            amount: item.displayValue,
            height:
                max === 0 || item.valueInCents <= 0
                    ? 0
                    : Math.max(MIN_BAR_PX, Math.round((item.valueInCents / max) * MAX_BAR_PX)),
        }));
    });
}
