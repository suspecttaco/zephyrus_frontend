import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";

// Repite las medidas de cada bloque que reemplaza: apertura con barra de pestañas, tarjetas de balance, plan, resumen y las tres secciones de Mi parte.
@Component({
    selector: "zx-balances-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @switch (kind()) {
            @case ("opening") {
                <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-md md:p-gutter-xl'" aria-hidden="true">
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-40 ' + bar"></div>
                        <div [class]="'w-56 ' + strong" style="height: 34px"></div>
                        <div [class]="'h-5 w-full max-w-xl ' + bar"></div>
                    </div>
                    <div class="h-11 rounded-full border border-outline-variant bg-surface-container md:h-[46px]"></div>
                </div>
            }
            @case ("cards") {
                <div class="flex flex-col gap-gutter-sm md:grid md:grid-cols-2 md:gap-gutter-md" aria-hidden="true">
                    @for (item of cards; track item) {
                        <div
                            [class]="
                                card + ' flex flex-col gap-gutter-sm p-gutter-md md:justify-between md:gap-gutter-md'
                            "
                        >
                            <div class="flex items-center gap-gutter-sm">
                                <div
                                    class="zx-skeleton-block h-10 w-10 shrink-0 rounded-full bg-surface-container"
                                ></div>
                                <div class="flex flex-col gap-0.5">
                                    <div [class]="'h-5 w-32 ' + strong"></div>
                                    <div [class]="'h-5 w-24 ' + bar"></div>
                                </div>
                            </div>
                            <div class="flex items-center justify-between border-t border-outline-variant pt-gutter-sm">
                                <div [class]="'h-6 w-20 rounded-full ' + bar"></div>
                                <div [class]="'h-7 w-24 ' + strong"></div>
                            </div>
                        </div>
                    }
                </div>
            }
            @case ("plan") {
                <div class="flex flex-col gap-gutter-sm" aria-hidden="true">
                    @for (item of pairs; track item) {
                        <div
                            [class]="'rounded-md border border-outline-variant bg-surface-container-low p-gutter-md flex flex-col gap-gutter-xs md:flex-row md:items-center md:justify-between'"
                        >
                            <div class="flex items-center gap-gutter-sm">
                                <div class="zx-skeleton-block h-8 w-8 shrink-0 rounded-full bg-surface-container"></div>
                                <div [class]="'h-5 w-40 ' + strong"></div>
                            </div>
                            <div class="flex flex-col gap-1 md:items-end">
                                <div [class]="'h-7 w-24 ' + strong"></div>
                                <div [class]="'h-6 w-48 rounded-full ' + bar"></div>
                            </div>
                        </div>
                    }
                </div>
            }
            @case ("summary") {
                <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-24 ' + bar"></div>
                        <div [class]="'h-8 w-36 ' + strong"></div>
                        <div [class]="'h-5 w-16 ' + bar"></div>
                    </div>
                    @for (item of pairs; track item) {
                        <div class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md">
                            <div [class]="'h-5 w-28 ' + strong"></div>
                            @for (row of pairs; track row) {
                                <div [class]="'h-6 w-full ' + bar"></div>
                            }
                        </div>
                    }
                </div>
            }
            @case ("share") {
                <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                    <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-md md:p-gutter-lg'">
                        <div class="flex flex-col gap-gutter-xs">
                            <div [class]="'h-4 w-20 ' + bar"></div>
                            <div [class]="'w-56 ' + strong" style="height: 34px"></div>
                        </div>
                        <div class="grid grid-cols-2 gap-gutter-md border-t border-outline-variant pt-gutter-sm">
                            <div [class]="'h-10 w-24 ' + bar"></div>
                            <div [class]="'h-10 w-24 ' + bar"></div>
                        </div>
                    </div>
                    <div class="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
                        @for (item of pairs; track item) {
                            <div [class]="card + ' overflow-hidden'">
                                <div class="border-b border-outline-variant px-gutter-md py-gutter-md md:px-gutter-lg">
                                    <div [class]="'h-6 w-36 ' + strong"></div>
                                </div>
                                @for (row of pairs; track row) {
                                    <div
                                        class="flex items-center gap-gutter-sm px-gutter-md py-gutter-md md:px-gutter-lg"
                                    >
                                        <div
                                            class="zx-skeleton-block h-8 w-8 shrink-0 rounded-full bg-surface-container"
                                        ></div>
                                        <div [class]="'h-5 w-52 max-w-full ' + bar"></div>
                                    </div>
                                }
                            </div>
                        }
                    </div>
                </div>
            }
            @default {
                <div class="divide-y divide-outline-variant" aria-hidden="true">
                    @for (item of rows; track item) {
                        <div
                            class="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-md md:gap-gutter-md md:px-gutter-lg"
                        >
                            <div class="flex items-center gap-gutter-sm md:gap-gutter-md">
                                <div class="zx-skeleton-block h-9 w-9 shrink-0 rounded-full bg-surface-container"></div>
                                <div class="flex flex-col gap-0.5">
                                    <div [class]="'h-5 w-40 ' + strong"></div>
                                    <div [class]="'h-4 w-32 ' + bar"></div>
                                </div>
                            </div>
                            <div class="flex flex-col items-end gap-0.5">
                                <div [class]="'h-5 w-20 ' + strong"></div>
                                <div [class]="'h-4 w-28 ' + bar"></div>
                            </div>
                        </div>
                    }
                </div>
            }
        }
    `,
})
export class BalancesSkeletonComponent {
    readonly kind = input<"opening" | "cards" | "plan" | "summary" | "share" | "lines">("lines");

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly cards = [0, 1, 2, 3];
    protected readonly pairs = [0, 1];
    protected readonly rows = [0, 1, 2, 3];
}
