import type { APIRequestContext, Page } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { loginViaApi, type TestUser } from "./users";

export interface SeededPerson {
    id: string;
    name: string;
}

export interface SeededDebt {
    id: string;
    status: "ACTIVE" | "SETTLED" | "CANCELLED";
    amountInCents: number;
    collectedInCents: number;
    remainingInCents: number;
    dueNowInCents: number;
    concept: string;
}

export type DebtSource =
    | { type: "NEW_EXPENSE"; accountId: string; spentInCents: number; description: string; category?: string }
    | { type: "CASH_LOAN"; accountId: string }
    | { type: "MOVEMENT"; movementId: string }
    | { type: "INSTALLMENT_PURCHASE"; installmentPurchaseId: string };

export interface DebtSeed {
    contactId: string;
    concept: string;
    amountInCents: number;
    source: DebtSource;
}

export interface SeededReceivable {
    remainingInCents: number;
    dueNowInCents: number;
    count: number;
    byAccount: { accountId: string; accountName: string; remainingInCents: number; count: number }[];
    debts: { debtId: string; remainingInCents: number }[];
}

export interface PeopleApiSession {
    receivable(contactId: string): Promise<SeededReceivable>;
    token: string;
    createPerson(name: string, email?: string): Promise<SeededPerson>;
    tryPerson(
        action: string,
        id: string,
        method?: "POST" | "PATCH" | "DELETE" | "GET",
        data?: object,
    ): Promise<RawResponse>;
    createDebt(seed: DebtSeed, key?: string): Promise<SeededDebt>;
    tryDebt(seed: object, key?: string): Promise<RawResponse>;
    getDebt(id: string): Promise<SeededDebt>;
    collect(id: string, amountInCents: number, accountId: string, key?: string, note?: string): Promise<RawResponse>;
    deleteMovement(accountId: string, movementId: string): Promise<RawResponse>;
    cancel(id: string): Promise<RawResponse>;
    listDebts(query?: string): Promise<{ data: SeededDebt[]; total: number; totalPages: number }>;
    debtRaw(id: string, suffix?: string): Promise<RawResponse>;
    summaryTotal(): Promise<number>;
}

async function raw(response: { status(): number; json(): Promise<unknown> }): Promise<RawResponse> {
    return { status: response.status(), body: (await response.json().catch(() => ({}))) as RawResponse["body"] };
}

let counter = 0;
const nextKey = () => `e2e-people-${String(Date.now())}-${String(++counter)}`;

export async function peopleApi(request: APIRequestContext, user: TestUser): Promise<PeopleApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    const expect = async <T>(response: Awaited<ReturnType<APIRequestContext["get"]>>, status: number, what: string) => {
        if (response.status() !== status) {
            throw new Error(`No se pudo preparar ${what}: HTTP ${String(response.status())}`);
        }
        return (await response.json()) as T;
    };
    return {
        token,
        async createPerson(name, email) {
            return expect<SeededPerson>(
                await request.post("/api/v1/contactos", { headers, data: { name, ...(email ? { email } : {}) } }),
                201,
                "la persona",
            );
        },
        async tryPerson(action, id, method = "POST", data = {}) {
            const url = `/api/v1/contactos/${id}${action === "" ? "" : `/${action}`}`;
            const response = await request.fetch(url, {
                method,
                headers,
                ...(method === "GET" || method === "DELETE" ? {} : { data }),
            });
            return raw(response);
        },
        async createDebt(seed, key = nextKey()) {
            return expect<SeededDebt>(
                await request.post("/api/v1/deudas-personales", {
                    headers: { ...headers, "Idempotency-Key": key },
                    data: seed,
                }),
                201,
                "la deuda",
            );
        },
        async tryDebt(seed, key = nextKey()) {
            return raw(
                await request.post("/api/v1/deudas-personales", {
                    headers: { ...headers, "Idempotency-Key": key },
                    data: seed,
                }),
            );
        },
        async getDebt(id) {
            return expect<SeededDebt>(
                await request.get(`/api/v1/deudas-personales/${id}`, { headers }),
                200,
                "la deuda",
            );
        },
        async collect(id, amountInCents, accountId, key = nextKey(), note) {
            return raw(
                await request.post(`/api/v1/deudas-personales/${id}/cobros`, {
                    headers: { ...headers, "Idempotency-Key": key },
                    data: { amountInCents, accountId, ...(note === undefined ? {} : { note }) },
                }),
            );
        },
        async deleteMovement(accountId, movementId) {
            return raw(await request.delete(`/api/v1/cuentas/${accountId}/movimientos/${movementId}`, { headers }));
        },
        async cancel(id) {
            return raw(await request.post(`/api/v1/deudas-personales/${id}/anular`, { headers, data: {} }));
        },
        async listDebts(query = "") {
            return expect(
                await request.get(`/api/v1/deudas-personales?limit=100${query}`, { headers }),
                200,
                "la lista de deudas",
            );
        },
        async debtRaw(id, suffix = "") {
            return raw(await request.get(`/api/v1/deudas-personales/${id}${suffix}`, { headers }));
        },
        async receivable(contactId) {
            return expect<SeededReceivable>(
                await request.get(`/api/v1/contactos/${contactId}/por-cobrar`, { headers }),
                200,
                "lo cobrable",
            );
        },
        async summaryTotal() {
            const body = await expect<{ totalRemainingInCents: number }>(
                await request.get("/api/v1/deudas-personales/resumen", { headers }),
                200,
                "el resumen",
            );
            return body.totalRemainingInCents;
        },
    };
}

// El rol global no se puede cambiar por API: se reescribe en la respuesta del inicio de sesión y del perfil.
export async function asReader(page: Page): Promise<void> {
    const patch = async (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
        const response = await route.fetch();
        const body = (await response.json()) as { user?: { role: string }; role?: string };
        if (body.user) {
            body.user.role = "READER";
        }
        if (body.role) {
            body.role = "READER";
        }
        await route.fulfill({ response, json: body });
    };
    await page.route("**/api/v1/auth/login", patch);
    await page.route("**/api/v1/auth/me", patch);
}
