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
import { NgTemplateOutlet } from "@angular/common";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    HeaderContext,
    leaveItem,
    modalLink,
    NOW,
    onModalOutcome,
    SHARED_TEXTS,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import type { Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { MovementsPagerComponent } from "../movements/movements-pager.component";
import { PaymentsTabsComponent } from "../payments-tabs.component";
import { RecurringApi, type ListQuery } from "./recurring-api.service";
import { RecurringCalendarComponent } from "./recurring-calendar.component";
import { RecurringCardComponent } from "./recurring-card.component";
import { RecurringFiltersComponent, type FilterChange } from "./recurring-filters.component";
import {
    accountMap,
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
import { RecurringSkeletonComponent } from "./recurring-skeleton.component";
import { RECURRING_TEXTS } from "./recurring-texts";

const SORT_QUERY: Record<RecurringParams["sort"], Pick<ListQuery, "sortBy" | "order">> = {
    nombre: { sortBy: "name", order: "asc" },
    monto: { sortBy: "amountInCents", order: "desc" },
    recientes: { sortBy: "createdAt", order: "desc" },
};

const VIEWS: readonly { value: RecurringView; label: string }[] = [
    { value: "pagos", label: RECURRING_TEXTS.tabPayments },
    { value: "calendario", label: RECURRING_TEXTS.tabCalendar },
];

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const NEW_PAYMENT = `inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs self-start whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 sm:self-center ${FOCUS}`;
const DESKTOP_SWITCH = "grid grid-cols-2 rounded-lg border border-outline-variant bg-surface-container p-gutter-xs";
const PHONE_SWITCH = "inline-flex w-fit rounded-full border border-outline-variant bg-surface-container p-1";
const DESKTOP_ITEM = `flex min-h-11 items-center justify-center rounded-md font-label text-label-lg transition-colors duration-state-change ${FOCUS}`;
const PHONE_ITEM = `inline-flex min-h-11 items-center rounded-full px-5 text-label-lg transition-colors duration-state-change ${FOCUS}`;

@Component({
    selector: "zx-recurring-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        NgTemplateOutlet,
        PaymentsTabsComponent,
        RecurringCalendarComponent,
        RecurringCardComponent,
        RecurringFiltersComponent,
        RecurringSkeletonComponent,
        RouterLink,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el max-w-6xl que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <ng-template #viewSwitch>
            <nav
                [class]="phone() ? phoneSwitch : desktopSwitch"
                [attr.aria-label]="texts.tabsLabel"
                data-testid="recurring-views"
            >
                @for (item of views(); track item.value) {
                    <a
                        [class]="itemClass(item.active)"
                        [routerLink]="[]"
                        [queryParams]="item.params"
                        queryParamsHandling="merge"
                        [attr.aria-current]="item.active ? 'page' : null"
                        [attr.data-testid]="'view-' + item.value"
                        >{{ item.label }}</a
                    >
                }
            </nav>
        </ng-template>

        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-5 md:gap-gutter-lg">
            <section
                class="flex flex-col gap-gutter-lg rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl max-md:contents"
            >
                <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-md uppercase tracking-wider text-on-surface-variant">{{
                            texts.kicker
                        }}</span>
                        <h1 class="font-headline text-headline-lg text-on-surface text-balance max-md:sr-only">
                            {{ texts.title }}
                        </h1>
                        <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">
                            {{ texts.subtitle }}
                        </p>
                    </div>
                    @if (canWrite()) {
                        <a
                            [class]="newPaymentClass"
                            class="max-md:hidden"
                            [routerLink]="newLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="new-payment"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ texts.newPayment }}</span>
                        </a>
                    }
                </div>
                <zx-payments-tabs active="recurrentes" layout="responsive" />
            </section>

            <div
                id="payments-panel"
                class="flex flex-col gap-5 md:gap-gutter-lg"
                role="tabpanel"
                aria-labelledby="payments-tab-recurrentes"
            >
                @if (params().view === "calendario") {
                    <zx-recurring-calendar
                        [monthParam]="params().month"
                        [status]="params().status"
                        [page]="params().page"
                        [accounts]="accountLookup()"
                        [canWrite]="canWrite()"
                        (monthChange)="setMonth($event)"
                        (statusChange)="setStatus($event)"
                        (pageChange)="goToPage($event)"
                    >
                        <ng-container *ngTemplateOutlet="viewSwitch" />
                    </zx-recurring-calendar>
                } @else {
                    <section class="flex flex-col gap-gutter-md max-md:contents">
                        <ng-container *ngTemplateOutlet="viewSwitch" />
                        <zx-recurring-filters
                            class="zx-item-in"
                            [frequency]="params().frequency"
                            [accountId]="params().accountId"
                            [category]="params().category"
                            [sort]="params().sort"
                            [accounts]="accounts() ?? []"
                            (filtersChange)="setFilters($event)"
                        />
                    </section>
                    @if (accountsFailed()) {
                        <zx-alert variant="warning">
                            {{ texts.accountsFailed }}
                            <button type="button" class="ml-gutter-sm min-h-11 underline" (click)="retryAccounts()">
                                {{ retryLabel }}
                            </button>
                        </zx-alert>
                    }
                    <section
                        class="flex flex-col gap-3 md:gap-gutter-md"
                        role="region"
                        aria-labelledby="recurring-list-title"
                        [attr.aria-busy]="loading() ? 'true' : null"
                    >
                        <div
                            class="zx-item-in flex items-baseline justify-between gap-gutter-sm"
                            [style.--zx-index]="1"
                        >
                            <h2
                                #heading
                                tabindex="-1"
                                id="recurring-list-title"
                                class="font-headline text-title-lg text-on-surface focus:outline-none md:text-headline-md"
                            >
                                {{ texts.listTitle }}
                            </h2>
                            <span
                                class="text-body-md font-medium text-on-surface-variant tabular-nums md:font-label md:text-label-md"
                                aria-live="polite"
                                data-testid="payment-count"
                                >{{ counter() }}</span
                            >
                        </div>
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
                                            <a
                                                [class]="newPaymentClass"
                                                [routerLink]="newLink"
                                                [relativeTo]="null"
                                                queryParamsHandling="preserve"
                                                data-testid="new-payment-empty"
                                                >{{ texts.newPayment }}</a
                                            >
                                        }
                                    </zx-empty-state>
                                }
                            } @else {
                                @for (key of [shownKey()]; track key) {
                                    <ul
                                        role="list"
                                        class="m-0 flex list-none flex-col gap-3 p-0 transition-opacity duration-base md:gap-gutter-md"
                                        [class.opacity-60]="loading()"
                                        [attr.aria-label]="texts.listRegion"
                                    >
                                        @for (payment of data.data; track payment.id; let i = $index) {
                                            <li
                                                class="zx-item-in"
                                                [style.--zx-index]="stagger(i + 2)"
                                                (animate.leave)="leave($event)"
                                            >
                                                <zx-recurring-card
                                                    [payment]="payment"
                                                    [accountName]="nameOf(payment)"
                                                    [canWrite]="canWrite()"
                                                />
                                            </li>
                                        }
                                    </ul>
                                }
                            }
                        } @else {
                            <zx-recurring-skeleton kind="list" />
                        }
                        @if (list(); as data) {
                            @if (data.totalPages > 1 && listError() === null) {
                                <div class="flex justify-end" data-testid="recurring-pager">
                                    <zx-movements-pager
                                        [page]="data.page"
                                        [totalPages]="data.totalPages"
                                        [busy]="loading()"
                                        (pageChange)="goToPage($event)"
                                    />
                                </div>
                            }
                        }
                    </section>
                }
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
    private readonly headerContext = inject(HeaderContext);
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private listAttempt = 0;
    private accountsAttempt = 0;
    private focusOnArrival = false;

    protected readonly phone = injectIsPhone();
    protected readonly texts = RECURRING_TEXTS;
    protected readonly retryLabel = SHARED_TEXTS.retry;
    protected readonly newPaymentClass = NEW_PAYMENT;
    protected readonly newLink = modalLink("pago-recurrente", "nuevo");
    protected readonly desktopSwitch = DESKTOP_SWITCH;
    protected readonly phoneSwitch = PHONE_SWITCH;
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly accountsFailed = signal(false);
    protected readonly list = signal<RecurringPaymentPage | null>(null);
    protected readonly listError = signal<unknown>(null);
    protected readonly loading = signal(false);
    protected readonly shownKey = signal("");
    private readonly reloads = signal(0);

    protected readonly params = computed(() =>
        parseRecurringParams(this.query(), todayCivil(this.now(), this.timeZone)),
    );
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly accountLookup = computed(() => accountMap(this.accounts()));
    protected readonly views = computed(() =>
        VIEWS.map((item) => ({
            ...item,
            active: item.value === this.params().view,
            params: serializeRecurringParams({ ...this.params(), view: item.value, page: 1 }),
        })),
    );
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
        effect((onCleanup) => {
            const canWrite = this.canWrite();
            onCleanup(
                this.headerContext.connect({
                    title: RECURRING_TEXTS.title,
                    backLabel: RECURRING_TEXTS.backToCutoffs,
                    backLink: "/cortes",
                    ...(canWrite
                        ? {
                              action: {
                                  label: RECURRING_TEXTS.newPaymentShort,
                                  icon: "add",
                                  link: this.newLink,
                              },
                          }
                        : {}),
                }),
            );
        });
        effect(() => {
            const key = this.listKey();
            this.reloads();
            if ((JSON.parse(key) as [boolean])[0]) {
                untracked(() => void this.loadList(this.params()));
            }
        });
        onModalOutcome(["recurring-saved", "recurring-confirmed", "movement-removed"], () => {
            if (this.params().view === "pagos") {
                this.reloads.update((value) => value + 1);
            }
        });
        onModalOutcome(["recurring-removed"], (event) => {
            this.onRemoved(event.id);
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

    protected itemClass(active: boolean): string {
        if (this.phone()) {
            return `${PHONE_ITEM} ${active ? "bg-primary font-semibold text-on-primary" : "font-medium text-on-surface-variant"}`;
        }
        return `${DESKTOP_ITEM} ${
            active
                ? "border border-outline-variant/60 bg-surface text-on-surface shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
        }`;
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

    private onRemoved(id: string): void {
        const data = this.list();
        if (!data?.data.some((item) => item.id === id)) {
            return;
        }
        const rows = data.data.filter((item) => item.id !== id);
        const total = Math.max(0, data.total - 1);
        this.list.set({ ...data, data: rows, total });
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
