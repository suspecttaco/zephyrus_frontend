import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, input, output, viewChild } from "@angular/core";
import { NOW, PaginationComponent, TIME_ZONE } from "@app/shared";
import { MovementRowComponent } from "../movements/movement-row.component";
import { movementNames, postingBadges, type CycleMovement } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

@Component({
    selector: "zx-cycle-movements",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MovementRowComponent, PaginationComponent],
    host: { class: "block" },
    template: `
        @if (data().length > 0) {
            <section class="flex flex-col gap-gutter-sm" aria-labelledby="cycle-movements-title">
                <div class="flex flex-col gap-gutter-xs">
                    <h2
                        #heading
                        id="cycle-movements-title"
                        tabindex="-1"
                        class="font-title text-title-lg text-on-surface focus:outline-none"
                    >
                        {{ texts.movementsTitle }}
                    </h2>
                    <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                        {{ texts.movementsCount(total()) }}
                    </p>
                </div>
                @for (key of [contentKey()]; track key) {
                    <ul
                        role="list"
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0 transition-opacity duration-base"
                        [class.opacity-60]="busy()"
                        [attr.aria-busy]="busy() ? 'true' : null"
                        [attr.aria-label]="texts.movementsRegion"
                    >
                        @for (row of rows(); track row.movement.id; let i = $index) {
                            <zx-movement-row
                                [movement]="row.movement"
                                scope="account"
                                [accountId]="accountId()"
                                [names]="names()"
                                [index]="stagger(i)"
                                [extraBadges]="row.badges"
                            />
                        }
                    </ul>
                }
                @if (totalPages() > 1) {
                    <zx-pagination
                        [page]="page()"
                        [totalPages]="totalPages()"
                        [busy]="busy()"
                        [label]="texts.movementsPagination"
                        (pageChange)="pageChange.emit($event)"
                    />
                }
            </section>
        }
    `,
})
export class CycleMovementsComponent {
    readonly data = input.required<readonly CycleMovement[]>();
    readonly accountId = input.required<string>();
    readonly page = input.required<number>();
    readonly totalPages = input.required<number>();
    readonly total = input.required<number>();
    readonly busy = input(false);
    readonly contentKey = input("");
    readonly pageChange = output<number>();

    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly names = computed(() => movementNames(this.data()));
    protected readonly rows = computed(() =>
        this.data().map((movement) => ({
            movement,
            badges: postingBadges(movement.posting, { now: this.now(), timeZone: this.timeZone }),
        })),
    );

    focusHeading(): void {
        this.heading()?.nativeElement.focus();
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
