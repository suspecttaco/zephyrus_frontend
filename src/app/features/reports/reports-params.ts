import { isMonth } from "@app/shared";
import { clampMonth, currentMonth, PERIOD_KEYS, type PeriodKey } from "./reports-time";

export interface ParamSource {
    get(name: string): string | null;
}

export type BudgetView = "month" | "all";

export interface BudgetListParams {
    view: BudgetView;
    month: string;
    page: number;
}

export type ReportView = "mensual" | "balance" | "distribucion" | "analitica";

// La primera de cada lista es la vista por defecto y no se escribe en la dirección.
export const MY_REPORT_VIEWS = ["mensual", "balance", "distribucion"] as const satisfies readonly ReportView[];
export const HOUSEHOLD_REPORT_VIEWS = ["balance", "distribucion", "analitica"] as const satisfies readonly ReportView[];

export type MyReportView = (typeof MY_REPORT_VIEWS)[number];
export type HouseholdReportView = (typeof HOUSEHOLD_REPORT_VIEWS)[number];
export type ReportViews<V extends ReportView> = readonly [V, ...V[]];

export interface ReportParams<V extends ReportView = ReportView> {
    view: V;
    period: PeriodKey;
    month: string;
}

const PAGE = /^[1-9]\d{0,3}$/;

function pageOf(source: ParamSource): number {
    const page = source.get("pagina");
    return page !== null && PAGE.test(page) ? Number(page) : 1;
}

function monthOf(source: ParamSource, now: Date): string {
    const month = source.get("mes");
    return isMonth(month) ? clampMonth(month, now) : currentMonth(now);
}

export function parseBudgetListParams(source: ParamSource, now: Date): BudgetListParams {
    if (source.get("mes") === "todos") {
        return { view: "all", month: currentMonth(now), page: pageOf(source) };
    }
    return { view: "month", month: monthOf(source, now), page: 1 };
}

export function serializeBudgetListParams(params: BudgetListParams, now: Date): Record<string, string | null> {
    if (params.view === "all") {
        return { mes: "todos", pagina: params.page > 1 ? String(params.page) : null };
    }
    return { mes: params.month === currentMonth(now) ? null : params.month, pagina: null };
}

export function parseReportParams<V extends ReportView>(
    source: ParamSource,
    now: Date,
    views: ReportViews<V>,
): ReportParams<V> {
    const view = source.get("vista");
    const period = source.get("periodo");
    const resolved = PERIOD_KEYS.find((key) => key === period && key !== "mes") ?? "mes";
    return {
        view: views.find((value) => value === view) ?? views[0],
        period: resolved,
        month: resolved === "mes" ? monthOf(source, now) : currentMonth(now),
    };
}

export function serializeReportParams<V extends ReportView>(
    params: ReportParams<V>,
    now: Date,
    views: ReportViews<V>,
): Record<string, string | null> {
    return {
        vista: params.view === views[0] ? null : params.view,
        periodo: params.period === "mes" ? null : params.period,
        mes: params.period === "mes" && params.month !== currentMonth(now) ? params.month : null,
    };
}

export function parseCategoriaParam(source: ParamSource): string | null {
    const value = source.get("categoria");
    return value !== null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
        ? value
        : null;
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}

export function needsNormalizing(source: ParamSource, serialized: Record<string, string | null>): boolean {
    return Object.entries(serialized).some(([name, value]) => source.get(name) !== value);
}
