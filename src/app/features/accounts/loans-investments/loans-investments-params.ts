import { isUuid } from "@app/core/groups";
import type { Loan } from "./loans-investments-model";

export type LoanStateParam = "activos" | "pagados" | "todos";
export type LoanParticipationParam = "todos" | "preste" | "me-prestaron";
export type DetailViewParam = "aportes" | "rendimientos";

export interface ParamSource {
    get(name: string): string | null;
}

export interface LoanListParams {
    state: LoanStateParam;
    participation: LoanParticipationParam;
    page: number;
}

export interface InvestmentListParams {
    page: number;
}

export interface InvestmentDetailParams {
    view: DetailViewParam;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const STATE_STATUS = {
    activos: "ACTIVE",
    pagados: "PAID",
    todos: null,
} satisfies Record<LoanStateParam, Loan["status"] | null>;

const PARTICIPATIONS: readonly LoanParticipationParam[] = ["todos", "preste", "me-prestaron"];
const VIEWS: readonly DetailViewParam[] = ["aportes", "rendimientos"];

function pageOf(source: ParamSource): number {
    const value = source.get("pagina");
    return value !== null && PAGE.test(value) ? Number(value) : 1;
}

export function parseLoanListParams(source: ParamSource): LoanListParams {
    const state = source.get("estado");
    const participation = source.get("participacion");
    return {
        state: state !== null && Object.hasOwn(STATE_STATUS, state) ? (state as LoanStateParam) : "activos",
        participation: PARTICIPATIONS.find((value) => value === participation) ?? "todos",
        page: pageOf(source),
    };
}

export function serializeLoanListParams(params: LoanListParams): Record<string, string | null> {
    return {
        estado: params.state === "activos" ? null : params.state,
        participacion: params.participation === "todos" ? null : params.participation,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function parseInvestmentListParams(source: ParamSource): InvestmentListParams {
    return { page: pageOf(source) };
}

export function serializeInvestmentListParams(params: InvestmentListParams): Record<string, string | null> {
    return { pagina: params.page > 1 ? String(params.page) : null };
}

export function parseInvestmentDetailParams(source: ParamSource): InvestmentDetailParams {
    const view = source.get("vista");
    return { view: VIEWS.find((value) => value === view) ?? "aportes", page: pageOf(source) };
}

export function serializeInvestmentDetailParams(params: InvestmentDetailParams): Record<string, string | null> {
    return {
        vista: params.view === "aportes" ? null : params.view,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function parseHogar(source: ParamSource): string | null {
    const value = source.get("hogar");
    return isUuid(value) ? value : null;
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}

// Un valor inválido o redundante en la URL (`?estado=zzz`, `?pagina=1`) se limpia al normalizar.
export function needsNormalizing(source: ParamSource, serialized: Record<string, string | null>): boolean {
    return Object.entries(serialized).some(([name, value]) => source.get(name) !== value);
}
