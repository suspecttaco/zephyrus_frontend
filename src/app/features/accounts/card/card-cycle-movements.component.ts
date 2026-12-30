import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, output, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, EmptyStateComponent, modalLink, MovementsPagerComponent } from "@app/shared";
import { CUTOFF_TEXTS } from "../cutoffs/cutoffs-texts";
import { movementNames, type CycleMovement } from "../cutoffs/cutoff-model";
import { AccountMovementRowComponent } from "../movements/account-movement-row.component";
import { injectPersonalCategories } from "@app/core/categories";
import { EMPTY_FILTERS, type MovementFilters } from "../movements/movement-filters";
import { MovementFiltersComponent } from "../movements/movement-filters.component";
import type { Movement } from "../movements/movement-model";
import { MOVEMENT_TEXTS } from "../movements/movements-texts";
import { CARD_TEXTS } from "./card-texts";

const MAX_STAGGER = 6;

@Component({
    selector: "zx-card-cycle-movements",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountMovementRowComponent,
        EmptyStateComponent,
        MovementFiltersComponent,
        MovementsPagerComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section
            class="overflow-hidden rounded-lg border border-outline-variant bg-surface"
            aria-labelledby="cycle-movements-title"
        >
            <div
                class="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
            >
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div class="md:flex md:flex-col md:gap-gutter-xs">
                        <h2
                            #heading
                            id="cycle-movements-title"
                            tabindex="-1"
                            class="font-title text-title-lg text-on-surface focus:outline-none"
                        >
                            {{ texts.movementsTitle }}
                        </h2>
                        <span
                            class="font-label text-label-md text-on-surface-variant tabular-nums max-md:hidden"
                            aria-live="polite"
                            data-testid="movements-count"
                            >{{ counter() }}</span
                        >
                    </div>
                    <span
                        class="font-label text-label-md text-on-surface-variant tabular-nums md:hidden"
                        data-testid="movements-count-compact"
                        >{{ counter() }}</span
                    >
                    @if (canWrite()) {
                        <a
                            class="inline-flex min-h-11 items-center gap-gutter-xs self-start whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:hidden md:self-auto"
                            [routerLink]="transferLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="transfer-movement"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">swap_horiz</span>
                            <span>{{ movementTexts.transfer }}</span>
                        </a>
                    }
                </div>
                <zx-movement-filters
                    class="max-md:hidden"
                    design="account"
                    [filters]="filters()"
                    [moreLink]="moreLink()"
                    (changed)="onFilter($event)"
                    (cleared)="clear()"
                />
                @if (filtering() && totalPages() > 1) {
                    <p class="zx-content-in font-label text-label-sm text-on-surface-variant" data-testid="filter-note">
                        {{ cardTexts.filteringPage(data().length) }}
                    </p>
                }
            </div>

            @if (rows().length === 0) {
                <div class="p-gutter-md md:p-gutter-lg">
                    @if (filtering()) {
                        <zx-empty-state
                            icon="filter_alt_off"
                            [title]="movementTexts.noResultsTitle"
                            [message]="movementTexts.noResultsMessage"
                        >
                            <button [class]="secondaryClasses" type="button" (click)="clear()">
                                {{ movementTexts.clearFilters }}
                            </button>
                        </zx-empty-state>
                    } @else {
                        <zx-empty-state
                            icon="receipt_long"
                            [title]="texts.cycleEmptyTitle"
                            [message]="texts.cycleEmptyMessage"
                        />
                    }
                </div>
            } @else {
                @for (key of [contentKey()]; track key) {
                    <ul
                        role="list"
                        class="zx-content-in m-0 list-none divide-y divide-outline-variant p-0 transition-opacity duration-base"
                        [class.opacity-60]="busy()"
                        [attr.aria-busy]="busy() ? 'true' : null"
                        [attr.aria-label]="texts.movementsRegion"
                    >
                        @for (movement of rows(); track movement.id; let i = $index) {
                            <zx-account-movement-row
                                [movement]="movement"
                                [accountId]="accountId()"
                                [names]="names()"
                                [index]="stagger(i)"
                                [canWrite]="canWrite()"
                                [mobileActions]="false"
                                [incomingAsIncome]="true"
                                (removeRequested)="removeRequested.emit($event)"
                            />
                        }
                    </ul>
                }
            }

            @if (totalPages() > 1) {
                <div
                    class="flex items-center justify-center gap-gutter-sm border-t border-outline-variant bg-surface-container-low p-gutter-md md:justify-end md:px-gutter-lg"
                    data-testid="movements-footer"
                >
                    <zx-movements-pager
                        [page]="page()"
                        [totalPages]="totalPages()"
                        [busy]="busy()"
                        (pageChange)="pageChange.emit($event)"
                    />
                </div>
            }
        </section>
    `,
})
export class CardCycleMovementsComponent {
    readonly data = input.required<readonly CycleMovement[]>();
    readonly accountId = input.required<string>();
    readonly canWrite = input(false);
    readonly page = input.required<number>();
    readonly totalPages = input.required<number>();
    readonly total = input.required<number>();
    readonly busy = input(false);
    readonly contentKey = input("");
    readonly pageChange = output<number>();
    readonly removeRequested = output<Movement>();

    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    // Las filas y el diálogo de quitar rotulan con esta lista.
    protected readonly categories = injectPersonalCategories("open");

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly movementTexts = MOVEMENT_TEXTS;
    protected readonly cardTexts = CARD_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly transferLink = computed(() =>
        modalLink("movimiento", "nuevo", { cuenta: this.accountId(), fija: "1", tipo: "TRANSFERENCIA" }),
    );
    protected readonly filters = signal<MovementFilters>(EMPTY_FILTERS);
    protected readonly names = computed(() => movementNames(this.data()));
    protected readonly filtering = computed(() => this.filters().type !== "");
    protected readonly rows = computed(() => {
        const type = this.filters().type;
        return type === "" ? this.data() : this.data().filter((movement) => movement.type === type);
    });
    protected readonly counter = computed(() =>
        CUTOFF_TEXTS.movementsCount(this.filtering() ? this.rows().length : this.total()),
    );
    protected readonly moreLink = computed(() => ({
        commands: ["/movimientos"],
        query: { cuentas: this.accountId() },
    }));

    focusHeading(): void {
        this.heading()?.nativeElement.focus();
    }

    protected onFilter(change: Partial<MovementFilters>): void {
        this.filters.update((current) => ({ ...current, ...change }));
    }

    protected clear(): void {
        this.filters.set(EMPTY_FILTERS);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
