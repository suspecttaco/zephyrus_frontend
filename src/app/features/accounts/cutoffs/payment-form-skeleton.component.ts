import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BLOCK = "zx-skeleton-block rounded bg-surface-container";

// Repite el cuerpo del formulario de pago; la lista de tarjetas y la nota de la reserva dependen de datos que aún no llegan.
@Component({
    selector: "zx-payment-form-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-md", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        <div class="flex flex-col gap-gutter-xs" aria-hidden="true">
            <div [class]="'h-5 w-28 ' + bar"></div>
            <div class="grid grid-cols-1 gap-gutter-sm sm:grid-cols-3">
                <div [class]="'h-[70px] ' + block"></div>
                <div [class]="'hidden h-[70px] sm:block ' + block"></div>
                <div [class]="'hidden h-[70px] sm:block ' + block"></div>
            </div>
        </div>
        <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-16 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
                <div [class]="'h-4 w-48 ' + bar"></div>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-16 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
        </div>
        <div class="flex flex-col gap-gutter-xs" aria-hidden="true">
            <div [class]="'h-5 w-24 ' + bar"></div>
            <div [class]="'h-11 w-full ' + block"></div>
            <div [class]="'h-4 w-96 max-w-full ' + bar"></div>
        </div>
    `,
})
export class PaymentFormSkeletonComponent {
    protected readonly label = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly block = BLOCK;
}
