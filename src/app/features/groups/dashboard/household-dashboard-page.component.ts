import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, untracked } from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { Title } from "@angular/platform-browser";
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, canManage, isUuid, roleOf } from "@app/core/groups";
import { canWriteSettlements, type ActionContext } from "@app/core/settlements";
import {
    buttonClasses,
    ErrorStateComponent,
    HeaderContext,
    HeaderRefresh,
    NOW,
    onModalOutcome,
    SelectShellComponent,
    SkeletonComponent,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { filter } from "rxjs";
import { GROUP_TEXTS } from "../groups-texts";
import { HouseholdActivation } from "../household-activation.service";
import { DashboardBudgetsComponent } from "./dashboard-budgets.component";
import { DashboardExpensesComponent } from "./dashboard-expenses.component";
import { DashboardFiguresComponent } from "./dashboard-figures.component";
import { DashboardHeaderComponent } from "./dashboard-header.component";
import { DashboardPlanComponent } from "./dashboard-plan.component";
import { DashboardToolsComponent } from "./dashboard-tools.component";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import { monthOptions, resolveMonth } from "./household-dashboard-model";
import { HouseholdDashboardState } from "./household-dashboard-state.service";

const BACK_LINK =
    "inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-household-dashboard-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DashboardBudgetsComponent,
        DashboardExpensesComponent,
        DashboardFiguresComponent,
        DashboardHeaderComponent,
        DashboardPlanComponent,
        DashboardToolsComponent,
        ErrorStateComponent,
        RouterLink,
        SelectShellComponent,
        SkeletonComponent,
    ],
    providers: [HouseholdDashboardState],
    // Mismo ancho y márgenes que el detalle del grupo: el mockup usa la misma columna de 72rem con 24 px a cada lado.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <a
                    [class]="backClasses + (state.group.state().data === null ? '' : ' max-md:hidden')"
                    routerLink="/grupo"
                    data-testid="back-to-groups"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ backLabel }}</span>
                </a>
                @if (!missing()) {
                    <div class="ml-auto flex items-center gap-gutter-xs">
                        <label for="household-period" class="sr-only">{{ texts.periodLabel }}</label>
                        <div
                            class="inline-flex min-h-11 items-center gap-gutter-xs rounded-full border border-outline-variant bg-surface pl-gutter-md text-on-surface focus-within:ring-2 focus-within:ring-primary md:min-h-10"
                        >
                            <span
                                class="material-symbols-outlined text-[16px] text-on-surface-variant"
                                aria-hidden="true"
                                >calendar_month</span
                            >
                            <zx-select-shell>
                                <select
                                    id="household-period"
                                    class="min-h-11 cursor-pointer appearance-none border-0 bg-transparent pl-0 pr-10 font-label text-label-md text-on-surface focus:outline-none md:min-h-10"
                                    data-testid="household-period"
                                    (change)="pickMonth($event)"
                                >
                                    @for (option of months(); track option.value) {
                                        <option [value]="option.value" [selected]="option.value === month()">
                                            {{ option.label }}
                                        </option>
                                    }
                                </select>
                            </zx-select-shell>
                        </div>
                    </div>
                }
            </div>

            @if (missing()) {
                <zx-error-state
                    icon="search_off"
                    [title]="notFound.title"
                    [message]="notFound.message"
                    [retryable]="false"
                >
                    <a [class]="secondaryClasses" routerLink="/grupo">{{ backLabel }}</a>
                </zx-error-state>
            } @else if (state.group.state().status === "error") {
                <zx-error-state [error]="state.group.state().error" (retry)="state.reloadGroup()" />
            } @else if (state.group.state().data; as group) {
                <zx-dashboard-header
                    [group]="group"
                    [members]="state.members.state().data"
                    [isActive]="isActive()"
                    [canRegister]="canRegister()"
                />
                @if (state.members.state().status === "error") {
                    <zx-error-state
                        [compact]="true"
                        [error]="state.members.state().error"
                        (retry)="state.reload('members')"
                    />
                }
                <zx-dashboard-figures
                    [month]="month()"
                    [myId]="myId()"
                    [expenses]="state.expenses.state()"
                    [nets]="state.nets.state()"
                    [budgets]="state.budgets.state()"
                    [debts]="state.debts.state()"
                    [loans]="state.loans.state()"
                    (retry)="state.reload($event)"
                />
                <div class="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-12">
                    <zx-dashboard-expenses
                        class="lg:col-span-7"
                        [household]="group.name"
                        [month]="month()"
                        [myId]="myId()"
                        [state]="state.expenses.state()"
                        (retry)="state.reload('expenses')"
                    />
                    <div class="flex min-w-0 flex-col gap-gutter-lg lg:col-span-5">
                        <zx-dashboard-plan
                            [plan]="state.plan.state()"
                            [direct]="state.direct.state()"
                            [ctx]="actionContext()"
                            (retry)="state.reload('plan')"
                            (retryDirect)="state.reload('direct')"
                        />
                        <zx-dashboard-budgets
                            [month]="month()"
                            [state]="state.budgets.state()"
                            (retry)="state.reload('budgets')"
                        />
                    </div>
                </div>
                <zx-dashboard-tools
                    [groupId]="group.id"
                    [lists]="state.lists.state()"
                    [loans]="state.loans.state()"
                    [investments]="state.investments.state()"
                    [activity]="state.activity.state()"
                    (retry)="state.reload($event)"
                />
            } @else {
                <zx-skeleton kind="card" [rows]="3" />
            }
        </div>
    `,
})
export class HouseholdDashboardPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly title = inject(Title);
    private readonly headerContext = inject(HeaderContext);
    private readonly activation = inject(HouseholdActivation);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly params = toSignal(this.route.paramMap, { requireSync: true });
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private activated: string | null = null;

    protected readonly state = inject(HouseholdDashboardState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly backLabel = GROUP_TEXTS.backToList;
    protected readonly notFound = { title: GROUP_TEXTS.notFoundTitle, message: GROUP_TEXTS.notFoundMessage };
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");

    private readonly groupId = computed(() => this.params().get("id") ?? "");
    private readonly currentMonth = computed(() => todayCivil(this.now(), this.timeZone).slice(0, 7));
    protected readonly months = computed(() => monthOptions(this.currentMonth()));
    protected readonly month = computed(() => resolveMonth(this.query().get("mes"), this.currentMonth()));
    protected readonly missing = computed(() => !isUuid(this.groupId()) || this.state.missing());
    protected readonly myId = computed(() => this.auth.user()?.id ?? null);
    private readonly myRole = computed(() => roleOf(this.state.members.state().data ?? [], this.myId()));
    protected readonly isActive = computed(() => this.active.activeId() === this.groupId());
    // Los modales escriben en el hogar activo: no se ofrecen hasta que sea el que está en pantalla.
    protected readonly canRegister = computed(
        () => this.isActive() && canWriteSettlements(this.auth.role(), this.myRole()),
    );
    protected readonly actionContext = computed<ActionContext>(() => ({
        me: this.myId(),
        canWrite: this.canRegister(),
        manager: canManage(this.auth.role(), this.myRole()),
    }));

    constructor() {
        effect(() => {
            const groupId = this.groupId();
            const month = this.month();
            if (isUuid(groupId)) {
                untracked(() => {
                    this.state.load({ groupId, month });
                });
            }
        });
        effect(() => {
            const group = this.state.group.state().data;
            if (group === null || this.active.status() !== "ready" || this.activated === group.id) {
                return;
            }
            untracked(() => {
                this.activated = group.id;
                if (this.active.groups()?.some((item) => item.id === group.id) !== true) {
                    this.active.upsert(group);
                }
                this.activation.activate(group);
            });
        });
        effect((onCleanup) => {
            const group = this.state.group.state().data;
            if (group === null) {
                return;
            }
            this.setTitle(group.name);
            onCleanup(
                this.headerContext.connect({
                    title: group.name,
                    backLabel: GROUP_TEXTS.backToList,
                    backLink: "/grupo",
                }),
            );
        });
        // El enrutador repone el título de la ruta en cada navegación (mes, modales), después de emitir NavigationEnd.
        this.router.events
            .pipe(
                filter((event) => event instanceof NavigationEnd),
                takeUntilDestroyed(),
            )
            .subscribe(() => {
                const name = this.state.group.state().data?.name;
                if (name !== undefined && this.router.url.startsWith(`/grupo/${this.groupId()}`)) {
                    queueMicrotask(() => {
                        this.setTitle(name);
                    });
                }
            });
        const disconnect = inject(HeaderRefresh).connect({
            run: () => {
                this.state.refreshAll();
            },
            busy: this.state.busy,
            label: computed(() =>
                this.state.busy() ? DASHBOARD_PANEL_TEXTS.refreshing : DASHBOARD_PANEL_TEXTS.refresh,
            ),
        });
        inject(DestroyRef).onDestroy(disconnect);
        this.active.load();
        onModalOutcome(["expense-saved"], () => {
            this.state.refresh("expenses", "budgets", "nets", "plan", "direct", "debts", "lists", "activity");
        });
        onModalOutcome(["settlement-saved"], () => {
            this.state.refresh("nets", "plan", "direct", "activity");
        });
        onModalOutcome(["household-debt-saved"], () => {
            this.state.refresh("debts", "nets", "plan", "direct", "activity");
        });
        onModalOutcome(["loan-saved"], () => {
            this.state.refresh("loans", "activity");
        });
        onModalOutcome(["budget-saved"], () => {
            this.state.refresh("budgets");
        });
    }

    protected pickMonth(event: Event): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { mes: (event.target as HTMLSelectElement).value },
            queryParamsHandling: "merge",
            replaceUrl: true,
        });
    }

    private setTitle(household: string): void {
        this.title.setTitle(DASHBOARD_PANEL_TEXTS.documentTitle(household));
    }
}
