import type { ParamMap } from "@angular/router";
import {
    FEEDBACK_STATUS_LABELS,
    FEEDBACK_TYPE_LABELS,
    type FeedbackStatus,
    type FeedbackType,
} from "@app/core/feedback";

export type FeedbackOrder = "recientes" | "antiguos";

export interface FeedbackParams {
    status: FeedbackStatus | null;
    type: FeedbackType | null;
    order: FeedbackOrder;
    page: number;
}

const PAGE = /^[1-9]\d{0,3}$/;

export const EMPTY_FEEDBACK_PARAMS: FeedbackParams = { status: null, type: null, order: "recientes", page: 1 };

const isStatus = (value: string | null): value is FeedbackStatus =>
    value !== null && Object.hasOwn(FEEDBACK_STATUS_LABELS, value);
const isType = (value: string | null): value is FeedbackType =>
    value !== null && Object.hasOwn(FEEDBACK_TYPE_LABELS, value);

export function parseFeedbackParams(params: Pick<ParamMap, "get">): FeedbackParams {
    const status = params.get("estado");
    const type = params.get("tipo");
    const page = params.get("pagina");
    return {
        status: isStatus(status) ? status : null,
        type: isType(type) ? type : null,
        order: params.get("orden") === "antiguos" ? "antiguos" : "recientes",
        page: page !== null && PAGE.test(page) ? Number(page) : 1,
    };
}

export function serializeFeedbackParams(params: FeedbackParams): Record<string, string | null> {
    return {
        estado: params.status,
        tipo: params.type,
        orden: params.order === "antiguos" ? "antiguos" : null,
        pagina: params.page > 1 ? String(params.page) : null,
    };
}
