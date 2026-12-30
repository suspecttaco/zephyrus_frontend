import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BLOCK = "zx-skeleton-block rounded bg-surface-container";

// Repite el cuerpo del formulario de compra a plazos; la lista de tarjetas solo se dibuja cuando el modal la va a mostrar.
@Component({
    selector: "zx-installment-form-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-md", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        @if (withCards()) {
            <div class="flex flex-col gap-gutter-xs" aria-hidden="true">
                <div [class]="'h-5 w-16 ' + bar"></div>
                <div class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-3">
                    <div [class]="'h-[70px] ' + block"></div>
                    <div [class]="'hidden h-[70px] sm:block ' + block"></div>
                    <div [class]="'hidden h-[70px] sm:block ' + block"></div>
                </div>
            </div>
        }
        <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-24 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
                <div [class]="'h-4 w-40 ' + bar"></div>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-24 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
        </div>
        <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-24 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
        </div>
        <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
            <div [class]="'h-5 w-28 ' + bar"></div>
            <div class="flex flex-wrap items-center gap-gutter-sm">
                <div class="flex items-center gap-gutter-xs">
                    <div [class]="'h-11 w-11 ' + block"></div>
                    <div [class]="'h-11 w-16 ' + block"></div>
                    <div [class]="'h-11 w-11 ' + block"></div>
                </div>
                <div class="flex flex-wrap items-center gap-gutter-xs">
                    @for (width of pills; track $index) {
                        <div [class]="'h-11 rounded-full bg-surface-container zx-skeleton-block ' + width"></div>
                    }
                </div>
            </div>
            <div class="rounded-md border border-outline-variant bg-surface-container p-gutter-md">
                <div [class]="'h-5 w-64 ' + bar"></div>
            </div>
        </div>
    `,
})
export class InstallmentFormSkeletonComponent {
    readonly withCards = input(true);

    protected readonly label = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly block = BLOCK;
    protected readonly pills = ["w-[84px]", "w-[84px]", "w-[92px]", "w-[92px]", "w-[92px]"];
}
