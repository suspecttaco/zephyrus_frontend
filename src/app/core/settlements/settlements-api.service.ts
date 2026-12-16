import { Injectable, inject } from "@angular/core";
import { ApiClient } from "../api";
import type { TransitionAction } from "./settlements-model";

export const SETTLEMENTS_PAGE_SIZE = 20;

export interface SettlementsQuery {
    page: number;
    pending: boolean;
    fromUserId?: string | null;
    toUserId?: string | null;
}

export interface SettlementBody {
    groupId: string;
    fromUserId: string;
    toUserId: string;
    amountInCents: number;
    notes?: string;
}

@Injectable({ providedIn: "root" })
export class SettlementsApi {
    private readonly api = inject(ApiClient);

    // `pendiente` y `status` son incompatibles y los filtros de persona no se combinan: la consulta nunca los junta.
    list(groupId: string, { page, pending, fromUserId, toUserId }: SettlementsQuery) {
        return this.api.get("/liquidaciones", {
            params: {
                query: {
                    grupo: groupId,
                    pendiente: pending ? "true" : "false",
                    sortBy: "createdAt",
                    order: "desc",
                    limit: SETTLEMENTS_PAGE_SIZE,
                    page,
                    ...(fromUserId ? { fromUserId } : {}),
                    ...(toUserId ? { toUserId } : {}),
                },
            },
        });
    }

    get(id: string) {
        return this.api.get("/liquidaciones/{id}", { params: { path: { id } } });
    }

    history(id: string) {
        return this.api.get("/liquidaciones/{id}/historial", { params: { path: { id } } });
    }

    create(body: SettlementBody) {
        return this.api.post("/liquidaciones", { body });
    }

    settle(body: SettlementBody) {
        return this.api.post("/liquidaciones/saldar", { body });
    }

    // El esquema marca el cuerpo como obligatorio aunque el servidor acepta su ausencia: se envía siempre `{}`.
    transition(id: string, action: TransitionAction, notes?: string) {
        const init = { params: { path: { id } }, body: notes ? { notes } : {} };
        switch (action) {
            case "notify":
                return this.api.patch("/liquidaciones/{id}/notificada", init);
            case "declare":
                return this.api.patch("/liquidaciones/{id}/pagada_en_revision", init);
            case "verify":
                return this.api.patch("/liquidaciones/{id}/verificada_liquidada", init);
            case "reject":
                return this.api.patch("/liquidaciones/{id}/calculada_pendiente", init);
            case "cancel":
                return this.api.patch("/liquidaciones/{id}/anulada", init);
        }
    }

    remove(id: string) {
        return this.api.delete("/liquidaciones/{id}", { params: { path: { id } } });
    }
}
