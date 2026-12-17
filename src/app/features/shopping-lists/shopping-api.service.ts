import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { AddItemBody, ShoppingListStatus } from "./shopping-model";
import { SHOPPING_LIMITS } from "./shopping-texts";

export interface ListsQuery {
    status: ShoppingListStatus | null;
    page: number;
}

export interface ItemsQuery {
    purchased: boolean | undefined;
    page: number;
}

// El servidor no admite `Idempotency-Key` aquí: un alta repetida crea otro registro, por eso nada se reintenta.
@Injectable({ providedIn: "root" })
export class ShoppingApi {
    private readonly api = inject(ApiClient);

    lists(groupId: string, query: ListsQuery) {
        return this.api.get("/listas-compras", {
            params: {
                query: {
                    grupo: groupId,
                    sortBy: "createdAt",
                    order: "desc",
                    limit: SHOPPING_LIMITS.listPage,
                    page: query.page,
                    ...(query.status === null ? {} : { estado: query.status }),
                },
            },
        });
    }

    list(id: string) {
        return this.api.get("/listas-compras/{id}", { params: { path: { id } } });
    }

    createList(groupId: string, name: string) {
        return this.api.post("/listas-compras", { body: { groupId, name } });
    }

    items(id: string, query: ItemsQuery) {
        return this.api.get("/listas-compras/{id}/items", {
            params: {
                path: { id },
                query: {
                    sortBy: "createdAt",
                    order: "asc",
                    limit: SHOPPING_LIMITS.itemPage,
                    page: query.page,
                    ...(query.purchased === undefined
                        ? {}
                        : { comprado: query.purchased ? ("true" as const) : ("false" as const) }),
                },
            },
        });
    }

    addItem(id: string, body: AddItemBody) {
        return this.api.post("/listas-compras/{id}/items", { params: { path: { id } }, body });
    }

    purchase(id: string, itemId: string, priceInCents: number) {
        return this.api.post("/listas-compras/{id}/items/{itemId}/comprar", {
            params: { path: { id, itemId } },
            body: { priceInCents },
        });
    }
}
