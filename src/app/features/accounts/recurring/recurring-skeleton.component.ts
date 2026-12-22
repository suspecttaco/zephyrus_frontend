import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";
import { injectIsPhone } from "../../../shared/layout/phone-query";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";

// Repite el alto de lo que reemplaza (tarjetas de pago, grupos por día o ficha y ocurrencias) para que al cargar no salte el diseño.
@Component({
    selector: "zx-recurring-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-md", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        @switch (kind()) {
            @case ("list") {
                @for (row of rows(); track row) {
                    <div
                        [class]="card + ' flex flex-col gap-gutter-md p-gutter-lg sm:p-gutter-xl'"
                        [style.height.px]="phone() ? 287 : 243"
                        aria-hidden="true"
                    >
                        <div class="flex items-start justify-between gap-gutter-md">
                            <div class="flex items-start gap-gutter-md">
                                <div
                                    class="zx-skeleton-block h-11 w-11 rounded-md bg-surface-container max-md:hidden"
                                ></div>
                                <div class="flex flex-col gap-gutter-xs">
                                    <div [class]="'h-6 w-40 ' + strong"></div>
                                    <div [class]="'h-5 w-48 ' + bar"></div>
                                    <div [class]="'h-4 w-36 max-md:hidden ' + bar"></div>
                                </div>
                            </div>
                            <div [class]="'h-7 w-24 ' + strong"></div>
                        </div>
                        <div [class]="'h-6 w-56 ' + bar"></div>
                        <div class="zx-skeleton-block mt-auto h-11 w-full rounded bg-surface-container"></div>
                    </div>
                }
            }
            @case ("calendar") {
                @for (row of rows(); track row) {
                    <div class="flex flex-col gap-gutter-xs" aria-hidden="true">
                        <div [class]="'h-5 w-56 ' + bar"></div>
                        <div [class]="card + ' flex flex-col gap-gutter-sm p-gutter-lg'" style="height: 182px">
                            <div class="flex items-start justify-between gap-gutter-md">
                                <div class="flex flex-col gap-gutter-xs">
                                    <div [class]="'h-6 w-40 ' + strong"></div>
                                    <div [class]="'h-4 w-36 ' + bar"></div>
                                </div>
                                <div [class]="'h-7 w-24 ' + strong"></div>
                            </div>
                            <div [class]="'h-6 w-44 ' + bar"></div>
                            <div class="zx-skeleton-block mt-auto h-11 w-28 rounded bg-surface-container"></div>
                        </div>
                    </div>
                }
            }
            @case ("page") {
                <div class="flex flex-col gap-5 md:gap-gutter-lg" aria-hidden="true">
                    <div [class]="'h-6 w-56 max-md:hidden ' + bar"></div>
                    <div [class]="card + ' max-md:hidden'" style="height: 289px">
                        <div class="zx-skeleton-block h-full w-full rounded-lg bg-surface-container"></div>
                    </div>
                    <div [class]="card + ' md:hidden'" style="height: 286px">
                        <div class="zx-skeleton-block h-full w-full rounded-lg bg-surface-container"></div>
                    </div>
                    <div [class]="card + ' md:hidden'" style="height: 240px">
                        <div class="zx-skeleton-block h-full w-full rounded-lg bg-surface-container"></div>
                    </div>
                </div>
            }
            @case ("detail") {
                @for (row of rows(); track row) {
                    <div
                        [class]="card + ' flex items-center justify-between gap-gutter-md p-gutter-lg'"
                        style="height: 121px"
                        aria-hidden="true"
                    >
                        <div class="flex flex-col gap-gutter-xs">
                            <div [class]="'h-6 w-44 ' + strong"></div>
                            <div [class]="'h-4 w-36 ' + bar"></div>
                        </div>
                        <div [class]="'h-7 w-24 ' + strong"></div>
                    </div>
                }
            }
        }
    `,
})
export class RecurringSkeletonComponent {
    readonly kind = input<"list" | "calendar" | "detail" | "page">("list");
    readonly rows = input<readonly number[]>([0, 1, 2]);

    protected readonly phone = injectIsPhone();
    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
}
