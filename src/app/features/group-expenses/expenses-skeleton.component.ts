import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";

// Repite las medidas de lo que reemplaza: apertura, filtros y filas de la lista, o apertura, resumen y dos listas del detalle.
@Component({
    selector: "zx-expenses-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @if (kind() === "rows") {
            <div class="divide-y divide-outline-variant" aria-hidden="true">
                @for (row of rows; track row) {
                    <div
                        class="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-md md:px-gutter-lg"
                    >
                        <div class="flex items-center gap-gutter-sm md:gap-gutter-md">
                            <div class="zx-skeleton-block h-11 w-11 shrink-0 rounded-full bg-surface-container"></div>
                            <div class="flex flex-col gap-0.5">
                                <div [class]="'h-5 w-40 ' + strong"></div>
                                <div [class]="'h-5 w-56 max-w-full ' + bar"></div>
                            </div>
                        </div>
                        <div class="flex flex-col items-end gap-0.5">
                            <div [class]="'h-6 w-20 ' + strong"></div>
                            <div [class]="'h-4 w-24 ' + bar"></div>
                        </div>
                    </div>
                }
            </div>
        } @else if (kind() === "detail") {
            <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                <div
                    [class]="
                        card +
                        ' flex flex-col gap-gutter-md p-gutter-md md:flex-row md:items-center md:justify-between md:p-gutter-xl'
                    "
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-40 ' + bar"></div>
                        <div [class]="'w-64 ' + strong" style="height: 34px"></div>
                    </div>
                    <div [class]="'h-11 w-40 rounded-full ' + bar"></div>
                </div>
                <div [class]="card + ' flex items-center gap-gutter-md p-gutter-lg'">
                    <div class="zx-skeleton-block h-12 w-12 shrink-0 rounded-full bg-surface-container"></div>
                    <div class="flex flex-col gap-0.5">
                        <div [class]="'h-4 w-24 ' + bar"></div>
                        <div [class]="'h-7 w-36 ' + strong"></div>
                    </div>
                </div>
                <div class="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-2">
                    @for (block of lists; track block) {
                        <div [class]="card + ' overflow-hidden'">
                            <div class="border-b border-outline-variant px-gutter-lg py-gutter-md">
                                <div [class]="'h-6 w-40 ' + strong"></div>
                            </div>
                            @for (row of blocks; track row) {
                                <div class="flex items-center gap-gutter-sm px-gutter-lg py-gutter-md">
                                    <div
                                        class="zx-skeleton-block h-8 w-8 shrink-0 rounded-full bg-surface-container"
                                    ></div>
                                    <div [class]="'h-5 w-40 ' + bar"></div>
                                </div>
                            }
                        </div>
                    }
                </div>
            </div>
        } @else {
            <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                <div
                    [class]="
                        card +
                        ' flex flex-col gap-gutter-xs p-gutter-md md:flex-row md:items-center md:justify-between md:p-gutter-xl'
                    "
                >
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-40 ' + bar"></div>
                        <div [class]="'w-64 ' + strong" style="height: 34px"></div>
                        <div [class]="'h-5 w-52 ' + bar"></div>
                    </div>
                </div>
                <div
                    [class]="
                        card +
                        ' flex flex-col gap-gutter-sm p-gutter-md md:flex-row md:items-center md:justify-between md:px-gutter-lg'
                    "
                >
                    <div [class]="'h-11 w-64 rounded-full ' + bar"></div>
                    <div [class]="'h-11 w-48 rounded-full ' + bar"></div>
                </div>
                <div [class]="card + ' overflow-hidden'">
                    <div class="border-b border-outline-variant px-gutter-md py-gutter-md md:px-gutter-lg">
                        <div [class]="'h-7 w-48 ' + strong"></div>
                    </div>
                    <div class="divide-y divide-outline-variant">
                        @for (row of rows; track row) {
                            <div
                                class="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-md md:px-gutter-lg"
                            >
                                <div class="flex items-center gap-gutter-sm md:gap-gutter-md">
                                    <div
                                        class="zx-skeleton-block h-11 w-11 shrink-0 rounded-full bg-surface-container"
                                    ></div>
                                    <div class="flex flex-col gap-0.5">
                                        <div [class]="'h-5 w-40 ' + strong"></div>
                                        <div [class]="'h-5 w-56 max-w-full ' + bar"></div>
                                    </div>
                                </div>
                                <div class="flex flex-col items-end gap-0.5">
                                    <div [class]="'h-6 w-20 ' + strong"></div>
                                    <div [class]="'h-4 w-24 ' + bar"></div>
                                </div>
                            </div>
                        }
                    </div>
                </div>
            </div>
        }
    `,
})
export class ExpensesSkeletonComponent {
    readonly kind = input<"page" | "rows" | "detail">("page");

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly rows = [0, 1, 2, 3];
    protected readonly blocks = [0, 1, 2];
    protected readonly lists = [0, 1];
}
