import type { APIRequestContext } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { loginViaApi, type TestUser } from "./users";

export interface DebtSeed {
    groupId: string;
    debtorId: string;
    concept: string;
    amountInCents: number;
    notes?: string;
    source:
        | { type: "EXPENSE"; expenseId: string }
        | { type: "NEW_EXPENSE"; categoryId: string; description: string; spentInCents: number };
}

export interface ApiDebt {
    id: string;
    status: string;
    amountInCents: number;
    collectedInCents: number;
    remainingInCents: number;
    expenseId: string;
}

export type DebtSlug = "disputar" | "retirar-disputa" | "resolver-disputa" | "anular";

async function raw(response: { status(): number; json(): Promise<unknown> }): Promise<RawResponse> {
    return { status: response.status(), body: (await response.json().catch(() => ({}))) as RawResponse["body"] };
}

async function headersOf(request: APIRequestContext, by: TestUser, extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${await loginViaApi(request, by)}`, ...extra };
}

export async function createDebtViaApi(
    request: APIRequestContext,
    by: TestUser,
    data: DebtSeed,
): Promise<RawResponse & { id: string }> {
    const response = await request.post("/api/v1/deudas-hogar", { headers: await headersOf(request, by), data });
    const result = await raw(response);
    return { ...result, id: (result.body as { id?: string }).id ?? "" };
}

export async function collectViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
    amountInCents: number,
): Promise<RawResponse> {
    const response = await request.post(`/api/v1/deudas-hogar/${id}/cobros`, {
        headers: await headersOf(request, by),
        data: { amountInCents },
    });
    return raw(response);
}

export async function transitionDebtViaApi(
    request: APIRequestContext,
    by: TestUser,
    id: string,
    slug: DebtSlug,
    body: object = {},
): Promise<RawResponse> {
    const response = await request.post(`/api/v1/deudas-hogar/${id}/${slug}`, {
        headers: await headersOf(request, by),
        data: body,
    });
    return raw(response);
}

export async function getDebtViaApi(request: APIRequestContext, by: TestUser, id: string): Promise<ApiDebt> {
    const response = await request.get(`/api/v1/deudas-hogar/${id}`, { headers: await headersOf(request, by) });
    return (await response.json()) as ApiDebt;
}

export async function listDebtsViaApi(
    request: APIRequestContext,
    by: TestUser,
    groupId: string,
    query = "",
): Promise<{ data: ApiDebt[]; total: number; totalPages: number }> {
    const response = await request.get(`/api/v1/deudas-hogar?grupo=${groupId}&limit=100${query}`, {
        headers: await headersOf(request, by),
    });
    return (await response.json()) as { data: ApiDebt[]; total: number; totalPages: number };
}

export async function seed25Debts(
    request: APIRequestContext,
    by: TestUser,
    base: Omit<DebtSeed, "concept" | "amountInCents">,
): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 1; index <= 25; index++) {
        const created = await createDebtViaApi(request, by, {
            ...base,
            concept: `Deuda ${String(index)}`,
            amountInCents: 100,
        });
        ids.push(created.id);
    }
    return ids;
}
