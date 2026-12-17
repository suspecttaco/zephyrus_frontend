import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { ChartBase } from "./chart-base";
import { DIVERGING_BOX, describeChart, divergingGeometry, hasMagnitude } from "./chart-model";
import { ChartTableComponent } from "./chart-table.component";

@Component({
    selector: "zx-diverging-bar-chart",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChartTableComponent],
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
                    [attr.viewBox]="'0 0 ' + box.width + ' ' + height()"
                    role="img"
                    focusable="false"
                    class="h-auto w-full"
                    data-testid="chart-svg"
                    [attr.aria-labelledby]="titleId"
                    [attr.aria-describedby]="descId"
                >
                    <defs>
                        <pattern
                            [attr.id]="negativeId"
                            width="8"
                            height="8"
                            patternUnits="userSpaceOnUse"
                            patternTransform="rotate(-45)"
                        >
                            <rect width="8" height="8" style="fill: var(--zx-error)" />
                            <rect width="2.5" height="8" style="fill: var(--zx-surface)" />
                        </pattern>
                    </defs>
                    <line
                        data-testid="chart-axis"
                        [attr.x1]="axis"
                        [attr.x2]="axis"
                        y1="0"
                        [attr.y2]="height()"
                        style="stroke: var(--zx-outline); stroke-width: 1"
                    />
                    @for (bar of bars(); track bar.series.id) {
                        <text x="0" [attr.y]="bar.y - 7" class="fill-on-surface font-label" style="font-size: 11px">
                            {{ bar.series.label }}
                        </text>
                        <text
                            [attr.x]="box.width"
                            [attr.y]="bar.y - 7"
                            text-anchor="end"
                            class="fill-on-surface font-label"
                            style="font-size: 11px"
                        >
                            {{ bar.series.displayValue }}
                        </text>
                        <g
                            class="zx-chart-grow-x"
                            [style.--zx-index]="bar.index"
                            [style.--zx-chart-origin]="bar.negative ? 'right' : 'left'"
                        >
                            <rect
                                data-testid="chart-bar"
                                [attr.x]="bar.x"
                                [attr.y]="bar.y"
                                [attr.width]="bar.width"
                                [attr.height]="bar.height"
                                [attr.fill]="bar.negative ? negativeFill : 'var(--zx-success)'"
                                rx="3"
                            />
                        </g>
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
export class DivergingBarChartComponent extends ChartBase {
    protected readonly box = DIVERGING_BOX;
    protected readonly axis = DIVERGING_BOX.width / 2;
    // El negativo lleva rayas y el positivo va liso: el signo no depende del color.
    protected readonly negativeId = `${this.prefix}-neg`;
    protected readonly negativeFill = `url(#${this.negativeId})`;
    protected readonly bars = computed(() => divergingGeometry(this.series()));
    protected readonly height = computed(() => this.series().length * DIVERGING_BOX.row + 8);
    protected readonly drawable = computed(() => hasMagnitude(this.series()));
    protected readonly rows = computed(() => this.swatchRows(() => null));
    protected readonly description = computed(() =>
        this.drawable() ? describeChart("barras", this.series()) : this.emptyText(),
    );
}
