import { Injectable, inject } from "@angular/core";
import { ApiClient } from "../api";
import type { MyShareDirection, MyShareOrigin } from "./balances-model";

export const MY_SHARE_PAGE_SIZE = 20;

export interface MyShareDetailQuery {
    page: number;
    origin?: MyShareOrigin | null;
    direction?: MyShareDirection | null;
    counterpartyId?: string | null;
}

@Injectable({ providedIn: "root" })
export class BalancesApi {
    private readonly api = inject(ApiClient);

    nets(groupId: string) {
        return this.api.get("/grupos/{id}/balances", { params: { path: { id: groupId } } });
    }

    plan(groupId: string) {
        return this.api.get("/grupos/{id}/deudas", { params: { path: { id: groupId } } });
    }

    direct(groupId: string) {
        return this.api.get("/grupos/{id}/balance", { params: { path: { id: groupId } } });
    }

    summary(groupId: string) {
        return this.api.get("/grupos/{id}/resumen", { params: { path: { id: groupId } } });
    }

    myShare(groupId: string) {
        return this.api.get("/grupos/{id}/mi-parte", { params: { path: { id: groupId } } });
    }

    myShareDetail(groupId: string, { page, origin, direction, counterpartyId }: MyShareDetailQuery) {
        return this.api.get("/grupos/{id}/mi-parte/detalle", {
            params: {
                path: { id: groupId },
                query: {
                    page,
                    limit: MY_SHARE_PAGE_SIZE,
                    ...(origin ? { origin } : {}),
                    ...(direction ? { direction } : {}),
                    ...(counterpartyId ? { counterpartyId } : {}),
                },
            },
        });
    }
}
