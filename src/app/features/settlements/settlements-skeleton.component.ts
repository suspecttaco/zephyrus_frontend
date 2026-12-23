import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";
const ROW = "flex items-center justify-between gap-gutter-sm rounded-md border border-outline-variant p-gutter-md";

// Repite las medidas de cada bloque que reemplaza: apertura, saldos por pares, plan, filas de liquidaciones y detalle.
@Component({
    selector: "zx-settlements-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @switch (kind()) {
            @case ("opening") {
                <div
                    [class]="
                        card +
                        ' flex flex-col gap-gutter-xs p-gutter-md md:flex-row md:items-center md:justify-between md:p-gutter-xl'
                    "
                    aria-hidden="true"
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-40 ' + bar"></div>
                        <div [class]="'w-72 max-w-full ' + strong" style="height: 34px"></div>
                        <div [class]="'h-5 w-full max-w-xl ' + bar"></div>
                    </div>
                    <div class="h-11 w-32 rounded-full border border-outline-variant bg-surface-container"></div>
                </div>
            }
            @case ("pairs") {
                <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
                    @for (item of three; track item) {
                        <div [class]="row + ' bg-surface-container-low'">
                            <div class="flex items-center gap-gutter-sm">
                                <div class="zx-skeleton-block h-8 w-8 shrink-0 rounded-full bg-surface-container"></div>
                                <div [class]="'h-5 w-40 ' + strong"></div>
                            </div>
                            <div [class]="'h-9 w-28 rounded-full ' + bar"></div>
                        </div>
                    }
                </div>
            }
            @case ("plan") {
                <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
                    @for (item of two; track item) {
                        <div [class]="row + ' flex-col items-stretch bg-surface-container-low'">
                            <div class="flex items-center justify-between gap-gutter-sm">
                                <div [class]="'h-5 w-40 ' + strong"></div>
                                <div [class]="'h-6 w-24 ' + strong"></div>
                            </div>
                            <div [class]="'h-6 w-48 rounded-full ' + bar"></div>
                        </div>
                    }
                </div>
            }
            @case ("rows") {
                <div class="flex flex-col gap-gutter-md" aria-hidden="true">
                    @for (item of three; track item) {
                        <div [class]="row + ' bg-surface-container-low md:gap-gutter-md'">
                            <div class="flex items-center gap-gutter-sm">
                                <div class="zx-skeleton-block h-9 w-9 shrink-0 rounded-full bg-surface-container"></div>
                                <div class="flex flex-col gap-1">
                                    <div [class]="'h-5 w-40 ' + strong"></div>
                                    <div [class]="'h-5 w-36 rounded-full ' + bar"></div>
                                    <div [class]="'h-4 w-16 ' + bar"></div>
                                </div>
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
                        <div [class]="'h-7 w-24 rounded-full ' + bar"></div>
                    </div>
                    <div [class]="card + ' flex items-center justify-between gap-gutter-md p-gutter-lg'">
                        <div class="flex flex-col gap-1">
                            <div [class]="'h-4 w-28 ' + bar"></div>
                            <div [class]="'h-7 w-32 ' + strong"></div>
                        </div>
                        <div [class]="'h-5 w-36 ' + bar"></div>
                    </div>
                    <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                        <div [class]="'h-6 w-48 ' + strong"></div>
                        <div class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-5">
                            @for (item of five; track item) {
                                <div [class]="'h-16 rounded-md ' + bar"></div>
                            }
                        </div>
                    </div>
                    <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                        <div [class]="'h-6 w-28 ' + strong"></div>
                        @for (item of two; track item) {
                            <div [class]="'h-12 w-full ' + bar"></div>
                        }
                    </div>
                </div>
            }
            @default {
                <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                    <div class="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-2">
                        <div class="flex flex-col gap-gutter-lg">
                            <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-md md:p-gutter-lg'">
                                <div [class]="'h-6 w-40 ' + strong"></div>
                                @for (item of three; track item) {
                                    <div [class]="'h-16 w-full rounded-md ' + bar"></div>
                                }
                            </div>
                            <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-md md:p-gutter-lg'">
                                <div [class]="'h-6 w-48 ' + strong"></div>
                                @for (item of two; track item) {
                                    <div [class]="'h-24 w-full rounded-md ' + bar"></div>
                                }
                            </div>
                        </div>
                        <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-md md:p-gutter-lg'">
                            <div [class]="'h-6 w-36 ' + strong"></div>
                            <div [class]="'h-11 w-full rounded-full ' + bar"></div>
                            @for (item of three; track item) {
                                <div [class]="'h-20 w-full rounded-md ' + bar"></div>
                            }
                        </div>
                    </div>
                </div>
            }
        }
    `,
})
export class SettlementsSkeletonComponent {
    readonly kind = input<"page" | "opening" | "pairs" | "plan" | "rows" | "detail">("page");

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly row = ROW;
    protected readonly two = [0, 1];
    protected readonly three = [0, 1, 2];
    protected readonly five = [0, 1, 2, 3, 4];
}
