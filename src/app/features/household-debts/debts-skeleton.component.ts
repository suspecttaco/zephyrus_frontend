import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";
const ROW = "flex items-center justify-between gap-gutter-md rounded-md border border-outline-variant p-gutter-md";

// Repite las medidas de cada bloque que reemplaza: apertura, tarjetas del resumen, filas y detalle.
@Component({
    selector: "zx-debts-skeleton",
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
                    <div class="h-11 w-40 rounded-full border border-outline-variant bg-surface-container"></div>
                </div>
            }
            @case ("summary") {
                <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-3" aria-hidden="true">
                    @for (item of three; track item) {
                        <div [class]="card + ' flex flex-col gap-1 p-gutter-lg'">
                            <div [class]="'h-4 w-20 ' + bar"></div>
                            <div [class]="'w-32 ' + strong" style="height: 28px"></div>
                            <div [class]="'h-3.5 w-24 ' + bar"></div>
                        </div>
                    }
                </div>
            }
            @case ("rows") {
                <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
                    @for (item of three; track item) {
                        <div [class]="row + ' bg-surface'">
                            <div class="flex flex-col gap-1">
                                <div [class]="'h-5 w-44 ' + strong"></div>
                                <div [class]="'h-5 w-36 ' + bar"></div>
                                <div [class]="'h-4 w-16 ' + bar"></div>
                            </div>
                            <div [class]="'h-6 w-20 ' + strong"></div>
                        </div>
                    }
                </div>
            }
            @case ("detail") {
                <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                    <div
                        [class]="
                            card +
                            ' flex flex-col gap-gutter-md p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl'
                        "
                    >
                        <div class="flex flex-col gap-gutter-xs">
                            <div [class]="'h-4 w-40 ' + bar"></div>
                            <div [class]="'w-64 max-w-full ' + strong" style="height: 34px"></div>
                        </div>
                        <div [class]="'h-7 w-20 rounded-full ' + bar"></div>
                    </div>
                    <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                        <div class="flex items-center justify-between gap-gutter-md">
                            <div [class]="'h-7 w-48 ' + strong"></div>
                            <div [class]="'h-7 w-28 ' + strong"></div>
                        </div>
                        <div class="zx-skeleton-block h-2.5 w-full rounded-full bg-surface-container"></div>
                        <div [class]="'h-4 w-56 ' + bar"></div>
                    </div>
                    <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                        <div [class]="'h-6 w-28 ' + strong"></div>
                        <div [class]="'h-11 w-40 rounded-full ' + bar"></div>
                    </div>
                    <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                        <div [class]="'h-6 w-24 ' + strong"></div>
                        <div [class]="'h-24 w-full rounded-md ' + bar"></div>
                    </div>
                </div>
            }
        }
    `,
})
export class DebtsSkeletonComponent {
    readonly kind = input<"opening" | "summary" | "rows" | "detail">("rows");

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly row = ROW;
    protected readonly three = [0, 1, 2];
}
