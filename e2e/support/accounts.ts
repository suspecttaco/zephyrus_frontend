import type { APIRequestContext } from "@playwright/test";
import { loginViaApi, type TestUser } from "./users";

export interface AccountSeed {
    name: string;
    type: "DEBIT" | "CREDIT" | "CASH";
    creditLimitInCents?: number;
    cutOffDay?: number;
    paymentDueDays?: number;
}

export interface SeededAccount {
    id: string;
    name: string;
}

export interface AccountsApiSession {
    token: string;
    create(seed: AccountSeed): Promise<SeededAccount>;
    move(accountId: string, type: "INCOME" | "EXPENSE", amountInCents: number): Promise<void>;
}

export async function accountsApi(request: APIRequestContext, user: TestUser): Promise<AccountsApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    return {
        token,
        async create(seed) {
            const response = await request.post("/api/v1/accounts", { headers, data: seed });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar la cuenta: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as SeededAccount;
        },
        async move(accountId, type, amountInCents) {
            const response = await request.post(`/api/v1/accounts/${accountId}/movements`, {
                headers,
                data: { type, amountInCents, description: "Movimiento de prueba" },
            });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el movimiento: HTTP ${String(response.status())}`);
            }
        },
    };
}
