import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { map } from "rxjs";
import type { FeedbackStatus, FeedbackType, SendFeedbackBody } from "./feedback-model";

export const FEEDBACK_PAGE_SIZE = 20;

export interface FeedbackQuery {
    page: number;
    order: "asc" | "desc";
    estado?: FeedbackStatus;
    tipo?: FeedbackType;
}

@Injectable({ providedIn: "root" })
export class FeedbackApi {
    private readonly api = inject(ApiClient);

    send(body: SendFeedbackBody) {
        return this.api.post("/comentarios", { body });
    }

    list({ page, order, ...filters }: FeedbackQuery) {
        return this.api.get("/comentarios", {
            params: { query: { page, limit: FEEDBACK_PAGE_SIZE, order, ...filters } },
        });
    }

    countNew() {
        return this.api
            .get("/comentarios", { params: { query: { estado: "NEW", limit: 1 } } })
            .pipe(map((page) => page.total));
    }

    setStatus(id: string, status: FeedbackStatus) {
        return this.api.patch("/comentarios/{id}", { params: { path: { id } }, body: { status } });
    }
}
