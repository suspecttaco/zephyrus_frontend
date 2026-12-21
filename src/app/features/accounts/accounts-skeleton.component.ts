import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const BAR_STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";

// Repite las secciones y las filas de la lista real (crédito a todo el ancho; débito y efectivo en dos columnas desde lg) para que al cargar no salte el diseño.
@Component({
    selector: "zx-accounts-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ label }}</span>
        <div class="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-2" aria-hidden="true">
            <section
                class="flex flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface lg:col-span-2"
                data-testid="accounts-skeleton-CREDIT"
            >
                <div
                    class="flex items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-md py-gutter-md md:px-gutter-lg"
                >
                    <div class="flex items-center gap-gutter-sm">
                        <div class="zx-skeleton-block h-7 w-24 rounded-full bg-surface-container"></div>
                        <div [class]="'h-6 w-40 ' + strong"></div>
                    </div>
                    <div [class]="'hidden h-4 w-48 sm:block ' + bar"></div>
                </div>
                <div class="flex flex-1 flex-col divide-y divide-outline-variant">
                    @for (item of credit; track item) {
                        <div
                            class="flex flex-col gap-gutter-sm p-gutter-md md:grid md:grid-cols-1 md:gap-gutter-md md:px-gutter-lg md:py-gutter-md lg:grid lg:grid-cols-12 lg:items-center lg:gap-gutter-md"
                        >
                            <div class="flex flex-col gap-gutter-xs lg:col-span-4">
                                <div [class]="'h-[22px] w-1/2 ' + strong"></div>
                                <div [class]="'h-4 w-2/3 ' + bar"></div>
                            </div>
                            <div class="flex flex-col gap-gutter-xs lg:col-span-4">
                                <div class="flex items-center justify-between gap-gutter-sm">
                                    <div [class]="'h-4 w-1/3 ' + bar"></div>
                                    <div [class]="'h-5 w-20 ' + bar"></div>
                                </div>
                                <div class="zx-skeleton-block h-2 w-full rounded-full bg-surface-container-high"></div>
                            </div>
                            <div class="flex flex-col items-end gap-gutter-xs lg:col-span-2">
                                <div [class]="'h-6 w-24 ' + strong"></div>
                                <div [class]="'h-3.5 w-16 ' + bar"></div>
                            </div>
                            <div
                                class="flex items-center gap-gutter-sm pt-gutter-xs lg:col-span-2 lg:justify-end lg:pt-0"
                            >
                                <div [class]="'h-5 w-14 ' + bar"></div>
                                <div [class]="'h-5 w-14 ' + bar"></div>
                                <div
                                    class="zx-skeleton-block ml-auto h-11 w-11 rounded-full bg-surface-container md:ml-0 md:h-9 md:w-9"
                                ></div>
                                <div
                                    class="zx-skeleton-block h-11 w-11 rounded-full bg-surface-container md:h-9 md:w-9"
                                ></div>
                            </div>
                        </div>
                    }
                </div>
            </section>
            @for (section of plain; track section.key) {
                <section
                    class="flex flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface"
                    [attr.data-testid]="'accounts-skeleton-' + section.key"
                >
                    <div
                        class="flex items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-md py-gutter-md md:px-gutter-lg"
                    >
                        <div class="flex items-center gap-gutter-sm">
                            <div class="zx-skeleton-block h-7 w-20 rounded-full bg-surface-container"></div>
                            <div [class]="'h-6 w-24 ' + strong"></div>
                        </div>
                        <div [class]="'h-4 w-24 ' + bar"></div>
                    </div>
                    <div class="flex flex-1 flex-col divide-y divide-outline-variant">
                        @for (row of section.rows; track row) {
                            <div
                                class="flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-md md:px-gutter-lg"
                            >
                                <div class="flex w-1/2 flex-col gap-gutter-xs">
                                    <div [class]="'h-[22px] w-2/3 ' + strong"></div>
                                    <div [class]="'h-4 w-1/2 ' + bar"></div>
                                </div>
                                <div [class]="'h-6 w-24 ' + strong"></div>
                                <div class="flex items-center gap-gutter-xs">
                                    <div [class]="'h-5 w-14 ' + bar"></div>
                                    <div class="zx-skeleton-block h-11 w-11 rounded-full bg-surface-container"></div>
                                    <div class="zx-skeleton-block h-11 w-11 rounded-full bg-surface-container"></div>
                                </div>
                            </div>
                        }
                    </div>
                </section>
            }
        </div>
    `,
})
export class AccountsSkeletonComponent {
    protected readonly label = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = BAR_STRONG;
    protected readonly credit = [1, 2, 3];
    protected readonly plain = [
        { key: "DEBIT", rows: [1, 2] },
        { key: "CASH", rows: [1] },
    ];
}
