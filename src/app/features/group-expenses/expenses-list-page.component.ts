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
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory, GroupPanelLink } from "@app/core/groups";
import {
    BackToGroupComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    HeaderContext,
    modalLink,
    onModalOutcome,
    leaveItem,
    NOW,
    TIME_ZONE,
    todayCivil,
    ValueFlashDirective,
    MovementsPagerComponent,
} from "@app/shared";
import { liveRefresh } from "@app/core/realtime";
import { firstValueFrom } from "rxjs";
import { Categories, filterOptions, nameOf, resolvedName, type CategoryScope } from "@app/core/categories";
import { canRegisterExpense, type Expense } from "./expense-model";
import { ExpenseRowComponent } from "./expense-row.component";
import { ExpensesSkeletonComponent } from "./expenses-skeleton.component";
import { ExpensesFiltersComponent } from "./expenses-filters.component";
import { ExpensesApi } from "./expenses-api.service";
import {
    ALL_PERIODS,
    clampPage,
    monthLabel,
    monthOf,
    parseExpensesParams,
    serializeExpensesParams,
    type ExpensesParams,
} from "./expenses-params";
import { EXPENSE_TEXTS } from "./expenses-texts";

const MAX_STAGGER = 8;

interface ExpensesData {
    expenses: Expense[];
    page: number;
    totalPages: number;
    totalInCents: number;
}

@Component({
    selector: "zx-expenses-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BackToGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        ExpenseRowComponent,
        ExpensesFiltersComponent,
        ExpensesSkeletonComponent,
        MovementsPagerComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-back-to-group />
            @if (active.status() === "idle" || active.status() === "loading") {
                <zx-expenses-skeleton kind="page" />
            } @else {
                <section
                    class="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface p-gutter-md md:flex-row md:items-center md:justify-between md:gap-gutter-md md:p-gutter-xl"
                    data-testid="expenses-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="expenses-kicker"
                            >{{ kicker() }}</span
                        >
                        <h1 class="font-headline text-headline-lg text-balance text-on-surface max-md:sr-only">
                            {{ texts.listTitle }}
                        </h1>
                        <h2
                            class="font-headline text-display-lg-mobile text-balance text-on-surface md:hidden"
                            aria-hidden="true"
                        >
                            {{ texts.listTitle }}
                        </h2>
                        <p class="font-body text-body-md text-pretty text-on-surface-variant">
                            {{ texts.listSubtitle }}
                        </p>
                    </div>
                    @if (canWrite()) {
                        <a
                            class="inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs self-start whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-lg text-on-primary transition duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 max-md:hidden md:self-center"
                            [routerLink]="addLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="add-expense"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ texts.addExpense }}</span>
                        </a>
                    }
                </section>

                @if (active.status() === "error") {
                    <zx-error-state (retry)="active.refresh()" />
                } @else if (active.activeId() === null) {
                    <zx-empty-state
                        icon="family_restroom"
                        [title]="texts.noHouseTitle"
                        [message]="texts.noHouseMessage"
                    >
                        <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
                    </zx-empty-state>
                } @else {
                    <zx-expenses-filters
                        [month]="params().month"
                        [currentMonth]="currentMonth"
                        [categoryId]="params().categoryId"
                        [categories]="categoryOptions()"
                        (monthChange)="changeFilters({ month: $event })"
                        (categoryChange)="changeFilters({ categoryId: $event })"
                    />

                    <section
                        class="min-w-0 overflow-hidden rounded-lg border border-outline-variant bg-surface"
                        [attr.aria-label]="texts.history"
                        [attr.aria-busy]="data() === null && error() === null"
                    >
                        <div
                            class="flex items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-md py-gutter-md md:gap-gutter-xs md:px-gutter-lg"
                        >
                            <h2
                                #heading
                                id="expenses-heading"
                                tabindex="-1"
                                class="font-headline text-title-lg text-on-surface focus:outline-none"
                            >
                                {{ texts.history }}
                            </h2>
                            <div class="flex min-w-0 flex-col items-end gap-gutter-xs">
                                <div class="flex flex-col items-end md:flex-row md:items-center md:gap-gutter-xs">
                                    <span
                                        class="font-label text-label-sm text-on-surface-variant md:hidden"
                                        data-testid="total-label-mobile"
                                        >{{ totalLabel().mobile }}</span
                                    >
                                    <span
                                        class="hidden font-body text-body-md text-on-surface-variant md:inline"
                                        data-testid="total-label"
                                        >{{ totalLabel().desktop }}</span
                                    >
                                    <span
                                        class="whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-on-surface"
                                        aria-live="polite"
                                        data-testid="period-total"
                                        [zxValueFlash]="totalText()"
                                        >{{ totalText() }}</span
                                    >
                                </div>
                            </div>
                        </div>
                        @if (error() !== null) {
                            <div class="p-gutter-md md:p-gutter-lg">
                                <zx-error-state [error]="error()" (retry)="load()" />
                            </div>
                        } @else if (data(); as page) {
                            @if (page.expenses.length === 0) {
                                <div class="zx-content-in p-gutter-md md:p-gutter-lg">
                                    @if (filtered()) {
                                        <zx-empty-state
                                            icon="filter_alt_off"
                                            [title]="texts.emptyFilteredTitle"
                                            [message]="texts.emptyFilteredMessage"
                                        >
                                            <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                                                {{ texts.clearFilters }}
                                            </button>
                                        </zx-empty-state>
                                    } @else {
                                        <zx-empty-state
                                            icon="payments"
                                            [title]="emptyTitle()"
                                            [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
                                        >
                                            @if (canWrite()) {
                                                <a
                                                    [class]="primaryClasses"
                                                    [routerLink]="addLink"
                                                    [relativeTo]="null"
                                                    queryParamsHandling="preserve"
                                                >
                                                    <span
                                                        class="material-symbols-outlined text-title-md"
                                                        aria-hidden="true"
                                                        >add</span
                                                    >
                                                    {{ texts.addExpense }}
                                                </a>
                                            }
                                        </zx-empty-state>
                                    }
                                </div>
                            } @else {
                                <ul
                                    class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                    [attr.aria-label]="texts.listRegion"
                                >
                                    @for (expense of page.expenses; track expense.id; let index = $index) {
                                        <li
                                            class="zx-item-in min-w-0"
                                            [style.--zx-index]="stagger(index)"
                                            (animate.leave)="leave($event)"
                                        >
                                            <zx-expense-row
                                                [expense]="expense"
                                                [myId]="myId()"
                                                [isMember]="isMember()"
                                            />
                                        </li>
                                    }
                                </ul>
                            }
                        } @else {
                            <zx-expenses-skeleton kind="rows" />
                        }
                    </section>

                    @if (data(); as page) {
                        @if (page.totalPages > 1) {
                            <div class="flex justify-end" data-testid="expenses-pager">
                                <zx-movements-pager
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    (pageChange)="goToPage($event)"
                                />
                            </div>
                        }
                    }
                }
            }
        </div>
    `,
})
export class ExpensesListPageComponent {
    private readonly api = inject(ExpensesApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly headerContext = inject(HeaderContext);
    private readonly panel = inject(GroupPanelLink);
    private attempt = 0;
    private focusOnArrival = false;
    private lastGroup: string | null = null;

    protected readonly active = inject(ActiveGroup);
    protected readonly directory = inject(MemberDirectory);
    private readonly categories = inject(Categories);
    protected readonly texts = EXPENSE_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly addLink = modalLink("gasto-grupo", "nuevo");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly currentMonth = monthOf(todayCivil(this.now(), this.timeZone));
    protected readonly data = signal<ExpensesData | null>(null);
    protected readonly error = signal<unknown>(null);

    private readonly categoryList = computed(() => {
        const groupId = this.active.activeId();
        const scope: CategoryScope | null = groupId === null ? null : { kind: "household", groupId };
        return scope === null ? null : this.categories.state(scope);
    });
    private readonly categoryStatus = computed(() => this.categoryList()?.status ?? "idle");
    // Solo un filtro en la dirección necesita la lista antes de consultar: hay que saber si existe.
    private readonly awaitingCategories = computed(
        () =>
            this.query().has("categoria") && (this.categoryStatus() === "idle" || this.categoryStatus() === "loading"),
    );
    protected readonly categoryOptions = computed(() => filterOptions(this.categoryList()?.items ?? []));
    protected readonly params = computed<ExpensesParams>(
        () =>
            parseExpensesParams(
                this.query(),
                this.currentMonth,
                this.categoryStatus() === "ready" ? (this.categoryList()?.items ?? []).map((c) => c.id) : null,
            ),
        { equal: (a, b) => a.month === b.month && a.categoryId === b.categoryId && a.page === b.page },
    );
    protected readonly myId = computed(() => this.auth.user()?.id ?? null);
    private readonly roster = computed(() => {
        const id = this.active.activeId();
        return id === null ? undefined : this.directory.rosterOf(id);
    });
    protected readonly isMember = computed(() => {
        const roster = this.roster();
        return roster?.status === "ready" ? roster.role !== null : null;
    });
    protected readonly canWrite = computed(() => {
        const roster = this.roster();
        return canRegisterExpense(this.auth.role(), roster?.status === "ready" ? roster.role : null);
    });
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? this.texts.listKickerFallback : this.texts.listKicker(name);
    });
    protected readonly filtered = computed(() => this.params().categoryId !== null);
    protected readonly emptyTitle = computed(() =>
        this.params().month === ALL_PERIODS
            ? this.texts.emptyAllTitle
            : this.texts.emptyTitle(monthLabel(this.params().month)),
    );
    protected readonly totalLabel = computed(() => {
        const { month, categoryId } = this.params();
        if (month === ALL_PERIODS) {
            return { mobile: this.texts.totalAll, desktop: `${this.texts.totalAll}:` };
        }
        if (categoryId === null) {
            return { mobile: this.texts.totalMonthMobile, desktop: this.texts.totalMonthDesktop };
        }
        const shown = this.data()?.expenses.find((expense) => expense.categoryId === categoryId);
        const name = resolvedName(shown?.categoryName) ?? nameOf(this.categoryList()?.items ?? [], categoryId) ?? "";
        const label = this.texts.totalOfCategory(name);
        return { mobile: label, desktop: `${label}:` };
    });
    protected readonly totalText = computed(() => {
        const page = this.data();
        return page === null ? this.texts.totalUnavailable : formatMoney(page.totalInCents);
    });

    constructor() {
        effect(() => {
            const groupId = this.active.activeId();
            untracked(() => {
                if (groupId !== null) {
                    this.categories.load({ kind: "household", groupId });
                }
            });
        });
        effect((onCleanup) => {
            const canWrite = this.canWrite();
            onCleanup(
                this.headerContext.connect({
                    title: EXPENSE_TEXTS.shellTitle,
                    backLabel: EXPENSE_TEXTS.backToHome,
                    backLink: this.panel.url(),
                    ...(canWrite
                        ? { action: { label: EXPENSE_TEXTS.addExpense, icon: "add", link: this.addLink } }
                        : {}),
                }),
            );
        });
        effect(() => {
            const id = this.active.activeId();
            if (id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
        effect(() => {
            const groupId = this.active.activeId();
            const params = this.params();
            if (groupId === null || this.awaitingCategories()) {
                return;
            }
            untracked(() => {
                const changedGroup = this.lastGroup !== null && this.lastGroup !== groupId;
                this.lastGroup = groupId;
                if (changedGroup && params.page > 1) {
                    void this.navigate({ ...params, page: 1 }, true);
                    return;
                }
                void this.fetch(groupId, params);
            });
        });
        const reload = () => {
            const groupId = this.active.activeId();
            if (groupId !== null && this.data() !== null) {
                void this.fetch(groupId, this.params(), true);
            }
        };
        liveRefresh({ kinds: ["balance"], scope: () => this.active.activeId(), reload });
        onModalOutcome(["expense-saved", "household-debt-saved"], reload);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected load(): void {
        const groupId = this.active.activeId();
        if (groupId !== null) {
            void this.fetch(groupId, this.params());
        }
    }

    protected changeFilters(change: Partial<Pick<ExpensesParams, "month" | "categoryId">>): void {
        void this.navigate({ ...this.params(), ...change, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ month: this.currentMonth, categoryId: null, page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: ExpensesParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeExpensesParams(params, this.currentMonth),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    // `silent` es la recarga en vivo: sin esqueleto, sin error visible y conservando lista y total si falla.
    private async fetch(groupId: string, params: ExpensesParams, silent = false): Promise<void> {
        const current = ++this.attempt;
        if (!silent) {
            this.error.set(null);
            this.data.set(null);
        }
        const month = params.month === ALL_PERIODS ? null : params.month;
        try {
            const result = await firstValueFrom(
                this.api.list({ groupId, page: params.page, month, categoryId: params.categoryId }),
            );
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(params.page, result.totalPages);
            if (target !== params.page) {
                await this.navigate({ ...params, page: target }, true);
                return;
            }
            this.data.set({
                expenses: result.data,
                page: result.page,
                totalPages: result.totalPages,
                totalInCents: result.totalInCents,
            });
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                queueMicrotask(() => {
                    this.heading()?.nativeElement.focus();
                });
            }
        } catch (error) {
            if (current !== this.attempt || silent) {
                return;
            }
            this.focusOnArrival = false;
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.active.drop(groupId);
                return;
            }
            this.error.set(error);
        }
    }
}
