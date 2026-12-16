import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, translateValidationMessage } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    CardDirective,
    EmptyStateComponent,
    ErrorStateComponent,
    PageHeaderComponent,
    PaginationComponent,
    SkeletonComponent,
    TIME_ZONE,
} from "@app/shared";
import { firstValueFrom, type Subscription } from "rxjs";
import { sortByName, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import {
    EMPTY_GLOBAL_FILTERS,
    globalKey,
    hasActiveGlobalFilters,
    lastReachablePage,
    MAX_PAGE,
    parseGlobalFilters,
    serializeGlobalFilters,
    toGlobalQuery,
    type GlobalFilters,
} from "./all-movements-filters";
import { rangeError, type MovementFilters } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";
import type { GlobalMovement, GlobalMovementPage, Movement } from "./movement-model";
import { MovementActions } from "./movement-actions.service";
import { MovementRowComponent } from "./movement-row.component";
import { MovementTotalsComponent } from "./movement-totals.component";
import { MovementsApi } from "./movements-api.service";
import { originParams } from "./return-target";
import { MOVEMENT_TEXTS } from "./movements-texts";

const MAX_STAGGER = 6;
const QUERY_FIELDS = ["q"];

@Component({
    selector: "zx-all-movements-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        CardDirective,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementFiltersComponent,
        MovementRowComponent,
        MovementTotalsComponent,
        PageHeaderComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.allTitle" [subtitle]="texts.allSubtitle">
            @if (canWrite() && accountList().length > 0) {
                <ng-container ngProjectAs="[zxPageActions]">
                    <a
                        [class]="primaryClasses"
                        [routerLink]="newPath"
                        [queryParams]="registerParams()"
                        data-testid="register-movement"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                        {{ texts.register }}
                    </a>
                    <a
                        [class]="secondaryClasses"
                        [routerLink]="newPath"
                        [queryParams]="transferParams()"
                        data-testid="transfer-movement"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">swap_horiz</span>
                        {{ texts.transfer }}
                    </a>
                </ng-container>
            }
        </zx-page-header>

        @if (accountsError() !== null) {
            <zx-error-state [error]="accountsError()" (retry)="retry()" />
        } @else if (accounts() === null) {
            <zx-skeleton kind="list" [rows]="5" />
        } @else if (accountList().length === 0) {
            <zx-empty-state
                icon="account_balance_wallet"
                [title]="texts.createAccountFirst"
                [message]="texts.noAccountsMessage"
            >
                @if (canWrite()) {
                    <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createAccount }}</a>
                }
            </zx-empty-state>
        } @else {
            <section zxCard class="zx-content-in flex flex-col gap-gutter-md" aria-labelledby="all-movements-title">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2
                        #heading
                        id="all-movements-title"
                        tabindex="-1"
                        class="font-headline text-title-lg text-on-surface break-words focus:outline-none"
                    >
                        {{ texts.allListTitle }}
                    </h2>
                    <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                        {{ counter() }}
                    </p>
                </div>

                <zx-movement-totals [totals]="page()?.totals" />

                <zx-movement-filters
                    [filters]="filters()"
                    [accounts]="accountOptions()"
                    [selectedIds]="filters().accounts"
                    [query]="filters().q"
                    [searchError]="searchError()"
                    (changed)="onFilterChange($event)"
                    (accountsChanged)="onAccounts($event)"
                    (searchChanged)="onSearch($event)"
                    (cleared)="clear()"
                />

                @if (fieldMessages().length > 0) {
                    <div class="flex flex-col gap-gutter-xs">
                        @for (message of fieldMessages(); track message) {
                            <zx-alert variant="error">{{ message }}</zx-alert>
                        }
                    </div>
                }

                <div role="region" aria-labelledby="all-movements-title" [attr.aria-busy]="loading() ? 'true' : null">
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
                                    [title]="texts.allEmptyTitle"
                                    [message]="canWrite() ? texts.allEmptyMessage : texts.emptyReaderMessage"
                                >
                                    @if (canWrite()) {
                                        <a
                                            [class]="primaryClasses"
                                            [routerLink]="newPath"
                                            [queryParams]="registerParams()"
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
                                            scope="global"
                                            [index]="stagger(i)"
                                            [canWrite]="canWrite()"
                                            [editQuery]="registerParams()"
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

                @if (windowLimited()) {
                    <zx-alert variant="warning" icon="info">{{ texts.windowLimit }}</zx-alert>
                }

                @if (page(); as data) {
                    @if (pages() > 1 && error() === null) {
                        <zx-pagination
                            [page]="data.page"
                            [totalPages]="pages()"
                            [busy]="loading()"
                            [label]="texts.paginationLabel"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            </section>
        }
    `,
})
export class AllMovementsPageComponent {
    private readonly api = inject(MovementsApi);
    private readonly actions = inject(MovementActions);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly destroyRef = inject(DestroyRef);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
    private subscription: Subscription | null = null;
    private attempt = 0;
    private focusOnArrival = false;
    private retriedAfterMissing = false;

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly newPath = ["/movimientos", "nuevo"];
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");

    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly accountsError = signal<unknown>(null);
    protected readonly page = signal<GlobalMovementPage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly shownKey = signal("");
    protected readonly windowHit = signal(false);
    protected readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
    private readonly reloads = signal(0);

    protected readonly accountList = computed(() => this.accounts() ?? []);
    protected readonly accountOptions = computed(() =>
        sortByName(this.accountList()).map((account) => ({ id: account.id, name: account.name })),
    );
    private readonly validIds = computed(() => {
        const list = this.accounts();
        return list === null ? null : new Set(list.map((account) => account.id));
    });
    protected readonly filters = computed<GlobalFilters>(() =>
        this.accounts() === null ? EMPTY_GLOBAL_FILTERS : parseGlobalFilters(this.params(), this.validIds()),
    );
    protected readonly registerParams = computed(() => originParams("movimientos", this.filters()));
    protected readonly transferParams = computed(() => ({ ...this.registerParams(), tipo: "TRANSFERENCIA" }));
    protected readonly active = computed(() => hasActiveGlobalFilters(this.filters()));
    protected readonly rangeInvalid = computed(() => rangeError(this.filters()) !== null);
    protected readonly pages = computed(() => lastReachablePage(this.page()?.totalPages ?? 0));
    protected readonly windowLimited = computed(() => this.windowHit() || (this.page()?.totalPages ?? 0) > MAX_PAGE);
    protected readonly searchError = computed(() => this.fieldErrors()["q"] ?? null);
    protected readonly fieldMessages = computed(() =>
        Object.entries(this.fieldErrors())
            .filter(([field]) => !QUERY_FIELDS.includes(field))
            .map(([, message]) => message),
    );
    protected readonly counter = computed(() => {
        const data = this.page();
        if (data === null) {
            return "";
        }
        return this.active() ? MOVEMENT_TEXTS.resultCount(data.total) : MOVEMENT_TEXTS.count(data.total);
    });

    constructor() {
        effect(() => {
            const accounts = this.accounts();
            const filters = this.filters();
            this.reloads();
            untracked(() => {
                this.run(accounts, filters);
            });
        });
        this.destroyRef.onDestroy(() => {
            this.subscription?.unsubscribe();
        });
        void this.loadAccounts();
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected onFilterChange(change: Partial<MovementFilters>): void {
        const next: GlobalFilters = { ...this.filters(), ...change, page: 1 };
        if (next.type === "TRANSFER") {
            next.category = "";
        }
        void this.navigate(next);
    }

    protected onAccounts(ids: readonly string[]): void {
        void this.navigate({ ...this.filters(), accounts: ids, page: 1 });
    }

    protected onSearch(text: string): void {
        void this.navigate({ ...this.filters(), q: text, page: 1 });
    }

    protected clear(): void {
        void this.navigate({ ...EMPTY_GLOBAL_FILTERS });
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
        }
    }

    protected retry(): void {
        if (this.accountsError() !== null) {
            void this.loadAccounts();
            return;
        }
        this.error.set(null);
        this.page.set(null);
        this.reloads.update((value) => value + 1);
    }

    private navigate(filters: GlobalFilters, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeGlobalFilters(filters),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    private async loadAccounts(): Promise<void> {
        this.accountsError.set(null);
        try {
            this.accounts.set(await firstValueFrom(this.accountsApi.list()));
        } catch (error) {
            this.accountsError.set(error);
        }
    }

    private run(accounts: readonly Account[] | null, filters: GlobalFilters): void {
        this.subscription?.unsubscribe();
        const current = ++this.attempt;
        if (accounts === null || accounts.length === 0) {
            this.loading.set(false);
            return;
        }
        const listed = this.params().get("cuentas") ?? "";
        const target = Math.min(filters.page, MAX_PAGE);
        if (listed !== (serializeGlobalFilters(filters)["cuentas"] ?? "") || target !== filters.page) {
            void this.navigate({ ...filters, page: target }, true);
            return;
        }
        if (rangeError(filters) !== null) {
            this.loading.set(false);
            return;
        }
        this.loading.set(true);
        this.error.set(null);
        this.fieldErrors.set({});
        this.subscription = this.api.listAll(toGlobalQuery(filters, this.timeZone, accounts.length)).subscribe({
            next: (data) => {
                this.onData(current, filters, data);
            },
            error: (error: unknown) => {
                this.onError(current, filters, error);
            },
        });
    }

    private onData(current: number, filters: GlobalFilters, data: GlobalMovementPage): void {
        if (current !== this.attempt) {
            return;
        }
        this.retriedAfterMissing = false;
        const target = Math.min(filters.page, lastReachablePage(data.totalPages));
        if (target !== filters.page) {
            void this.navigate({ ...filters, page: target }, true);
            return;
        }
        this.windowHit.set(false);
        this.page.set(data);
        this.shownKey.set(JSON.stringify([globalKey(filters), filters.page]));
        this.loading.set(false);
        if (this.focusOnArrival) {
            this.focusOnArrival = false;
            this.heading()?.nativeElement.focus();
        }
    }

    private onError(current: number, filters: GlobalFilters, error: unknown): void {
        if (current !== this.attempt) {
            return;
        }
        this.focusOnArrival = false;
        if (error instanceof ApiError && error.status === 404 && !this.retriedAfterMissing) {
            this.retriedAfterMissing = true;
            void this.loadAccounts();
            return;
        }
        if (error instanceof ApiError && error.status === 400 && error.details.length > 0) {
            if (error.details[0]?.field === "page" && filters.page !== MAX_PAGE) {
                this.windowHit.set(true);
                void this.navigate({ ...filters, page: MAX_PAGE }, true);
                return;
            }
            const fields: Record<string, string> = {};
            for (const detail of error.details) {
                fields[detail.field] ??= translateValidationMessage(detail.field, detail.message);
            }
            this.fieldErrors.set(fields);
            this.loading.set(false);
            return;
        }
        this.page.set(null);
        this.error.set(error);
        this.loading.set(false);
    }
}
