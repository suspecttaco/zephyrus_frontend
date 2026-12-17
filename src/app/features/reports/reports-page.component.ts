import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    formatTime,
    NOW,
    TabsComponent,
    type TabOption,
} from "@app/shared";
import { ExportActionsComponent } from "./export-actions.component";
import { PeriodPickerComponent } from "./period-picker.component";
import { ReportAnalyticsComponent } from "./report-analytics.component";
import { ReportBalanceComponent } from "./report-balance.component";
import { ReportDistributionComponent } from "./report-distribution.component";
import { ReportMonthlyComponent } from "./report-monthly.component";
import { formatMonth, formatPeriod } from "./reports-format";
import { ReportsFrameComponent } from "./reports-frame.component";
import {
    needsNormalizing,
    parseReportParams,
    serializeReportParams,
    REPORT_VIEWS,
    type ReportParams,
    type ReportView,
} from "./reports-params";
import { ReportsState } from "./reports-state.service";
import { REPORTS_TEXTS } from "./reports-texts";
import { currentMonth, reportQuery, type PeriodQuery } from "./reports-time";

const TAB_PREFIX = "report-tab";
const VIEW_LABELS: Record<ReportView, string> = {
    mensual: REPORTS_TEXTS.reports.tabMonthly,
    balance: REPORTS_TEXTS.reports.tabBalance,
    distribucion: REPORTS_TEXTS.reports.tabDistribution,
    analitica: REPORTS_TEXTS.reports.tabAnalytics,
};

@Component({
    selector: "zx-reports-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ExportActionsComponent,
        PeriodPickerComponent,
        ReportAnalyticsComponent,
        ReportBalanceComponent,
        ReportDistributionComponent,
        ReportMonthlyComponent,
        ReportsFrameComponent,
        RouterLink,
        TabsComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-reports-frame tab="reports" gate="optional" [busy]="state.busy(params().view)" (refresh)="refresh()">
            <ng-template>
                <div class="flex flex-col gap-gutter-md">
                    <section
                        class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                        [attr.aria-label]="texts.periodLabel"
                    >
                        <zx-period-picker
                            [period]="params().period"
                            [month]="params().month"
                            [now]="now()"
                            (periodChange)="changePeriod($event)"
                            (monthChange)="changeMonth($event)"
                        />
                        <div class="flex flex-wrap items-baseline justify-between gap-gutter-sm" aria-live="polite">
                            <p
                                class="m-0 font-title text-title-md capitalize text-on-surface"
                                data-testid="effective-period"
                            >
                                {{ texts.effectivePeriod(effectiveLabel()) }}
                            </p>
                            @if (updatedAt(); as time) {
                                <p class="m-0 text-body-md text-on-surface-variant" data-testid="updated-at">
                                    {{ reports.updatedAt(time) }}
                                </p>
                            }
                        </div>
                        <zx-export-actions
                            [groupId]="active.activeId()"
                            [period]="householdQuery()"
                            [periodLabel]="effectiveLabel()"
                        />
                    </section>

                    <zx-tabs
                        [idPrefix]="tabPrefix"
                        [label]="texts.tabsLabel"
                        [options]="tabOptions"
                        [value]="params().view"
                        (valueChange)="changeView($event)"
                    />
                    <div
                        role="tabpanel"
                        id="report-panel"
                        tabindex="-1"
                        [attr.aria-labelledby]="tabPrefix + '-' + params().view"
                    >
                        @switch (params().view) {
                            @case ("mensual") {
                                @if (params().period !== "mes") {
                                    <zx-alert variant="info" icon="info" data-testid="monthly-window-note">{{
                                        texts.monthlyWindow
                                    }}</zx-alert>
                                }
                                <zx-report-monthly
                                    [state]="state.monthly.state()"
                                    [withHousehold]="active.activeId() !== null"
                                    (retry)="load('mensual')"
                                />
                            }
                            @case ("balance") {
                                @if (active.activeId() === null) {
                                    <zx-empty-state
                                        icon="family_restroom"
                                        [title]="reports.frame.noHouseTitle"
                                        [message]="texts.noHouseReports"
                                    >
                                        <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{
                                            reports.frame.goToGroup
                                        }}</a>
                                    </zx-empty-state>
                                } @else {
                                    <zx-report-balance [state]="state.balance.state()" (retry)="load('balance')" />
                                }
                            }
                            @case ("distribucion") {
                                @if (active.activeId() === null) {
                                    <zx-empty-state
                                        icon="family_restroom"
                                        [title]="reports.frame.noHouseTitle"
                                        [message]="texts.noHouseReports"
                                    >
                                        <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{
                                            reports.frame.goToGroup
                                        }}</a>
                                    </zx-empty-state>
                                } @else {
                                    <zx-report-distribution
                                        [state]="state.distribution.state()"
                                        (retry)="load('distribucion')"
                                    />
                                }
                            }
                            @case ("analitica") {
                                @if (active.activeId() === null) {
                                    <zx-empty-state
                                        icon="family_restroom"
                                        [title]="reports.frame.noHouseTitle"
                                        [message]="texts.noHouseReports"
                                    >
                                        <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{
                                            reports.frame.goToGroup
                                        }}</a>
                                    </zx-empty-state>
                                } @else {
                                    <zx-report-analytics
                                        [state]="state.analytics.state()"
                                        [singleMonth]="params().period === 'mes'"
                                        (retry)="load('analitica')"
                                    />
                                }
                            }
                        }
                    </div>
                </div>
            </ng-template>
        </zx-reports-frame>
    `,
})
export class ReportsPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly clock = inject(NOW);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly active = inject(ActiveGroup);
    protected readonly state = inject(ReportsState);
    protected readonly reports = REPORTS_TEXTS;
    protected readonly texts = REPORTS_TEXTS.reports;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly tabPrefix = TAB_PREFIX;
    protected readonly tabOptions: readonly TabOption[] = REPORT_VIEWS.map((value) => ({
        value,
        label: VIEW_LABELS[value],
        controls: "report-panel",
    }));

    protected readonly now = computed(() => {
        this.query();
        return this.clock();
    });
    protected readonly params = computed(() => parseReportParams(this.query(), this.now()), {
        equal: (a, b) => a.view === b.view && a.period === b.period && a.month === b.month,
    });
    // Siempre explícito: sin parámetros de periodo el servidor elegiría por su cuenta (6 meses en analítica y archivos).
    protected readonly householdQuery = computed<PeriodQuery>(() => {
        const { period, month } = this.params();
        return reportQuery({ period, month }, this.now());
    });
    // El reporte mensual solo admite un mes: con una ventana usa el mes en curso.
    private readonly monthlyQuery = computed<PeriodQuery>(() => {
        const { period, month } = this.params();
        return { mes: period === "mes" ? month : currentMonth(this.now()) };
    });
    protected readonly effectiveLabel = computed(() => {
        const range = this.responsePeriod();
        if (range !== null) {
            return formatPeriod(range.from, range.to);
        }
        const query = this.householdQuery();
        return query.mes !== undefined ? formatMonth(query.mes) : formatPeriod(query.from ?? "", query.to ?? "");
    });
    protected readonly updatedAt = computed(() => {
        const view = this.params().view;
        const asOf = this.asOf();
        const at = asOf ?? this.state.receivedAt(view);
        return at === null ? null : formatTime(at);
    });

    constructor() {
        effect(() => {
            const view = this.params().view;
            const status = this.active.status();
            const id = this.active.activeId();
            const query = view === "mensual" ? this.monthlyQuery() : this.householdQuery();
            if (this.auth.user() === null || status === "idle" || status === "loading") {
                return;
            }
            if (view !== "mensual" && id === null) {
                return;
            }
            untracked(() => {
                if (id !== null) {
                    this.directory.requestRosters([id]);
                }
                this.state.load(view, query);
            });
        });
        effect(() => {
            const raw = this.query();
            const params = this.params();
            if (needsNormalizing(raw, serializeReportParams(params, this.now()))) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
    }

    private responsePeriod(): { from: string; to: string } | null {
        switch (this.params().view) {
            case "mensual": {
                const data = this.state.monthly.state().data;
                return data === null ? null : { from: data.from, to: data.to };
            }
            case "balance":
                return this.state.balance.state().data?.period ?? null;
            case "distribucion":
                return this.state.distribution.state().data?.period ?? null;
            case "analitica":
                return this.state.analytics.state().data?.period ?? null;
        }
    }

    private asOf(): string | null {
        const view = this.params().view;
        if (view === "balance") {
            return this.state.balance.state().data?.asOf ?? null;
        }
        return view === "analitica" ? (this.state.analytics.state().data?.asOf ?? null) : null;
    }

    protected load(view: ReportView): void {
        this.state.load(view, view === "mensual" ? this.monthlyQuery() : this.householdQuery());
    }

    protected refresh(): void {
        this.state.refresh(this.params().view);
    }

    protected changeView(value: string): void {
        const view = REPORT_VIEWS.find((item) => item === value) ?? "mensual";
        if (view === this.params().view) {
            return;
        }
        const inTabs = document.activeElement?.closest("[role='tablist']") != null;
        void this.navigate({ ...this.params(), view }).then(() => {
            if (inTabs) {
                setTimeout(() => document.getElementById(`${TAB_PREFIX}-${view}`)?.focus({ preventScroll: true }), 80);
            }
        });
    }

    protected changePeriod(period: ReportParams["period"]): void {
        void this.navigate({ ...this.params(), period });
    }

    protected changeMonth(month: string): void {
        void this.navigate({ ...this.params(), period: "mes", month });
    }

    private navigate(params: ReportParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeReportParams(params, this.now()),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
