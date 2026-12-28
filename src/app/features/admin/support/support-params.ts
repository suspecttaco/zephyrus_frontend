import type { ParamMap } from "@angular/router";
import { SUPPORT_STATUS_LABELS, type SupportStatus } from "@app/core/account-support/support-model";

export interface SupportParams {
    status: SupportStatus | null;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export function parseSupportParams(params: Pick<ParamMap, "get">): SupportParams {
    const status = params.get("estado");
    const page = params.get("pagina");
    return {
        status: status !== null && Object.hasOwn(SUPPORT_STATUS_LABELS, status) ? (status as SupportStatus) : null,
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeSupportParams(params: SupportParams): Record<string, string | null> {
    return { estado: params.status, pagina: params.page > 1 ? String(params.page) : null };
}
