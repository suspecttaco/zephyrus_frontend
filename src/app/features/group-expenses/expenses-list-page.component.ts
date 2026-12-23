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
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { BackToGroupComponent } from "../groups/back-to-group.component";
import { GroupPanelLink } from "../groups/group-panel-link.service";
import { liveRefresh } from "@app/core/realtime";
import {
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
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { ExpenseCategories } from "@app/core/expense-categories";
import { canRegisterExpense, type Expense } from "./expense-model";
import { MovementsPagerComponent } from "../accounts/movements/movements-pager.component";
import { ExpenseRowComponent } from "./expense-row.component";
import { ExpensesSkeletonComponent } from "./expenses-skeleton.component";
import { ExpensesFiltersComponent } from "./expenses-filters.component";
import { ExpensesApi, type PeriodTotal } from "./expenses-api.service";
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
    total: number;
}

type TotalState =
    { status: "none" } | { status: "loading" } | { status: "failed" } | { status: "ready"; value: PeriodTotal };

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
                        [categories]="categories.categories() ?? []"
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
                                @if (totalFailed()) {
                                    <span
                                        class="font-label text-label-md text-on-surface-variant"
                                        data-testid="total-failed"
                                        >{{ texts.totalFailed }}</span
                                    >
                                }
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
    private report: { key: string; promise: Promise<PeriodTotal>; value: PeriodTotal | null } | null = null;

    protected readonly active = inject(ActiveGroup);
    protected readonly directory = inject(MemberDirectory);
    protected readonly categories = inject(ExpenseCategories);
    protected readonly texts = EXPENSE_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly addLink = modalLink("gasto-grupo", "nuevo");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly currentMonth = monthOf(todayCivil(this.now(), this.timeZone));
    protected readonly data = signal<ExpensesData | null>(null);
    protected readonly error = signal<unknown>(null);
    private readonly totalState = signal<TotalState>({ status: "none" });

    protected readonly params = computed<ExpensesParams>(() =>
        parseExpensesParams(
            this.query(),
            this.currentMonth,
            this.categories.status() === "ready" ? (this.categories.categories() ?? []).map((c) => c.id) : null,
        ),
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
    protected readonly totalFailed = computed(() => this.totalState().status === "failed");
    protected readonly totalLabel = computed(() => {
        const { month, categoryId } = this.params();
        if (month === ALL_PERIODS) {
            return { mobile: this.texts.totalAll, desktop: `${this.texts.totalAll}:` };
        }
        if (categoryId === null) {
            return { mobile: this.texts.totalMonthMobile, desktop: this.texts.totalMonthDesktop };
        }
        const label = this.texts.totalOfCategory(this.categories.byId(categoryId)?.name ?? "");
        return { mobile: label, desktop: `${label}:` };
    });
    protected readonly totalText = computed(() => {
        const { month, categoryId } = this.params();
        if (month === ALL_PERIODS) {
            const page = this.data();
            return page === null ? this.texts.totalUnavailable : this.texts.totalCount(page.total);
        }
        const state = this.totalState();
        if (state.status !== "ready") {
            return this.texts.totalUnavailable;
        }
        if (categoryId === null) {
            return formatMoney(state.value.totalInCents);
        }
        const entry = state.value.byCategory.find((item) => item.categoryId === categoryId);
        return formatMoney(entry?.totalInCents ?? 0);
    });

    constructor() {
        this.categories.load();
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
            const catalog = this.categories.status();
            if (groupId === null || catalog === "idle" || catalog === "loading") {
                return;
            }
            untracked(() => {
                const changedGroup = this.lastGroup !== null && this.lastGroup !== groupId;
                this.lastGroup = groupId;
                if (changedGroup && params.page > 1) {
                    void this.navigate({ ...params, page: 1 }, true);
                    return;
                }
                void this.fetch(groupId, params, false);
            });
        });
        const reload = () => {
            const groupId = this.active.activeId();
            if (groupId !== null && this.data() !== null) {
                void this.fetch(groupId, this.params(), true, true);
            }
        };
        liveRefresh({ kinds: ["balance"], scope: () => this.active.activeId(), reload });
        onModalOutcome(["expense-saved"], reload);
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
            void this.fetch(groupId, this.params(), true);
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
    private async fetch(groupId: string, params: ExpensesParams, force: boolean, silent = false): Promise<void> {
        const current = ++this.attempt;
        if (!silent) {
            this.error.set(null);
            this.data.set(null);
        }
        const month = params.month === ALL_PERIODS ? null : params.month;
        if (month === null) {
            this.totalState.set({ status: "none" });
        } else {
            void this.fetchTotal(groupId, month, force, current, silent);
        }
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
                total: result.total,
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

    private async fetchTotal(
        groupId: string,
        month: string,
        force: boolean,
        current: number,
        silent = false,
    ): Promise<void> {
        const key = `${groupId}:${month}`;
        let entry = this.report;
        if (force || entry?.key !== key) {
            entry = { key, promise: firstValueFrom(this.api.periodTotal(groupId, month)), value: null };
            this.report = entry;
        }
        if (entry.value === null) {
            if (!silent || this.totalState().status !== "ready") {
                this.totalState.set({ status: "loading" });
            }
        } else {
            this.totalState.set({ status: "ready", value: entry.value });
            return;
        }
        try {
            const value = await entry.promise;
            entry.value = value;
            if (current === this.attempt) {
                this.totalState.set({ status: "ready", value });
            }
        } catch {
            if (this.report === entry) {
                this.report = null;
            }
            if (current === this.attempt && !silent) {
                this.totalState.set({ status: "failed" });
            }
        }
    }
}
