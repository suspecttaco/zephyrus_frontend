import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";

// Repite el alto de una tarjeta de corte (título y fechas, importe con sus dos leyendas, barra y botones).
@Component({
    selector: "zx-cutoffs-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-md", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @for (card of cards; track card) {
            <div
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                aria-hidden="true"
            >
                <div class="flex items-start justify-between gap-gutter-md">
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-6 w-40 ' + strong"></div>
                        <div [class]="'h-6 w-64 max-w-full ' + bar"></div>
                    </div>
                    <div class="zx-skeleton-block h-6 w-24 rounded-full bg-surface-container"></div>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <div [class]="'h-8 w-40 ' + strong"></div>
                    <div [class]="'h-4 w-24 ' + bar"></div>
                    <div [class]="'h-4 w-56 ' + bar"></div>
                </div>
                <div class="zx-skeleton-block h-2 w-full rounded-full bg-surface-container"></div>
                <div class="flex items-center gap-gutter-sm">
                    <div class="zx-skeleton-block h-11 w-28 rounded-full bg-surface-container"></div>
                    <div class="zx-skeleton-block h-11 w-28 rounded-full bg-surface-container-high"></div>
                </div>
            </div>
        }
    `,
})
export class CutoffsSkeletonComponent {
    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly cards = [0, 1];
}
