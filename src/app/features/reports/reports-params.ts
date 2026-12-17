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

export const REPORT_VIEWS: readonly ReportView[] = ["mensual", "balance", "distribucion", "analitica"];

export interface ReportParams {
    view: ReportView;
    period: PeriodKey;
    month: string;
}

export interface CategoryParams {
    q: string;
    page: number;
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

export function parseReportParams(source: ParamSource, now: Date): ReportParams {
    const view = source.get("vista");
    const period = source.get("periodo");
    const resolved = PERIOD_KEYS.find((key) => key === period && key !== "mes") ?? "mes";
    return {
        view: REPORT_VIEWS.find((value) => value === view) ?? "mensual",
        period: resolved,
        month: resolved === "mes" ? monthOf(source, now) : currentMonth(now),
    };
}

export function serializeReportParams(params: ReportParams, now: Date): Record<string, string | null> {
    return {
        vista: params.view === "mensual" ? null : params.view,
        periodo: params.period === "mes" ? null : params.period,
        mes: params.period === "mes" && params.month !== currentMonth(now) ? params.month : null,
    };
}

export function parseCategoryParams(source: ParamSource): CategoryParams {
    return { q: (source.get("q") ?? "").trim(), page: pageOf(source) };
}

export function serializeCategoryParams(params: CategoryParams): Record<string, string | null> {
    return { q: params.q === "" ? null : params.q, pagina: params.page > 1 ? String(params.page) : null };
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
