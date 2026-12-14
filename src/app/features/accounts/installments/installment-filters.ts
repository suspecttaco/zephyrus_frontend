import type { paths } from "@app/core/api";

export const PAGE_SIZE = 20;

export type StatusFilter = "activas" | "terminadas" | "todas";

export const STATUS_FILTERS: readonly StatusFilter[] = ["activas", "terminadas", "todas"];

export interface ListParams {
    accountId: string;
    status: StatusFilter;
    page: number;
}

export interface ParamSource {
    get(name: string): string | null;
}

export type InstallmentListQuery = paths["/compras-plazos"]["get"]["parameters"]["query"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseListParams(params: ParamSource): ListParams {
    const account = params.get("cuenta");
    const status = params.get("estado");
    const page = params.get("pagina");
    return {
        accountId: account !== null && UUID.test(account) ? account : "",
        status: STATUS_FILTERS.find((value) => value === status) ?? "activas",
        page: page !== null && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1,
    };
}

export function serializeListParams(params: ListParams): Record<string, string | null> {
    return {
        cuenta: params.accountId || null,
        estado: params.status === "activas" ? null : params.status,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function toListQuery(params: ListParams, accountId: string): InstallmentListQuery {
    const query: InstallmentListQuery = { cuenta: accountId, page: params.page, limit: PAGE_SIZE };
    if (params.status !== "todas") {
        query.activa = params.status === "activas" ? "true" : "false";
    }
    return query;
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
