import { isCivilDate } from "@app/shared";
import { STATUS_FILTERS, type StatusFilter } from "../installments/installment-filters";

export type CycleView = "ciclo" | "plazos" | "pagos";

const VIEWS: readonly CycleView[] = ["ciclo", "plazos", "pagos"];
export type PaymentOrigin = "inicio" | "cuenta";

export interface CycleParams {
    view: CycleView;
    cutOff: string;
    page: number;
    status: StatusFilter;
}

export interface ParamSource {
    get(name: string): string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = /^[1-9]\d{0,3}$/;

export function isCardId(value: string | null): value is string {
    return value !== null && UUID.test(value);
}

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

export function parseOrigin(params: ParamSource): PaymentOrigin | null {
    const origin = params.get("origen");
    return origin === "inicio" || origin === "cuenta" ? origin : null;
}

export function originParams(origin: PaymentOrigin): Record<string, string> {
    return { origen: origin };
}

export interface PaymentReturn {
    path: readonly string[];
    queryParams: Readonly<Record<string, string>>;
}

export function paymentReturn(origin: PaymentOrigin | null, cardId: string): PaymentReturn {
    if (origin === "inicio") {
        return { path: ["/"], queryParams: {} };
    }
    if (origin === "cuenta") {
        return { path: ["/cuentas", cardId], queryParams: {} };
    }
    return { path: ["/cuentas", cardId], queryParams: { vista: "pagos" } };
}
