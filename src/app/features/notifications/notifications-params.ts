import type { ParamMap } from "@angular/router";

export type StateParam = "todas" | "sin-leer" | "leidas";

export interface NotificationParams {
    state: StateParam;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const STATE_FILTER = {
    todas: undefined,
    "sin-leer": false,
    leidas: true,
} satisfies Record<StateParam, boolean | undefined>;

function isState(value: string | null): value is StateParam {
    return value !== null && Object.hasOwn(STATE_FILTER, value);
}

export function parseNotificationParams(params: Pick<ParamMap, "get">): NotificationParams {
    const state = params.get("estado");
    const page = params.get("pagina");
    return {
        state: isState(state) ? state : "todas",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeNotificationParams(params: NotificationParams): Record<string, string | null> {
    return {
        estado: params.state === "todas" ? null : params.state,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
