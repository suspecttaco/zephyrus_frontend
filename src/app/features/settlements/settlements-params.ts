import { isUuid } from "@app/core/groups";
import { modalLink } from "@app/shared";

export type ListView = "pendientes" | "cerradas";
export type Participation = "todas" | "pago" | "cobro";
export type SettleMode = "saldar" | "liquidacion";

export interface ParamSource {
    get(name: string): string | null;
}

export interface ListParams {
    view: ListView;
    participation: Participation;
    page: number;
}

export interface FormParams {
    from: string;
    to: string;
    amountInCents: number | null;
    mode: SettleMode;
}

const PAGE = /^[1-9]\d{0,3}$/;
const CENTS = /^[1-9]\d{0,14}$/;

export function parseListParams(params: ParamSource): ListParams {
    const view = params.get("vista");
    const participation = params.get("participacion");
    const page = params.get("pagina");
    return {
        view: view === "cerradas" ? "cerradas" : "pendientes",
        participation: participation === "pago" || participation === "cobro" ? participation : "todas",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeListParams(params: ListParams): Record<string, string | null> {
    return {
        vista: params.view === "pendientes" ? null : params.view,
        participacion: params.participation === "todas" ? null : params.participation,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

// Sin `de` y `a` válidos no hay formulario: quien llama redirige a la lista.
export function parseFormParams(params: ParamSource): FormParams | null {
    const from = params.get("de");
    const to = params.get("a");
    if (!isUuid(from) || !isUuid(to)) {
        return null;
    }
    const amount = params.get("monto");
    return {
        from,
        to,
        amountInCents: amount !== null && CENTS.test(amount) ? Number(amount) : null,
        mode: params.get("modo") === "liquidacion" ? "liquidacion" : "saldar",
    };
}

export function serializeFormParams(params: FormParams): Record<string, string | null> {
    return {
        de: params.from,
        a: params.to,
        monto: params.amountInCents === null ? null : String(params.amountInCents),
        modo: params.mode === "saldar" ? null : params.mode,
    };
}

export interface SettleQuery {
    de: string;
    a: string;
    monto?: number;
}

// Con `[relativeTo]="null"` abre el modal de pago sobre la vista actual: el par y el monto viajan como parámetros de matriz.
export function settleLink(query: SettleQuery | null) {
    return modalLink("liquidacion", "nueva", {
        de: query?.de ?? "",
        a: query?.a ?? "",
        ...(query?.monto === undefined ? {} : { monto: String(query.monto) }),
    });
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
