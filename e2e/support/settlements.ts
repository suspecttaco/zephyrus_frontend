import type { APIRequestContext } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { loginViaApi, type TestUser } from "./users";

export type TransitionSlug =
    "notificada" | "pagada_en_revision" | "verificada_liquidada" | "calculada_pendiente" | "anulada";

export interface SettlementData {
    groupId: string;
    fromUserId: string;
    toUserId: string;
    amountInCents: number;
    notes?: string;
}

interface Settlement {
    id: string;
    status: string;
    amountInCents: number;
    fromUserId: string;
    toUserId: string;
}

async function raw(response: { status(): number; json(): Promise<unknown> }): Promise<RawResponse> {
    return { status: response.status(), body: (await response.json().catch(() => ({}))) as RawResponse["body"] };
}

export async function createViaApi(
    request: APIRequestContext,
    by: TestUser,
    data: SettlementData,
): Promise<RawResponse & { id: string }> {
    const token = await loginViaApi(request, by);
    const response = await request.post("/api/v1/liquidaciones", {
        headers: { Authorization: `Bearer ${token}` },
        data,
    });
    const result = await raw(response);
    return { ...result, id: (result.body as { id?: string }).id ?? "" };
}

export async function transitionViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
    slug: TransitionSlug,
    notes?: string,
): Promise<RawResponse> {
    const token = await loginViaApi(request, by);
    const response = await request.patch(`/api/v1/liquidaciones/${id}/${slug}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: notes === undefined ? {} : { notes },
    });
    return raw(response);
}

export async function listViaApi(
    request: APIRequestContext,
    by: TestUser,
    groupId: string,
    query = "",
): Promise<{ data: Settlement[]; total: number; totalPages: number }> {
    const token = await loginViaApi(request, by);
    const response = await request.get(`/api/v1/liquidaciones?grupo=${groupId}&limit=100${query}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    return (await response.json()) as { data: Settlement[]; total: number; totalPages: number };
}

export async function seed25(request: APIRequestContext, by: TestUser, data: SettlementData): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 1; index <= 25; index++) {
        const created = await createViaApi(request, by, { ...data, amountInCents: 100 + index });
        ids.push(created.id);
    }
    return ids;
}
