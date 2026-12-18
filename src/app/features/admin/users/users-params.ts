import type { ParamMap } from "@angular/router";

export type UsersSort = "alta" | "nombre" | "correo";
export type SortDir = "asc" | "desc";

export interface UsersParams {
    sort: UsersSort;
    dir: SortDir;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const SORT_BY = { alta: "createdAt", nombre: "name", correo: "email" } as const satisfies Record<
    UsersSort,
    "createdAt" | "name" | "email"
>;

export function defaultDir(sort: UsersSort): SortDir {
    return sort === "alta" ? "desc" : "asc";
}

function isSort(value: string | null): value is UsersSort {
    return value !== null && Object.hasOwn(SORT_BY, value);
}

export function parseUsersParams(params: Pick<ParamMap, "get">): UsersParams {
    const rawSort = params.get("orden");
    const sort: UsersSort = isSort(rawSort) ? rawSort : "alta";
    const rawDir = params.get("dir");
    const page = params.get("pagina");
    return {
        sort,
        dir: rawDir === "asc" || rawDir === "desc" ? rawDir : defaultDir(sort),
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeUsersParams(params: UsersParams): Record<string, string | null> {
    return {
        orden: params.sort === "alta" ? null : params.sort,
        dir: params.dir === defaultDir(params.sort) ? null : params.dir,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
