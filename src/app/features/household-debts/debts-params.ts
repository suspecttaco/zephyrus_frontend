import { isUuid } from "@app/core/groups";
import type { DebtRoleFilter, DebtStatus } from "@app/core/household-debts";

export type StateParam = "todas" | "activas" | "disputa" | "cobradas" | "anuladas";
export type ParticipationParam = "todas" | "debo" | "cobro";

export interface ParamSource {
    get(name: string): string | null;
}

export interface ListParams {
    state: StateParam;
    participation: ParticipationParam;
    page: number;
}

export interface FormParams {
    expenseId: string | null;
    debtorId: string | null;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const STATE_STATUS = {
    todas: null,
    activas: "ACTIVE",
    disputa: "DISPUTED",
    cobradas: "SETTLED",
    anuladas: "CANCELLED",
} satisfies Record<StateParam, DebtStatus | null>;

export const PARTICIPATION_ROLE = {
    todas: null,
    debo: "deudor",
    cobro: "acreedor",
} satisfies Record<ParticipationParam, DebtRoleFilter | null>;

function isState(value: string | null): value is StateParam {
    return value !== null && Object.hasOwn(STATE_STATUS, value);
}

function isParticipation(value: string | null): value is ParticipationParam {
    return value !== null && Object.hasOwn(PARTICIPATION_ROLE, value);
}

export function parseListParams(params: ParamSource): ListParams {
    const state = params.get("estado");
    const participation = params.get("participacion");
    const page = params.get("pagina");
    return {
        state: isState(state) ? state : "todas",
        participation: isParticipation(participation) ? participation : "todas",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeListParams(params: ListParams): Record<string, string | null> {
    return {
        estado: params.state === "todas" ? null : params.state,
        participacion: params.participation === "todas" ? null : params.participation,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function parseFormParams(params: ParamSource): FormParams {
    const expense = params.get("gasto");
    const debtor = params.get("deudor");
    return {
        expenseId: isUuid(expense) ? expense : null,
        debtorId: isUuid(debtor) ? debtor : null,
    };
}

export function parseHogar(params: ParamSource): string | null {
    const value = params.get("hogar");
    return isUuid(value) ? value : null;
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
