import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";
import { MovementRowsSkeletonComponent } from "./movement-rows-skeleton.component";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";

// Repite el alto de cada bloque de la vista (tarjeta de apertura con barra de pestañas, métricas, lista con filtros y pie) para que al cargar no salte el diseño.
@Component({
    selector: "zx-movements-global-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MovementRowsSkeletonComponent],
    host: { class: "flex flex-col gap-gutter-lg", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        <div
            class="flex flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-lg pb-0 sm:p-gutter-xl sm:pb-0"
            aria-hidden="true"
        >
            <div class="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-end">
                <div class="flex flex-1 flex-col gap-gutter-xs">
                    <div [class]="'h-4 w-64 max-w-full ' + bar"></div>
                    <div [class]="'h-[34px] w-96 max-w-full max-md:hidden ' + strong"></div>
                    <div [class]="'h-10 w-full max-w-2xl md:h-5 ' + bar"></div>
                </div>
                <div class="flex shrink-0 gap-gutter-sm max-md:hidden">
                    <div class="zx-skeleton-block h-11 w-44 rounded-full bg-surface-container-high"></div>
                    <div class="zx-skeleton-block h-11 w-32 rounded-full bg-surface-container"></div>
                </div>
            </div>
            <div class="flex items-center gap-gutter-xs border-t border-outline-variant pt-gutter-xs">
                <div [class]="'h-[38px] w-40 ' + strong"></div>
                <div [class]="'h-[38px] w-44 ' + bar"></div>
            </div>
        </div>
        <div
            class="grid grid-cols-2 gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-md md:p-gutter-lg lg:grid-cols-4"
            aria-hidden="true"
        >
            @for (tile of tiles; track tile) {
                <div class="zx-skeleton-block h-[76px] rounded-md bg-surface-container-high md:h-[98px]"></div>
            }
        </div>
        <div class="overflow-hidden rounded-lg border border-outline-variant bg-surface" aria-hidden="true">
            <div
                class="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
            >
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div [class]="'h-6 w-48 ' + strong"></div>
                    <div [class]="'h-4 w-24 ' + bar"></div>
                </div>
                <div class="zx-skeleton-block h-11 rounded bg-surface-container"></div>
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div class="flex gap-gutter-xs">
                        @for (chip of chips; track chip) {
                            <div class="zx-skeleton-block h-11 w-24 rounded-full bg-surface-container md:h-10"></div>
                        }
                    </div>
                    <div class="zx-skeleton-block h-10 w-32 rounded-full bg-surface-container max-md:hidden"></div>
                </div>
            </div>
            <zx-movement-rows-skeleton [rows]="5" />
            <div class="border-t border-outline-variant bg-surface-container-low p-gutter-md md:px-gutter-lg">
                <div [class]="'h-4 w-48 ' + bar"></div>
            </div>
        </div>
    `,
})
export class MovementsGlobalSkeletonComponent {
    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly tiles = [0, 1, 2, 3];
    protected readonly chips = [0, 1, 2, 3];
}
