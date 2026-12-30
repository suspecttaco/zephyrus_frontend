import type { paths } from "@app/core/api";
import { isCategoryKey } from "@app/core/categories/category-model";
import { addCivilDays, civilStartIso, isCivilDate } from "@app/shared";
import { typeFromUrl, typeToUrl, type MovementCategory, type MovementType, type MovementPage } from "./movement-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

export const PAGE_SIZE = 20;

export interface MovementFilters {
    type: MovementType | "";
    category: MovementCategory;
    from: string;
    to: string;
    page: number;
}

export interface ParamSource {
    get(name: string): string | null;
}

export type ListQuery = NonNullable<paths["/cuentas/{accountId}/movimientos"]["get"]["parameters"]["query"]>;

export const EMPTY_FILTERS: MovementFilters = { type: "", category: "", from: "", to: "", page: 1 };

function civilOrEmpty(value: string | null): string {
    return value !== null && isCivilDate(value) ? value : "";
}

function categoryOrEmpty(value: string | null): string {
    return value !== null && isCategoryKey(value) ? value : "";
}

function pageOrOne(value: string | null): number {
    return value !== null && /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 1;
}

export function parseFilters(params: ParamSource): MovementFilters {
    const type = typeFromUrl(params.get("tipo")) ?? "";
    return {
        type,
        category: type === "TRANSFER" ? "" : categoryOrEmpty(params.get("categoria")),
        from: civilOrEmpty(params.get("desde")),
        to: civilOrEmpty(params.get("hasta")),
        page: pageOrOne(params.get("pagina")),
    };
}

export function serializeFilters(filters: MovementFilters): Record<string, string | null> {
    return {
        tipo: filters.type ? typeToUrl(filters.type) : null,
        categoria: filters.category || null,
        desde: filters.from || null,
        hasta: filters.to || null,
        pagina: filters.page > 1 ? String(filters.page) : null,
    };
}

export function hasActiveFilters(filters: MovementFilters): boolean {
    return filters.type !== "" || filters.category !== "" || filters.from !== "" || filters.to !== "";
}

export function countHiddenFilters(filters: MovementFilters): number {
    return [filters.category, filters.from, filters.to].filter((value) => value !== "").length;
}

export function rangeError(filters: MovementFilters): string | null {
    return filters.from !== "" && filters.to !== "" && filters.from > filters.to ? MOVEMENT_TEXTS.rangeInvalid : null;
}

export function toApiQuery(filters: MovementFilters, timeZone: string | undefined): ListQuery {
    const query: ListQuery = { page: filters.page, limit: PAGE_SIZE };
    if (filters.type) {
        query.type = filters.type;
    }
    if (filters.category) {
        query.category = filters.category;
    }
    if (filters.from) {
        query.from = civilStartIso(filters.from, timeZone);
    }
    if (filters.to) {
        query.to = civilStartIso(addCivilDays(filters.to, 1), timeZone);
    }
    return query;
}

export function clampPage(filters: MovementFilters, page: Pick<MovementPage, "totalPages">): number {
    return Math.min(filters.page, Math.max(page.totalPages, 1));
}
