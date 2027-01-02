import type { ParamMap } from "@angular/router";
import type { ReleaseNoteStatus } from "@app/core/release-notes/release-note-model";

export type NewsAdminOrder = "recientes" | "antiguas";

export interface NewsAdminParams {
    status: ReleaseNoteStatus | null;
    order: NewsAdminOrder;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const EMPTY_NEWS_ADMIN_PARAMS: NewsAdminParams = { status: null, order: "recientes", page: 1 };

export function parseNewsAdminParams(params: Pick<ParamMap, "get">): NewsAdminParams {
    const status = params.get("estado");
    const page = params.get("pagina");
    return {
        status: status === "DRAFT" || status === "PUBLISHED" ? status : null,
        order: params.get("orden") === "antiguas" ? "antiguas" : "recientes",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeNewsAdminParams(params: NewsAdminParams): Record<string, string | null> {
    return {
        estado: params.status,
        orden: params.order === "antiguas" ? "antiguas" : null,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}
