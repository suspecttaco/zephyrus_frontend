import { modalLink } from "@app/shared/modal/modal-link";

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
