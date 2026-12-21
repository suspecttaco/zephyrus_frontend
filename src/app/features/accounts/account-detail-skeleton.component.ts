import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";
import { MovementRowsSkeletonComponent } from "./movements/movement-rows-skeleton.component";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BAR_STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const PILL = "zx-skeleton-block rounded-full bg-surface-container";

// Repite la tarjeta de resumen (un solo bloque de saldo: el de deudas depende de datos que aún no llegan) y la sección de movimientos con su paginador del detalle de débito y efectivo, en escritorio y móvil, para que al cargar no salte el diseño.
@Component({
    selector: "zx-account-detail-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MovementRowsSkeletonComponent],
    host: { class: "flex flex-col gap-gutter-lg", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        <div class="hidden h-6 items-center md:flex" aria-hidden="true">
            <div [class]="'h-4 w-32 ' + bar"></div>
        </div>
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-lg md:p-gutter-xl"
            aria-hidden="true"
        >
            <div class="flex items-center justify-between gap-gutter-sm md:gap-gutter-md">
                <div class="flex items-center gap-gutter-sm">
                    <div [class]="'hidden h-[34px] w-56 md:block ' + strong"></div>
                    <div [class]="'h-6 w-20 ' + pill"></div>
                </div>
                <div class="flex items-center gap-gutter-xs md:gap-gutter-sm">
                    <div [class]="'hidden h-11 w-[200px] md:block ' + pill"></div>
                    <div [class]="'h-11 w-11 ' + pill"></div>
                    <div [class]="'h-11 w-11 ' + pill"></div>
                </div>
            </div>
            <div class="flex flex-col gap-gutter-md md:border-t md:border-outline-variant md:pt-gutter-md">
                <div class="flex flex-col gap-gutter-xs rounded-md bg-surface-container p-gutter-md md:justify-between">
                    <div [class]="'h-4 w-28 ' + strong"></div>
                    <div [class]="'h-[34px] w-48 md:h-12 ' + strong"></div>
                </div>
            </div>
        </section>
        <section class="overflow-hidden rounded-lg border border-outline-variant bg-surface" aria-hidden="true">
            <div
                class="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
            >
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-6 w-56 ' + strong"></div>
                        <div [class]="'h-4 w-24 ' + bar"></div>
                    </div>
                    <div [class]="'h-11 w-[110px] ' + pill"></div>
                </div>
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div class="flex items-center gap-gutter-xs">
                        <div [class]="'h-11 w-[68px] md:h-10 ' + pill"></div>
                        <div [class]="'h-11 w-[85px] md:h-10 ' + pill"></div>
                        <div [class]="'h-11 w-[81px] md:h-10 ' + pill"></div>
                        <div [class]="'h-11 w-[119px] md:h-10 ' + pill"></div>
                    </div>
                    <div [class]="'hidden h-10 w-[115px] md:block ' + pill"></div>
                </div>
            </div>
            <zx-movement-rows-skeleton [rows]="4" />
            <div
                class="flex items-center justify-center gap-gutter-sm border-t border-outline-variant bg-surface-container-low p-gutter-md md:justify-between md:px-gutter-lg"
            >
                <div [class]="'hidden h-4 w-56 md:block ' + bar"></div>
                <div class="flex items-center gap-gutter-xs">
                    <div [class]="'h-11 w-11 md:h-10 md:w-[104px] ' + pill"></div>
                    <div [class]="'h-11 w-24 md:hidden ' + pill"></div>
                    <div [class]="'hidden h-10 w-10 md:block ' + pill"></div>
                    <div [class]="'hidden h-10 w-10 md:block ' + pill"></div>
                    <div [class]="'hidden h-10 w-10 md:block ' + pill"></div>
                    <div [class]="'h-11 w-11 md:h-10 md:w-[104px] ' + pill"></div>
                </div>
            </div>
        </section>
    `,
})
export class AccountDetailSkeletonComponent {
    protected readonly label = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = BAR_STRONG;
    protected readonly pill = PILL;
}
