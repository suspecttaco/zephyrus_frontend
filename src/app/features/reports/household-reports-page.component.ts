import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatTime,
    SkeletonComponent,
    TabsComponent,
} from "@app/shared";
import { BudgetsOpeningComponent } from "./budgets-opening.component";
import { ExportActionsComponent } from "./export-actions.component";
import { HouseholdReportsState } from "./household-reports-state.service";
import { PeriodPickerComponent } from "./period-picker.component";
import { ReportAnalyticsComponent } from "./report-analytics.component";
import { ReportBalanceComponent } from "./report-balance.component";
import { ReportDistributionComponent } from "./report-distribution.component";
import { roleStateOf } from "./reports-context";
import { HOUSEHOLD_REPORT_VIEWS, type HouseholdReportView } from "./reports-params";
import { ReportsPageBase, reportTabs } from "./reports-page.base";
import { PAGE_HOST } from "./reports-ui";

@Component({
    selector: "zx-household-reports-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BudgetsOpeningComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        ExportActionsComponent,
        PeriodPickerComponent,
        ReportAnalyticsComponent,
        ReportBalanceComponent,
        ReportDistributionComponent,
        RouterLink,
        SkeletonComponent,
        TabsComponent,
    ],
    host: { class: PAGE_HOST },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <zx-budgets-opening
                tab="reports"
                [title]="reports.frame.householdReportsTitle"
                [help]="reports.frame.householdReportsHelp"
                [tabsLabel]="reports.frame.tabsLabel"
            >
                @if (hasHouse()) {
                    <button
                        type="button"
                        [class]="outlineClasses"
                        data-testid="refresh"
                        [attr.aria-busy]="state.busy(params().view) ? 'true' : null"
                        (click)="state.refresh(params().view)"
                    >
                        <span
                            class="material-symbols-outlined text-[18px]"
                            [class.animate-spin]="state.busy(params().view)"
                            [class.motion-reduce:animate-none]="state.busy(params().view)"
                            aria-hidden="true"
                            >refresh</span
                        >
                        <span>{{ reports.refresh }}</span>
                    </button>
                }
            </zx-budgets-opening>

            @if (active.status() === "error") {
                <zx-error-state (retry)="active.refresh()" data-testid="households-error" />
            } @else if (active.status() !== "ready") {
                <zx-skeleton kind="card" [rows]="3" />
            } @else if (active.activeId() === null) {
                <zx-empty-state
                    icon="family_restroom"
                    [title]="reports.frame.noHouseTitle"
                    [message]="texts.noHouseReports"
                >
                    <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{ reports.frame.goToGroup }}</a>
                </zx-empty-state>
            } @else {
                @if (roleState() === "failed") {
                    <zx-error-state
                        [compact]="true"
                        [title]="reports.frame.rosterError"
                        [message]="reports.review"
                        (retry)="retryRoster()"
                        data-testid="roster-error"
                    />
                }
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    [attr.aria-label]="texts.periodRegion"
                >
                    <zx-period-picker
                        [period]="params().period"
                        [month]="params().month"
                        [now]="now()"
                        (periodChange)="changePeriod($event)"
                        (monthChange)="changeMonth($event)"
                    />
                    <div
                        class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                        <div class="flex min-w-0 flex-col gap-gutter-xs">
                            <span
                                class="font-label text-title-md capitalize text-on-surface"
                                data-testid="effective-period"
                                aria-live="polite"
                                >{{ texts.effectivePeriod(effectiveLabel()) }}</span
                            >
                            <zx-export-actions
                                [groupId]="active.activeId()"
                                [period]="periodQuery()"
                                [periodLabel]="effectiveLabel()"
                            />
                        </div>
                        <!-- Siempre presente: una región viva que aparece ya llena no se anuncia. -->
                        <span
                            class="shrink-0 font-label text-label-sm tabular-nums text-on-surface-variant"
                            [class.sr-only]="updatedAt() === null"
                            data-testid="updated-at"
                            aria-live="polite"
                        >
                            @if (updatedAt(); as time) {
                                {{ reports.updatedAt(time) }}
                            }
                        </span>
                    </div>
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
                        @case ("balance") {
                            <zx-report-balance [state]="state.balance.state()" (retry)="load('balance')" />
                        }
                        @case ("distribucion") {
                            <zx-report-distribution
                                [state]="state.distribution.state()"
                                (retry)="load('distribucion')"
                            />
                        }
                        @case ("analitica") {
                            <zx-report-analytics
                                [state]="state.analytics.state()"
                                [singleMonth]="params().period === 'mes'"
                                (retry)="load('analitica')"
                            />
                        }
                    }
                </div>
            }
        </div>
    `,
})
export class HouseholdReportsPageComponent extends ReportsPageBase<HouseholdReportView> {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    protected readonly active = inject(ActiveGroup);
    protected readonly state = inject(HouseholdReportsState);
    protected readonly views = HOUSEHOLD_REPORT_VIEWS;
    protected readonly params = this.paramsOf(HOUSEHOLD_REPORT_VIEWS);
    protected readonly tabOptions = reportTabs(HOUSEHOLD_REPORT_VIEWS);
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly hasHouse = computed(() => this.active.status() === "ready" && this.active.activeId() !== null);
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly effectiveLabel = computed(() => {
        const view = this.params().view;
        const data =
            view === "balance"
                ? this.state.balance.state().data
                : view === "distribucion"
                  ? this.state.distribution.state().data
                  : this.state.analytics.state().data;
        return this.labelOf(data?.period ?? null);
    });
    protected readonly updatedAt = computed(() => {
        const view = this.params().view;
        const asOf =
            view === "balance"
                ? this.state.balance.state().data?.asOf
                : view === "analitica"
                  ? this.state.analytics.state().data?.asOf
                  : undefined;
        const at = asOf ?? this.state.receivedAt(view);
        return at === null ? null : formatTime(at);
    });

    constructor() {
        super();
        effect(() => {
            const view = this.params().view;
            const query = this.periodQuery();
            const id = this.active.activeId();
            if (this.auth.user() === null || this.active.status() !== "ready" || id === null) {
                return;
            }
            untracked(() => {
                this.directory.requestRosters([id]);
                this.state.load(view, query);
            });
        });
        this.keepUrlNormalized();
    }

    protected retryRoster(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected load(view: HouseholdReportView): void {
        this.state.load(view, this.periodQuery());
    }
}
