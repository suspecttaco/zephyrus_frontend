import { isCivilDate } from "@app/shared";
import { STATUS_FILTERS, type StatusFilter } from "../installments/installment-filters";

export type CycleView = "ciclo" | "plazos" | "pagos";

const VIEWS: readonly CycleView[] = ["ciclo", "plazos", "pagos"];

export interface CycleParams {
    view: CycleView;
    cutOff: string;
    page: number;
    status: StatusFilter;
}

export interface ParamSource {
    get(name: string): string | null;
}

const PAGE = /^[1-9]\d{0,3}$/;

export function parseCycleParams(params: ParamSource): CycleParams {
    const cutOff = params.get("corte");
    const page = params.get("pagina");
    const status = params.get("estado");
    return {
        view: VIEWS.find((value) => value === params.get("vista")) ?? "ciclo",
        cutOff: cutOff !== null && isCivilDate(cutOff) ? cutOff : "",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
        status: STATUS_FILTERS.find((value) => value === status) ?? "activas",
    };
}

export function serializeCycleParams(params: CycleParams): Record<string, string | null> {
    return {
        vista: params.view === "ciclo" ? null : params.view,
        corte: params.cutOff === "" ? null : params.cutOff,
        pagina: params.page > 1 ? String(params.page) : null,
        estado: params.status === "activas" ? null : params.status,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
