import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { ChartBase } from "./chart-base";
import { ChartPatternsComponent } from "./chart-patterns";
import { COLUMN_BOX, columnGeometry, describeChart, hasMagnitude, showColumnValues } from "./chart-model";
import { ChartTableComponent } from "./chart-table.component";

@Component({
    selector: "zx-column-chart",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChartPatternsComponent, ChartTableComponent],
    host: { class: "block min-w-0" },
    template: `
        <figure class="m-0 flex min-w-0 flex-col gap-gutter-md">
            <figcaption class="font-label text-label-lg text-on-surface">
                <span [id]="titleId">{{ title() }}</span>
                @if (caption(); as text) {
                    <span class="block text-body-md font-normal text-on-surface-variant">{{ text }}</span>
                }
            </figcaption>
            @if (drawable()) {
                <svg
                    viewBox="0 0 360 190"
                    role="img"
                    focusable="false"
                    class="h-auto w-full"
                    data-testid="chart-svg"
                    [attr.aria-labelledby]="titleId"
                    [attr.aria-describedby]="descId"
                >
                    <defs zxChartPatterns [prefix]="prefix"></defs>
                    <line
                        x1="0"
                        [attr.x2]="box.width"
                        [attr.y1]="baseline"
                        [attr.y2]="baseline"
                        style="stroke: var(--zx-outline-variant); stroke-width: 1"
                    />
                    @for (bar of bars(); track bar.series.id) {
                        <g class="zx-chart-grow-y" [style.--zx-index]="bar.index" data-testid="chart-bar">
                            <rect
                                [attr.x]="bar.x"
                                [attr.y]="bar.y"
                                [attr.width]="bar.width"
                                [attr.height]="bar.height"
                                [attr.fill]="bar.series.partial ? fill(0) : 'var(--zx-chart-1)'"
                                rx="3"
                            />
                        </g>
                        @if (values()) {
                            <text
                                [attr.x]="bar.labelX"
                                [attr.y]="bar.y - 5"
                                text-anchor="middle"
                                class="fill-on-surface font-label"
                                style="font-size: 10px"
                            >
                                {{ bar.series.displayValue }}
                            </text>
                        }
                        <text
                            [attr.x]="bar.labelX"
                            [attr.y]="box.height - 9"
                            text-anchor="middle"
                            class="fill-on-surface-variant font-label"
                            style="font-size: 11px"
                        >
                            {{ bar.series.label }}
                        </text>
                    }
                </svg>
            } @else {
                <p class="m-0 text-body-md text-on-surface-variant" data-testid="chart-empty">{{ emptyText() }}</p>
            }
            <p class="sr-only" [id]="descId" data-testid="chart-description">{{ description() }}</p>
            <zx-chart-table
                [caption]="captionText()"
                [rows]="rows()"
                [nameHeader]="nameHeader()"
                [valueHeader]="valueHeader()"
                [shareHeader]="shareHeader()"
                [detailHeader]="detailHeader()"
            />
        </figure>
    `,
})
export class ColumnChartComponent extends ChartBase {
    protected readonly box = COLUMN_BOX;
    protected readonly baseline = COLUMN_BOX.height - COLUMN_BOX.bottom;
    protected readonly bars = computed(() => columnGeometry(this.series()));
    protected readonly drawable = computed(() => hasMagnitude(this.series()));
    protected readonly values = computed(() => showColumnValues(this.series().length));
    protected readonly rows = computed(() => this.swatchRows((series) => (series.partial ? 0 : null)));
    protected readonly description = computed(() =>
        this.drawable() ? describeChart("columnas", this.series()) : this.emptyText(),
    );
}
