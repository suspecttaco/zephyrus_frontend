import { isUuid } from "@app/core/groups";
import { ORIGIN_PARAMS, type DebtStatus, type OriginParam } from "./people-model";
import { PEOPLE_LIMITS } from "./people-texts";

export interface ParamSource {
    get(name: string): string | null;
}

export type PeopleStateParam = "activas" | "archivadas";
export type DebtStateParam = "activas" | "cobradas" | "anuladas" | "todas";

export interface ListParams {
    state: PeopleStateParam;
    search: string;
    page: number;
}

export interface DebtListParams {
    state: DebtStateParam;
    personId: string | null;
    accountId: string | null;
    page: number;
}

export interface FormParams {
    personId: string | null;
    origin: OriginParam;
    movementId: string | null;
    accountId: string | null;
    purchaseId: string | null;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const DEBT_STATE_STATUS = {
    activas: "ACTIVE",
    cobradas: "SETTLED",
    anuladas: "CANCELLED",
    todas: null,
} satisfies Record<DebtStateParam, DebtStatus | null>;

function isDebtState(value: string | null): value is DebtStateParam {
    return value !== null && Object.hasOwn(DEBT_STATE_STATUS, value);
}

function isOrigin(value: string | null): value is OriginParam {
    return value !== null && (ORIGIN_PARAMS as readonly string[]).includes(value);
}

function pageOf(value: string | null): number {
    return value !== null && PAGE.test(value) ? Number(value) : 1;
}

export function cleanSearch(value: string | null): string {
    const trimmed = (value ?? "").trim();
    return trimmed.length >= 1 && trimmed.length <= PEOPLE_LIMITS.search ? trimmed : "";
}

export function parseListParams(params: ParamSource): ListParams {
    return {
        state: params.get("estado") === "archivadas" ? "archivadas" : "activas",
        search: cleanSearch(params.get("buscar")),
        page: pageOf(params.get("pagina")),
    };
}

export function serializeListParams(params: ListParams): Record<string, string | null> {
    return {
        estado: params.state === "archivadas" ? "archivadas" : null,
        buscar: params.search === "" ? null : params.search,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function parseDebtListParams(params: ParamSource): DebtListParams {
    const state = params.get("estado");
    const person = params.get("persona");
    const account = params.get("cuenta");
    return {
        state: isDebtState(state) ? state : "activas",
        personId: isUuid(person) ? person : null,
        accountId: isUuid(account) ? account : null,
        page: pageOf(params.get("pagina")),
    };
}

export function serializeDebtListParams(params: DebtListParams): Record<string, string | null> {
    return {
        estado: params.state === "activas" ? null : params.state,
        persona: params.personId,
        cuenta: params.accountId,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export interface ContactDebtParams {
    state: DebtStateParam;
    search: string;
    page: number;
}

export function parseContactDebtParams(params: ParamSource): ContactDebtParams {
    const state = params.get("estado");
    return {
        state: isDebtState(state) ? state : "todas",
        search: cleanSearch(params.get("buscar")),
        page: pageOf(params.get("pagina")),
    };
}

export function serializeContactDebtParams(params: ContactDebtParams): Record<string, string | null> {
    return {
        estado: params.state === "todas" ? null : params.state,
        buscar: params.search === "" ? null : params.search,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function parseFormParams(params: ParamSource): FormParams {
    const person = params.get("persona");
    const movement = params.get("movimiento");
    const account = params.get("cuenta");
    const purchase = params.get("compra");
    const hasMovement = isUuid(movement) && isUuid(account);
    const origin = params.get("origen");
    const fallback: OriginParam = hasMovement ? "movimiento" : isUuid(purchase) ? "compra" : "gasto";
    return {
        personId: isUuid(person) ? person : null,
        origin: isOrigin(origin) ? origin : fallback,
        movementId: hasMovement ? movement : null,
        accountId: hasMovement ? account : null,
        purchaseId: isUuid(purchase) ? purchase : null,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
