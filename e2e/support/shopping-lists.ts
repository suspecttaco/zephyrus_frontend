import type { APIRequestContext } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { loginViaApi, type TestUser } from "./users";

export interface ApiList {
    id: string;
    name: string;
    status: string;
    itemCount: number;
    purchasedCount: number;
    spentInCents: number;
}

export interface ApiItem {
    id: string;
    name: string;
    status: string;
}

export interface ShoppingApiSession {
    createList(groupId: string, name: string): Promise<ApiList>;
    addItem(
        listId: string,
        data: { name: string; quantity?: number; estimatedPriceInCents?: number },
    ): Promise<ApiItem>;
    purchase(listId: string, itemId: string, priceInCents: number): Promise<RawResponse>;
    tryCreateList(data: object): Promise<RawResponse>;
    tryAddItem(listId: string, data: object): Promise<RawResponse>;
    getList(listId: string): Promise<RawResponse>;
    items(listId: string): Promise<ApiItem[]>;
}

export async function shoppingApi(request: APIRequestContext, user: TestUser): Promise<ShoppingApiSession> {
    const headers = { Authorization: `Bearer ${await loginViaApi(request, user)}` };
    const raw = async (response: Awaited<ReturnType<APIRequestContext["post"]>>): Promise<RawResponse> => ({
        status: response.status(),
        body: (await response.json().catch(() => ({}))) as RawResponse["body"],
    });
    return {
        async createList(groupId, name) {
            const response = await request.post("/api/v1/listas-compras", { headers, data: { groupId, name } });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar la lista: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as ApiList;
        },
        async addItem(listId, data) {
            const response = await request.post(`/api/v1/listas-compras/${listId}/items`, { headers, data });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el producto: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as ApiItem;
        },
        async purchase(listId, itemId, priceInCents) {
            return raw(
                await request.post(`/api/v1/listas-compras/${listId}/items/${itemId}/comprar`, {
                    headers,
                    data: { priceInCents },
                }),
            );
        },
        async tryCreateList(data) {
            return raw(await request.post("/api/v1/listas-compras", { headers, data }));
        },
        async tryAddItem(listId, data) {
            return raw(await request.post(`/api/v1/listas-compras/${listId}/items`, { headers, data }));
        },
        async getList(listId) {
            return raw(await request.get(`/api/v1/listas-compras/${listId}`, { headers }));
        },
        async items(listId) {
            const response = await request.get(`/api/v1/listas-compras/${listId}/items?limit=100`, { headers });
            return ((await response.json()) as { data: ApiItem[] }).data;
        },
    };
}
