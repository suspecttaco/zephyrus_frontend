import type { APIRequestContext } from "@playwright/test";
import { loginViaApi, type TestUser } from "./users";

const json = async <T>(response: Awaited<ReturnType<APIRequestContext["get"]>>, expected: number, what: string) => {
    if (response.status() !== expected) {
        throw new Error(`No se pudo preparar ${what}: HTTP ${String(response.status())}`);
    }
    return (await response.json()) as T;
};

export async function userId(request: APIRequestContext, user: TestUser): Promise<string> {
    const token = await loginViaApi(request, user);
    const me = await json<{ id?: string; user?: { id: string } }>(
        await request.get("/api/v1/auth/me", { headers: { Authorization: `Bearer ${token}` } }),
        200,
        "el perfil",
    );
    return me.id ?? me.user?.id ?? "";
}

export async function householdDebt(
    request: APIRequestContext,
    creditor: TestUser,
    debtor: TestUser,
    amountInCents: number,
): Promise<void> {
    const headers = { Authorization: `Bearer ${await loginViaApi(request, creditor)}` };
    const creditorId = await userId(request, creditor);
    const debtorId = await userId(request, debtor);
    const group = await json<{ id: string }>(
        await request.post("/api/v1/grupohogares", { headers, data: { name: "Casa" } }),
        201,
        "el hogar",
    );
    await json(
        await request.post(`/api/v1/grupohogares/${group.id}/miembros`, { headers, data: { userId: debtorId } }),
        201,
        "el miembro",
    );
    const categories = await json<{ data: { id: string }[] }>(
        await request.get("/api/v1/categoriagastos", { headers }),
        200,
        "categorías",
    );
    await json(
        await request.post("/api/v1/gastos", {
            headers,
            data: {
                groupId: group.id,
                categoryId: categories.data[0]?.id,
                description: "Renta",
                amountInCents,
                split: [
                    { userId: creditorId, amountInCents: amountInCents / 2 },
                    { userId: debtorId, amountInCents: amountInCents / 2 },
                ],
            },
        }),
        201,
        "el gasto",
    );
}

export async function contactDebt(
    request: APIRequestContext,
    user: TestUser,
    accountId: string,
    name: string,
    amountInCents: number,
): Promise<void> {
    const headers = { Authorization: `Bearer ${await loginViaApi(request, user)}` };
    const contact = await json<{ id: string }>(
        await request.post("/api/v1/contactos", { headers, data: { name } }),
        201,
        "el contacto",
    );
    await json(
        await request.post("/api/v1/deudas-personales", {
            headers: { ...headers, "Idempotency-Key": `e2e-${contact.id}` },
            data: {
                contactId: contact.id,
                amountInCents,
                concept: "Préstamo",
                source: { type: "CASH_LOAN", accountId },
            },
        }),
        201,
        "la deuda",
    );
}
