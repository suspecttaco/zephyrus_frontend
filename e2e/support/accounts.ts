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
    postedDate?: string;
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

export interface InstallmentSeed {
    accountId: string;
    description: string;
    totalAmountInCents: number;
    totalInstallments: number;
}

export interface SeededInstallment {
    id: string;
    description: string;
    monthlyPaymentInCents: number;
    remainingDebtInCents: number;
    nextChargeDate: string | null;
    status: "ACTIVE" | "SETTLED" | "CANCELLED";
}

export interface CardPaymentSeed {
    sourceAccountId: string;
    amountInCents: number;
    description?: string;
    date?: string;
}

export interface RecurringSeed {
    name: string;
    amountInCents: number;
    accountId: string;
    payDay: number;
    processingDays?: number;
    frequency?: "WEEKLY" | "MONTHLY" | "YEARLY";
    payMonth?: number;
    category?: "GROCERIES" | "RENT" | "TRANSPORT" | "UTILITIES" | "ENTERTAINMENT" | "OTHER";
    startDate?: string;
}

export interface SeededRecurring {
    id: string;
    name: string;
    nextDueDate: string;
}

export interface SeededOccurrence {
    paymentId: string;
    date: string;
    status: "UPCOMING" | "OVERDUE" | "CONFIRMED";
    movementId: string | null;
}

export interface CycleStep {
    cutOffDate: string;
    previous: string | null;
    next: string | null;
}

const MEXICO = "America/Mexico_City";

export function civilToday(offsetDays = 0): string {
    const base = new Date(Date.now() + offsetDays * 86_400_000);
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: MEXICO,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(base);
}

export const dayOfMonth = (civil: string): number => Number(civil.slice(8, 10));

export function civilNoon(offsetDays: number): string {
    return `${civilToday(offsetDays)}T12:00:00-06:00`;
}

export interface AccountsApiSession {
    token: string;
    create(seed: AccountSeed): Promise<SeededAccount>;
    move(accountId: string, type: "INCOME" | "EXPENSE", amountInCents: number): Promise<void>;
    addMovement(accountId: string, seed: MovementSeed): Promise<void>;
    tryMovement(accountId: string, data: object): Promise<RawResponse>;
    createInstallment(seed: InstallmentSeed): Promise<SeededInstallment>;
    payInstallment(id: string): Promise<SeededInstallment>;
    advanceInstallments(id: string, body: { count: number } | { amountInCents: number }): Promise<SeededInstallment>;
    cancelInstallment(id: string): Promise<SeededInstallment>;
    tryInstallment(data: object): Promise<RawResponse>;
    payCard(cardId: string, seed: CardPaymentSeed): Promise<void>;
    tryPayCard(cardId: string, data: object): Promise<RawResponse>;
    createRecurring(seed: RecurringSeed): Promise<SeededRecurring>;
    tryRecurring(data: object): Promise<RawResponse>;
    confirmRecurring(id: string, data: object): Promise<RawResponse>;
    recurringOccurrences(paymentId: string, from: string, to: string): Promise<SeededOccurrence[]>;
    movements(accountId: string): Promise<{ id: string; description: string }[]>;
    cycle(cardId: string, cutOffDate?: string): Promise<CycleStep>;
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
        async createInstallment(seed) {
            const response = await request.post("/api/v1/compras-plazos", {
                headers,
                data: { ...seed, monthlyPaymentInCents: Math.ceil(seed.totalAmountInCents / seed.totalInstallments) },
            });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar la compra a plazos: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as SeededInstallment;
        },
        async payInstallment(id) {
            const response = await request.post(`/api/v1/compras-plazos/${id}/pagar`, { headers, data: {} });
            if (response.status() !== 200) {
                throw new Error(`No se pudo pagar la mensualidad: HTTP ${String(response.status())}`);
            }
            return ((await response.json()) as { purchase: SeededInstallment }).purchase;
        },
        async advanceInstallments(id, body) {
            const response = await request.post(`/api/v1/compras-plazos/${id}/adelantar`, { headers, data: body });
            if (response.status() !== 200) {
                throw new Error(`No se pudo adelantar: HTTP ${String(response.status())}`);
            }
            return ((await response.json()) as { purchase: SeededInstallment }).purchase;
        },
        async cancelInstallment(id) {
            const response = await request.post(`/api/v1/compras-plazos/${id}/cancelar`, { headers, data: {} });
            if (response.status() !== 200) {
                throw new Error(`No se pudo cancelar la compra: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as SeededInstallment;
        },
        async tryInstallment(data) {
            const response = await request.post("/api/v1/compras-plazos", { headers, data });
            return { status: response.status(), body: (await response.json()) as RawResponse["body"] };
        },
        async payCard(cardId, seed) {
            const response = await request.post(`/api/v1/cuentas/${cardId}/pagos`, { headers, data: seed });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el pago de tarjeta: HTTP ${String(response.status())}`);
            }
        },
        async tryPayCard(cardId, data) {
            const response = await request.post(`/api/v1/cuentas/${cardId}/pagos`, { headers, data });
            return { status: response.status(), body: (await response.json()) as RawResponse["body"] };
        },
        async createRecurring(seed) {
            const response = await request.post("/api/v1/pagos-recurrentes", {
                headers,
                data: { frequency: "MONTHLY", processingDays: 0, ...seed },
            });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el pago recurrente: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as SeededRecurring;
        },
        async tryRecurring(data) {
            const response = await request.post("/api/v1/pagos-recurrentes", { headers, data });
            return { status: response.status(), body: (await response.json()) as RawResponse["body"] };
        },
        async confirmRecurring(id, data) {
            const response = await request.post(`/api/v1/pagos-recurrentes/${id}/confirmaciones`, { headers, data });
            return { status: response.status(), body: (await response.json()) as RawResponse["body"] };
        },
        async recurringOccurrences(paymentId, from, to) {
            const query = new URLSearchParams({ paymentId, from, to, limit: "100" });
            const response = await request.get(`/api/v1/pagos-recurrentes/ocurrencias?${query.toString()}`, {
                headers,
            });
            if (response.status() !== 200) {
                throw new Error(`No se pudieron leer las ocurrencias: HTTP ${String(response.status())}`);
            }
            return ((await response.json()) as { data: SeededOccurrence[] }).data;
        },
        async movements(accountId) {
            const response = await request.get(`/api/v1/accounts/${accountId}/movements?limit=100`, { headers });
            if (response.status() !== 200) {
                throw new Error(`No se pudieron leer los movimientos: HTTP ${String(response.status())}`);
            }
            const body = (await response.json()) as { data?: { id: string; description: string }[] };
            return body.data ?? [];
        },
        async cycle(cardId, cutOffDate) {
            const query = new URLSearchParams({ limit: "1" });
            if (cutOffDate !== undefined) {
                query.set("cutOffDate", cutOffDate);
            }
            const response = await request.get(`/api/v1/cuentas/${cardId}/ciclos?${query.toString()}`, { headers });
            if (response.status() !== 200) {
                throw new Error(`No se pudo leer el ciclo: HTTP ${String(response.status())}`);
            }
            const body = (await response.json()) as {
                cycle: { cutOffDate: string };
                previous: { cutOffDate: string } | null;
                next: { cutOffDate: string } | null;
            };
            return {
                cutOffDate: body.cycle.cutOffDate,
                previous: body.previous?.cutOffDate ?? null,
                next: body.next?.cutOffDate ?? null,
            };
        },
        async tryMovement(accountId, data) {
            const response = await request.post(`/api/v1/accounts/${accountId}/movements`, { headers, data });
            return { status: response.status(), body: (await response.json()) as RawResponse["body"] };
        },
    };
}
