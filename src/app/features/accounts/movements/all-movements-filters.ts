import type { paths } from "@app/core/api";
import { addCivilDays, civilStartIso } from "@app/shared";
import {
    countHiddenFilters,
    hasActiveFilters,
    PAGE_SIZE,
    parseFilters,
    serializeFilters,
    type MovementFilters,
    type ParamSource,
} from "./movement-filters";

export type GlobalQuery = NonNullable<paths["/movimientos"]["get"]["parameters"]["query"]>;

export interface GlobalFilters extends MovementFilters {
    accounts: readonly string[];
    q: string;
}

export const MAX_ACCOUNT_IDS = 20;
export const SEARCH_MAX = 100;
// El backend rechaza `(page - 1) * limit > 20000`; esta es la última página que sí acepta con 20 por página.
export const MAX_OFFSET = 20_000;
export const MAX_PAGE = Math.floor(MAX_OFFSET / PAGE_SIZE) + 1;

export const EMPTY_GLOBAL_FILTERS: GlobalFilters = {
    type: "",
    category: "",
    from: "",
    to: "",
    page: 1,
    accounts: [],
    q: "",
};

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// eslint-disable-next-line no-control-regex -- el backend rechaza estos caracteres; se detectan para no enviarlos
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function cleanSearch(value: string | null | undefined): string {
    const trimmed = (value ?? "").trim();
    if (CONTROL.test(trimmed)) {
        return "";
    }
    return trimmed.slice(0, SEARCH_MAX).trim();
}

// Todas las cuentas marcadas equivale a no filtrar por cuenta.
export function normalizeSelection(ids: readonly string[], accountCount: number | null): readonly string[] {
    const unique = [...new Set(ids)].slice(0, MAX_ACCOUNT_IDS);
    return accountCount !== null && unique.length >= accountCount ? [] : unique;
}

export function parseGlobalFilters(params: ParamSource, validIds: ReadonlySet<string> | null): GlobalFilters {
    const base = parseFilters(params);
    const listed = (params.get("cuentas") ?? "").split(",").filter((id) => ID.test(id));
    const known = validIds === null ? listed : listed.filter((id) => validIds.has(id));
    return {
        ...base,
        accounts: normalizeSelection(known, validIds?.size ?? null),
        q: cleanSearch(params.get("q")),
    };
}

export function serializeGlobalFilters(filters: GlobalFilters): Record<string, string | null> {
    return {
        ...serializeFilters(filters),
        cuentas: filters.accounts.length > 0 ? filters.accounts.join(",") : null,
        q: filters.q !== "" ? filters.q : null,
    };
}

export function hasActiveGlobalFilters(filters: GlobalFilters): boolean {
    return hasActiveFilters(filters) || filters.accounts.length > 0 || filters.q !== "";
}

export function countHiddenGlobalFilters(filters: GlobalFilters): number {
    return countHiddenFilters(filters) + (filters.accounts.length > 0 ? 1 : 0);
}

export function toGlobalQuery(
    filters: GlobalFilters,
    timeZone: string | undefined,
    accountCount: number | null = null,
): GlobalQuery {
    const query: GlobalQuery = { page: filters.page, limit: PAGE_SIZE, includeTotals: "true" };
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
    const accounts = normalizeSelection(filters.accounts, accountCount);
    if (accounts.length > 0) {
        query.accountIds = accounts.join(",");
    }
    const q = cleanSearch(filters.q);
    if (q !== "") {
        query.q = q;
    }
    return query;
}

// Dos consultas con la misma clave solo difieren en la página.
export function globalKey(filters: GlobalFilters): string {
    return JSON.stringify(serializeGlobalFilters({ ...filters, page: 1 }));
}

export function lastReachablePage(totalPages: number): number {
    return Math.max(1, Math.min(totalPages, MAX_PAGE));
}
