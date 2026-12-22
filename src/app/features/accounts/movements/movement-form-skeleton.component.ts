import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BLOCK = "zx-skeleton-block rounded bg-surface-container";

// Repite el cuerpo del formulario con sus alturas; las notas y avisos dependen de datos que aún no llegan.
@Component({
    selector: "zx-movement-form-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-md", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        <div class="flex flex-col gap-gutter-xs" aria-hidden="true">
            <div [class]="'h-5 w-36 ' + bar"></div>
            <div [class]="'h-[52px] w-full rounded-md ' + block"></div>
        </div>
        <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-16 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-24 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
        </div>
        <div class="flex flex-col gap-gutter-xs" aria-hidden="true">
            <div [class]="'h-5 w-32 ' + bar"></div>
            <div class="grid grid-cols-2 gap-gutter-sm sm:grid-cols-3">
                <div [class]="'h-[66px] ' + block"></div>
                <div [class]="'h-[66px] ' + block"></div>
                <div [class]="'hidden h-[66px] sm:block ' + block"></div>
            </div>
        </div>
        <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2" aria-hidden="true">
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-20 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <div [class]="'h-5 w-14 ' + bar"></div>
                <div [class]="'h-11 w-full ' + block"></div>
            </div>
        </div>
    `,
})
export class MovementFormSkeletonComponent {
    protected readonly label = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly block = BLOCK;
}
