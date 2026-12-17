import type { ShoppingListStatus } from "./shopping-model";

export interface ParamSource {
    get(name: string): string | null;
}

export type ItemView = "todos" | "pendientes" | "comprados";

export interface ListParams {
    status: ShoppingListStatus | null;
    page: number;
}

export interface ItemParams {
    view: ItemView;
    page: number;
}

const STATUSES: readonly ShoppingListStatus[] = ["OPEN", "PURCHASED", "CANCELLED"];
const VIEWS: readonly ItemView[] = ["pendientes", "comprados"];
const PAGE = /^[1-9]\d{0,3}$/;

function pageOf(source: ParamSource): number {
    const page = source.get("pagina");
    return page !== null && PAGE.test(page) ? Number(page) : 1;
}

export function parseListParams(source: ParamSource): ListParams {
    const status = source.get("estado");
    return { status: STATUSES.find((value) => value === status) ?? null, page: pageOf(source) };
}

export function serializeListParams(params: ListParams): Record<string, string | null> {
    return { estado: params.status, pagina: params.page > 1 ? String(params.page) : null };
}

export function parseItemParams(source: ParamSource): ItemParams {
    const view = source.get("ver");
    return { view: VIEWS.find((value) => value === view) ?? "todos", page: pageOf(source) };
}

export function serializeItemParams(params: ItemParams): Record<string, string | null> {
    return { ver: params.view === "todos" ? null : params.view, pagina: params.page > 1 ? String(params.page) : null };
}

export function compradoOf(view: ItemView): boolean | undefined {
    return view === "todos" ? undefined : view === "comprados";
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}

export function needsNormalizing(source: ParamSource, serialized: Record<string, string | null>): boolean {
    return Object.entries(serialized).some(([name, value]) => source.get(name) !== value);
}
