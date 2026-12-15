import { isUuid } from "@app/core/groups";

export const ALL_PERIODS = "todos";

const MONTH_NAMES = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
] as const;

export interface ExpensesParams {
    month: string;
    categoryId: string | null;
    page: number;
}

export interface ParamSource {
    get(name: string): string | null;
}

const MONTH = /^(20\d{2})-(0[1-9]|1[0-2])$/;
const PAGE = /^[1-9]\d{0,3}$/;

export function isMonth(value: string): boolean {
    return MONTH.test(value);
}

export function monthOf(civilDay: string): string {
    return civilDay.slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
    const match = MONTH.exec(month);
    if (!match) {
        return month;
    }
    const index = Number(match[1]) * 12 + (Number(match[2]) - 1) + delta;
    const year = Math.floor(index / 12);
    return `${String(year)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
    const match = MONTH.exec(month);
    return match ? `${MONTH_NAMES[Number(match[2]) - 1]} de ${match[1]}` : month;
}

export function parseExpensesParams(
    params: ParamSource,
    currentMonth: string,
    knownCategories: readonly string[] | null = null,
): ExpensesParams {
    const month = params.get("mes");
    const category = params.get("categoria");
    const page = params.get("pagina");
    return {
        month: month === ALL_PERIODS || (month !== null && isMonth(month)) ? month : currentMonth,
        categoryId:
            category !== null && isUuid(category) && (knownCategories === null || knownCategories.includes(category))
                ? category
                : null,
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeExpensesParams(params: ExpensesParams, currentMonth: string): Record<string, string | null> {
    return {
        mes: params.month === currentMonth ? null : params.month,
        categoria: params.categoryId,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
