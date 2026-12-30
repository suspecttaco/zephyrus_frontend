import { isCivilDate } from "@app/shared";
import { isCategoryKey } from "@app/core/categories/category-model";
import {
    FREQUENCIES,
    isAllowedMonth,
    STATUS_FILTERS,
    type Frequency,
    type PaymentCategory,
    type StatusFilter,
} from "./recurring-model";

export type RecurringView = "pagos" | "calendario";
export type SortKey = "nombre" | "monto" | "recientes";
export type ConfirmOrigin = "inicio" | "pagos" | "calendario" | "detalle";

export const SORT_KEYS: readonly SortKey[] = ["nombre", "monto", "recientes"];
const ORIGINS: readonly ConfirmOrigin[] = ["inicio", "pagos", "calendario", "detalle"];

export interface RecurringParams {
    view: RecurringView;
    month: string;
    status: StatusFilter;
    page: number;
    frequency: Frequency | "";
    accountId: string;
    category: PaymentCategory;
    sort: SortKey;
}

export interface ParamSource {
    get(name: string): string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = /^[1-9]\d{0,3}$/;

function categoryOrEmpty(value: string | null): string {
    return value !== null && isCategoryKey(value) ? value : "";
}

export function isPaymentId(value: string | null): value is string {
    return value !== null && UUID.test(value);
}

export function parseRecurringParams(params: ParamSource, today: string): RecurringParams {
    const month = params.get("mes");
    const page = params.get("pagina");
    const account = params.get("cuenta");
    return {
        view: params.get("vista") === "calendario" ? "calendario" : "pagos",
        month: month !== null && isAllowedMonth(month, today) && month !== today.slice(0, 7) ? month : "",
        status: STATUS_FILTERS.find((value) => value === params.get("estado")) ?? "todos",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
        frequency: FREQUENCIES.find((value) => value === params.get("frecuencia")) ?? "",
        accountId: account !== null && UUID.test(account) ? account : "",
        category: categoryOrEmpty(params.get("categoria")),
        sort: SORT_KEYS.find((value) => value === params.get("orden")) ?? "nombre",
    };
}

export function serializeRecurringParams(params: RecurringParams): Record<string, string | null> {
    return {
        vista: params.view === "pagos" ? null : params.view,
        mes: params.month === "" ? null : params.month,
        estado: params.status === "todos" ? null : params.status,
        pagina: params.page > 1 ? String(params.page) : null,
        frecuencia: params.frequency === "" ? null : params.frequency,
        cuenta: params.accountId === "" ? null : params.accountId,
        categoria: params.category === "" ? null : params.category,
        orden: params.sort === "nombre" ? null : params.sort,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}

export interface ConfirmParams {
    occurrence: string;
    origin: ConfirmOrigin | null;
}

export function parseConfirmParams(params: ParamSource): ConfirmParams {
    const occurrence = params.get("ocurrencia");
    return {
        occurrence: occurrence !== null && isCivilDate(occurrence) ? occurrence : "",
        origin: ORIGINS.find((value) => value === params.get("origen")) ?? null,
    };
}

export interface ConfirmReturn {
    path: readonly string[];
    queryParams: Readonly<Record<string, string>>;
}

export function confirmReturn(origin: ConfirmOrigin | null, paymentId: string, occurrenceDate: string): ConfirmReturn {
    if (origin === "inicio") {
        return { path: ["/"], queryParams: {} };
    }
    if (origin === "pagos") {
        return { path: ["/pagos-recurrentes"], queryParams: {} };
    }
    if (origin === "calendario" && occurrenceDate !== "") {
        return {
            path: ["/pagos-recurrentes"],
            queryParams: { vista: "calendario", mes: occurrenceDate.slice(0, 7) },
        };
    }
    return { path: ["/pagos-recurrentes", paymentId], queryParams: {} };
}
