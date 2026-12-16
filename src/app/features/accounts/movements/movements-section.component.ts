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
    CardDirective,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountsApi } from "../accounts-api.service";
import {
    clampPage,
    hasActiveFilters,
    parseFilters,
    rangeError,
    serializeFilters,
    toApiQuery,
} from "./movement-filters";
import type { MovementFilters } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";
import type { GlobalMovement, Movement, MovementPage } from "./movement-model";
import { MovementActions } from "./movement-actions.service";
import { MovementRowComponent } from "./movement-row.component";
import { MovementsApi } from "./movements-api.service";
import { MOVEMENT_TEXTS } from "./movements-texts";

const MAX_STAGGER = 6;

@Component({
    selector: "zx-movements-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardDirective,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementFiltersComponent,
        MovementRowComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-md" aria-labelledby="movements-title">
            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2
                        #heading
                        id="movements-title"
                        tabindex="-1"
                        class="font-headline text-title-lg text-on-surface break-words focus:outline-none"
                    >
                        {{ texts.sectionTitle(accountName()) }}
                    </h2>
                    <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                        {{ counter() }}
                    </p>
                </div>
                @if (canWrite()) {
                    <div class="flex flex-wrap items-center gap-gutter-sm">
                        <a
                            [class]="primaryClasses"
                            [routerLink]="newPath"
                            [queryParams]="{ cuenta: accountId() }"
                            data-testid="register-movement"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                            {{ texts.register }}
                        </a>
                        <a
                            [class]="secondaryClasses"
                            [routerLink]="newPath"
                            [queryParams]="{ cuenta: accountId(), tipo: 'TRANSFERENCIA' }"
                            data-testid="transfer-movement"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">swap_horiz</span>
                            {{ texts.transfer }}
                        </a>
                    </div>
                }
            </div>

            <zx-movement-filters [filters]="filters()" (changed)="onFilterChange($event)" (cleared)="clear()" />

            <div role="region" [attr.aria-labelledby]="'movements-title'" [attr.aria-busy]="loading() ? 'true' : null">
                @if (error() !== null) {
                    <zx-error-state [error]="error()" (retry)="retry()" />
                } @else if (page(); as data) {
                    @if (data.data.length === 0) {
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
                                        [routerLink]="newPath"
                                        [queryParams]="{ cuenta: accountId() }"
                                    >
                                        {{ texts.register }}
                                    </a>
                                }
                            </zx-empty-state>
                        }
                    } @else {
                        @for (key of [shownKey()]; track key) {
                            <ul
                                role="list"
                                class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0 transition-opacity duration-base"
                                [class.opacity-60]="loading()"
                                [attr.aria-label]="texts.listRegion"
                            >
                                @for (movement of data.data; track movement.id; let i = $index) {
                                    <zx-movement-row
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
                    <p class="text-body-md text-on-surface-variant">{{ texts.rangeInvalid }}</p>
                } @else {
                    <zx-skeleton kind="list" [rows]="5" />
                }
            </div>

            @if (page(); as data) {
                @if (data.totalPages > 1 && error() === null) {
                    <zx-pagination
                        [page]="data.page"
                        [totalPages]="data.totalPages"
                        [busy]="loading()"
                        [label]="texts.paginationLabel"
                        (pageChange)="goToPage($event)"
                    />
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
    private focusOnArrival = false;
    private namesLoaded = false;

    readonly accountId = input.required<string>();
    readonly accountName = input.required<string>();
    readonly canWrite = input(false);
    readonly changed = output();

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly newPath = ["/movimientos", "nuevo"];
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly page = signal<MovementPage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly names = signal<ReadonlyMap<string, string> | null>(null);
    protected readonly shownKey = signal("");
    private readonly reloads = signal(0);

    protected readonly filters = computed(() => parseFilters(this.params()));
    protected readonly active = computed(() => hasActiveFilters(this.filters()));
    protected readonly rangeInvalid = computed(() => rangeError(this.filters()) !== null);
    protected readonly counter = computed(() => {
        const data = this.page();
        if (data === null) {
            return "";
        }
        return this.active() ? MOVEMENT_TEXTS.resultCount(data.total) : MOVEMENT_TEXTS.count(data.total);
    });

    constructor() {
        effect(() => {
            const filters = this.filters();
            const id = this.accountId();
            this.reloads();
            untracked(() => void this.load(id, filters));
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

    protected goToPage(target: number): void {
        if (this.loading()) {
            return;
        }
        this.focusOnArrival = true;
        void this.navigate({ ...this.filters(), page: target });
    }

    protected async onRemove(movement: Movement | GlobalMovement): Promise<void> {
        if ((await this.actions.remove(movement)) === "deleted") {
            this.reloads.update((value) => value + 1);
            this.changed.emit();
        }
    }

    protected retry(): void {
        this.error.set(null);
        this.page.set(null);
        this.reloads.update((value) => value + 1);
    }

    private navigate(filters: MovementFilters, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeFilters(filters),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    private async load(id: string, filters: MovementFilters): Promise<void> {
        const current = ++this.attempt;
        if (rangeError(filters) !== null) {
            this.loading.set(false);
            return;
        }
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await firstValueFrom(this.api.list(id, toApiQuery(filters, this.timeZone)));
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(filters, data);
            if (target !== filters.page) {
                await this.navigate({ ...filters, page: target }, true);
                return;
            }
            if (data.data.some((movement) => movement.type === "TRANSFER")) {
                await this.loadNames();
            }
            if (current !== this.attempt) {
                return;
            }
            this.page.set(data);
            this.shownKey.set(JSON.stringify([id, serializeFilters(filters)]));
            this.loading.set(false);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                this.heading().nativeElement.focus();
            }
        } catch (error) {
            if (current === this.attempt) {
                this.page.set(null);
                this.error.set(error);
                this.loading.set(false);
                this.focusOnArrival = false;
            }
        }
    }

    private async loadNames(): Promise<void> {
        if (this.namesLoaded) {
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
