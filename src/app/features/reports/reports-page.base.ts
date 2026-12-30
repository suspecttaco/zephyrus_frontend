import { computed, Directive, effect, inject, untracked, type Signal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { NOW, type TabOption } from "@app/shared";
import { formatMonth, formatPeriod } from "./reports-format";
import {
    needsNormalizing,
    parseReportParams,
    serializeReportParams,
    type ReportParams,
    type ReportView,
    type ReportViews,
} from "./reports-params";
import { REPORTS_TEXTS } from "./reports-texts";
import { currentMonth, reportQuery, type PeriodQuery } from "./reports-time";
import { OUTLINE_PILL } from "./reports-ui";

export const TAB_PREFIX = "report-tab";

const VIEW_LABELS: Record<ReportView, string> = {
    mensual: REPORTS_TEXTS.reports.tabMonthly,
    balance: REPORTS_TEXTS.reports.tabBalance,
    distribucion: REPORTS_TEXTS.reports.tabDistribution,
    analitica: REPORTS_TEXTS.reports.tabAnalytics,
};

export function reportTabs(views: readonly ReportView[]): readonly TabOption[] {
    return views.map((value) => ({ value, label: VIEW_LABELS[value], controls: "report-panel" }));
}

// Lo que las dos páginas de reportes comparten: la vista y el periodo viven en la dirección.
@Directive()
export abstract class ReportsPageBase<V extends ReportView> {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly clock = inject(NOW);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected abstract readonly views: ReportViews<V>;
    protected abstract readonly params: Signal<ReportParams<V>>;

    protected readonly reports = REPORTS_TEXTS;
    protected readonly texts = REPORTS_TEXTS.reports;
    protected readonly outlineClasses = OUTLINE_PILL;
    protected readonly tabPrefix = TAB_PREFIX;

    protected readonly now = computed(() => {
        this.query();
        return this.clock();
    });

    // Siempre explícito: sin parámetros de periodo el servidor elegiría por su cuenta (6 meses en analítica y archivos).
    protected readonly periodQuery = computed<PeriodQuery>(() => {
        const { period, month } = this.params();
        return reportQuery({ period, month }, this.now());
    });

    protected paramsOf(views: ReportViews<V>): Signal<ReportParams<V>> {
        return computed(() => parseReportParams(this.query(), this.now(), views), {
            equal: (a, b) => a.view === b.view && a.period === b.period && a.month === b.month,
        });
    }

    protected keepUrlNormalized(): void {
        effect(() => {
            const raw = this.query();
            const params = this.params();
            if (needsNormalizing(raw, serializeReportParams(params, this.now(), this.views))) {
                untracked(() => {
                    void this.navigate(params, true);
                });
            }
        });
    }

    protected labelOf(range: { from: string; to: string } | null): string {
        if (range !== null) {
            return formatPeriod(range.from, range.to);
        }
        const query = this.periodQuery();
        return query.mes !== undefined ? formatMonth(query.mes) : formatPeriod(query.from ?? "", query.to ?? "");
    }

    protected changeView(value: string): void {
        const view = this.views.find((item) => item === value) ?? this.views[0];
        if (view === this.params().view) {
            return;
        }
        const inTabs = document.activeElement?.closest("[role=tablist]") != null;
        void this.navigate({ ...this.params(), view }).then(() => {
            if (inTabs) {
                setTimeout(() => document.getElementById(`${TAB_PREFIX}-${view}`)?.focus({ preventScroll: true }), 80);
            }
        });
    }

    protected changePeriod(period: ReportParams["period"]): void {
        // Pulsar «Mes» vuelve siempre al mes actual.
        const month = period === "mes" ? currentMonth(this.now()) : this.params().month;
        void this.navigate({ ...this.params(), period, month });
    }

    protected changeMonth(month: string): void {
        void this.navigate({ ...this.params(), period: "mes", month });
    }

    private navigate(params: ReportParams<V>, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeReportParams(params, this.now(), this.views),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
