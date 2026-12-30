import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { Categories, categoryIcon, isArchived, nameOf, resolvedName, type CategoryScope } from "@app/core/categories";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    modalLink,
    MonthStepperComponent,
    NOW,
    SkeletonComponent,
    ValueFlashDirective,
    type ChipOption,
    MovementsPagerComponent,
} from "@app/shared";
import { BudgetCardComponent } from "./budget-card.component";
import { BudgetRowComponent } from "./budget-row.component";
import { BudgetsOpeningComponent } from "./budgets-opening.component";
import { BudgetsState } from "./budgets-state.service";
import { contextFor, roleStateOf } from "./reports-context";
import { formatPercent } from "./reports-format";
import { exceedsMonth } from "./reports-model";
import {
    clampPage,
    needsNormalizing,
    parseBudgetListParams,
    serializeBudgetListParams,
    type BudgetListParams,
} from "./reports-params";
import { REPORTS_TEXTS } from "./reports-texts";
import { currentMonth, monthWindow } from "./reports-time";
import { LINK_ACTION, OUTLINE_PILL, PAGE_HOST, PRIMARY_PILL } from "./reports-ui";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-budgets-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BudgetCardComponent,
        BudgetRowComponent,
        BudgetsOpeningComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MonthStepperComponent,
        MovementsPagerComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    host: { class: PAGE_HOST },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-budgets-opening
                tab="budgets"
                [title]="frame.budgetsTitle"
                [help]="frame.budgetsHelp"
                [tabsLabel]="texts.tabsLabel"
            >
                @if (ready()) {
                    <button
                        type="button"
                        [class]="outlineClasses"
                        data-testid="refresh"
                        [attr.aria-busy]="state.busy() ? 'true' : null"
                        (click)="state.reload()"
                    >
                        <span
                            class="material-symbols-outlined text-[18px]"
                            [class.animate-spin]="state.busy()"
                            [class.motion-reduce:animate-none]="state.busy()"
                            aria-hidden="true"
                            >refresh</span
                        >
                        <span>{{ refreshLabel }}</span>
                    </button>
                    @if (ctx().canWrite) {
                        <zx-create-link
                            [link]="budgetLink"
                            [linkClass]="primaryPill"
                            [blockedBy]="budgetsLimit.blockedBy()"
                            testId="register"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ frame.registerBudget }}</span>
                        </zx-create-link>
                    }
                }
            </zx-budgets-opening>

            @if (active.status() === "error") {
                <zx-error-state (retry)="active.refresh()" />
            } @else if (active.status() === "idle" || active.status() === "loading") {
                <zx-skeleton kind="card" [rows]="3" />
            } @else if (active.activeId() === null) {
                <zx-empty-state icon="family_restroom" [title]="frame.noHouseTitle" [message]="frame.noHouseMessage">
                    <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{ frame.goToGroup }}</a>
                </zx-empty-state>
            } @else {
                <div class="grid empty:hidden" aria-live="polite">
                    @if (readOnly()) {
                        <div class="zx-pane zx-pane-in-forward">
                            <div class="min-h-0">
                                <zx-alert variant="info" icon="visibility" data-testid="read-only-note">{{
                                    frame.readOnlyNote
                                }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                @if (roleState() === "failed") {
                    <zx-error-state
                        [compact]="true"
                        [title]="frame.rosterError"
                        [message]="reviewLabel"
                        (retry)="retryRoster()"
                        data-testid="roster-error"
                    />
                }

                <zx-limit-notice [usage]="budgetsLimit" />

                <section class="flex flex-wrap items-center gap-gutter-sm" [attr.aria-label]="texts.periodRegion">
                    <zx-chip-group
                        [label]="texts.periodRegion"
                        [solid]="true"
                        [options]="viewOptions"
                        [value]="params().view"
                        (pressed)="changeView($event)"
                    />
                    @if (params().view === "month") {
                        <zx-month-stepper
                            class="zx-content-in md:ml-1"
                            size="sm"
                            [label]="texts.monthLabel"
                            [value]="params().month"
                            [min]="bounds().min"
                            [max]="bounds().max"
                            (valueChange)="changeMonth($event)"
                        />
                    }
                </section>

                @if (params().view === "month") {
                    <div class="flex flex-col gap-gutter-lg" [attr.aria-busy]="state.report.loading() ? 'true' : null">
                        @if (state.report.state().status === "error") {
                            <zx-error-state
                                [compact]="true"
                                [error]="state.report.state().error"
                                (retry)="state.loadMonth(params().month)"
                            />
                        } @else if (state.report.state().data; as report) {
                            @if (report.rows.length === 0 && report.unbudgeted.length === 0) {
                                <zx-empty-state
                                    icon="savings"
                                    [title]="texts.empty"
                                    [message]="ctx().canWrite ? texts.emptyWithPermission : texts.emptyMessage"
                                >
                                    @if (ctx().canWrite) {
                                        <zx-create-link
                                            [link]="budgetLink"
                                            [linkClass]="primaryClasses"
                                            [blockedBy]="budgetsLimit.blockedBy()"
                                            testId="empty-register"
                                            >{{ texts.unbudgetedRegister }}</zx-create-link
                                        >
                                    }
                                </zx-empty-state>
                            } @else {
                                @if (report.rows.length > 0) {
                                    <dl
                                        class="zx-content-in m-0 grid grid-cols-2 gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:grid-cols-4"
                                        [attr.aria-label]="texts.totalsRegion"
                                        data-testid="totals"
                                    >
                                        <div class="flex min-w-0 flex-col gap-1">
                                            <dt [class]="kpiLabel">{{ texts.totalLimit }}</dt>
                                            <dd [class]="kpiValue">{{ money(report.totals.limitInCents) }}</dd>
                                        </div>
                                        <div class="flex min-w-0 flex-col gap-1">
                                            <dt [class]="kpiLabel">{{ texts.totalConsumed }}</dt>
                                            <dd [class]="kpiValue" [zxValueFlash]="report.totals.consumedInCents">
                                                {{ money(report.totals.consumedInCents) }}
                                            </dd>
                                        </div>
                                        <div class="flex min-w-0 flex-col gap-1">
                                            <dt [class]="kpiLabel">{{ texts.totalDeviation }}</dt>
                                            <dd [class]="kpiValue">{{ signed(report.totals.deviationInCents) }}</dd>
                                        </div>
                                        <div class="flex min-w-0 flex-col gap-1">
                                            <dt [class]="kpiLabel">{{ texts.totalUsed }}</dt>
                                            <dd [class]="kpiValue" data-testid="total-used">
                                                {{ usedOf(report.totals.usedPercent, report.totals.deviationInCents) }}
                                            </dd>
                                        </div>
                                    </dl>
                                    <ul
                                        class="m-0 grid list-none grid-cols-1 items-stretch gap-gutter-md p-0 md:grid-cols-3"
                                        [attr.aria-label]="texts.listRegion"
                                    >
                                        @for (row of report.rows; track row.budgetId; let index = $index) {
                                            <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(index)">
                                                <zx-budget-card [row]="row" [longPeriod]="longPeriod(row)" />
                                            </li>
                                        }
                                    </ul>
                                }
                                @if (report.unbudgeted.length > 0) {
                                    <section
                                        class="zx-content-in flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                                        aria-labelledby="unbudgeted-heading"
                                        data-testid="unbudgeted"
                                    >
                                        <h2 id="unbudgeted-heading" class="font-headline text-title-lg text-on-surface">
                                            {{ texts.unbudgetedTitle }}
                                        </h2>
                                        <p class="m-0 text-body-md text-on-surface-variant">
                                            {{ texts.unbudgetedHelp }}
                                        </p>
                                        <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                                            @for (item of report.unbudgeted; track item.categoryId) {
                                                <li
                                                    class="flex flex-wrap items-center justify-between gap-gutter-sm py-gutter-sm"
                                                >
                                                    <span
                                                        class="flex min-w-0 items-center gap-gutter-sm font-label text-title-md text-on-surface"
                                                    >
                                                        <span
                                                            class="material-symbols-outlined shrink-0 text-[20px] text-primary"
                                                            aria-hidden="true"
                                                            >{{ icon(item.categoryId) }}</span
                                                        >
                                                        <span class="min-w-0 [overflow-wrap:anywhere]">{{
                                                            shownName(item.categoryName)
                                                        }}</span>
                                                    </span>
                                                    <span class="flex flex-wrap items-center gap-gutter-sm">
                                                        <span
                                                            class="font-mono text-body-md font-medium text-on-surface tabular-nums"
                                                            >{{ money(item.spentInCents) }}</span
                                                        >
                                                        @if (ctx().canWrite && canRegisterIn(item.categoryId)) {
                                                            <zx-create-link
                                                                [link]="budgetLinkFor(item.categoryId)"
                                                                [linkClass]="linkClasses"
                                                                [blockedBy]="budgetsLimit.blockedBy()"
                                                                >{{ texts.unbudgetedRegister }}</zx-create-link
                                                            >
                                                        }
                                                    </span>
                                                </li>
                                            }
                                        </ul>
                                    </section>
                                }
                            }
                        } @else {
                            <zx-skeleton kind="card" [rows]="3" />
                        }
                    </div>
                } @else {
                    <section
                        class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                        aria-labelledby="budgets-all-heading"
                        [attr.aria-busy]="state.all.loading() ? 'true' : null"
                    >
                        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                            <h2 id="budgets-all-heading" class="font-headline text-title-lg text-on-surface">
                                {{ texts.listTitle }}
                            </h2>
                            @if (state.all.state().data; as page) {
                                <span
                                    class="font-label text-label-md text-on-surface-variant tabular-nums"
                                    data-testid="total"
                                    >{{ texts.total(page.total) }}</span
                                >
                            }
                        </div>
                        @if (state.all.state().status === "error") {
                            <zx-error-state
                                [compact]="true"
                                [error]="state.all.state().error"
                                (retry)="state.loadAll(params().page)"
                            />
                        } @else if (state.all.state().data; as page) {
                            @if (page.data.length === 0) {
                                <zx-empty-state icon="savings" [title]="texts.listEmpty" [message]="texts.emptyMessage">
                                    @if (ctx().canWrite) {
                                        <zx-create-link
                                            [link]="budgetLink"
                                            [linkClass]="primaryClasses"
                                            [blockedBy]="budgetsLimit.blockedBy()"
                                            >{{ texts.unbudgetedRegister }}</zx-create-link
                                        >
                                    }
                                </zx-empty-state>
                            } @else {
                                <ul
                                    class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                >
                                    @for (item of page.data; track item.id; let index = $index) {
                                        <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                            <zx-budget-row
                                                [budget]="item"
                                                [categoryName]="categoryName(item.categoryId)"
                                                [now]="now()"
                                            />
                                        </li>
                                    }
                                </ul>
                                @if (page.totalPages > 1) {
                                    <zx-movements-pager
                                        [page]="page.page"
                                        [totalPages]="page.totalPages"
                                        [label]="texts.paginationLabel"
                                        (pageChange)="goToPage($event)"
                                    />
                                }
                            }
                        } @else {
                            <zx-skeleton kind="list" [rows]="4" />
                        }
                    </section>
                }

                <p class="m-0 font-body text-body-md text-on-surface-variant" data-testid="no-edit">
                    {{ texts.noEdit }}
                </p>
            }
        </div>
    `,
})
export class BudgetsPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    protected readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly categories = inject(Categories);
    private readonly clock = inject(NOW);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(BudgetsState);
    protected readonly texts = REPORTS_TEXTS.budgets;
    protected readonly frame = REPORTS_TEXTS.frame;
    protected readonly refreshLabel = REPORTS_TEXTS.refresh;
    protected readonly reviewLabel = REPORTS_TEXTS.review;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly primaryPill = PRIMARY_PILL;
    protected readonly outlineClasses = OUTLINE_PILL;
    protected readonly linkClasses = LINK_ACTION;
    protected readonly kpiLabel = "font-label text-label-sm text-on-surface-variant";
    protected readonly kpiValue =
        "m-0 font-mono text-title-lg font-medium text-on-surface tabular-nums [overflow-wrap:anywhere]";
    protected readonly budgetLink = modalLink("presupuesto", "nuevo");
    protected readonly viewOptions: readonly ChipOption[] = [
        { value: "month", label: REPORTS_TEXTS.budgets.byMonth },
        { value: "all", label: REPORTS_TEXTS.budgets.allPeriods },
    ];
    protected readonly now = computed(() => {
        this.query();
        return this.clock();
    });
    protected readonly params = computed(() => parseBudgetListParams(this.query(), this.now()), {
        equal: (a, b) => a.view === b.view && a.month === b.month && a.page === b.page,
    });
    protected readonly bounds = computed(() => monthWindow(this.now()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly ready = computed(() => this.active.status() === "ready" && this.active.activeId() !== null);
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly readOnly = computed(
        () => this.ready() && (this.auth.role() === "READER" || (this.roleState() === "ready" && !this.ctx().canWrite)),
    );

    private readonly categoryList = computed(() => {
        const groupId = this.active.activeId();
        const scope: CategoryScope | null = groupId === null ? null : { kind: "household", groupId };
        return scope === null ? null : this.categories.state(scope);
    });

    protected readonly budgetsLimit = limitUsage({
        resources: ["budgets"],
        groupId: () => this.active.activeId(),
        enabled: () => this.ctx().canWrite,
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            if (this.ready() && id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            // La persona entra en la dependencia: al cambiar de sesión el estado se reinicia y hay que volver a pedir.
            if (this.auth.user() === null || id === null || this.active.status() !== "ready") {
                return;
            }
            untracked(() => {
                this.categories.load({ kind: "household", groupId: id });
                if (params.view === "month") {
                    this.state.loadMonth(params.month);
                } else {
                    this.state.loadAll(params.page);
                }
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            const serialized = serializeBudgetListParams(params, this.now());
            if (needsNormalizing(raw, serialized)) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
        effect(() => {
            const page = this.state.all.state();
            const params = this.params();
            if (params.view !== "all" || page.status !== "ready" || page.data === null) {
                return;
            }
            const target = clampPage(params.page, page.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
    }

    protected budgetLinkFor(categoryId: string) {
        return modalLink("presupuesto", "nuevo", { categoria: categoryId });
    }

    protected retryRoster(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected signed(cents: number): string {
        return formatMoney(cents, { sign: "always" });
    }

    protected usedOf(percent: number | null, deviation: number): string {
        return formatPercent(percent, { exceeded: deviation > 0 });
    }

    protected icon(categoryId: string): string {
        return categoryIcon(categoryId);
    }

    protected shownName(name: string): string {
        return resolvedName(name) ?? this.texts.deletedCategory;
    }

    // Una archivada no admite presupuestos nuevos: mientras no se sabe si lo está, tampoco se ofrece.
    protected canRegisterIn(categoryId: string): boolean {
        const list = this.categoryList();
        return list?.status === "ready" && !isArchived(list.items, categoryId);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected longPeriod(row: Parameters<typeof exceedsMonth>[0]): boolean {
        return exceedsMonth(row, this.params().month);
    }

    protected categoryName(id: string): string | null {
        const list = this.categoryList();
        if (list?.status !== "ready") {
            return "…";
        }
        return nameOf(list.items, id);
    }

    protected changeView(value: string): void {
        void this.navigate(
            value === "all"
                ? { ...this.params(), view: "all", page: 1 }
                : { ...this.params(), view: "month", month: currentMonth(this.now()) },
        );
    }

    protected changeMonth(month: string): void {
        void this.navigate({ ...this.params(), view: "month", month });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: BudgetListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeBudgetListParams(params, this.now()),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
