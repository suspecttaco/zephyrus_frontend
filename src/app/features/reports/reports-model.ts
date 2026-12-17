import type { components } from "@app/core/api";
import { addCivilDays, civilStartIso, isCivilDate, parseMoney, todayCivil } from "@app/shared";
import { REPORTS_TEXTS } from "./reports-texts";
import {
    BUSINESS_TIME_ZONE,
    civilDaysBetween,
    lastDayOfMonth,
    MAX_BUDGET_DAYS,
    civilOf,
    shiftMonth,
    type PeriodQuery,
} from "./reports-time";

export type BudgetReport = components["schemas"]["BudgetReport"]["data"];
export type BudgetReportRow = BudgetReport["rows"][number];
export type Budget = components["schemas"]["Budget"];
export type BudgetPage = components["schemas"]["BudgetPage"];
export type CreateBudgetBody = components["schemas"]["CreateBudgetRequest"];
export type BalanceReport = components["schemas"]["BalanceReport"]["data"];
export type DistributionReport = components["schemas"]["DistributionReport"]["data"];
export type AnalyticsReport = components["schemas"]["AnalyticsReport"]["data"];
export type MonthlyReport = components["schemas"]["MonthlyReport"]["data"];
export type Category = components["schemas"]["Category"];
export type CategoryPage = components["schemas"]["CategoryPage"];
export type TrendDirection = AnalyticsReport["trend"]["direction"];

export type ProgressState = "normal" | "warning" | "exceeded";

export const WARNING_THRESHOLD = 80;

export const PROGRESS_META = {
    normal: { icon: "check_circle", label: "Dentro del presupuesto", variant: "normal" },
    warning: { icon: "warning", label: "Cerca del límite", variant: "warning" },
    exceeded: { icon: "error", label: "Excedido", variant: "exceeded" },
} as const satisfies Record<ProgressState, { icon: string; label: string; variant: ProgressState }>;

// `exceeded` lo decide el servidor; el único umbral propio es el 80 % del brief, que solo cambia el color.
export function progressState(row: Pick<BudgetReportRow, "usedPercent" | "exceeded">): ProgressState {
    if (row.exceeded) {
        return "exceeded";
    }
    return row.usedPercent >= WARNING_THRESHOLD ? "warning" : "normal";
}

export type BudgetPhase = "future" | "active" | "ended";

// `periodStart` se incluye y `periodEnd` se excluye, como en el servidor.
export function budgetPhase(budget: Pick<Budget, "periodStart" | "periodEnd">, now: Date): BudgetPhase {
    const instant = now.getTime();
    if (instant < new Date(budget.periodStart).getTime()) {
        return "future";
    }
    return instant >= new Date(budget.periodEnd).getTime() ? "ended" : "active";
}

export type BudgetMode = "month" | "range";

export interface BudgetDraft {
    categoryId: string;
    amount: string;
    mode: BudgetMode;
    month: string;
    from: string;
    to: string;
}

export interface BudgetErrors {
    category?: string;
    amount?: string;
    period?: string;
}

const FORM = REPORTS_TEXTS.form;

function firstAndLast(draft: BudgetDraft): { first: string; last: string } | null {
    if (draft.mode === "month") {
        return /^\d{4}-\d{2}$/.test(draft.month)
            ? { first: `${draft.month}-01`, last: lastDayOfMonth(draft.month) }
            : null;
    }
    return isCivilDate(draft.from) && isCivilDate(draft.to) ? { first: draft.from, last: draft.to } : null;
}

// Solo lo evidente y con el mismo cuerpo que el servidor rechazaría sin causa (G3); lo demás lo dice el servidor.
export function validateBudgetForm(draft: BudgetDraft): BudgetErrors {
    const errors: BudgetErrors = {};
    if (draft.categoryId === "") {
        errors.category = FORM.categoryRequired;
    }
    if (parseMoney(draft.amount) === null) {
        errors.amount = FORM.limitInvalid;
    }
    const bounds = firstAndLast(draft);
    if (bounds === null) {
        errors.period = FORM.dateRequired;
    } else if (bounds.last < bounds.first) {
        errors.period = FORM.toBeforeFrom;
    } else if (civilDaysBetween(bounds.first, bounds.last) + 1 > MAX_BUDGET_DAYS) {
        errors.period = FORM.tooLong;
    }
    return errors;
}

export function buildBudgetBody(draft: BudgetDraft, groupId: string): CreateBudgetBody | null {
    const bounds = firstAndLast(draft);
    const limit = parseMoney(draft.amount);
    if (Object.keys(validateBudgetForm(draft)).length > 0 || bounds === null || limit === null) {
        return null;
    }
    return {
        groupId,
        categoryId: draft.categoryId,
        limitAmountInCents: limit,
        periodStart: civilStartIso(bounds.first, BUSINESS_TIME_ZONE),
        periodEnd: civilStartIso(addCivilDays(bounds.last, 1), BUSINESS_TIME_ZONE),
    };
}

export function monthOfBudget(budget: Pick<Budget, "periodStart">): string {
    return todayCivil(new Date(budget.periodStart), BUSINESS_TIME_ZONE).slice(0, 7);
}

export type ExportFormat = "excel" | "csv" | "pdf";

export const EXPORT_EXTENSIONS = { excel: "xlsx", csv: "csv", pdf: "pdf" } as const satisfies Record<
    ExportFormat,
    string
>;

const FILE_NAME = /^reporte-ejecutivo-\d{8}-\d{8}\.(xlsx|csv|pdf)$/;

function compact(civil: string): string {
    return civil.replaceAll("-", "");
}

// Si la cabecera no se puede leer, el mismo patrón del servidor con las fechas pedidas (el último día es el incluido).
export function exportFileName(format: ExportFormat, query: PeriodQuery, civilOfIso: (iso: string) => string): string {
    let first: string;
    let last: string;
    if (query.mes !== undefined) {
        first = `${query.mes}-01`;
        last = lastDayOfMonth(query.mes);
    } else {
        first = civilOfIso(query.from ?? "");
        last = addCivilDays(civilOfIso(query.to ?? ""), -1);
    }
    return `reporte-ejecutivo-${compact(first)}-${compact(last)}.${EXPORT_EXTENSIONS[format]}`;
}

export function parseContentDisposition(header: string | null): string | null {
    if (header === null) {
        return null;
    }
    const match = /filename\*?=(?:"([^"]*)"|([^;]+))/i.exec(header);
    const name = (match?.[1] ?? match?.[2] ?? "").trim();
    return FILE_NAME.test(name) ? name : null;
}

export function netPhrase(netInCents: number): string {
    if (netInCents > 0) {
        return REPORTS_TEXTS.owes.owed;
    }
    return netInCents < 0 ? REPORTS_TEXTS.owes.owes : REPORTS_TEXTS.owes.even;
}

export const TREND_META = {
    up: { label: REPORTS_TEXTS.analytics.trendUp, icon: "trending_up" },
    down: { label: REPORTS_TEXTS.analytics.trendDown, icon: "trending_down" },
    flat: { label: REPORTS_TEXTS.analytics.trendFlat, icon: "trending_flat" },
    insufficient_data: { label: REPORTS_TEXTS.analytics.trendNone, icon: "hourglass_empty" },
} as const satisfies Record<TrendDirection, { label: string; icon: string }>;

export function trendLabel(trend: Pick<AnalyticsReport["trend"], "direction">): string {
    return TREND_META[trend.direction].label;
}

// Compara fechas civiles de la zona de negocio: un presupuesto largo se mide en todo su periodo, no solo en el mes pedido.
export function exceedsMonth(row: Pick<BudgetReportRow, "periodStart" | "periodEnd">, month: string): boolean {
    return civilOf(row.periodStart) < `${month}-01` || civilOf(row.periodEnd) > `${shiftMonth(month, 1)}-01`;
}

export function budgetPeriodRange(budget: Pick<Budget, "periodStart" | "periodEnd">): { first: string; last: string } {
    return { first: civilOf(budget.periodStart), last: addCivilDays(civilOf(budget.periodEnd), -1) };
}
