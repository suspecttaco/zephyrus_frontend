import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { AlertComponent, formatTime, TabsComponent } from "@app/shared";
import { MyBalanceComponent } from "./my-balance.component";
import { MyDistributionComponent } from "./my-distribution.component";
import { MyReportsState } from "./my-reports-state.service";
import { PeriodPickerComponent } from "./period-picker.component";
import { ReportMonthlyComponent } from "./report-monthly.component";
import { MY_REPORT_VIEWS, type MyReportView } from "./reports-params";
import { ReportsPageBase, reportTabs } from "./reports-page.base";
import { currentMonth, type PeriodQuery } from "./reports-time";
import { PAGE_HOST } from "./reports-ui";

@Component({
    selector: "zx-my-reports-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        MyBalanceComponent,
        MyDistributionComponent,
        PeriodPickerComponent,
        ReportMonthlyComponent,
        TabsComponent,
    ],
    host: { class: PAGE_HOST },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <section
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl"
            >
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h1 class="font-headline text-headline-lg text-balance text-on-surface">
                        {{ reports.frame.myReportsTitle }}
                    </h1>
                    <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="help">
                        {{ reports.frame.myReportsHelp }}
                    </p>
                </div>
                <div class="flex shrink-0 flex-wrap items-center gap-gutter-sm">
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
                </div>
            </section>

            <section [class]="periodCard()" [attr.aria-label]="params().view === 'balance' ? null : texts.periodRegion">
                @if (params().view !== "balance") {
                    <zx-period-picker
                        [period]="params().period"
                        [month]="params().month"
                        [now]="now()"
                        (periodChange)="changePeriod($event)"
                        (monthChange)="changeMonth($event)"
                    />
                }
                <div [class]="periodFooter()">
                    @if (params().view !== "balance") {
                        <span
                            class="font-label text-title-md capitalize text-on-surface"
                            data-testid="effective-period"
                            aria-live="polite"
                            >{{ texts.effectivePeriod(effectiveLabel()) }}</span
                        >
                    }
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
                    @case ("mensual") {
                        @if (params().period !== "mes") {
                            <zx-alert variant="info" icon="info" data-testid="monthly-window-note">{{
                                texts.monthlyWindow
                            }}</zx-alert>
                        }
                        <zx-report-monthly [state]="state.monthly.state()" (retry)="load('mensual')" />
                    }
                    @case ("balance") {
                        <zx-my-balance [state]="state.balance.state()" (retry)="load('balance')" />
                    }
                    @case ("distribucion") {
                        <zx-my-distribution [state]="state.distribution.state()" (retry)="load('distribucion')" />
                    }
                }
            </div>
        </div>
    `,
})
export class MyReportsPageComponent extends ReportsPageBase<MyReportView> {
    private readonly auth = inject(AuthService);

    protected readonly state = inject(MyReportsState);
    protected readonly views = MY_REPORT_VIEWS;
    protected readonly params = this.paramsOf(MY_REPORT_VIEWS);
    protected readonly tabOptions = reportTabs(MY_REPORT_VIEWS);

    // El balance son saldos actuales: sin selector, la tarjeta solo lleva la hora de la respuesta.
    protected readonly periodCard = computed(() => {
        if (this.params().view !== "balance") {
            return "flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg";
        }
        return this.updatedAt() === null ? "sr-only" : "flex justify-end";
    });
    protected readonly periodFooter = computed(() =>
        this.params().view === "balance"
            ? "flex justify-end"
            : "flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-sm sm:flex-row sm:items-center sm:justify-between",
    );

    // El reporte mensual solo admite un mes: con una ventana usa el mes en curso.
    private readonly monthlyQuery = computed<PeriodQuery>(() => {
        const { period, month } = this.params();
        return { mes: period === "mes" ? month : currentMonth(this.now()) };
    });
    protected readonly effectiveLabel = computed(() => {
        if (this.params().view === "mensual") {
            const data = this.state.monthly.state().data;
            return this.labelOf(data === null ? null : { from: data.from, to: data.to });
        }
        return this.labelOf(this.state.distribution.state().data?.period ?? null);
    });
    protected readonly updatedAt = computed(() => {
        const view = this.params().view;
        const asOf = view === "balance" ? this.state.balance.state().data?.asOf : undefined;
        const at = asOf ?? this.state.receivedAt(view);
        return at === null ? null : formatTime(at);
    });

    constructor() {
        super();
        effect(() => {
            const view = this.params().view;
            const query = this.queryOf(view);
            if (this.auth.user() === null) {
                return;
            }
            untracked(() => {
                this.state.load(view, query);
            });
        });
        this.keepUrlNormalized();
    }

    // El periodo no entra en la consulta del balance y cambiarlo no la repite.
    private queryOf(view: MyReportView): PeriodQuery {
        if (view === "balance") {
            return {};
        }
        return view === "mensual" ? this.monthlyQuery() : this.periodQuery();
    }

    protected load(view: MyReportView): void {
        this.state.load(view, this.queryOf(view));
    }
}
