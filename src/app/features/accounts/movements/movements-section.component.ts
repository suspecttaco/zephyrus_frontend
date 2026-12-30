import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    modalLink,
    onModalOutcome,
    SHARED_TEXTS,
    TIME_ZONE,
    MovementsPagerComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountsApi } from "../accounts-api.service";
import { AccountMovementRowComponent } from "./account-movement-row.component";
import { awaitingCategory, injectPersonalCategories, knownCategory } from "@app/core/categories";
import { hasActiveFilters, parseFilters, rangeError, serializeFilters, toApiQuery } from "./movement-filters";
import type { MovementFilters } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";
import type { Movement, MovementPage } from "./movement-model";
import { MovementActions } from "./movement-actions.service";
import { MovementRowsSkeletonComponent } from "./movement-rows-skeleton.component";
import { MovementsApi } from "./movements-api.service";
import { MOVEMENT_TEXTS } from "./movements-texts";

const MAX_STAGGER = 6;

@Component({
    selector: "zx-movements-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountMovementRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementFiltersComponent,
        MovementRowsSkeletonComponent,
        MovementsPagerComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section
            class="overflow-hidden rounded-lg border border-outline-variant bg-surface"
            aria-labelledby="movements-title"
        >
            <div
                class="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
            >
                <div class="flex items-center justify-between gap-gutter-sm">
                    <div class="md:flex md:flex-col md:gap-gutter-xs">
                        <h2
                            #heading
                            id="movements-title"
                            tabindex="-1"
                            class="font-title text-title-lg text-on-surface [overflow-wrap:anywhere] focus:outline-none"
                        >
                            {{ texts.sectionTitle(accountName()) }}
                        </h2>
                        <span
                            class="font-label text-label-md text-on-surface-variant tabular-nums"
                            aria-live="polite"
                            >{{ counter() }}</span
                        >
                    </div>
                    @if (canWrite()) {
                        <a
                            class="inline-flex min-h-11 items-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            [routerLink]="transferLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="transfer-movement"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">swap_horiz</span>
                            <span>{{ texts.transfer }}</span>
                        </a>
                    }
                </div>

                <zx-movement-filters
                    design="account"
                    [filters]="filters()"
                    (changed)="onFilterChange($event)"
                    (cleared)="clear()"
                />
            </div>

            <div role="region" [attr.aria-labelledby]="'movements-title'" [attr.aria-busy]="loading() ? 'true' : null">
                @if (error() !== null) {
                    <div class="p-gutter-md md:p-gutter-lg">
                        <zx-error-state [error]="error()" (retry)="retry()" />
                    </div>
                } @else if (state(); as data) {
                    @if (data.data.length === 0) {
                        <div class="p-gutter-md md:p-gutter-lg">
                            @if (active()) {
                                <zx-empty-state
                                    icon="filter_alt_off"
                                    [title]="texts.noResultsTitle"
                                    [message]="texts.noResultsMessage"
                                >
                                    <button [class]="secondaryClasses" type="button" (click)="clear()">
                                        {{ texts.clearFilters }}
                                    </button>
                                </zx-empty-state>
                            } @else {
                                <zx-empty-state
                                    icon="receipt_long"
                                    [title]="texts.emptyTitle"
                                    [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
                                >
                                    @if (canWrite()) {
                                        <a
                                            [class]="primaryClasses"
                                            [routerLink]="registerLink()"
                                            [relativeTo]="null"
                                            queryParamsHandling="preserve"
                                        >
                                            {{ texts.register }}
                                        </a>
                                    }
                                </zx-empty-state>
                            }
                        </div>
                    } @else {
                        @for (key of [shownKey()]; track key) {
                            <ul
                                role="list"
                                class="zx-content-in m-0 list-none divide-y divide-outline-variant p-0 transition-opacity duration-base"
                                [class.opacity-60]="loading()"
                                [attr.aria-label]="texts.listRegion"
                            >
                                @for (movement of data.data; track movement.id; let i = $index) {
                                    <zx-account-movement-row
                                        [movement]="movement"
                                        [accountId]="accountId()"
                                        [names]="names()"
                                        [index]="stagger(i)"
                                        [canWrite]="canWrite()"
                                        (removeRequested)="onRemove($event)"
                                    />
                                }
                            </ul>
                        }
                    }
                } @else if (rangeInvalid()) {
                    <p class="p-gutter-md text-body-md text-on-surface-variant md:p-gutter-lg">
                        {{ texts.rangeInvalid }}
                    </p>
                } @else {
                    <div role="status" aria-busy="true">
                        <span class="sr-only">{{ loadingLabel }}</span>
                        <zx-movement-rows-skeleton [rows]="4" />
                    </div>
                }
            </div>

            @if (state(); as data) {
                @if (data.totalPages > 1 && error() === null) {
                    <div
                        class="flex items-center justify-center gap-gutter-sm border-t border-outline-variant bg-surface-container-low p-gutter-md md:justify-between md:px-gutter-lg"
                        data-testid="movements-footer"
                    >
                        <span class="hidden font-label text-label-md text-on-surface-variant tabular-nums md:inline">{{
                            texts.shownOf(data.data.length, data.total)
                        }}</span>
                        <zx-movements-pager
                            [page]="data.page"
                            [totalPages]="data.totalPages"
                            [busy]="loading()"
                            (pageChange)="goTo($event)"
                        />
                    </div>
                }
            }
        </section>
    `,
})
export class MovementsSectionComponent {
    private readonly api = inject(MovementsApi);
    private readonly actions = inject(MovementActions);
    private readonly accounts = inject(AccountsApi);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
    private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
    private attempt = 0;
    private namesLoaded = false;

    readonly accountId = input.required<string>();
    readonly accountName = input.required<string>();
    readonly canWrite = input(false);
    readonly changed = output();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly loadingLabel = SHARED_TEXTS.loading;
    protected readonly registerLink = computed(() =>
        modalLink("movimiento", "nuevo", { cuenta: this.accountId(), fija: "1" }),
    );
    protected readonly transferLink = computed(() =>
        modalLink("movimiento", "nuevo", { cuenta: this.accountId(), fija: "1", tipo: "TRANSFERENCIA" }),
    );
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly state = signal<MovementPage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly names = signal<ReadonlyMap<string, string> | null>(null);
    protected readonly shownKey = signal("");
    private readonly reloads = signal(0);

    private readonly pageChoice = signal<{ key: string; page: number }>({ key: "", page: 1 });

    private readonly categories = injectPersonalCategories("open");
    private readonly requested = computed(() => parseFilters(this.params()).category);
    private readonly category = computed(() => knownCategory(this.categories.list(), this.requested()));
    private readonly awaiting = computed(() => awaitingCategory(this.categories.list().status, this.requested()));
    protected readonly filters = computed<MovementFilters>(() => ({
        ...parseFilters(this.params()),
        category: this.category(),
        page: 1,
    }));
    private readonly scopeKey = computed(() => JSON.stringify([this.accountId(), serializeFilters(this.filters())]));
    // La página vive en estado local y se reinicia sola cuando cambia la cuenta o un filtro.
    protected readonly currentPage = computed(() => {
        const choice = this.pageChoice();
        return choice.key === this.scopeKey() ? choice.page : 1;
    });
    protected readonly active = computed(() => hasActiveFilters(this.filters()));
    protected readonly rangeInvalid = computed(() => rangeError(this.filters()) !== null);
    protected readonly counter = computed(() => {
        const data = this.state();
        if (data === null) {
            return "";
        }
        return this.active() ? MOVEMENT_TEXTS.resultCount(data.total) : MOVEMENT_TEXTS.count(data.total);
    });

    constructor() {
        effect(() => {
            const filters = this.filters();
            const id = this.accountId();
            const page = this.currentPage();
            this.reloads();
            if (this.awaiting()) {
                return;
            }
            untracked(() => void this.load(id, filters, page));
        });
        onModalOutcome(["movement-saved", "recurring-confirmed", "personal-debt-saved"], () => {
            this.reloads.update((value) => value + 1);
            this.changed.emit();
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected onFilterChange(change: Partial<MovementFilters>): void {
        const next = { ...this.filters(), ...change, page: 1 };
        if (next.type === "TRANSFER") {
            next.category = "";
        }
        void this.navigate(next);
    }

    protected clear(): void {
        void this.navigate({ type: "", category: "", from: "", to: "", page: 1 });
    }

    protected goTo(page: number): void {
        this.pageChoice.set({ key: this.scopeKey(), page });
        this.heading().nativeElement.focus();
    }

    protected async onRemove(movement: Movement): Promise<void> {
        if ((await this.actions.remove(movement)) === "deleted") {
            this.reloads.update((value) => value + 1);
            this.changed.emit();
        }
    }

    protected retry(): void {
        this.error.set(null);
        this.state.set(null);
        this.reloads.update((value) => value + 1);
    }

    private navigate(filters: MovementFilters): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeFilters(filters),
            queryParamsHandling: "merge",
        });
    }

    private async load(id: string, filters: MovementFilters, page: number): Promise<void> {
        const current = ++this.attempt;
        if (rangeError(filters) !== null) {
            this.loading.set(false);
            return;
        }
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await firstValueFrom(this.api.list(id, toApiQuery({ ...filters, page }, this.timeZone)));
            if (current !== this.attempt) {
                return;
            }
            if (data.data.length === 0 && page > 1) {
                const valid = Math.min(page - 1, Math.max(data.totalPages, 1));
                this.pageChoice.set({ key: JSON.stringify([id, serializeFilters(filters)]), page: valid });
                return;
            }
            await this.ensureNames(data.data);
            if (current !== this.attempt) {
                return;
            }
            this.state.set(data);
            this.shownKey.set(JSON.stringify([id, serializeFilters(filters), page]));
            this.loading.set(false);
        } catch (error) {
            if (current === this.attempt) {
                this.state.set(null);
                this.error.set(error);
                this.loading.set(false);
            }
        }
    }

    private async ensureNames(items: readonly Movement[]): Promise<void> {
        if (this.namesLoaded || !items.some((movement) => movement.type === "TRANSFER")) {
            return;
        }
        try {
            const accounts = await firstValueFrom(this.accounts.list());
            this.names.set(new Map(accounts.map((account) => [account.id, account.name])));
            this.namesLoaded = true;
        } catch {
            this.names.set(null);
        }
    }
}
