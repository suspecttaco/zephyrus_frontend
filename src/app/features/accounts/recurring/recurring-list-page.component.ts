import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    NOW,
    PageHeaderComponent,
    PaginationComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TabsComponent,
    TIME_ZONE,
    todayCivil,
    type TabOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { OverdueNoticeComponent } from "./overdue-notice.component";
import { PaymentsTabsComponent } from "../payments-tabs.component";
import { RecurringApi, type ListQuery } from "./recurring-api.service";
import { RecurringCalendarComponent } from "./recurring-calendar.component";
import { RecurringCardComponent } from "./recurring-card.component";
import { RecurringFiltersComponent, type FilterChange } from "./recurring-filters.component";
import {
    accountMap,
    limitReached,
    nameOfAccount,
    PAGE_SIZE,
    type RecurringPayment,
    type RecurringPaymentPage,
    type StatusFilter,
} from "./recurring-model";
import {
    clampPage,
    parseRecurringParams,
    serializeRecurringParams,
    type RecurringParams,
    type RecurringView,
} from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";

const TAB_OPTIONS: TabOption[] = [
    { value: "pagos", label: RECURRING_TEXTS.tabPayments, controls: "recurring-panel-pagos" },
    { value: "calendario", label: RECURRING_TEXTS.tabCalendar, controls: "recurring-panel-calendario" },
];

const SORT_QUERY: Record<RecurringParams["sort"], Pick<ListQuery, "sortBy" | "order">> = {
    nombre: { sortBy: "name", order: "asc" },
    monto: { sortBy: "amountInCents", order: "desc" },
    recientes: { sortBy: "createdAt", order: "desc" },
};

@Component({
    selector: "zx-recurring-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        OverdueNoticeComponent,
        PageHeaderComponent,
        PaginationComponent,
        PaymentsTabsComponent,
        RecurringCalendarComponent,
        RecurringCardComponent,
        RecurringFiltersComponent,
        RouterLink,
        SkeletonComponent,
        TabsComponent,
    ],
    host: { class: "flex w-full flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="texts.subtitle">
            @if (canWrite()) {
                <ng-container ngProjectAs="[zxPageActions]">
                    @if (atLimit()) {
                        <button zxButton type="button" [blocked]="true" data-testid="new-payment">
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                            {{ texts.newPayment }}
                        </button>
                    } @else {
                        <a [class]="primaryClasses" routerLink="/pagos-recurrentes/nuevo" data-testid="new-payment">
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                            {{ texts.newPayment }}
                        </a>
                    }
                </ng-container>
            }
        </zx-page-header>
        @if (canWrite() && atLimit()) {
            <p class="font-label text-label-md text-on-surface-variant" data-testid="limit-legend">
                {{ texts.limitLegend }}
            </p>
        }

        <zx-payments-tabs active="recurrentes" layout="responsive" />

        <div
            id="payments-panel"
            class="flex flex-col gap-gutter-lg"
            role="tabpanel"
            aria-labelledby="payments-tab-recurrentes"
        >
            <zx-overdue-notice />

            <zx-tabs
                idPrefix="recurring-tab"
                [label]="texts.tabsLabel"
                [options]="tabOptions"
                [value]="params().view"
                (valueChange)="setView($event)"
            />

            <div
                id="recurring-panel-pagos"
                role="tabpanel"
                aria-labelledby="recurring-tab-pagos"
                [hidden]="params().view !== 'pagos'"
            >
                @if (params().view === "pagos") {
                    <div class="zx-content-in flex flex-col gap-gutter-md">
                        <zx-recurring-filters
                            [frequency]="params().frequency"
                            [accountId]="params().accountId"
                            [category]="params().category"
                            [sort]="params().sort"
                            [accounts]="accounts() ?? []"
                            (filtersChange)="setFilters($event)"
                            (clear)="clearFilters()"
                        />
                        @if (accountsFailed()) {
                            <zx-alert variant="warning">
                                {{ texts.accountsFailed }}
                                <button type="button" class="ml-gutter-sm min-h-11 underline" (click)="retryAccounts()">
                                    {{ retryLabel }}
                                </button>
                            </zx-alert>
                        }
                        <h2
                            #heading
                            tabindex="-1"
                            id="recurring-list-title"
                            class="font-headline text-title-lg text-on-surface focus:outline-none"
                        >
                            {{ texts.listTitle }}
                        </h2>
                        <p class="-mt-gutter-sm font-label text-label-md text-on-surface-variant" aria-live="polite">
                            {{ counter() }}
                        </p>
                        <div
                            role="region"
                            aria-labelledby="recurring-list-title"
                            [attr.aria-busy]="loading() ? 'true' : null"
                        >
                            @if (listError() !== null) {
                                <zx-error-state [error]="listError()" (retry)="retryList()" />
                            } @else if (visibleList(); as data) {
                                @if (data.data.length === 0) {
                                    @if (filtered()) {
                                        <zx-empty-state
                                            icon="filter_alt_off"
                                            [title]="texts.emptyFilteredTitle"
                                            [message]="texts.emptyFilteredMessage"
                                        >
                                            <button zxButton type="button" variant="secondary" (click)="clearFilters()">
                                                {{ texts.clearFilters }}
                                            </button>
                                        </zx-empty-state>
                                    } @else {
                                        <zx-empty-state
                                            icon="autorenew"
                                            [title]="texts.emptyTitle"
                                            [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
                                        >
                                            @if (canWrite()) {
                                                <a [class]="primaryClasses" routerLink="/pagos-recurrentes/nuevo">{{
                                                    texts.newPayment
                                                }}</a>
                                            }
                                        </zx-empty-state>
                                    }
                                } @else {
                                    @for (key of [shownKey()]; track key) {
                                        <ul
                                            role="list"
                                            class="zx-content-in m-0 flex list-none flex-col gap-gutter-md p-0 transition-opacity duration-base"
                                            [class.opacity-60]="loading()"
                                            [attr.aria-label]="texts.listRegion"
                                        >
                                            @for (payment of data.data; track payment.id; let i = $index) {
                                                <li
                                                    class="zx-item-in"
                                                    [style.--zx-index]="stagger(i)"
                                                    (animate.leave)="leave($event)"
                                                >
                                                    <zx-recurring-card
                                                        [payment]="payment"
                                                        [accountName]="nameOf(payment)"
                                                        [canWrite]="canWrite()"
                                                        (removed)="onRemoved(payment)"
                                                    />
                                                </li>
                                            }
                                        </ul>
                                    }
                                }
                            } @else {
                                <zx-skeleton kind="list" [rows]="3" />
                            }
                        </div>
                        @if (list(); as data) {
                            @if (data.totalPages > 1 && listError() === null) {
                                <zx-pagination
                                    [page]="data.page"
                                    [totalPages]="data.totalPages"
                                    [busy]="loading()"
                                    [label]="texts.paginationLabel"
                                    (pageChange)="goToPage($event)"
                                />
                            }
                        }
                    </div>
                }
            </div>

            <div
                id="recurring-panel-calendario"
                role="tabpanel"
                aria-labelledby="recurring-tab-calendario"
                [hidden]="params().view !== 'calendario'"
            >
                <zx-recurring-calendar
                    [active]="params().view === 'calendario'"
                    [monthParam]="params().month"
                    [status]="params().status"
                    [page]="params().page"
                    [accounts]="accountLookup()"
                    [canWrite]="canWrite()"
                    (monthChange)="setMonth($event)"
                    (statusChange)="setStatus($event)"
                    (pageChange)="goToPage($event)"
                />
            </div>
        </div>
    `,
})
export class RecurringListPageComponent {
    private readonly api = inject(RecurringApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private listAttempt = 0;
    private accountsAttempt = 0;
    private focusOnArrival = false;

    protected readonly texts = RECURRING_TEXTS;
    protected readonly tabOptions = TAB_OPTIONS;
    protected readonly retryLabel = SHARED_TEXTS.retry;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly accountsFailed = signal(false);
    protected readonly list = signal<RecurringPaymentPage | null>(null);
    protected readonly listError = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly shownKey = signal("");
    protected readonly knownTotal = signal<number | null>(null);
    private readonly reloads = signal(0);

    protected readonly params = computed(() =>
        parseRecurringParams(this.query(), todayCivil(this.now(), this.timeZone)),
    );
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly accountLookup = computed(() => accountMap(this.accounts()));
    protected readonly atLimit = computed(() => {
        const total = this.knownTotal();
        return total !== null && limitReached(total);
    });
    protected readonly visibleList = computed(() =>
        this.accounts() !== null || this.accountsFailed() ? this.list() : null,
    );
    protected readonly filtered = computed(() => {
        const params = this.params();
        return params.frequency !== "" || params.accountId !== "" || params.category !== "";
    });
    protected readonly counter = computed(() => {
        const data = this.list();
        return data === null ? "" : RECURRING_TEXTS.paymentCount(data.total);
    });
    private readonly listKey = computed(() => {
        const { view, page, frequency, accountId, category, sort } = this.params();
        return JSON.stringify([view === "pagos", page, frequency, accountId, category, sort]);
    });

    constructor() {
        effect(() => {
            const key = this.listKey();
            this.reloads();
            if ((JSON.parse(key) as [boolean])[0]) {
                untracked(() => void this.loadList(this.params()));
            }
        });
        void this.loadAccounts();
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected nameOf(payment: RecurringPayment): string {
        return nameOfAccount(this.accountLookup(), payment.accountId);
    }

    protected setView(value: string): void {
        const view: RecurringView = value === "calendario" ? "calendario" : "pagos";
        void this.navigate({ ...this.params(), view, page: 1 });
    }

    protected setFilters(change: FilterChange): void {
        void this.navigate({ ...this.params(), ...change, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ ...this.params(), frequency: "", accountId: "", category: "", sort: "nombre", page: 1 });
    }

    protected setMonth(month: string): void {
        void this.navigate({ ...this.params(), month, page: 1 });
    }

    protected setStatus(status: StatusFilter): void {
        void this.navigate({ ...this.params(), status });
    }

    protected goToPage(target: number): void {
        if (this.loading() && this.params().view === "pagos") {
            return;
        }
        this.focusOnArrival = this.params().view === "pagos";
        void this.navigate({ ...this.params(), page: target });
    }

    protected retryList(): void {
        this.listError.set(null);
        this.list.set(null);
        this.reloads.update((value) => value + 1);
    }

    protected onRemoved(payment: RecurringPayment): void {
        const data = this.list();
        if (data === null) {
            return;
        }
        const rows = data.data.filter((item) => item.id !== payment.id);
        const total = Math.max(0, data.total - 1);
        this.list.set({ ...data, data: rows, total });
        this.knownTotal.set(total);
        if (rows.length === 0 && data.totalPages > 1) {
            this.reloads.update((value) => value + 1);
        }
    }

    protected async loadAccounts(): Promise<void> {
        const current = ++this.accountsAttempt;
        this.accountsFailed.set(false);
        try {
            const accounts = await firstValueFrom(this.accountsApi.list());
            if (current === this.accountsAttempt) {
                this.accounts.set(accounts);
            }
        } catch {
            if (current === this.accountsAttempt) {
                this.accountsFailed.set(true);
            }
        }
    }

    protected retryAccounts(): void {
        void this.loadAccounts();
    }

    private navigate(params: RecurringParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeRecurringParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    private async loadList(params: RecurringParams): Promise<void> {
        const current = ++this.listAttempt;
        this.loading.set(true);
        this.listError.set(null);
        const query: ListQuery = { page: params.page, limit: PAGE_SIZE, ...SORT_QUERY[params.sort] };
        if (params.frequency !== "") {
            query.frequency = params.frequency;
        }
        if (params.accountId !== "") {
            query.accountId = params.accountId;
        }
        if (params.category !== "") {
            query.category = params.category;
        }
        try {
            const data = await firstValueFrom(this.api.list(query));
            if (current !== this.listAttempt) {
                return;
            }
            const target = clampPage(params.page, data.totalPages);
            if (target !== params.page) {
                await this.navigate({ ...params, page: target }, true);
                return;
            }
            this.list.set(data);
            if (!this.filtered()) {
                this.knownTotal.set(data.total);
            }
            this.shownKey.set(
                JSON.stringify([params.page, params.frequency, params.accountId, params.category, params.sort]),
            );
            this.loading.set(false);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                this.heading()?.nativeElement.focus();
            }
        } catch (error) {
            if (current === this.listAttempt) {
                this.list.set(null);
                this.listError.set(error);
                this.loading.set(false);
                this.focusOnArrival = false;
            }
        }
    }
}
