import { ChangeDetectionStrategy, Component } from "@angular/core";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BAR_STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const PILL = "zx-skeleton-block rounded-full bg-surface-container";

// Esqueleto de las pestañas de compras a plazos y de historial de pagos: una cabecera y dos filas.
@Component({
    selector: "zx-card-list-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", "aria-hidden": "true" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-lg md:p-gutter-xl"
        >
            <div class="hidden items-center justify-between gap-gutter-md md:flex">
                <div class="flex flex-col gap-gutter-xs">
                    <div [class]="'h-7 w-64 ' + strong"></div>
                    <div [class]="'h-4 w-96 ' + bar"></div>
                </div>
                <div [class]="'h-11 w-[200px] ' + pill"></div>
            </div>
            <div class="flex items-center justify-between gap-gutter-sm md:hidden">
                <div class="flex flex-col gap-gutter-xs">
                    <div [class]="'h-6 w-32 ' + strong"></div>
                    <div [class]="'h-5 w-48 ' + bar"></div>
                </div>
                <div [class]="'h-6 w-12 ' + pill"></div>
            </div>
            <div [class]="'h-2 w-full ' + pill"></div>
            <div class="hidden flex-col gap-gutter-md md:flex">
                <div [class]="'h-[218px] w-full rounded-lg ' + bar"></div>
            </div>
        </section>
    `,
})
export class CardListSkeletonComponent {
    protected readonly bar = BAR;
    protected readonly strong = BAR_STRONG;
    protected readonly pill = PILL;
}
