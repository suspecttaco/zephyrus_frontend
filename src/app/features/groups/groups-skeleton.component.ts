import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { SHARED_TEXTS } from "@app/shared";

const BAR = "zx-skeleton-block rounded-sm bg-surface-container";
const STRONG = "zx-skeleton-block rounded-sm bg-surface-container-high";
const CARD = "rounded-lg border border-outline-variant bg-surface";

// Repite las medidas de lo que reemplaza para que al cargar no salte el diseño: tarjetas de grupo y, en el detalle, la tarjeta de cabecera con tres miembros.
@Component({
    selector: "zx-groups-skeleton",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NgTemplateOutlet],
    host: { class: "block", role: "status", "aria-busy": "true" },
    template: `
        <span class="sr-only">{{ loading }}</span>
        <ng-template #memberRows>
            <div class="flex flex-col gap-gutter-sm">
                @for (row of rows; track row) {
                    <div [class]="card + ' flex items-center gap-gutter-md p-gutter-md md:p-gutter-lg'">
                        <div class="zx-skeleton-block h-11 w-11 shrink-0 rounded-full bg-surface-container"></div>
                        <div class="flex flex-col gap-gutter-xs">
                            <div [class]="'w-40 ' + strong" style="height: 22px"></div>
                            <div [class]="'h-5 w-32 ' + bar"></div>
                        </div>
                    </div>
                }
            </div>
        </ng-template>
        @if (kind() === "members") {
            <div aria-hidden="true"><ng-container [ngTemplateOutlet]="memberRows" /></div>
        } @else if (kind() === "list") {
            <div class="grid grid-cols-1 gap-gutter-md md:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
                @for (index of cards(); track index) {
                    <div [class]="card + ' flex flex-col justify-between gap-gutter-md p-gutter-md md:p-gutter-lg'">
                        <div class="flex flex-col gap-gutter-sm max-md:contents">
                            <div class="flex items-center gap-gutter-xs">
                                <div [class]="'w-16 rounded-full ' + strong" style="height: 22px"></div>
                                <div [class]="'w-24 rounded-full ' + strong" style="height: 22px"></div>
                            </div>
                            <div class="flex flex-col gap-gutter-xs">
                                <div [class]="'h-6 w-40 ' + strong"></div>
                                <div [class]="'h-5 w-48 ' + bar"></div>
                            </div>
                        </div>
                        <div class="flex items-center border-t border-outline-variant pt-gutter-md">
                            <div [class]="'h-6 w-24 ' + bar"></div>
                        </div>
                    </div>
                }
            </div>
        } @else {
            <div class="flex flex-col gap-gutter-lg" aria-hidden="true">
                <div [class]="card + ' flex flex-col gap-gutter-md p-gutter-md md:p-gutter-xl'">
                    <div class="flex flex-col gap-gutter-xs">
                        <div [class]="'h-4 w-40 ' + bar"></div>
                        <div [class]="'w-64 ' + strong" style="height: 34px"></div>
                    </div>
                    <div class="flex items-center gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
                        <div [class]="'h-5 w-20 ' + bar"></div>
                        <div [class]="'h-9 w-44 rounded-full ' + bar"></div>
                    </div>
                </div>
                <div class="flex flex-col gap-gutter-md">
                    <div [class]="'h-7 w-32 ' + strong"></div>
                    <ng-container [ngTemplateOutlet]="memberRows" />
                </div>
            </div>
        }
    `,
})
export class GroupsSkeletonComponent {
    readonly kind = input<"list" | "detail" | "members">("list");
    readonly count = input(3);

    protected readonly loading = SHARED_TEXTS.loading;
    protected readonly bar = BAR;
    protected readonly strong = STRONG;
    protected readonly card = CARD;
    protected readonly rows = [0, 1, 2];

    protected cards(): number[] {
        return Array.from({ length: this.count() }, (_, index) => index);
    }
}
