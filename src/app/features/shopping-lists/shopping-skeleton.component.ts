import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";

// Repite las medidas de cada bloque que reemplaza: apertura, tarjetas de listas, resumen y filas de productos.
@Component({
    selector: "zx-shopping-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @switch (kind()) {
            @case ("opening") {
                <div
                    [class]="
                        card +
                        ' flex flex-col gap-gutter-md p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl'
                    "
                    aria-hidden="true"
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-40 ' + bar"></div>
                        <div [class]="'w-64 max-w-full ' + strong" style="height: 34px"></div>
                        <div [class]="'h-5 w-full max-w-xl ' + bar"></div>
                    </div>
                    <div class="h-11 w-32 rounded-full border border-outline-variant bg-surface-container"></div>
                </div>
            }
            @case ("cards") {
                <div class="grid grid-cols-1 gap-gutter-md md:grid-cols-2" aria-hidden="true">
                    @for (item of four; track item) {
                        <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                            <div [class]="'h-7 w-48 ' + strong"></div>
                            <div class="zx-skeleton-block h-2 w-full rounded-full bg-surface-container"></div>
                            <div class="flex flex-col gap-1">
                                <div [class]="'h-5 w-32 ' + bar"></div>
                                <div [class]="'h-5 w-24 ' + bar"></div>
                            </div>
                            <div [class]="'h-6 w-full ' + bar"></div>
                        </div>
                    }
                </div>
            }
            @case ("summary") {
                <div [class]="card + ' flex flex-col gap-gutter-sm p-gutter-lg'" aria-hidden="true">
                    <div [class]="'h-5 w-40 ' + bar"></div>
                    <div class="zx-skeleton-block h-2.5 w-full rounded-full bg-surface-container"></div>
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <div [class]="'h-5 w-32 ' + bar"></div>
                        <div [class]="'h-7 w-28 ' + strong"></div>
                    </div>
                </div>
            }
            @default {
                <div class="flex flex-col divide-y divide-outline-variant" aria-hidden="true">
                    @for (item of four; track item) {
                        <div class="flex items-start gap-gutter-md p-gutter-md sm:p-gutter-lg">
                            <div class="zx-skeleton-block mt-0.5 h-6 w-6 shrink-0 rounded bg-surface-container"></div>
                            <div class="flex flex-col gap-0.5">
                                <div [class]="'h-6 w-40 ' + strong"></div>
                                <div [class]="'h-5 w-28 ' + bar"></div>
                                <div [class]="'h-4 w-24 ' + bar"></div>
                            </div>
                        </div>
                    }
                </div>
            }
        }
    `,
})
export class ShoppingSkeletonComponent {
    readonly kind = input<"opening" | "cards" | "summary" | "rows">("rows");

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly four = [0, 1, 2, 3];
}
