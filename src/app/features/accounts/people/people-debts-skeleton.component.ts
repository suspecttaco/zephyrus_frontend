import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";

// Repite las medidas de lo que reemplaza: filas de la lista de deudas y bloques del detalle.
@Component({
    selector: "zx-people-debts-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @if (kind() === "rows") {
            <div class="flex flex-col divide-y divide-outline-variant" aria-hidden="true">
                @for (item of three; track item) {
                    <div class="flex items-center justify-between gap-gutter-md py-gutter-md">
                        <div class="flex items-start gap-gutter-md">
                            <div class="zx-skeleton-block h-11 w-11 shrink-0 rounded-full bg-surface-container"></div>
                            <div class="flex flex-col gap-1">
                                <div [class]="'h-6 w-48 ' + strong"></div>
                                <div [class]="'h-5 w-32 ' + bar"></div>
                                <div [class]="'h-5 w-16 rounded-full ' + bar"></div>
                                <div [class]="'h-4 w-40 ' + bar"></div>
                            </div>
                        </div>
                        <div [class]="'h-6 w-20 ' + strong"></div>
                    </div>
                }
            </div>
        } @else if (kind() === "lines") {
            <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
                @for (item of two; track item) {
                    <div [class]="'h-12 w-full ' + bar"></div>
                }
            </div>
        } @else {
            <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg sm:p-gutter-xl'">
                    <div class="flex items-center justify-between gap-gutter-md">
                        <div [class]="'h-7 w-40 ' + strong"></div>
                        <div [class]="'h-7 w-28 ' + strong"></div>
                    </div>
                    <div [class]="'h-5 w-16 rounded-full ' + bar"></div>
                    <div class="zx-skeleton-block h-2.5 w-full rounded-full bg-surface-container"></div>
                    <div [class]="'h-4 w-56 ' + bar"></div>
                    <div [class]="'h-16 w-full ' + bar"></div>
                </div>
                <div [class]="card + ' flex flex-col gap-gutter-sm p-gutter-lg'">
                    <div [class]="'h-6 w-28 ' + strong"></div>
                    <div [class]="'h-11 w-40 rounded-full ' + bar"></div>
                </div>
                <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg'">
                    <div [class]="'h-6 w-24 ' + strong"></div>
                    <div [class]="'h-12 w-full ' + bar"></div>
                </div>
            </div>
        }
    `,
})
export class PeopleDebtsSkeletonComponent {
    readonly kind = input<"rows" | "lines" | "detail">("rows");

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly two = [0, 1];
    protected readonly three = [0, 1, 2];
}
