import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { NOTIFICATIONS_PAGE_SIZE } from "./notifications-model";

export interface NotificationsQuery {
    leida?: boolean;
    page: number;
    limit?: number;
}

@Injectable({ providedIn: "root" })
export class NotificationsApi {
    private readonly api = inject(ApiClient);

    list({ leida, page, limit = NOTIFICATIONS_PAGE_SIZE }: NotificationsQuery) {
        return this.api.get("/notificaciones", {
            params: { query: { page, limit, ...(leida === undefined ? {} : { leida: leida ? "true" : "false" }) } },
        });
    }

    unreadCount() {
        return this.api.get("/notificaciones/unread-count");
    }

    markRead(id: string) {
        return this.api.patch("/notificaciones/{id}/leida", { params: { path: { id } }, body: {} });
    }

    markAllRead() {
        return this.api.patch("/notificaciones/leidas", { body: {} });
    }
}
