import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ChartBase } from "./chart-base";
import { ChartPatternsComponent } from "./chart-patterns";
import { arcPath, describeChart, donutGeometry, OTHER_ID, slicesFor } from "./chart-model";
import { ChartTableComponent } from "./chart-table.component";

const CENTER = 100;
const OUTER = 92;
const INNER = 56;

@Component({
    selector: "zx-donut-chart",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChartPatternsComponent, ChartTableComponent],
    host: { class: "block min-w-0" },
    template: `
        <figure class="m-0 flex min-w-0 flex-col gap-gutter-md md:flex-row md:items-start">
            <div class="flex min-w-0 flex-col gap-gutter-sm md:w-64 md:shrink-0">
                <figcaption class="font-label text-label-lg text-on-surface">
                    <span [id]="titleId">{{ title() }}</span>
                    @if (caption(); as text) {
                        <span class="block text-body-md font-normal text-on-surface-variant">{{ text }}</span>
                    }
                </figcaption>
                @if (drawable()) {
                    <svg
                        viewBox="0 0 200 200"
                        role="img"
                        focusable="false"
                        class="h-auto w-full max-w-64"
                        data-testid="chart-svg"
                        [attr.aria-labelledby]="titleId"
                        [attr.aria-describedby]="descId"
                    >
                        <defs zxChartPatterns [prefix]="prefix"></defs>
                        <g class="zx-chart-in" data-testid="chart-marks">
                            @for (slice of slices(); track slice.series.id) {
                                <path
                                    data-testid="chart-slice"
                                    [attr.d]="path(slice.start, slice.end)"
                                    [attr.fill]="fill(slice.colorIndex)"
                                    style="stroke: var(--zx-surface); stroke-width: 2"
                                />
                            }
                        </g>
                        @if (center(); as text) {
                            <text
                                x="100"
                                y="104"
                                text-anchor="middle"
                                class="fill-on-surface font-label"
                                style="font-size: 13px"
                            >
                                {{ text }}
                            </text>
                        }
                    </svg>
                } @else {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="chart-empty">{{ emptyText() }}</p>
                }
                <p class="sr-only" [id]="descId" data-testid="chart-description">{{ description() }}</p>
            </div>
            <zx-chart-table
                class="min-w-0 flex-1"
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
export class DonutChartComponent extends ChartBase {
    readonly center = input<string>();
    readonly otherLabel = input("Otras");

    protected readonly slices = computed(() =>
        donutGeometry(slicesFor(this.series(), this.otherLabel(), this.valueFormatter())),
    );
    protected readonly drawable = computed(() => this.slices().length > 0);
    protected readonly rows = computed(() => {
        const slices = this.slices();
        const other = slices.find((slice) => slice.series.id === OTHER_ID);
        return this.swatchRows((series) => {
            const own = slices.find((slice) => slice.series.id === series.id);
            if (own !== undefined) {
                return own.colorIndex;
            }
            return other !== undefined && series.valueInCents > 0 ? other.colorIndex : null;
        });
    });
    protected readonly description = computed(() =>
        this.drawable()
            ? describeChart(
                  "dona",
                  this.slices().map((slice) => slice.series),
              )
            : this.emptyText(),
    );

    protected path(start: number, end: number): string {
        return arcPath(CENTER, CENTER, OUTER, INNER, start, end);
    }
}
