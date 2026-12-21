import { ChangeDetectionStrategy, Component } from "@angular/core";
import { MovementRowsSkeletonComponent } from "../movements/movement-rows-skeleton.component";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BAR_STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const PILL = "zx-skeleton-block rounded-full bg-surface-container";
const BOX = "zx-skeleton-block rounded-md bg-surface-container";

// Repite la sección del ciclo (rango, cifras y navegación) y la de movimientos de la pestaña, en escritorio y móvil.
@Component({
    selector: "zx-card-cycle-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MovementRowsSkeletonComponent],
    host: { class: "flex flex-col gap-gutter-lg", "aria-hidden": "true" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-xl"
        >
            <div class="flex items-center justify-between gap-gutter-sm">
                <div class="flex flex-col gap-gutter-xs">
                    <div [class]="'h-7 w-56 ' + strong"></div>
                    <div [class]="'h-4 w-48 ' + bar"></div>
                </div>
                <div [class]="'hidden h-11 w-[300px] md:block ' + pill"></div>
                <div [class]="'h-6 w-16 md:hidden ' + pill"></div>
            </div>
            <div class="grid grid-cols-2 gap-gutter-sm md:gap-gutter-md lg:grid-cols-4">
                <div [class]="'h-[110px] md:h-[110px] ' + box"></div>
                <div [class]="'hidden h-[110px] md:block ' + box"></div>
                <div [class]="'h-[110px] ' + box"></div>
                <div [class]="'hidden h-[110px] md:block ' + box"></div>
            </div>
            <div class="flex items-center gap-gutter-sm md:hidden">
                <div [class]="'h-11 flex-1 ' + pill"></div>
                <div [class]="'h-11 flex-1 ' + pill"></div>
            </div>
        </section>
        <section class="overflow-hidden rounded-lg border border-outline-variant bg-surface">
            <div
                class="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
            >
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-6 w-56 ' + strong"></div>
                        <div [class]="'hidden h-4 w-24 md:block ' + bar"></div>
                    </div>
                    <div [class]="'h-4 w-24 md:hidden ' + bar"></div>
                    <div [class]="'hidden h-11 w-[110px] md:block ' + pill"></div>
                </div>
                <div class="hidden items-center justify-between gap-gutter-sm md:flex">
                    <div class="flex items-center gap-gutter-xs">
                        <div [class]="'h-10 w-[68px] ' + pill"></div>
                        <div [class]="'h-10 w-[85px] ' + pill"></div>
                        <div [class]="'h-10 w-[81px] ' + pill"></div>
                        <div [class]="'h-10 w-[119px] ' + pill"></div>
                    </div>
                    <div [class]="'h-10 w-[115px] ' + pill"></div>
                </div>
            </div>
            <zx-movement-rows-skeleton [rows]="3" />
        </section>
    `,
})
export class CardCycleSkeletonComponent {
    protected readonly bar = BAR;
    protected readonly strong = BAR_STRONG;
    protected readonly pill = PILL;
    protected readonly box = BOX;
}
