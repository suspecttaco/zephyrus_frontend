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
    EmptyStateComponent,
    ErrorStateComponent,
    modalLink,
    onModalOutcome,
    TIME_ZONE,
    MovementsPagerComponent,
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
import { awaitingCategory, injectPersonalCategories, knownCategory } from "@app/core/categories";
import { rangeError, type MovementFilters } from "./movement-filters";
import { MovementFiltersComponent } from "./movement-filters.component";
import type { GlobalMovement, GlobalMovementPage, Movement } from "./movement-model";
import { MovementActions } from "./movement-actions.service";
import { AccountMovementRowComponent } from "./account-movement-row.component";
import { MovementsGlobalSkeletonComponent } from "./movements-global-skeleton.component";
import { MovementsOpeningComponent } from "./movements-opening.component";
import { MovementsSummaryComponent } from "./movements-summary.component";
import { MovementsTabsComponent, type MovementsTab } from "./movements-tabs.component";
import { MovementRowsSkeletonComponent } from "./movement-rows-skeleton.component";
import { InstallmentsPanelComponent } from "../installments/installments-panel.component";
import { InstallmentsApi } from "../installments/installments-api.service";
import { toSummaryView, type InstallmentsSummaryView } from "../installments/installments-summary";
import { MovementsApi } from "./movements-api.service";
import { MOVEMENT_TEXTS } from "./movements-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 6;
const QUERY_FIELDS = ["q"];

@Component({
    selector: "zx-all-movements-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountMovementRowComponent,
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        InstallmentsPanelComponent,
        MovementFiltersComponent,
        MovementRowsSkeletonComponent,
        MovementsGlobalSkeletonComponent,
        MovementsOpeningComponent,
        MovementsPagerComponent,
        MovementsSummaryComponent,
        MovementsTabsComponent,
        RouterLink,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el max-w-6xl que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        @if (accountsError() !== null) {
            <div class="mx-auto w-full max-w-[69rem]">
                <zx-error-state [error]="accountsError()" (retry)="retry()" />
            </div>
        } @else if (accounts() === null) {
            <div class="mx-auto w-full max-w-[69rem]">
                <zx-movements-global-skeleton />
            </div>
        } @else if (accountList().length === 0) {
            <div class="mx-auto flex w-full max-w-[77rem] flex-col gap-gutter-xl">
                <section class="flex flex-col gap-gutter-xs">
                    <h1 class="font-headline text-headline-lg text-on-surface text-balance">{{ texts.allTitle }}</h1>
                    <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">
                        {{ texts.allSubtitle }}
                    </p>
                    <a
                        class="inline-flex min-h-9 items-center gap-gutter-xs self-start rounded-full border border-outline-variant bg-surface px-gutter-sm font-label text-label-md text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-md:hidden"
                        routerLink="/reportes"
                        data-testid="view-my-reports"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">bar_chart</span>
                        {{ texts.viewReports }}
                    </a>
                </section>
                <section
                    aria-labelledby="empty-movements-title"
                    class="zx-content-in flex flex-1 items-center justify-center py-gutter-lg"
                    data-testid="movements-empty-accounts"
                >
                    <div
                        class="flex w-full max-w-lg flex-col items-center gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-xl text-center"
                    >
                        <div
                            class="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
                            aria-hidden="true"
                        >
                            <span class="material-symbols-outlined text-[24px]">receipt_long</span>
                        </div>
                        <div class="flex flex-col gap-gutter-xs">
                            <h2
                                id="empty-movements-title"
                                class="font-headline text-headline-md text-on-surface text-balance"
                            >
                                {{ texts.createAccountFirst }}
                            </h2>
                            <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">
                                {{ texts.noAccountsMessage }}
                            </p>
                        </div>
                        <zx-limit-notice [usage]="accountsLimit" />
                        @if (canWrite()) {
                            <zx-create-link
                                [link]="newAccountLink"
                                linkClass="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                                [blockedBy]="accountsLimit.blockedBy()"
                                testId="create-account"
                                >{{ texts.createAccount }}</zx-create-link
                            >
                        }
                    </div>
                </section>
            </div>
        } @else {
            <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
                <zx-movements-opening [kicker]="kicker()" [tab]="tab()" [canWrite]="canWrite()">
                    <zx-movements-tabs
                        [active]="tab()"
                        [movements]="page()?.total ?? null"
                        [plans]="plans()?.activePlans ?? null"
                        (selected)="selectTab($event)"
                    />
                </zx-movements-opening>

                @if (tab() === "movimientos") {
                    <div
                        role="tabpanel"
                        id="panel-movimientos"
                        aria-labelledby="tab-movimientos"
                        tabindex="0"
                        class="zx-content-in flex flex-col gap-gutter-lg"
                    >
                        @if (page()?.totals; as totals) {
                            <zx-movements-summary class="zx-item-in" [totals]="totals" />
                        } @else if (page() === null && error() === null && !rangeInvalid()) {
                            <div
                                class="zx-item-in grid grid-cols-2 gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-gutter-md md:p-gutter-lg lg:grid-cols-4"
                                aria-hidden="true"
                            >
                                @for (tile of tiles; track tile) {
                                    <div
                                        class="zx-skeleton-block h-[76px] rounded-md bg-surface-container-high md:h-[98px]"
                                    ></div>
                                }
                            </div>
                        }

                        <section
                            aria-labelledby="all-movements-title"
                            style="--zx-index: 1"
                            class="zx-item-in overflow-hidden rounded-lg border border-outline-variant bg-surface"
                        >
                            <div
                                class="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md md:gap-gutter-md md:px-gutter-lg md:py-gutter-md"
                            >
                                <div class="flex items-center justify-between gap-gutter-sm">
                                    <h2
                                        #heading
                                        id="all-movements-title"
                                        tabindex="-1"
                                        class="font-title text-title-lg text-on-surface focus:outline-none"
                                    >
                                        {{ texts.allListTitle }}
                                    </h2>
                                    <span
                                        class="font-label text-label-md text-on-surface-variant tabular-nums"
                                        aria-live="polite"
                                        >{{ counter() }}</span
                                    >
                                </div>

                                <zx-movement-filters
                                    design="global"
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
                            </div>

                            <div
                                role="region"
                                aria-labelledby="all-movements-title"
                                [attr.aria-busy]="loading() ? 'true' : null"
                            >
                                @if (error() !== null) {
                                    <div class="p-gutter-md md:p-gutter-lg">
                                        <zx-error-state [error]="error()" (retry)="retry()" />
                                    </div>
                                } @else if (page(); as data) {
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
                                                    [title]="texts.allEmptyTitle"
                                                    [message]="
                                                        canWrite() ? texts.allEmptyMessage : texts.emptyReaderMessage
                                                    "
                                                >
                                                    @if (canWrite()) {
                                                        <a
                                                            [class]="primaryClasses"
                                                            [routerLink]="registerLink"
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
                                                        scope="global"
                                                        [movement]="movement"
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
                                        <span class="sr-only">{{ texts.loadingPage }}</span>
                                        <zx-movement-rows-skeleton [rows]="5" />
                                    </div>
                                }
                            </div>

                            @if (windowLimited()) {
                                <div class="p-gutter-md md:px-gutter-lg">
                                    <zx-alert variant="warning" icon="info">{{ texts.windowLimit }}</zx-alert>
                                </div>
                            }

                            @if (page(); as data) {
                                @if (data.data.length > 0 && error() === null) {
                                    <div
                                        class="flex items-center justify-center gap-gutter-sm border-t border-outline-variant bg-surface-container-low p-gutter-md md:justify-between md:px-gutter-lg"
                                        [class.max-md:hidden]="pages() <= 1"
                                        data-testid="movements-footer"
                                    >
                                        <span
                                            class="hidden font-label text-label-md text-on-surface-variant tabular-nums md:inline"
                                            >{{ texts.shownOfGlobal(data.data.length, data.total) }}</span
                                        >
                                        @if (pages() > 1) {
                                            <zx-movements-pager
                                                [page]="data.page"
                                                [totalPages]="pages()"
                                                [busy]="loading()"
                                                (pageChange)="goToPage($event)"
                                            />
                                        }
                                    </div>
                                }
                            }
                        </section>
                    </div>
                } @else {
                    <div
                        role="tabpanel"
                        id="panel-plazos"
                        aria-labelledby="tab-plazos"
                        tabindex="0"
                        class="zx-content-in flex flex-col gap-gutter-lg"
                    >
                        <zx-installments-panel
                            [summary]="plans()"
                            [summaryError]="plansError()"
                            (changed)="loadPlans(true)"
                            (retrySummary)="loadPlans(false)"
                        />
                    </div>
                }
            </div>
        }
    `,
})
export class AllMovementsPageComponent {
    private readonly api = inject(MovementsApi);
    private readonly installments = inject(InstallmentsApi);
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
    private plansAttempt = 0;

    protected readonly texts = MOVEMENT_TEXTS;
    protected readonly registerLink = modalLink("movimiento", "nuevo");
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
    private readonly categories = injectPersonalCategories("open");
    private readonly requested = computed(() => parseGlobalFilters(this.params(), null).category);
    private readonly category = computed(() => knownCategory(this.categories.list(), this.requested()));
    private readonly awaiting = computed(() => awaitingCategory(this.categories.list().status, this.requested()));
    protected readonly filters = computed<GlobalFilters>(() =>
        this.accounts() === null
            ? EMPTY_GLOBAL_FILTERS
            : { ...parseGlobalFilters(this.params(), this.validIds()), category: this.category() },
    );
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
        return data === null ? "" : MOVEMENT_TEXTS.count(data.total);
    });
    protected readonly tab = computed<MovementsTab>(() =>
        this.params().get("vista") === "plazos" ? "plazos" : "movimientos",
    );
    protected readonly plans = signal<InstallmentsSummaryView | null>(null);
    protected readonly plansError = signal<unknown>(null);
    protected readonly kicker = computed(() =>
        MOVEMENT_TEXTS.unifiedKicker(this.page()?.total ?? null, this.plans()?.activePlans ?? null),
    );
    protected readonly tiles = [0, 1, 2, 3];
    protected readonly newAccountLink = modalLink("cuenta", "nueva");

    protected readonly accountsLimit = limitUsage({
        resources: ["accounts"],
        enabled: () => this.canWrite() && this.accounts()?.length === 0,
    });

    constructor() {
        effect(() => {
            const accounts = this.accounts();
            const filters = this.filters();
            this.reloads();
            if (this.awaiting()) {
                return;
            }
            untracked(() => {
                this.run(accounts, filters);
            });
        });
        this.destroyRef.onDestroy(() => {
            this.subscription?.unsubscribe();
        });
        effect(() => {
            if (this.accountList().length > 0) {
                untracked(() => void this.loadPlans(false));
            }
        });
        void this.loadAccounts();
        onModalOutcome(["card-paid"], () => {
            void this.loadPlans(true);
        });
        // Quitar un movimiento ya recarga la lista desde `onRemove`; guardar llega desde el modal.
        onModalOutcome(
            ["movement-saved", "purchase-created", "purchase-updated", "recurring-confirmed", "personal-debt-saved"],
            () => {
                this.reloads.update((value) => value + 1);
                void this.loadPlans(true);
            },
        );
    }

    protected selectTab(tab: MovementsTab): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { vista: tab === "plazos" ? "plazos" : null },
            queryParamsHandling: "merge",
        });
    }

    // `quiet` conserva las cifras mientras se recargan y no muestra el error si falla.
    protected async loadPlans(quiet: boolean): Promise<void> {
        const current = ++this.plansAttempt;
        if (!quiet) {
            this.plans.set(null);
            this.plansError.set(null);
        }
        try {
            const data = toSummaryView(await firstValueFrom(this.installments.summary()));
            if (current === this.plansAttempt) {
                this.plans.set(data);
                this.plansError.set(null);
            }
        } catch (error) {
            if (current === this.plansAttempt && !quiet) {
                this.plansError.set(error);
            }
        }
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
