import type { APIRequestContext } from "@playwright/test";
import type { RawResponse } from "./accounts";
import { loginViaApi, type TestUser } from "./users";

export interface SeededExpense {
    id: string;
    folio: string;
    paidBy: string;
    amountInCents: number;
    participations: { userId: string; amountInCents: number }[];
}

export interface ExpenseSeed {
    groupId: string;
    categoryId: string;
    description: string;
    amountInCents: number;
    participants: string[];
    date?: string;
    paidBy?: string;
}

export interface ExpensesApiSession {
    token: string;
    create(seed: ExpenseSeed): Promise<SeededExpense>;
    tryCreate(data: object): Promise<RawResponse>;
    list(groupId: string, query?: Record<string, string>): Promise<{ data: SeededExpense[]; total: number }>;
    status(id: string): Promise<number>;
}

export async function categoryIds(request: APIRequestContext, user: TestUser): Promise<Record<string, string>> {
    const token = await loginViaApi(request, user);
    const response = await request.get("/api/v1/categoriagastos?limit=100", {
        headers: { Authorization: `Bearer ${token}` },
    });
    const page = (await response.json()) as { data: { id: string; name: string }[] };
    return Object.fromEntries(page.data.map((category) => [category.name, category.id]));
}

export async function expensesApi(request: APIRequestContext, user: TestUser): Promise<ExpensesApiSession> {
    const token = await loginViaApi(request, user);
    const headers = { Authorization: `Bearer ${token}` };
    return {
        token,
        async create(seed) {
            const { participants, ...rest } = seed;
            const response = await request.post("/api/v1/gastos/repartir", {
                headers,
                data: { ...rest, splitType: "equal", participants: participants.map((userId) => ({ userId })) },
            });
            if (response.status() !== 201) {
                throw new Error(`No se pudo preparar el gasto: HTTP ${String(response.status())}`);
            }
            return (await response.json()) as SeededExpense;
        },
        async tryCreate(data) {
            const response = await request.post("/api/v1/gastos/repartir", { headers, data });
            return {
                status: response.status(),
                body: (await response.json().catch(() => ({}))) as RawResponse["body"],
            };
        },
        async list(groupId, query = {}) {
            const params = new URLSearchParams({ grupo: groupId, limit: "100", ...query });
            const response = await request.get(`/api/v1/gastos?${params.toString()}`, { headers });
            return (await response.json()) as { data: SeededExpense[]; total: number };
        },
        async status(id) {
            return (await request.get(`/api/v1/gastos/${id}`, { headers })).status();
        },
    };
}

// Mediodía en Ciudad de México (sin horario de verano desde 2022) del día indicado.
export function noonMexico(civil: string): string {
    return `${civil}T12:00:00-06:00`;
}

export function mexicoToday(): string {
    return new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
}

export function previousMonthDay(day = 15): { civil: string; month: string } {
    const [year = 0, month = 1] = mexicoToday().split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 2, day));
    const civil = date.toISOString().slice(0, 10);
    return { civil, month: civil.slice(0, 7) };
}
