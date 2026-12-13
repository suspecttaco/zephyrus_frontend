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

export interface MovementSeed {
    type: "INCOME" | "EXPENSE" | "TRANSFER";
    amountInCents: number;
    description?: string;
    category?: "GROCERIES" | "RENT" | "TRANSPORT" | "UTILITIES" | "ENTERTAINMENT" | "OTHER";
    destinationAccountId?: string;
    date?: string;
}

export interface RawResponse {
    status: number;
    body: {
        error?: {
            code: string;
            message: string;
            details?: { field: string; message: string; availableInCents?: number }[];
        };
    };
}

export interface AccountsApiSession {
    token: string;
    create(seed: AccountSeed): Promise<SeededAccount>;
    move(accountId: string, type: "INCOME" | "EXPENSE", amountInCents: number): Promise<void>;
    addMovement(accountId: string, seed: MovementSeed): Promise<void>;
    tryMovement(accountId: string, data: object): Promise<RawResponse>;
}

export async function accountsApi(request: APIRequestContext, user: TestUser): Promise<AccountsApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    const postMovement = async (accountId: string, data: object) => {
        const response = await request.post(`/api/v1/accounts/${accountId}/movements`, { headers, data });
        if (response.status() !== 201) {
            throw new Error(`No se pudo preparar el movimiento: HTTP ${String(response.status())}`);
        }
    };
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
            await postMovement(accountId, { type, amountInCents, description: "Movimiento de prueba" });
        },
        async addMovement(accountId, seed) {
            await postMovement(accountId, { description: "", ...seed });
        },
        async tryMovement(accountId, data) {
            const response = await request.post(`/api/v1/accounts/${accountId}/movements`, { headers, data });
            return { status: response.status(), body: (await response.json()) as RawResponse["body"] };
        },
    };
}
