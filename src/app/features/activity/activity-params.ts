import type { ParamMap } from "@angular/router";

export type ActivityType = "todos" | "gastos" | "liquidaciones" | "deudas" | "listas" | "prestamos" | "inversiones";
export type ActivityPeriod = "todo" | "7d" | "30d";

export interface ActivityParams {
    type: ActivityType;
    period: ActivityPeriod;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const AGGREGATE_BY_TYPE = {
    todos: null,
    gastos: "expense",
    liquidaciones: "settlement",
    deudas: "household_debt",
    listas: "shopping_list",
    prestamos: "loan",
    inversiones: "investment",
} as const satisfies Record<ActivityType, string | null>;

export const PERIOD_DAYS = { todo: null, "7d": 7, "30d": 30 } as const satisfies Record<ActivityPeriod, number | null>;

function isType(value: string | null): value is ActivityType {
    return value !== null && Object.hasOwn(AGGREGATE_BY_TYPE, value);
}

function isPeriod(value: string | null): value is ActivityPeriod {
    return value !== null && Object.hasOwn(PERIOD_DAYS, value);
}

export function parseActivityParams(params: Pick<ParamMap, "get">): ActivityParams {
    const type = params.get("tipo");
    const period = params.get("periodo");
    const page = params.get("pagina");
    return {
        type: isType(type) ? type : "todos",
        period: isPeriod(period) ? period : "todo",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeActivityParams(params: ActivityParams): Record<string, string | null> {
    return {
        tipo: params.type === "todos" ? null : params.type,
        periodo: params.period === "todo" ? null : params.period,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}

export function periodToFrom(period: ActivityPeriod, now: Date): string | undefined {
    const days = PERIOD_DAYS[period];
    return days === null ? undefined : new Date(now.getTime() - days * 86_400_000).toISOString();
}
