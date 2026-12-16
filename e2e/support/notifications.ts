import type { APIRequestContext, Page } from "@playwright/test";
import { createDebtViaApi, transitionDebtViaApi } from "./household-debts";
import { createViaApi, transitionViaApi } from "./settlements";
import type { Scenario } from "./balances";
import { loginViaApi, type TestUser } from "./users";

export interface ApiNotice {
    id: string;
    type: string;
    leida: boolean;
    message: string;
}

async function headers(request: APIRequestContext, user: TestUser) {
    return { Authorization: `Bearer ${await loginViaApi(request, user)}` };
}

export async function unreadViaApi(request: APIRequestContext, user: TestUser): Promise<number> {
    const response = await request.get("/api/v1/notificaciones/unread-count", {
        headers: await headers(request, user),
    });
    return ((await response.json()) as { unreadCount: number }).unreadCount;
}

export async function noticesViaApi(
    request: APIRequestContext,
    user: TestUser,
    query = "page=1&limit=100",
): Promise<{ data: ApiNotice[]; total: number }> {
    const response = await request.get(`/api/v1/notificaciones?${query}`, { headers: await headers(request, user) });
    return (await response.json()) as { data: ApiNotice[]; total: number };
}

export async function markReadViaApi(request: APIRequestContext, user: TestUser, id: string): Promise<number> {
    const response = await request.patch(`/api/v1/notificaciones/${id}/leida`, {
        headers: await headers(request, user),
        data: {},
    });
    return response.status();
}

export async function statusOfViaApi(request: APIRequestContext, user: TestUser, path: string): Promise<number> {
    const response = await request.get(path, { headers: await headers(request, user) });
    return response.status();
}

// Cada deuda con un gasto nuevo avisa a la persona deudora; con la disputa y su retiro se genera también para la acreedora.
export async function seedDebtNotices(request: APIRequestContext, s: Scenario, count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
        const created = await createDebtViaApi(request, s.ana, {
            groupId: s.group.id,
            debtorId: s.mariana.id,
            concept: `Deuda ${String(i + 1)}`,
            amountInCents: 1000 + i,
            source: {
                type: "NEW_EXPENSE",
                categoryId: s.categories["Renta"] ?? "",
                description: `Gasto ${String(i + 1)}`,
                spentInCents: 2000,
            },
        });
        ids.push(created.id);
    }
    return ids;
}

export async function disputeDebt(request: APIRequestContext, by: TestUser, id: string): Promise<void> {
    await transitionDebtViaApi(request, by, id, "disputar");
}

export async function useRealUnreadCount(page: Page): Promise<void> {
    await page.unroute("**/api/v1/notificaciones/unread-count");
}

// La liquidación notificada avisa a una de las dos partes: se devuelve a quien le llegó el aviso.
export async function seedSettlementNotice(
    request: APIRequestContext,
    s: Scenario,
): Promise<{ settlementId: string; recipient: TestUser }> {
    const created = await createViaApi(request, s.mariana, {
        groupId: s.group.id,
        fromUserId: s.mariana.id,
        toUserId: s.ana.id,
        amountInCents: 2500,
    });
    await transitionViaApi(request, s.ana, created.id, "notificada");
    for (let attempt = 0; attempt < 20; attempt++) {
        for (const candidate of [s.mariana, s.ana]) {
            const { data } = await noticesViaApi(request, candidate);
            if (data.some((notice) => notice.type.startsWith("SETTLEMENT_"))) {
                return { settlementId: created.id, recipient: candidate };
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("La liquidación no generó avisos");
}
