import { ORIGINS, type MyShareDirection, type MyShareOrigin } from "@app/core/balances";
import { isUuid } from "@app/core/groups";

export interface MyShareParams {
    origin: MyShareOrigin | null;
    direction: MyShareDirection | null;
    counterpartyId: string | null;
    page: number;
}

export interface ParamSource {
    get(name: string): string | null;
}

const PAGE = /^[1-9]\d{0,3}$/;
const DIRECTIONS: readonly MyShareDirection[] = ["owed_to_me", "i_owe"];

export const NO_FILTERS: MyShareParams = { origin: null, direction: null, counterpartyId: null, page: 1 };

export function parseMyShareParams(params: ParamSource): MyShareParams {
    const origin = params.get("origen");
    const direction = params.get("direccion");
    const person = params.get("persona");
    const page = params.get("pagina");
    return {
        origin: ORIGINS.find((item) => item === origin) ?? null,
        direction: DIRECTIONS.find((item) => item === direction) ?? null,
        counterpartyId: person !== null && isUuid(person) ? person.toLowerCase() : null,
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeMyShareParams(params: MyShareParams): Record<string, string | null> {
    return {
        origen: params.origin,
        direccion: params.direction,
        persona: params.counterpartyId,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function hasFilters(params: MyShareParams): boolean {
    return params.origin !== null || params.direction !== null || params.counterpartyId !== null;
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
