import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ExpenseCategories, categoryIcon } from "@app/core/expense-categories";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    MonthStepperComponent,
    NOW,
    PaginationComponent,
    SkeletonComponent,
    ValueFlashDirective,
    type ChipOption,
} from "@app/shared";
import { BudgetCardComponent } from "./budget-card.component";
import { BudgetRowComponent } from "./budget-row.component";
import { BudgetsState } from "./budgets-state.service";
import { contextFor } from "./reports-context";
import { formatPercent } from "./reports-format";
import { exceedsMonth } from "./reports-model";
import {
    clampPage,
    needsNormalizing,
    parseBudgetListParams,
    serializeBudgetListParams,
    type BudgetListParams,
} from "./reports-params";
import { ReportsFrameComponent } from "./reports-frame.component";
import { REPORTS_TEXTS } from "./reports-texts";
import { currentMonth, monthWindow } from "./reports-time";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-budgets-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BudgetCardComponent,
        BudgetRowComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MonthStepperComponent,
        PaginationComponent,
        ReportsFrameComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <zx-reports-frame tab="budgets" gate="required" [busy]="state.busy()" (refresh)="state.reload()">
            <ng-template>
                <div class="flex flex-col gap-gutter-md">
                    <div class="flex flex-wrap items-center gap-gutter-md">
                        <zx-chip-group
                            [label]="texts.viewLabel"
                            [options]="viewOptions"
                            [value]="params().view"
                            (valueChange)="changeView($event)"
                        />
                        @if (params().view === "month") {
                            <zx-month-stepper
                                [label]="texts.monthLabel"
                                [value]="params().month"
                                [min]="bounds().min"
                                [max]="bounds().max"
                                [current]="thisMonth()"
                                (valueChange)="changeMonth($event)"
                            />
                        }
                    </div>

                    @if (params().view === "month") {
                        <section
                            class="flex flex-col gap-gutter-md"
                            aria-labelledby="budgets-month-heading"
                            [attr.aria-busy]="state.report.loading() ? 'true' : null"
                        >
                            <h2 id="budgets-month-heading" class="sr-only">{{ texts.listRegion }}</h2>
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
                                            <a [class]="primaryClasses" routerLink="/presupuestos/nuevo">{{
                                                texts.unbudgetedRegister
                                            }}</a>
                                        }
                                    </zx-empty-state>
                                } @else {
                                    @if (report.rows.length > 0) {
                                        <dl
                                            class="zx-content-in m-0 grid grid-cols-2 gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg sm:grid-cols-4"
                                            [attr.aria-label]="texts.totalsRegion"
                                            data-testid="totals"
                                        >
                                            <div>
                                                <dt class="font-label text-label-md text-on-surface-variant">
                                                    {{ texts.totalLimit }}
                                                </dt>
                                                <dd class="m-0 font-title text-title-md text-on-surface">
                                                    {{ money(report.totals.limitInCents) }}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt class="font-label text-label-md text-on-surface-variant">
                                                    {{ texts.totalConsumed }}
                                                </dt>
                                                <dd
                                                    class="m-0 font-title text-title-md text-on-surface"
                                                    [zxValueFlash]="report.totals.consumedInCents"
                                                >
                                                    {{ money(report.totals.consumedInCents) }}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt class="font-label text-label-md text-on-surface-variant">
                                                    {{ texts.totalDeviation }}
                                                </dt>
                                                <dd class="m-0 font-title text-title-md text-on-surface">
                                                    {{ signed(report.totals.deviationInCents) }}
                                                </dd>
                                            </div>
                                            <div>
                                                <dt class="font-label text-label-md text-on-surface-variant">
                                                    {{ texts.totalUsed }}
                                                </dt>
                                                <dd
                                                    class="m-0 font-title text-title-md text-on-surface"
                                                    data-testid="total-used"
                                                >
                                                    {{
                                                        usedOf(
                                                            report.totals.usedPercent,
                                                            report.totals.deviationInCents
                                                        )
                                                    }}
                                                </dd>
                                            </div>
                                        </dl>
                                        <ul
                                            class="m-0 grid list-none grid-cols-1 gap-gutter-md p-0 md:grid-cols-2 xl:grid-cols-3"
                                            [attr.aria-label]="texts.listRegion"
                                        >
                                            @for (row of report.rows; track row.budgetId; let index = $index) {
                                                <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                                    <zx-budget-card [row]="row" [longPeriod]="longPeriod(row)" />
                                                </li>
                                            }
                                        </ul>
                                    }
                                    @if (report.unbudgeted.length > 0) {
                                        <section
                                            class="zx-content-in flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-lg"
                                            aria-labelledby="unbudgeted-heading"
                                            data-testid="unbudgeted"
                                        >
                                            <h2
                                                id="unbudgeted-heading"
                                                class="m-0 font-headline text-title-lg text-on-surface"
                                            >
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
                                                        <span class="flex items-center gap-gutter-sm text-on-surface">
                                                            <span
                                                                class="material-symbols-outlined text-primary"
                                                                aria-hidden="true"
                                                                >{{ icon(item.categoryName) }}</span
                                                            >
                                                            {{ item.categoryName || texts.deletedCategory }}
                                                        </span>
                                                        <span class="flex flex-wrap items-center gap-gutter-sm">
                                                            <span class="font-label text-label-lg text-on-surface">{{
                                                                money(item.spentInCents)
                                                            }}</span>
                                                            @if (ctx().canWrite) {
                                                                <a
                                                                    class="inline-flex min-h-11 items-center font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                                    routerLink="/presupuestos/nuevo"
                                                                    [queryParams]="{ categoria: item.categoryId }"
                                                                    >{{ texts.unbudgetedRegister }}</a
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
                        </section>
                    } @else {
                        <section
                            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                            aria-labelledby="budgets-all-heading"
                            [attr.aria-busy]="state.all.loading() ? 'true' : null"
                        >
                            <div class="flex flex-wrap items-baseline justify-between gap-gutter-sm">
                                <h2 id="budgets-all-heading" class="m-0 font-headline text-title-lg text-on-surface">
                                    {{ texts.listTitle }}
                                </h2>
                                @if (state.all.state().data; as page) {
                                    <span
                                        class="font-label text-label-lg text-on-surface-variant"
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
                                    <zx-empty-state
                                        icon="savings"
                                        [title]="texts.listEmpty"
                                        [message]="texts.emptyMessage"
                                    >
                                        @if (ctx().canWrite) {
                                            <a [class]="primaryClasses" routerLink="/presupuestos/nuevo">{{
                                                texts.unbudgetedRegister
                                            }}</a>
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
                                        <zx-pagination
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

                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="no-edit">{{ texts.noEdit }}</p>
                </div>
            </ng-template>
        </zx-reports-frame>
    `,
})
export class BudgetsPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly categories = inject(ExpenseCategories);
    private readonly clock = inject(NOW);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(BudgetsState);
    protected readonly texts = {
        ...REPORTS_TEXTS.budgets,
        viewLabel: "Vista de presupuestos",
    };
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly viewOptions: readonly ChipOption[] = [
        { value: "month", label: "Por mes" },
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
    protected readonly thisMonth = computed(() => currentMonth(this.now()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            // La persona entra en la dependencia: al cambiar de sesión el estado se reinicia y hay que volver a pedir.
            if (this.auth.user() === null || id === null || this.active.status() !== "ready") {
                return;
            }
            untracked(() => {
                if (params.view === "month") {
                    this.state.loadMonth(params.month);
                } else {
                    this.categories.load();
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

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected signed(cents: number): string {
        return formatMoney(cents, { sign: "always" });
    }

    protected usedOf(percent: number | null, deviation: number): string {
        return formatPercent(percent, { exceeded: deviation > 0 });
    }

    protected icon(name: string): string {
        return categoryIcon(name);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected longPeriod(row: Parameters<typeof exceedsMonth>[0]): boolean {
        return exceedsMonth(row, this.params().month);
    }

    protected categoryName(id: string): string | null {
        return this.categories.status() === "ready" ? (this.categories.byId(id)?.name ?? null) : "…";
    }

    protected changeView(value: string): void {
        void this.navigate(
            value === "all" ? { ...this.params(), view: "all", page: 1 } : { ...this.params(), view: "month" },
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
