import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";
import { BLOCK } from "./dashboard-styles";

// Cada bloque reserva la altura y la rejilla del tablero real (7/5 en escritorio, una columna en móvil) para que al cargar no salte el diseño.
@Component({
    selector: "zx-dashboard-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        <div
            class="flex flex-col gap-gutter-lg md:grid md:grid-cols-12 md:gap-7 md:items-start"
            aria-hidden="true"
            data-testid="skeleton-board"
        >
            <div class="order-1 flex flex-col gap-gutter-lg md:order-none md:col-span-12">
                <section [class]="block + ' md:gap-6'" data-testid="skeleton-hero">
                    <div class="flex flex-col gap-gutter-md md:gap-6 xl:flex-row xl:items-end xl:justify-between">
                        <div class="flex min-w-0 flex-col gap-gutter-xs md:gap-2 xl:flex-1">
                            <div class="zx-skeleton-block h-4 w-2/3 rounded-sm bg-surface-container"></div>
                            <div
                                class="zx-skeleton-block h-[34px] w-full rounded-sm bg-surface-container-high md:h-10"
                            ></div>
                            <div
                                class="zx-skeleton-block h-[34px] w-3/4 rounded-sm bg-surface-container-high md:h-10 lg:hidden"
                            ></div>
                            <div class="zx-skeleton-block h-5 w-full rounded-sm bg-surface-container"></div>
                            <div class="zx-skeleton-block h-5 w-full rounded-sm bg-surface-container xl:hidden"></div>
                            <div class="zx-skeleton-block h-5 w-1/2 rounded-sm bg-surface-container md:hidden"></div>
                        </div>
                        <div class="grid grid-cols-2 gap-gutter-sm md:gap-3 xl:flex xl:flex-wrap xl:items-center">
                            <div
                                class="zx-skeleton-block h-[76px] rounded-md bg-surface-container-high md:h-[60px] xl:w-48"
                            ></div>
                            <div
                                class="zx-skeleton-block h-[76px] rounded-md bg-surface-container-high md:h-[60px] xl:w-48"
                            ></div>
                        </div>
                    </div>
                    <div
                        class="flex flex-col gap-gutter-md border-t border-outline-variant pt-gutter-md md:gap-4 md:pt-5"
                    >
                        <div class="flex flex-col gap-gutter-xs md:gap-1.5">
                            <div class="zx-skeleton-block h-4 w-full rounded-sm bg-surface-container"></div>
                            <div
                                class="zx-skeleton-block h-2.5 w-full rounded-full bg-surface-container-high md:h-2"
                            ></div>
                            <div class="zx-skeleton-block h-3.5 w-1/3 rounded-sm bg-surface-container md:hidden"></div>
                        </div>
                        <div class="grid grid-cols-2 gap-gutter-md sm:grid-cols-4 md:gap-4">
                            @for (item of metrics; track item) {
                                <div class="flex flex-col gap-0.5">
                                    <div class="zx-skeleton-block h-4 w-2/3 rounded-sm bg-surface-container"></div>
                                    <div
                                        class="zx-skeleton-block h-[22px] w-full rounded-sm bg-surface-container-high"
                                    ></div>
                                </div>
                            }
                        </div>
                    </div>
                </section>
                <div class="grid grid-cols-2 gap-gutter-sm md:hidden" data-testid="skeleton-rings">
                    @for (item of rings; track item) {
                        <div
                            class="zx-skeleton-block h-[82px] rounded-lg border border-outline-variant bg-surface-container"
                        ></div>
                    }
                </div>
            </div>

            <div class="contents md:col-span-7 md:flex md:flex-col md:gap-7">
                <section
                    [class]="block + ' order-3 min-h-[590px] md:min-h-[500px] lg:min-h-[428px] xl:min-h-[380px]'"
                    data-testid="skeleton-agenda"
                >
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <div class="zx-skeleton-block h-7 w-1/2 rounded-sm bg-surface-container-high"></div>
                        <div class="zx-skeleton-block h-7 w-16 rounded-full bg-surface-container"></div>
                    </div>
                    <div class="zx-skeleton-block h-11 w-2/3 rounded-full bg-surface-container"></div>
                    <div class="flex flex-col divide-y divide-outline-variant">
                        @for (item of rows; track item) {
                            <div class="flex items-center justify-between gap-gutter-sm py-gutter-sm">
                                <div class="flex w-2/3 flex-col gap-gutter-xs">
                                    <div class="zx-skeleton-block h-3.5 w-12 rounded-sm bg-surface-container"></div>
                                    <div
                                        class="zx-skeleton-block h-[22px] w-full rounded-sm bg-surface-container-high"
                                    ></div>
                                    <div class="zx-skeleton-block h-5 w-3/4 rounded-sm bg-surface-container"></div>
                                </div>
                                <div class="zx-skeleton-block h-5 w-16 rounded-sm bg-surface-container"></div>
                            </div>
                        }
                    </div>
                </section>
                <section [class]="block + ' order-4 min-h-[400px]'" data-testid="skeleton-recent">
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <div class="zx-skeleton-block h-7 w-1/2 rounded-sm bg-surface-container-high"></div>
                        <div class="zx-skeleton-block h-5 w-16 rounded-sm bg-surface-container"></div>
                    </div>
                    <div class="zx-skeleton-block h-11 w-full rounded-full bg-surface-container"></div>
                    <div class="flex flex-col divide-y divide-outline-variant">
                        @for (item of rows; track item) {
                            <div class="flex items-start justify-between gap-gutter-sm py-gutter-sm">
                                <div class="flex w-2/3 flex-col gap-gutter-xs">
                                    <div
                                        class="zx-skeleton-block h-[22px] w-full rounded-sm bg-surface-container-high"
                                    ></div>
                                    <div class="zx-skeleton-block h-5 w-3/4 rounded-sm bg-surface-container"></div>
                                </div>
                                <div class="zx-skeleton-block h-5 w-16 rounded-sm bg-surface-container"></div>
                            </div>
                        }
                    </div>
                </section>
                <section [class]="block + ' order-6 min-h-[346px] md:min-h-[329px]'" data-testid="skeleton-people">
                    <div class="flex items-baseline justify-between gap-gutter-sm">
                        <div class="zx-skeleton-block h-7 w-1/3 rounded-sm bg-surface-container-high"></div>
                        <div class="zx-skeleton-block h-6 w-24 rounded-sm bg-surface-container-high"></div>
                    </div>
                    <div class="zx-skeleton-block h-4 w-3/4 rounded-sm bg-surface-container"></div>
                    <div class="flex flex-col divide-y divide-outline-variant">
                        @for (item of rows; track item) {
                            <div class="flex items-center justify-between gap-gutter-sm py-gutter-sm">
                                <div class="flex w-1/2 flex-col gap-gutter-xs">
                                    <div
                                        class="zx-skeleton-block h-[22px] w-full rounded-sm bg-surface-container-high"
                                    ></div>
                                    <div class="zx-skeleton-block h-5 w-1/2 rounded-sm bg-surface-container"></div>
                                </div>
                                <div class="zx-skeleton-block h-5 w-20 rounded-sm bg-surface-container"></div>
                            </div>
                        }
                    </div>
                </section>
            </div>

            <div class="contents md:col-span-5 md:flex md:flex-col md:gap-7">
                <section
                    [class]="block + ' order-2 min-h-[300px] md:min-h-[351px] lg:min-h-[299px]'"
                    data-testid="skeleton-month"
                >
                    <div class="flex items-baseline justify-between gap-gutter-sm">
                        <div class="zx-skeleton-block h-7 w-1/2 rounded-sm bg-surface-container-high"></div>
                        <div class="zx-skeleton-block h-6 w-24 rounded-sm bg-surface-container-high"></div>
                    </div>
                    <div class="zx-skeleton-block h-[54px] w-full rounded-md bg-surface-container"></div>
                    <div class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
                        <div class="zx-skeleton-block h-10 w-full rounded-sm bg-surface-container"></div>
                        <div class="zx-skeleton-block h-5 w-full rounded-sm bg-surface-container"></div>
                    </div>
                    <div class="zx-skeleton-block h-11 w-1/3 rounded-sm bg-surface-container"></div>
                </section>
                <section
                    [class]="block + ' order-5 min-h-[617px] md:min-h-[759px] lg:min-h-[651px] xl:min-h-[587px]'"
                    data-testid="skeleton-accounts"
                >
                    <div class="flex items-center justify-between gap-gutter-sm">
                        <div class="zx-skeleton-block h-7 w-1/2 rounded-sm bg-surface-container-high"></div>
                        <div class="zx-skeleton-block h-5 w-20 rounded-sm bg-surface-container"></div>
                    </div>
                    <div class="flex flex-col gap-gutter-sm">
                        <div class="zx-skeleton-block h-4 w-2/3 rounded-sm bg-surface-container"></div>
                        @for (item of cards; track item) {
                            <div class="zx-skeleton-block h-[134px] w-full rounded-md bg-surface-container"></div>
                        }
                    </div>
                    <div class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
                        <div class="zx-skeleton-block h-4 w-2/3 rounded-sm bg-surface-container"></div>
                        @for (item of rows; track item) {
                            <div class="flex items-center justify-between gap-gutter-sm">
                                <div class="flex w-1/2 flex-col gap-gutter-xs">
                                    <div
                                        class="zx-skeleton-block h-[22px] w-full rounded-sm bg-surface-container-high"
                                    ></div>
                                    <div class="zx-skeleton-block h-5 w-2/3 rounded-sm bg-surface-container"></div>
                                </div>
                                <div class="zx-skeleton-block h-[22px] w-24 rounded-sm bg-surface-container-high"></div>
                            </div>
                        }
                    </div>
                </section>
            </div>
        </div>
    `,
})
export class DashboardSkeletonComponent {
    protected readonly block = BLOCK;
    protected readonly label = SHARED_TEXTS.loading;
    protected readonly metrics = [1, 2, 3, 4];
    protected readonly rings = [1, 2];
    protected readonly rows = [1, 2, 3];
    protected readonly cards = [1, 2];
}
