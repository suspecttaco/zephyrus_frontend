import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BAR_STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";

// Repite el alto de las filas reales (escritorio con icono y acciones; móvil con acciones de 44 px) para que al cargar no salte el diseño.
@Component({
    selector: "zx-movement-rows-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block divide-y divide-outline-variant", "aria-hidden": "true" },
    template: `
        @for (row of list(); track row) {
            <div class="flex flex-col gap-gutter-xs p-gutter-md md:gap-gutter-sm md:px-gutter-lg md:py-gutter-md">
                <div class="flex items-start justify-between gap-gutter-sm md:gap-gutter-md">
                    <div class="flex min-w-0 flex-1 items-start md:gap-gutter-md">
                        <div
                            class="zx-skeleton-block hidden h-10 w-10 shrink-0 rounded-full bg-surface-container-high md:block"
                        ></div>
                        <div class="flex flex-1 flex-col md:gap-gutter-xs">
                            <div [class]="'h-[22px] w-2/5 ' + strong"></div>
                            <div [class]="'h-5 w-1/4 ' + bar"></div>
                        </div>
                    </div>
                    <div [class]="'h-[22px] w-20 shrink-0 md:h-6 ' + strong"></div>
                </div>
                <div class="flex h-11 items-center md:h-4">
                    <div [class]="'h-4 w-32 ' + bar"></div>
                </div>
            </div>
        }
    `,
})
export class MovementRowsSkeletonComponent {
    readonly rows = input(4);

    protected readonly bar = BAR;
    protected readonly strong = BAR_STRONG;
    protected readonly list = computed(() => Array.from({ length: Math.max(0, this.rows()) }, (_, index) => index));
}
