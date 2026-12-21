import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const PILL = "zx-skeleton-block rounded-full bg-surface-container";
const PANEL = "flex flex-col rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl";

// Repite la cabecera con sus cuatro cifras, el avance con sus acciones y el calendario de la compra a plazos.
@Component({
    selector: "zx-installment-detail-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-lg", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        <section [class]="panel + ' gap-gutter-lg'" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-6 w-20 ' + pill"></div>
                <div [class]="'h-[34px] w-56 ' + strong"></div>
                <div [class]="'h-5 w-28 ' + bar"></div>
            </div>
            <div class="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
                @for (metric of metrics; track $index) {
                    <div
                        class="flex flex-col gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                    >
                        <div [class]="'h-4 w-24 ' + bar"></div>
                        <div [class]="'h-7 w-32 ' + strong"></div>
                    </div>
                }
            </div>
        </section>
        <section [class]="panel + ' gap-gutter-md'" aria-hidden="true">
            <div [class]="'h-2 w-full ' + pill"></div>
            <div class="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-center">
                <div class="flex flex-col gap-gutter-xs">
                    <div [class]="'h-5 w-56 ' + bar"></div>
                    <div [class]="'h-4 w-72 ' + bar"></div>
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <div [class]="'h-11 w-[170px] ' + pill"></div>
                    <div [class]="'h-11 w-[118px] ' + pill"></div>
                    <div [class]="'h-11 w-[142px] ' + pill"></div>
                </div>
            </div>
        </section>
        <section class="overflow-hidden rounded-lg border border-outline-variant bg-surface" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs border-b border-outline-variant p-gutter-lg sm:p-gutter-xl">
                <div [class]="'h-7 w-64 ' + strong"></div>
                <div [class]="'h-5 w-72 ' + bar"></div>
            </div>
            <div class="divide-y divide-outline-variant">
                @for (row of rows; track $index) {
                    <div
                        class="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md sm:px-gutter-xl"
                    >
                        <div class="flex flex-col gap-gutter-xs">
                            <div [class]="'h-5 w-36 ' + bar"></div>
                            <div [class]="'h-4 w-20 ' + bar"></div>
                        </div>
                        <div class="flex flex-col items-end gap-gutter-xs">
                            <div [class]="'h-6 w-24 ' + pill"></div>
                            <div [class]="'h-5 w-20 ' + bar"></div>
                        </div>
                    </div>
                }
            </div>
        </section>
        <div aria-hidden="true">
            <div [class]="'h-5 w-52 ' + bar"></div>
        </div>
    `,
})
export class InstallmentDetailSkeletonComponent {
    protected readonly label = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly pill = PILL;
    protected readonly panel = PANEL;
    protected readonly metrics = [0, 1, 2, 3];
    protected readonly rows = [0, 1, 2];
}
